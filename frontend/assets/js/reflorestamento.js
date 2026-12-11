/**
 * EcoMining IoT — Reflorestamento Enxuto (Cards % Reflorestado + Abas Talhoes / Vistorias)
 */
(() => {
    let refMap = null;
    let osmLayer = null;
    let satLayer = null;
    let refLayerGroup = null;
    let modoSatelite = false;
    let areasReflorestamento = [];
    let selectedAreaId = null;

    function initRefMap() {
        if (refMap || typeof L === 'undefined') return;
        refMap = L.map('ref-map', { zoomControl: false }).setView([-6.0585, -49.898], 13);
        L.control.zoom({ position: 'bottomright' }).addTo(refMap);
        osmLayer = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
            attribution: '© OpenStreetMap',
        }).addTo(refMap);
        satLayer = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
            attribution: 'Tiles © Esri',
        });
        refLayerGroup = L.layerGroup().addTo(refMap);
    }

    function alternarSatelite() {
        if (!refMap) return;
        modoSatelite = !modoSatelite;
        const btn = document.getElementById('ref-btn-sat');
        const lbl = document.getElementById('ref-sat-label');
        if (modoSatelite) {
            refMap.removeLayer(osmLayer);
            satLayer.addTo(refMap);
            btn.classList.add('active');
            lbl.textContent = 'Mapa';
        } else {
            refMap.removeLayer(satLayer);
            osmLayer.addTo(refMap);
            btn.classList.remove('active');
            lbl.textContent = 'Satélite';
        }
    }

    function selecionarArea(areaId, ajustarZoom = true) {
        selectedAreaId = areaId;
        renderInfoIntegrada();
        renderMapaAreas(ajustarZoom);
    }

    function renderMapaAreas(ajustarZoom = false) {
        if (!refMap || !refLayerGroup) return;
        refLayerGroup.clearLayers();
        let selectedLayer = null;

        areasReflorestamento.forEach((a) => {
            const isSel = a.id === selectedAreaId;
            const cor = a.tipo === 'reserva' ? '#0f5e4b' : '#14785F';
            const style = {
                color: isSel ? '#143732' : cor,
                weight: isSel ? 3 : 1.8,
                fillColor: cor,
                fillOpacity: isSel ? 0.34 : 0.14,
            };

            let layer = null;
            if (a.geojson) {
                try {
                    const gj = typeof a.geojson === 'string' ? JSON.parse(a.geojson) : a.geojson;
                    layer = L.geoJSON(gj, { style: () => style });
                } catch (_) {
                    layer = null;
                }
            }
            if (!layer && a.latitude && a.longitude) {
                layer = L.circle([Number(a.latitude), Number(a.longitude)], {
                    radius: Math.max(250, Math.sqrt(Number(a.area_total_ha || 50)) * 65),
                    ...style,
                });
            }

            if (layer) {
                layer.bindTooltip(
                    `<strong>${EcoMining.escapeHtml(a.nome)}</strong><br>${EcoMining.formatNumber(a.percentual_reflorestado, 1)}% reflorestado`,
                    { sticky: true }
                );
                layer.on('click', () => selecionarArea(a.id, true));
                layer.addTo(refLayerGroup);
                if (isSel) selectedLayer = layer;
            }
        });

        if (ajustarZoom && selectedLayer && typeof selectedLayer.getBounds === 'function') {
            const bounds = selectedLayer.getBounds();
            if (bounds.isValid()) {
                refMap.fitBounds(bounds, { padding: [28, 28], maxZoom: 15 });
            }
        }
    }

    function renderInfoIntegrada() {
        const selectEl = document.getElementById('ref-area-select');
        const detailHost = document.getElementById('ref-area-detalhe');
        const resumoHost = document.getElementById('ref-resumo-geral');

        if (!areasReflorestamento.length) {
            selectEl.innerHTML = '<option value="">Nenhuma área cadastrada</option>';
            detailHost.innerHTML = '<p style="margin:0;font-size:13px;color:var(--slate-500)">Nenhuma área de recuperação cadastrada.</p>';
            resumoHost.innerHTML = '';
            return;
        }

        const atual = areasReflorestamento.find((a) => a.id === selectedAreaId) || areasReflorestamento[0];
        selectedAreaId = atual.id;

        selectEl.innerHTML = areasReflorestamento.map((a) => `
            <option value="${a.id}" ${a.id === atual.id ? 'selected' : ''}>
                ${EcoMining.escapeHtml(a.nome)}
            </option>
        `).join('');

        const pct = Number(atual.percentual_reflorestado || 0);
        detailHost.innerHTML = `
            <div class="ref-progress-hero">
                <div style="display:flex;justify-content:space-between;align-items:baseline">
                    <span style="font-size:12px;font-weight:600;color:#47635c">Cobertura Reflorestada</span>
                    <strong style="font-size:22px;font-weight:800;color:var(--verde-claro)">${EcoMining.formatNumber(pct, 1)}%</strong>
                </div>
                <div class="progress-track" style="height:9px">
                    <div class="progress-fill" style="width:${Math.min(100, pct)}%"></div>
                </div>
            </div>

            <div class="ref-kpi-grid">
                <div class="ref-kpi-tile">
                    <span>Área Plantada</span>
                    <strong>${EcoMining.formatNumber(atual.area_plantada_ha)} ha</strong>
                </div>
                <div class="ref-kpi-tile">
                    <span>Área Total</span>
                    <strong>${EcoMining.formatNumber(atual.area_total_ha)} ha</strong>
                </div>
            </div>
        `;

        const desativadas = areasReflorestamento.filter((a) => a.tipo === 'desativada');
        const somaPlantado = desativadas.reduce((acc, a) => acc + Number(a.area_plantada_ha || 0), 0);
        const somaTotal = desativadas.reduce((acc, a) => acc + Number(a.area_total_ha || 0), 0);
        const pctGeral = somaTotal > 0 ? Math.min(100, (somaPlantado / somaTotal) * 100) : 0;

        resumoHost.innerHTML = `
            <div class="ref-summary-card-head">
                <span>Recuperação geral (áreas desativadas)</span>
                <strong>${EcoMining.formatNumber(pctGeral, 1)}%</strong>
            </div>
            <div class="progress-track" style="height:7px;background:#cde4dc">
                <div class="progress-fill" style="width:${pctGeral}%"></div>
            </div>
            <span style="font-size:11.5px;color:#36524c;font-weight:500">
                ${EcoMining.formatNumber(somaPlantado)} ha plantados de ${EcoMining.formatNumber(somaTotal)} ha totais
            </span>
        `;
    }

    async function carregarReflorestamento() {
        const dados = await EcoMining.apiFetch('/api/reflorestamento');
        const user = EcoMining.getUser();
        const isGestorPlus = user && ['gestor', 'admin'].includes(user.perfil);

        if (isGestorPlus) {
            document.getElementById('btn-nova-area').style.display = 'inline-flex';
        }

        const rec = dados.areas_recuperacao || [];
        const desativadas = rec.filter((a) => a.tipo === 'desativada');
        const reservas = rec.filter((a) => a.tipo === 'reserva');
        areasReflorestamento = desativadas.concat(reservas);
        if (!selectedAreaId && areasReflorestamento.length) {
            selectedAreaId = areasReflorestamento[0].id;
        }

        initRefMap();
        renderInfoIntegrada();
        renderMapaAreas(true);
        renderTalhoes(dados.talhoes || [], isGestorPlus);
        renderVistorias(dados.vistorias || []);
        popularSelects(dados.areas_todas || [], dados.talhoes || []);
    }

    function renderTalhoes(talhoes, isGestorPlus) {
        const tbody = document.getElementById('tbody-talhoes');
        tbody.innerHTML = talhoes.map((t) => `
            <tr>
                <td><strong>${EcoMining.escapeHtml(t.nome_talhao)}</strong></td>
                <td>${EcoMining.escapeHtml(t.area_nome)}</td>
                <td><strong>${EcoMining.formatNumber(t.area_plantada_ha)} ha</strong></td>
                <td><span class="badge badge-normal">${EcoMining.formatNumber(t.taxa_sobrevivencia_pct, 1)}%</span></td>
                <td>
                    ${isGestorPlus
                        ? `<button type="button" class="btn btn-icon btn-icon-white btn-del-talhao" data-id="${t.id}" title="Remover talhão" aria-label="Remover talhão">
                            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/><line x1="10" y1="11" x2="10" y2="17"/><line x1="14" y1="11" x2="14" y2="17"/></svg>
                           </button>`
                        : '—'}
                </td>
            </tr>
        `).join('');

        tbody.querySelectorAll('.btn-del-talhao').forEach((btn) => {
            btn.addEventListener('click', async () => {
                const ok = await EcoMining.confirmar({
                    titulo: 'Remover talhão',
                    mensagem: 'Deseja remover este talhão de reflorestamento?',
                    textoConfirmar: 'Remover',
                });
                if (!ok) return;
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
            tbody.innerHTML = '<tr><td colspan="4" style="text-align:center;color:var(--slate-500)">Nenhuma vistoria registrada.</td></tr>';
            return;
        }
        tbody.innerHTML = vistorias.map((v) => `
            <tr>
                <td>${EcoMining.formatDateTime(v.data_vistoria)}</td>
                <td><strong>${EcoMining.escapeHtml(v.nome_talhao)}</strong></td>
                <td><span class="badge badge-normal">${EcoMining.formatNumber(v.taxa_sobrevivencia_pct, 1)}%</span></td>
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
        document.getElementById('ref-btn-sat').addEventListener('click', alternarSatelite);
        document.getElementById('ref-area-select').addEventListener('change', (e) => {
            const id = Number(e.target.value);
            if (id > 0) selecionarArea(id, true);
        });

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
