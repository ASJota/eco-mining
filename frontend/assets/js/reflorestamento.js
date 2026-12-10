/**
 * EcoMining IoT — Reflorestamento Enxuto (Cards % Reflorestado + Abas Talhoes / Vistorias)
 */
(() => {
    async function carregarReflorestamento() {
        const dados = await EcoMining.apiFetch('/api/reflorestamento');
        const user = EcoMining.getUser();
        const isGestorPlus = user && ['gestor', 'admin'].includes(user.perfil);

        if (isGestorPlus) {
            document.getElementById('btn-nova-area').style.display = 'inline-flex';
        }

        renderCardsProgresso(dados.areas_recuperacao || []);
        renderTalhoes(dados.talhoes || [], isGestorPlus);
        renderVistorias(dados.vistorias || []);
        popularSelects(dados.areas_todas || [], dados.talhoes || []);
    }

    function renderCardsProgresso(areas) {
        const desativadas = areas.filter((a) => a.tipo === 'desativada');
        document.getElementById('grid-progresso-reflorestamento').innerHTML = desativadas.map((a) => `
            <div class="card">
                <div class="card-body" style="display:flex;flex-direction:column;gap:10px">
                    <div style="display:flex;justify-content:space-between;align-items:flex-start">
                        <div>
                            <strong style="font-size:14.5px;color:var(--verde-escuro)">${EcoMining.escapeHtml(a.nome)}</strong>
                            <p style="margin:2px 0 0;font-size:11.5px;color:var(--slate-500)">
                                ${a.qtd_talhoes} talhão(ões) • ${Number(a.total_mudas).toLocaleString('pt-BR')} mudas
                            </p>
                        </div>
                        <span style="font-size:21px;font-weight:700;color:var(--verde-claro)">
                            ${EcoMining.formatNumber(a.percentual_reflorestado, 1)}%
                        </span>
                    </div>
                    <div class="progress-track" style="height:9px">
                        <div class="progress-fill" style="width:${Math.min(100, a.percentual_reflorestado)}%"></div>
                    </div>
                    <div style="display:flex;justify-content:space-between;font-size:11.5px;color:var(--slate-600)">
                        <span>Plantado: <b>${EcoMining.formatNumber(a.area_plantada_ha)} ha</b></span>
                        <span>Total: <b>${EcoMining.formatNumber(a.area_total_ha)} ha</b></span>
                    </div>
                </div>
            </div>
        `).join('');
    }

    function renderTalhoes(talhoes, isGestorPlus) {
        const tbody = document.getElementById('tbody-talhoes');
        tbody.innerHTML = talhoes.map((t) => `
            <tr>
                <td><strong>${EcoMining.escapeHtml(t.nome_talhao)}</strong></td>
                <td>${EcoMining.escapeHtml(t.area_nome)}</td>
                <td><strong>${EcoMining.formatNumber(t.area_plantada_ha)} ha</strong></td>
                <td>${Number(t.qtd_mudas).toLocaleString('pt-BR')}</td>
                <td><span class="badge badge-normal">${EcoMining.formatNumber(t.taxa_sobrevivencia_pct, 1)}%</span></td>
                <td style="max-width:260px">${EcoMining.escapeHtml(t.especies_nativas)}</td>
                <td>${EcoMining.escapeHtml(t.data_plantio)}</td>
                <td>
                    ${isGestorPlus
                        ? `<button type="button" class="btn btn-danger btn-sm btn-del-talhao" data-id="${t.id}">✕</button>`
                        : '—'}
                </td>
            </tr>
        `).join('');

        tbody.querySelectorAll('.btn-del-talhao').forEach((btn) => {
            btn.addEventListener('click', async () => {
                if (!confirm('Remover este talhão?')) return;
                try {
                    await EcoMining.apiFetch(`/api/reflorestamento/talhoes/${btn.dataset.id}`, { method: 'DELETE' });
                    EcoMining.toast('Talhão removido.');
                    await carregarReflorestamento();
                } catch (err) {
                    EcoMining.toast(err.message, 'erro');
                }
            });
        });
    }

    function renderVistorias(vistorias) {
        const tbody = document.getElementById('tbody-vistorias');
        if (!vistorias.length) {
            tbody.innerHTML = '<tr><td colspan="6" style="text-align:center;color:var(--slate-500)">Nenhuma vistoria registrada.</td></tr>';
            return;
        }
        tbody.innerHTML = vistorias.map((v) => `
            <tr>
                <td>${EcoMining.formatDateTime(v.data_vistoria)}</td>
                <td><strong>${EcoMining.escapeHtml(v.nome_talhao)}</strong></td>
                <td>${EcoMining.escapeHtml(v.tecnico_nome)}</td>
                <td><span class="badge badge-normal">${EcoMining.formatNumber(v.taxa_sobrevivencia_pct, 1)}%</span></td>
                <td>${EcoMining.formatNumber(v.altura_media_cm, 1)} cm</td>
                <td>${EcoMining.escapeHtml(v.observacoes)}</td>
            </tr>
        `).join('');
    }

    function popularSelects(areas, talhoes) {
        const areasAlvo = areas.filter((a) => ['desativada', 'reserva'].includes(a.tipo));
        document.getElementById('tal-area').innerHTML = areasAlvo.map((a) => `
            <option value="${a.id}">${EcoMining.escapeHtml(a.nome)} (${EcoMining.formatNumber(a.area_total_ha)} ha)</option>
        `).join('');

        document.getElementById('vis-talhao').innerHTML = talhoes.map((t) => `
            <option value="${t.id}">${EcoMining.escapeHtml(t.nome_talhao)} — ${EcoMining.escapeHtml(t.area_nome)}</option>
        `).join('');
    }

    document.addEventListener('DOMContentLoaded', () => {
        document.getElementById('tal-data').value = new Date().toISOString().slice(0, 10);

        document.querySelectorAll('[data-ref-tab]').forEach((btn) => {
            btn.addEventListener('click', () => {
                const tab = btn.dataset.refTab;
                document.querySelectorAll('[data-ref-tab]').forEach((b) => b.classList.toggle('active', b === btn));
                document.getElementById('sec-ref-talhoes').style.display = tab === 'talhoes' ? 'block' : 'none';
                document.getElementById('sec-ref-vistorias').style.display = tab === 'vistorias' ? 'block' : 'none';
            });
        });

        document.getElementById('btn-novo-talhao').addEventListener('click', () => EcoMining.openModal('modal-talhao'));
        document.getElementById('btn-nova-vistoria').addEventListener('click', () => EcoMining.openModal('modal-vistoria'));
        document.getElementById('btn-nova-area').addEventListener('click', () => {
            document.getElementById('form-area-crud').reset();
            EcoMining.openModal('modal-area-crud');
        });

        document.getElementById('form-talhao').addEventListener('submit', async (e) => {
            e.preventDefault();
            try {
                const res = await EcoMining.apiFetch('/api/reflorestamento/talhoes', {
                    method: 'POST',
                    body: {
                        area_id: Number(document.getElementById('tal-area').value),
                        nome_talhao: document.getElementById('tal-nome').value.trim(),
                        area_plantada_ha: Number(document.getElementById('tal-ha').value),
                        especies_nativas: document.getElementById('tal-especies').value.trim(),
                        qtd_mudas: Number(document.getElementById('tal-mudas').value),
                        data_plantio: document.getElementById('tal-data').value,
                    },
                });
                EcoMining.toast(res.mensagem);
                EcoMining.closeModal('modal-talhao');
                e.target.reset();
                await carregarReflorestamento();
            } catch (err) {
                EcoMining.toast(err.message, 'erro');
            }
        });

        document.getElementById('form-vistoria').addEventListener('submit', async (e) => {
            e.preventDefault();
            try {
                const res = await EcoMining.apiFetch('/api/reflorestamento/vistorias', {
                    method: 'POST',
                    body: {
                        talhao_id: Number(document.getElementById('vis-talhao').value),
                        taxa_sobrevivencia_pct: Number(document.getElementById('vis-taxa').value),
                        altura_media_cm: Number(document.getElementById('vis-altura').value),
                        observacoes: document.getElementById('vis-obs').value.trim(),
                    },
                });
                EcoMining.toast(res.mensagem);
                EcoMining.closeModal('modal-vistoria');
                document.getElementById('vis-obs').value = '';
                await carregarReflorestamento();
            } catch (err) {
                EcoMining.toast(err.message, 'erro');
            }
        });

        document.getElementById('form-area-crud').addEventListener('submit', async (e) => {
            e.preventDefault();
            try {
                await EcoMining.apiFetch('/api/areas', {
                    method: 'POST',
                    body: {
                        nome: document.getElementById('area-nome').value.trim(),
                        tipo: document.getElementById('area-tipo').value,
                        area_total_ha: Number(document.getElementById('area-ha').value),
                        latitude: Number(document.getElementById('area-lat').value),
                        longitude: Number(document.getElementById('area-lon').value),
                    },
                });
                EcoMining.toast('Área cadastrada.');
                EcoMining.closeModal('modal-area-crud');
                await carregarReflorestamento();
            } catch (err) {
                EcoMining.toast(err.message, 'erro');
            }
        });

        EcoMining.initShell({
            activePage: 'reflorestamento',
            title: 'Reflorestamento',
            onRefresh: carregarReflorestamento,
        });
    });
})();
