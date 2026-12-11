(() => {
    let refMap = null;
    let osmLayer = null;
    let satLayer = null;
    let refLayerGroup = null;
    let modoSatelite = false;

    let expMap = null;
    let expOsmLayer = null;
    let expSatLayer = null;
    let expLayerGroup = null;
    let expEditGroup = null;
    let expSatelite = false;
    let expMode = null;
    let expPoints = [];
    let expPolygon = null;
    let expSelectedAreaId = null;

    let areasReflorestamento = [];
    let areasTodasCache = [];
    let talhoesCache = [];
    let selectedAreaId = null;

    function initRefMap() {
        if (refMap || typeof L === 'undefined') return;
        refMap = L.map('ref-map', { zoomControl: false }).setView([-6.065, -50.15], 12);
        L.control.zoom({ position: 'bottomright' }).addTo(refMap);
        osmLayer = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
            attribution: '© OpenStreetMap',
        }).addTo(refMap);
        satLayer = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
            attribution: 'Tiles © Esri',
        });
        refLayerGroup = L.layerGroup().addTo(refMap);
    }

    function initExpMap() {
        if (expMap || typeof L === 'undefined') return;
        expMap = L.map('exp-map', { zoomControl: false }).setView([-6.065, -50.15], 12);
        L.control.zoom({ position: 'bottomright' }).addTo(expMap);
        expOsmLayer = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
            attribution: '© OpenStreetMap',
        }).addTo(expMap);
        expSatLayer = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
            attribution: 'Tiles © Esri',
        });
        expLayerGroup = L.layerGroup().addTo(expMap);
        expEditGroup = L.layerGroup().addTo(expMap);

        expMap.on('click', (e) => {
            if (expMode === 'draw') {
                expPoints.push([Number(e.latlng.lat.toFixed(6)), Number(e.latlng.lng.toFixed(6))]);
                renderExpEditGeometry();
            }
        });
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

    function alternarSateliteExp() {
        if (!expMap) return;
        expSatelite = !expSatelite;
        const btn = document.getElementById('exp-btn-sat');
        if (expSatelite) {
            expMap.removeLayer(expOsmLayer);
            expSatLayer.addTo(expMap);
            btn.textContent = 'Mapa';
        } else {
            expMap.removeLayer(expSatLayer);
            expOsmLayer.addTo(expMap);
            btn.textContent = 'Satélite';
        }
    }

    function calcularAreaHectares(coords) {
        if (!coords || coords.length < 3) return 0;
        const R = 6371000;
        const toRad = (deg) => (deg * Math.PI) / 180;
        const refLat = toRad(coords.reduce((s, p) => s + p[0], 0) / coords.length);
        let areaM2 = 0;
        for (let i = 0; i < coords.length; i++) {
            const p1 = coords[i];
            const p2 = coords[(i + 1) % coords.length];
            const x1 = toRad(p1[1]) * R * Math.cos(refLat);
            const y1 = toRad(p1[0]) * R;
            const x2 = toRad(p2[1]) * R * Math.cos(refLat);
            const y2 = toRad(p2[0]) * R;
            areaM2 += x1 * y2 - x2 * y1;
        }
        return Math.max(0.1, Number((Math.abs(areaM2) / 2 / 10000).toFixed(2)));
    }

    function extrairCoordenadasArea(area) {
        if (area && area.geojson) {
            try {
                const gj = typeof area.geojson === 'string' ? JSON.parse(area.geojson) : area.geojson;
                const geom = gj.type === 'Feature' ? gj.geometry : gj;
                if (geom && geom.type === 'Polygon' && geom.coordinates && geom.coordinates[0]) {
                    const ring = geom.coordinates[0].map((c) => [Number(c[1]), Number(c[0])]);
                    if (ring.length > 3) ring.pop();
                    return ring;
                }
            } catch (_) {

            }
        }
        const lat = Number((area && area.latitude) || -6.0585);
        const lon = Number((area && area.longitude) || -49.898);
        const d = 0.0045;
        return [
            [lat + d, lon - d],
            [lat + d, lon + d],
            [lat - d, lon + d],
            [lat - d, lon - d],
        ];
    }

    function montarGeoJsonPoligono(coords) {
        const ring = coords.map((p) => [Number(p[1].toFixed(6)), Number(p[0].toFixed(6))]);
        ring.push(ring[0]);
        return {
            type: 'Polygon',
            coordinates: [ring],
        };
    }

    function selecionarArea(areaId, ajustarZoom = true) {
        selectedAreaId = areaId;
        renderInfoIntegrada();
        renderMapaAreas(ajustarZoom);
    }

    function renderPoligonosNoGrupo(group, listaAreas, areaSelecionadaId, onClickArea, mapInst, ajustarZoom) {
        if (!group) return;
        group.clearLayers();
        let selectedLayer = null;
        const allBounds = L.latLngBounds([]);

        listaAreas.forEach((a) => {
            const isSel = a.id === areaSelecionadaId;
            const cor = a.tipo === 'reserva' ? '#0f5e4b' : (a.tipo === 'operacional' ? '#143732' : '#14785F');
            const style = {
                color: isSel ? '#143732' : cor,
                weight: isSel ? 3 : 1.8,
                fillColor: cor,
                fillOpacity: isSel ? 0.34 : 0.18,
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
                    `<strong>${EcoMining.escapeHtml(a.nome)}</strong><br>${EcoMining.formatNumber(a.area_total_ha)} ha`,
                    { sticky: true }
                );
                layer.on('click', (ev) => {
                    if (expMode === 'draw') return;
                    if (ev && ev.originalEvent) L.DomEvent.stopPropagation(ev);
                    onClickArea(a);
                });
                layer.addTo(group);
                if (typeof layer.getBounds === 'function' && layer.getBounds().isValid()) {
                    allBounds.extend(layer.getBounds());
                }
                if (isSel) selectedLayer = layer;
            }
        });

        if (ajustarZoom && mapInst) {
            if (selectedLayer && typeof selectedLayer.getBounds === 'function' && selectedLayer.getBounds().isValid()) {
                mapInst.fitBounds(selectedLayer.getBounds(), { padding: [28, 28], maxZoom: 15 });
            } else if (allBounds.isValid()) {
                mapInst.fitBounds(allBounds, { padding: [28, 28], maxZoom: 14 });
            }
        }
    }

    function renderMapaAreas(ajustarZoom = false) {
        renderPoligonosNoGrupo(refLayerGroup, areasReflorestamento, selectedAreaId, (a) => selecionarArea(a.id, true), refMap, ajustarZoom);
    }

    function renderExpMapa(ajustarZoom = false) {
        const editaveis = areasTodasCache.filter((a) => ['desativada', 'reserva', 'operacional'].includes(a.tipo));
        renderPoligonosNoGrupo(expLayerGroup, editaveis, expSelectedAreaId, (a) => iniciarEdicaoAreaExp(a), expMap, ajustarZoom);
    }

    function renderExpEditGeometry() {
        if (!expEditGroup) return;
        expEditGroup.clearLayers();
        if (!expPoints.length) return;

        expPolygon = L.polygon(expPoints, {
            color: '#143732',
            weight: 2.5,
            dashArray: '6 4',
            fillColor: '#14785F',
            fillOpacity: 0.28,
        }).addTo(expEditGroup);

        const icon = L.divIcon({ className: 'ref-vertex-handle', iconSize: [12, 12], iconAnchor: [6, 6] });
        expPoints.forEach((pt, idx) => {
            const marker = L.marker(pt, { draggable: true, icon }).addTo(expEditGroup);
            marker.on('drag', (ev) => {
                const ll = ev.target.getLatLng();
                expPoints[idx] = [Number(ll.lat.toFixed(6)), Number(ll.lng.toFixed(6))];
                if (expPolygon) expPolygon.setLatLngs(expPoints);
                atualizarStatusExp();
            });
        });
        atualizarStatusExp();
    }

    function atualizarStatusExp() {
        const statusEl = document.getElementById('exp-map-status');
        const ha = calcularAreaHectares(expPoints);
        if (expMode === 'draw') {
            statusEl.textContent = expPoints.length < 3
                ? `Nova área: clique no mapa para marcar os vértices (${expPoints.length}/3 mín.).`
                : `Nova área desenhada (${EcoMining.formatNumber(ha)} ha) — ajuste os pontos ou clique em "Confirmar no Mapa".`;
        } else if (expMode === 'edit') {
            const atual = areasTodasCache.find((a) => a.id === expSelectedAreaId);
            statusEl.textContent = `Editando "${atual ? atual.nome : 'Área'}" • Área estimada: ${EcoMining.formatNumber(ha)} ha. Arraste os pontos e clique em "Confirmar no Mapa".`;
        } else {
            statusEl.textContent = 'Clique em uma área delimitada no mapa para editar ou excluir, ou clique em "+ Nova Área".';
        }
    }

    function iniciarNovaAreaExp() {
        expMode = 'draw';
        expSelectedAreaId = null;
        expPoints = [];
        if (expEditGroup) expEditGroup.clearLayers();
        document.getElementById('exp-btn-save').style.display = 'inline-flex';
        document.getElementById('exp-btn-cancel').style.display = 'inline-flex';
        document.getElementById('exp-btn-del').style.display = 'none';
        atualizarStatusExp();
    }

    function iniciarEdicaoAreaExp(area) {
        expMode = 'edit';
        expSelectedAreaId = area.id;
        expPoints = extrairCoordenadasArea(area);
        document.getElementById('exp-btn-save').style.display = 'inline-flex';
        document.getElementById('exp-btn-cancel').style.display = 'inline-flex';
        document.getElementById('exp-btn-del').style.display = 'inline-flex';
        renderExpMapa(true);
        renderExpEditGeometry();
    }

    function cancelarModoExp() {
        expMode = null;
        expSelectedAreaId = null;
        expPoints = [];
        expPolygon = null;
        if (expEditGroup) expEditGroup.clearLayers();
        document.getElementById('exp-btn-save').style.display = 'none';
        document.getElementById('exp-btn-cancel').style.display = 'none';
        document.getElementById('exp-btn-del').style.display = 'none';
        renderExpMapa(false);
        atualizarStatusExp();
    }

    function confirmarAreaNoModal() {
        if (expPoints.length < 3) {
            EcoMining.toast('Marque ao menos 3 pontos no mapa.', 'erro');
            return;
        }
        const ha = calcularAreaHectares(expPoints);
        const geojson = montarGeoJsonPoligono(expPoints);
        const latCentro = Number((expPoints.reduce((s, p) => s + p[0], 0) / expPoints.length).toFixed(6));
        const lonCentro = Number((expPoints.reduce((s, p) => s + p[1], 0) / expPoints.length).toFixed(6));

        document.getElementById('form-area-crud').reset();
        document.getElementById('area-geojson').value = JSON.stringify(geojson);
        document.getElementById('area-lat').value = String(latCentro);
        document.getElementById('area-lon').value = String(lonCentro);
        document.getElementById('area-ha').value = String(ha);

        if (expMode === 'edit' && expSelectedAreaId) {
            const atual = areasTodasCache.find((a) => a.id === expSelectedAreaId);
            document.getElementById('modal-area-title').textContent = 'Confirmar Edição da Área';
            document.getElementById('area-edit-id').value = String(expSelectedAreaId);
            if (atual) {
                document.getElementById('area-nome').value = atual.nome;
                document.getElementById('area-tipo').value = atual.tipo;
            }
        } else {
            document.getElementById('modal-area-title').textContent = 'Confirmar Nova Área';
            document.getElementById('area-edit-id').value = '';
        }

        EcoMining.openModal('modal-area-crud');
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
        const setoresArea = talhoesCache.filter((t) => Number(t.area_id) === Number(atual.id));
        const mediaSobrev = setoresArea.length
            ? setoresArea.reduce((acc, t) => acc + Number(t.taxa_sobrevivencia_pct || 0), 0) / setoresArea.length
            : null;
        const precisaReplantio = mediaSobrev !== null && mediaSobrev < 75;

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
                <div class="ref-kpi-tile">
                    <span>Sobrevivência</span>
                    <strong style="color:${precisaReplantio ? '#c53030' : 'var(--verde-claro)'}">
                        ${mediaSobrev !== null ? `${EcoMining.formatNumber(mediaSobrev, 1)}%` : '—'}
                    </strong>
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

    function renderVistorias(vistorias) {
        EcoMining.paginarTabela({
            tbodyId: 'tbody-vistorias',
            itens: vistorias,
            perPage: 10,
            emptyHtml: '<tr><td colspan="4" style="text-align:center;color:var(--slate-500)">Nenhuma vistoria registrada.</td></tr>',
            renderLinha: (v) => `
                <tr>
                    <td>${EcoMining.formatDateTime(v.data_vistoria)}</td>
                    <td><strong>${EcoMining.escapeHtml(v.nome_talhao)}</strong></td>
                    <td><span class="badge badge-normal">${EcoMining.formatNumber(v.taxa_sobrevivencia_pct, 1)}%</span></td>
                    <td>${EcoMining.escapeHtml(v.observacoes)}</td>
                </tr>
            `,
        });
    }

    function popularSelects(areas) {
        const sel = document.getElementById('vis-area');
        if (!sel) return;
        const atual = sel.value;
        sel.innerHTML = areas.map((a) => `
            <option value="${a.id}">${EcoMining.escapeHtml(a.nome)} (${EcoMining.formatNumber(a.area_total_ha)} ha)</option>
        `).join('') || '<option value="">Nenhuma área disponível</option>';
        if (atual && areas.some((a) => String(a.id) === String(atual))) {
            sel.value = atual;
        } else if (selectedAreaId && areas.some((a) => String(a.id) === String(selectedAreaId))) {
            sel.value = String(selectedAreaId);
        }
        sincronizarAreaPlantadaVistoria();
    }

    function sincronizarAreaPlantadaVistoria() {
        const sel = document.getElementById('vis-area');
        const haInput = document.getElementById('vis-ha-plantada');
        if (!sel || !haInput) return;
        const area = areasReflorestamento.find((a) => String(a.id) === String(sel.value));
        if (area) {
            haInput.value = Number(area.area_plantada_ha || 0).toFixed(2);
            haInput.max = String(Number(area.area_total_ha || 9999));
        }
    }

    async function carregarReflorestamento() {
        const dados = await EcoMining.apiFetch('/api/reflorestamento');
        const user = EcoMining.getUser();
        const isGestorPlus = user && ['gestor', 'admin'].includes(user.perfil);

        if (isGestorPlus) {
            document.getElementById('btn-gerenciar-mapa').style.display = 'inline-flex';
            document.getElementById('btn-adicionar-area').style.display = 'inline-flex';
        }

        const rec = dados.areas_recuperacao || [];
        const desativadas = rec.filter((a) => a.tipo === 'desativada');
        const reservas = rec.filter((a) => a.tipo === 'reserva');
        areasReflorestamento = desativadas.concat(reservas);
        areasTodasCache = dados.areas_todas || [];
        talhoesCache = dados.talhoes || [];

        if (!areasReflorestamento.some((a) => a.id === selectedAreaId)) {
            selectedAreaId = areasReflorestamento.length ? areasReflorestamento[0].id : null;
        }

        initRefMap();
        renderInfoIntegrada();
        renderMapaAreas(true);
        if (expMap) renderExpMapa(false);
        renderVistorias(dados.vistorias || []);
        popularSelects(areasReflorestamento);
    }

    document.addEventListener('DOMContentLoaded', () => {
        document.getElementById('ref-btn-sat').addEventListener('click', alternarSatelite);
        document.getElementById('ref-area-select').addEventListener('change', (e) => {
            const id = Number(e.target.value);
            if (id > 0) selecionarArea(id, true);
        });

        const abrirEditorMapa = (modoInicial = null) => {
            EcoMining.openModal('modal-mapa-editor');
            initExpMap();
            cancelarModoExp();
            if (modoInicial === 'draw') iniciarNovaAreaExp();
            setTimeout(() => {
                if (expMap) {
                    expMap.invalidateSize();
                    renderExpMapa(true);
                }
            }, 180);
        };

        document.getElementById('btn-gerenciar-mapa').addEventListener('click', () => abrirEditorMapa(null));
        document.getElementById('btn-adicionar-area').addEventListener('click', () => abrirEditorMapa('draw'));
        document.getElementById('btn-nova-vistoria').addEventListener('click', () => {
            if (selectedAreaId) document.getElementById('vis-area').value = String(selectedAreaId);
            sincronizarAreaPlantadaVistoria();
            EcoMining.openModal('modal-vistoria');
        });
        document.getElementById('vis-area').addEventListener('change', sincronizarAreaPlantadaVistoria);

        document.getElementById('exp-btn-new').addEventListener('click', iniciarNovaAreaExp);
        document.getElementById('exp-btn-save').addEventListener('click', confirmarAreaNoModal);
        document.getElementById('exp-btn-cancel').addEventListener('click', cancelarModoExp);
        document.getElementById('exp-btn-sat').addEventListener('click', alternarSateliteExp);

        document.getElementById('exp-btn-del').addEventListener('click', async () => {
            if (!expSelectedAreaId) return;
            const atual = areasTodasCache.find((a) => a.id === expSelectedAreaId);
            const ok = await EcoMining.confirmar({
                titulo: 'Excluir área',
                mensagem: `Deseja excluir a área "${atual ? atual.nome : ''}" do mapa?`,
                textoConfirmar: 'Excluir',
            });
            if (!ok) return;
            try {
                await EcoMining.apiFetch(`/api/areas/${expSelectedAreaId}`, { method: 'DELETE' });
                EcoMining.toast('Área excluída.');
                cancelarModoExp();
                await carregarReflorestamento();
            } catch (err) {
                EcoMining.toast(err.message, 'erro');
            }
        });

        document.getElementById('exp-btn-clear').addEventListener('click', async () => {
            const editaveis = areasTodasCache.filter((a) => ['desativada', 'reserva', 'operacional'].includes(a.tipo));
            if (!editaveis.length) {
                EcoMining.toast('Nenhuma área para limpar.');
                return;
            }
            const ok = await EcoMining.confirmar({
                titulo: 'Limpar todas as áreas',
                mensagem: `Deseja remover todas as ${editaveis.length} área(s) exibidas no mapa?`,
                textoConfirmar: 'Limpar Todas',
            });
            if (!ok) return;
            try {
                for (const a of editaveis) {
                    await EcoMining.apiFetch(`/api/areas/${a.id}`, { method: 'DELETE' });
                }
                EcoMining.toast('Áreas removidas do mapa.');
                cancelarModoExp();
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
                        area_id: Number(document.getElementById('vis-area').value),
                        taxa_sobrevivencia_pct: Number(document.getElementById('vis-taxa').value),
                        area_plantada_ha: Number(document.getElementById('vis-ha-plantada').value),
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
            const editId = document.getElementById('area-edit-id').value;
            let geojson = null;
            try {
                geojson = JSON.parse(document.getElementById('area-geojson').value || 'null');
            } catch (_) {
                geojson = null;
            }
            const payload = {
                nome: document.getElementById('area-nome').value.trim(),
                tipo: document.getElementById('area-tipo').value,
                area_total_ha: Number(document.getElementById('area-ha').value),
                latitude: Number(document.getElementById('area-lat').value),
                longitude: Number(document.getElementById('area-lon').value),
                geojson,
            };

            try {
                if (editId) {
                    await EcoMining.apiFetch(`/api/areas/${editId}`, { method: 'PUT', body: payload });
                    EcoMining.toast('Área atualizada com sucesso!');
                } else {
                    await EcoMining.apiFetch('/api/areas', { method: 'POST', body: payload });
                    EcoMining.toast('Nova área cadastrada!');
                }
                EcoMining.closeModal('modal-area-crud');
                cancelarModoExp();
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
