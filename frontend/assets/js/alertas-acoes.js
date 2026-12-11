(() => {
    let acoesCache = [];
    let responsaveisCache = [];
    let urlAcaoAutoOpened = false;

    async function carregarPainel() {
        const data = await EcoMining.apiFetch('/api/acoes');
        acoesCache = data.acoes || [];
        responsaveisCache = data.responsaveis || [];

        renderKanban(acoesCache);
        if (typeof EcoMining.atualizarBadgeAlertas === 'function') {
            EcoMining.atualizarBadgeAlertas();
        }

        if (!urlAcaoAutoOpened) {
            urlAcaoAutoOpened = true;
            const params = new URLSearchParams(window.location.search);
            const jumpId = Number(params.get('acao') || 0);
            if (jumpId > 0) {
                abrirModalIncidente(jumpId);
            }
        }
    }

    function renderKanban(acoes) {
        const grupos = {
            Pendente: acoes
                .filter((a) => a.status === 'Pendente')
                .sort((a, b) => Number(b.id) - Number(a.id)),
            'Em curso': acoes.filter((a) => a.status === 'Em curso'),
            Concluida: acoes.filter((a) => a.status === 'Concluida'),
        };

        document.getElementById('cnt-pendente').textContent = String(grupos.Pendente.length);
        document.getElementById('cnt-em-curso').textContent = String(grupos['Em curso'].length);
        document.getElementById('cnt-concluida').textContent = String(grupos.Concluida.length);

        const renderCards = (lista) => lista.map((ac) => `
            <article class="kanban-card" data-acao-id="${ac.id}">
                <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px">
                    <strong style="font-size:13px;color:var(--verde-escuro);line-height:1.35">${EcoMining.escapeHtml(ac.titulo)}</strong>
                    ${EcoMining.badgeClassificacao(ac.prioridade)}
                </div>
                <div style="display:flex;gap:6px;flex-wrap:wrap;font-size:11px;align-items:center">
                    <span class="badge badge-neutral">Fotos: ${ac.qtd_evidencias || 0}</span>
                    <span class="badge ${ac.pendencias_checklist === 0 ? 'badge-normal' : 'badge-atencao'}">
                        ${ac.pendencias_checklist === 0 ? 'Checklist OK' : `${ac.pendencias_checklist} pend.`}
                    </span>
                    <span style="margin-left:auto;font-size:10.5px;color:var(--slate-500)">#${ac.id} • ${EcoMining.formatDateTime(ac.criado_em)}</span>
                </div>
                <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;margin-top:2px;padding-top:8px;border-top:1px solid var(--borda-tela)">
                    <span style="font-size:11px;color:var(--slate-600)">${EcoMining.escapeHtml(ac.responsavel_nome)}</span>
                    ${ac.validado_gestor
                        ? '<span class="badge badge-concluida">✓ Validada</span>'
                        : EcoMining.formatSla(ac.minutos_restantes_sla, ac.status)}
                </div>
            </article>
        `).join('') || '<p style="font-size:12px;color:var(--slate-500);text-align:center;margin:18px 0">Nenhuma ação nesta etapa.</p>';

        document.getElementById('col-pendente').innerHTML = renderCards(grupos.Pendente);
        document.getElementById('col-em-curso').innerHTML = renderCards(grupos['Em curso']);
        document.getElementById('col-concluida').innerHTML = renderCards(grupos.Concluida);

        document.querySelectorAll('.kanban-card').forEach((card) => {
            card.addEventListener('click', () => abrirModalIncidente(Number(card.dataset.acaoId)));
        });
    }

    async function abrirModalIncidente(acaoId) {
        const data = await EcoMining.apiFetch(`/api/acoes/${acaoId}/timeline`);
        const ac = data.acao;
        const timeline = data.timeline || [];
        const checklist = data.checklist || [];
        const evidencias = data.evidencias || [];
        const req = data.requisitos_conclusao || { apto_conclusao: false, concluidos_obrigatorios: 0, total_obrigatorios: 0, total_evidencias: 0 };
        const disparos = data.disparos_externos || [];
        const user = EcoMining.getUser();

        document.getElementById('inc-acao-id').value = String(ac.id);
        document.getElementById('inc-titulo').textContent = `#${ac.id} — ${ac.titulo}`;
        document.getElementById('inc-comentario').value = '';

        document.getElementById('inc-resumo-box').innerHTML = `
            <div style="display:flex;flex-wrap:wrap;justify-content:space-between;gap:10px">
                <span><strong>Área:</strong> ${EcoMining.escapeHtml(ac.area_nome)}</span>
                <span><strong>Responsável:</strong> ${EcoMining.escapeHtml(ac.responsavel_nome)}</span>
                <span><strong>SLA:</strong> ${EcoMining.formatDateTime(ac.prazo_sla)}</span>
                <span>${EcoMining.badgeStatusAcao(ac.status)} ${ac.validado_gestor ? `<span class="badge badge-concluida">Homologado por ${EcoMining.escapeHtml(ac.validado_por)}</span>` : ''}</span>
            </div>
        `;

        renderChecklistModal(ac.id, checklist);
        renderEvidenciasModal(evidencias);
        aplicarTravaConclusao(ac.status, req);
        renderDisparosExternos(disparos);

        const boxGestor = document.getElementById('box-gestor-acao');
        if (user && ['gestor', 'admin'].includes(user.perfil)) {
            boxGestor.style.display = 'block';
            document.getElementById('inc-resp-select').innerHTML = responsaveisCache.map((u) => `
                <option value="${u.id}" ${u.id === ac.responsavel_id ? 'selected' : ''}>
                    ${EcoMining.escapeHtml(u.nome)}
                </option>
            `).join('');
            document.getElementById('inc-prioridade').value = ac.prioridade;
            const slaInput = document.getElementById('inc-prazo-sla');
            slaInput.value = ac.prazo_sla ? String(ac.prazo_sla).slice(0, 16).replace(' ', 'T') : '';
        } else {
            boxGestor.style.display = 'none';
        }

        renderTimelineItems(timeline);
        EcoMining.openModal('modal-incidente');
    }

    function aplicarTravaConclusao(statusAtual, req) {
        const badgeChk = document.getElementById('inc-chk-badge');
        const badgeEv = document.getElementById('inc-ev-badge');
        const optConcluir = document.getElementById('opt-concluir-acao');
        const avisoEl = document.getElementById('inc-trava-aviso');
        const selOp = document.getElementById('inc-operacao');

        badgeChk.textContent = `${req.concluidos_obrigatorios}/${req.total_obrigatorios}`;
        badgeChk.className = `badge ${req.checklist_completo ? 'badge-normal' : 'badge-atencao'}`;

        badgeEv.textContent = `${req.total_evidencias} foto(s)`;
        badgeEv.className = `badge ${req.total_evidencias >= 1 ? 'badge-normal' : 'badge-atencao'}`;

        optConcluir.disabled = !req.apto_conclusao;
        if (!req.apto_conclusao) {
            optConcluir.textContent = 'Concluir tratativa';
            avisoEl.textContent = '';
            selOp.value = statusAtual === 'Pendente' ? 'Em curso' : 'diario';
        } else {
            optConcluir.textContent = 'Concluir tratativa';
            avisoEl.textContent = '✓ Apto para conclusão.';
            avisoEl.style.color = 'var(--verde-claro)';
            selOp.value = statusAtual === 'Em curso' ? 'Concluida' : (statusAtual === 'Pendente' ? 'Em curso' : 'diario');
        }
    }

    function renderChecklistModal(acaoId, checklist) {
        const host = document.getElementById('inc-checklist-container');
        host.innerHTML = checklist.map((item) => `
            <label class="checklist-row ${item.concluido ? 'done' : ''}" style="cursor:pointer">
                <span style="display:flex;align-items:center;gap:8px">
                    <input type="checkbox" class="chk-inc-item" data-item-id="${item.id}" ${item.concluido ? 'checked' : ''} />
                    <span>${EcoMining.escapeHtml(item.descricao)}</span>
                </span>
                <span style="font-size:10.5px;color:var(--slate-500);white-space:nowrap">
                    ${item.concluido && item.concluido_por ? `✓ ${EcoMining.escapeHtml(item.concluido_por)}` : ''}
                </span>
            </label>
        `).join('');

        host.querySelectorAll('.chk-inc-item').forEach((chk) => {
            chk.addEventListener('change', async () => {
                chk.disabled = true;
                try {
                    const res = await EcoMining.apiFetch(`/api/acoes/${acaoId}/checklist`, {
                        method: 'POST',
                        body: { item_id: Number(chk.dataset.itemId), concluido: chk.checked },
                    });
                    renderChecklistModal(acaoId, res.checklist || []);
                    const ac = acoesCache.find((x) => x.id === acaoId);
                    aplicarTravaConclusao(ac ? ac.status : 'Em curso', res.requisitos_conclusao);
                    await carregarPainel();
                } catch (err) {
                    EcoMining.toast(err.message, 'erro');
                    chk.checked = !chk.checked;
                    chk.disabled = false;
                }
            });
        });
    }

    function renderEvidenciasModal(evidencias) {
        const grid = document.getElementById('inc-evidencias-grid');
        if (!evidencias.length) {
            grid.innerHTML = '';
            grid.style.display = 'none';
            return;
        }
        grid.style.display = '';
        grid.innerHTML = evidencias.map((ev) => `
            <a href="${EcoMining.escapeHtml(ev.caminho_url)}" target="_blank" rel="noopener" class="evidence-card">
                <img src="${EcoMining.escapeHtml(ev.caminho_url)}" alt="${EcoMining.escapeHtml(ev.nome_original)}" />
                <div style="padding:5px 7px;font-size:10.5px;color:var(--slate-700);white-space:nowrap;overflow:hidden;text-overflow:ellipsis">
                    ${EcoMining.escapeHtml(ev.observacao || ev.enviado_por)}
                </div>
            </a>
        `).join('');
    }

    function renderDisparosExternos(disparos) {
        const box = document.getElementById('box-disparos-externos');
        if (!disparos.length) {
            box.style.display = 'none';
            return;
        }
        box.style.display = 'block';
        EcoMining.paginarTabela({
            tbodyId: 'tbody-inc-disparos',
            itens: disparos,
            perPage: 10,
            renderLinha: (d) => {
                const statusLimpo = String(d.status_envio || 'Enviado').replace(/Simulado\s*\/?\s*/gi, '').trim() || 'Enviado';
                return `
                <tr>
                    <td><span class="badge badge-info">${EcoMining.escapeHtml(d.canal)}</span></td>
                    <td><strong>${EcoMining.escapeHtml(d.destinatario)}</strong></td>
                    <td><span class="badge badge-normal">${EcoMining.escapeHtml(statusLimpo)}</span></td>
                    <td>${EcoMining.formatDateTime(d.criado_em)}</td>
                </tr>
            `;
            },
        });
    }

    function renderTimelineItems(timeline) {
        const host = document.getElementById('inc-timeline-list');
        host.innerHTML = timeline.map((ev) => {
            let comentarioRaw = String(ev.comentario || '');
            let fotoPreviewHtml = '';

            const matchFoto = comentarioRaw.match(/\[FOTO:(\/uploads\/evidencias\/[a-zA-Z0-9_.-]+)\]/);
            if (matchFoto) {
                const urlFoto = matchFoto[1];
                comentarioRaw = comentarioRaw.replace(matchFoto[0], '').trim();
                fotoPreviewHtml = `
                    <div style="margin-top:8px">
                        <a href="${EcoMining.escapeHtml(urlFoto)}" target="_blank" rel="noopener" style="display:inline-block;border:1px solid var(--borda-tela);border-radius:8px;overflow:hidden">
                            <img src="${EcoMining.escapeHtml(urlFoto)}" alt="Evidência" style="max-height:130px;display:block" />
                        </a>
                    </div>
                `;
            }

            const isSistema = ev.autor_perfil === 'sistema' || ev.autor_nome === 'Motor IoT EcoMining';

            return `
                <div class="timeline-item">
                    <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:4px">
                        ${isSistema ? `
                            <span style="font-size:11px;font-weight:700;color:var(--verde-claro)">
                                ${EcoMining.escapeHtml(ev.tipo_evento)}
                                ${ev.status_novo ? ` • ${EcoMining.escapeHtml(ev.status_novo)}` : ''}
                            </span>
                        ` : `
                            <strong style="font-size:12px;color:var(--verde-escuro)">
                                ${EcoMining.escapeHtml(ev.autor_nome)}
                                <span class="badge badge-neutral" style="margin-left:4px">${EcoMining.escapeHtml(ev.autor_perfil)}</span>
                            </strong>
                        `}
                        <span style="font-size:11px;color:var(--slate-500)">${EcoMining.formatDateTime(ev.registrado_em)}</span>
                    </div>
                    ${isSistema ? '' : `
                        <div style="font-size:11px;font-weight:700;color:var(--verde-claro);margin-bottom:4px">
                            ${EcoMining.escapeHtml(ev.tipo_evento)}
                            ${ev.status_novo ? ` • ${EcoMining.escapeHtml(ev.status_novo)}` : ''}
                        </div>
                    `}
                    <p style="margin:0;font-size:12px;color:var(--slate-700);line-height:1.45;white-space:pre-line">${EcoMining.escapeHtml(comentarioRaw)}</p>
                    ${fotoPreviewHtml}
                </div>
            `;
        }).join('');
    }

    document.addEventListener('DOMContentLoaded', () => {
        const chkContador = document.getElementById('chk-mostrar-contador-alertas');
        if (chkContador) {
            chkContador.checked = EcoMining.isAlertBadgeVisible();
            chkContador.addEventListener('change', () => {
                EcoMining.setAlertBadgeVisible(chkContador.checked);
            });
        }
        document.getElementById('form-upload-evidencia').addEventListener('submit', async (e) => {
            e.preventDefault();
            const id = Number(document.getElementById('inc-acao-id').value);
            const fileInput = document.getElementById('inc-foto-input');
            if (!fileInput.files || !fileInput.files[0]) return;

            const btn = document.getElementById('btn-enviar-foto');
            btn.disabled = true;
            try {
                const fd = new FormData();
                fd.append('foto', fileInput.files[0]);
                fd.append('observacao', document.getElementById('inc-foto-obs').value.trim());

                const res = await EcoMining.apiUpload(`/api/acoes/${id}/evidencias`, fd);
                EcoMining.toast(res.mensagem);
                fileInput.value = '';
                document.getElementById('inc-foto-obs').value = '';
                await carregarPainel();
                await abrirModalIncidente(id);
            } catch (err) {
                EcoMining.toast(err.message, 'erro');
            } finally {
                btn.disabled = false;
            }
        });

        document.getElementById('form-status-acao').addEventListener('submit', async (e) => {
            e.preventDefault();
            const id = Number(document.getElementById('inc-acao-id').value);
            const op = document.getElementById('inc-operacao').value;
            const comentario = document.getElementById('inc-comentario').value.trim();

            try {
                if (op === 'diario') {
                    await EcoMining.apiFetch(`/api/acoes/${id}/diario`, { method: 'POST', body: { comentario } });
                } else {
                    await EcoMining.apiFetch(`/api/acoes/${id}/status`, { method: 'POST', body: { status: op, comentario } });
                }
                EcoMining.toast('Registrado na timeline!');
                await carregarPainel();
                await abrirModalIncidente(id);
            } catch (err) {
                EcoMining.toast(err.message, 'erro');
            }
        });

        document.getElementById('form-delegar-acao').addEventListener('submit', async (e) => {
            e.preventDefault();
            const id = Number(document.getElementById('inc-acao-id').value);
            try {
                await EcoMining.apiFetch(`/api/acoes/${id}/delegar`, {
                    method: 'POST',
                    body: {
                        responsavel_id: Number(document.getElementById('inc-resp-select').value),
                        prioridade: document.getElementById('inc-prioridade').value,
                        prazo_sla: document.getElementById('inc-prazo-sla').value,
                    },
                });
                EcoMining.toast('Delegação salva!');
                await carregarPainel();
                await abrirModalIncidente(id);
            } catch (err) {
                EcoMining.toast(err.message, 'erro');
            }
        });

        EcoMining.initShell({
            activePage: 'alertas-acoes',
            title: 'Alertas & Ações',
            onRefresh: carregarPainel,
        });
    });
})();
