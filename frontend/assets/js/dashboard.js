/**
 * EcoMining IoT — Dashboard Principal (Map-First + Controles Flutuantes + Replay 24h + Versao KPI)
 */
(() => {
    let map = null;
    let osmLayer = null;
    let satLayer = null;
    let modoSatelite = false;
    let layerGroup = null;
    let payloadAtual = null;
    let selectedAreaId = '';
    let modoKpi = false;
    let chartKpi = null;

    // Estado do Replay 24h
    let replayAtivo = false;
    let replayFrames = [];
    let replayTimerId = null;
    let replayVelocidade = 1;

    function initMap() {
        map = L.map('teste-map', { zoomControl: false }).setView([-6.0585, -49.898], 13);
        L.control.zoom({ position: 'bottomright' }).addTo(map);
        osmLayer = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
            attribution: '© OpenStreetMap',
        }).addTo(map);
        satLayer = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
            attribution: 'Tiles © Esri',
        });
        layerGroup = L.layerGroup().addTo(map);
    }

    async function carregarDados() {
        payloadAtual = await EcoMining.apiFetch('/api/dashboard');
        popularSelectAreas(payloadAtual.areas || []);
        if (!replayAtivo) {
            renderMapa();
        }
        if (modoKpi) {
            renderKpiView();
        }
    }

    function popularSelectAreas(areas) {
        const sel = document.getElementById('teste-sel-area');
        const valorAtual = sel.value;
        sel.innerHTML = '<option value="">Todas as áreas</option>' + areas.map((a) => `
            <option value="${a.id}">${EcoMining.escapeHtml(a.nome)}</option>
        `).join('');
        sel.value = valorAtual;
    }

    function filtrarPorArea(lista, campoAreaId = 'area_id') {
        if (!selectedAreaId) return lista;
        return lista.filter((item) => String(item[campoAreaId]) === String(selectedAreaId));
    }

    function renderMapa(sensoresCustom = null) {
        if (!map || !payloadAtual) return;
        layerGroup.clearLayers();

        const areas = selectedAreaId
            ? (payloadAtual.areas || []).filter((a) => String(a.id) === String(selectedAreaId))
            : (payloadAtual.areas || []);

        const talhoes = filtrarPorArea(payloadAtual.talhoes || []);
        const sensoresBase = sensoresCustom || (payloadAtual.sensores || []);
        const sensores = filtrarPorArea(sensoresBase);

        const bordaUrbana = (payloadAtual.areas || []).find((a) => a.tipo === 'borda_urbana');

        const estiloArea = (tipo) => {
            switch (tipo) {
                case 'reserva':
                    return { color: '#14785F', weight: 2.6, fillColor: '#14785F', fillOpacity: 0.24 };
                case 'desativada':
                    return { color: '#d97706', weight: 2.4, dashArray: '7 5', fillColor: '#f59e0b', fillOpacity: 0.22 };
                case 'operacional':
                    return { color: '#143732', weight: 2.8, fillColor: '#143732', fillOpacity: 0.26 };
                case 'borda_urbana':
                    return { color: '#2563eb', weight: 2.2, dashArray: '5 5', fillColor: '#3b82f6', fillOpacity: 0.14 };
                default:
                    return { color: '#0f766e', weight: 2.2, fillColor: '#14b8a6', fillOpacity: 0.22 };
            }
        };

        areas.forEach((a) => {
            if (!a.geojson) return;
            const baseStyle = estiloArea(a.tipo);
            const refInfo = a.tipo === 'desativada'
                ? `<br>Reflorestado: <b>${EcoMining.formatNumber(a.percentual_reflorestado, 1)}%</b>`
                : '';

            const geoLayer = L.geoJSON(a.geojson, {
                style: baseStyle,
                onEachFeature: (_f, lyr) => {
                    lyr.on('mouseover', () => lyr.setStyle({ weight: baseStyle.weight + 1.4, fillOpacity: Math.min(0.45, baseStyle.fillOpacity + 0.14) }));
                    lyr.on('mouseout', () => lyr.setStyle(baseStyle));
                },
            })
                .bindTooltip(EcoMining.escapeHtml(a.nome), { sticky: true, direction: 'top' })
                .bindPopup(`
                    <div style="min-width:190px;font-family:Inter,sans-serif">
                        <strong style="color:#143732;font-size:13px">${EcoMining.escapeHtml(a.nome)}</strong>
                        <div style="font-size:11px;color:#4d6a65;margin:3px 0 6px">${EcoMining.escapeHtml(EcoMining.labelTipoArea(a.tipo))} • ${EcoMining.formatNumber(a.area_total_ha)} ha</div>
                        <div style="font-size:12px">IQA Atual: <b style="color:${EcoMining.corIqa(a.iqa_atual)}">${EcoMining.formatNumber(a.iqa_atual, 1)} (${EcoMining.escapeHtml(a.iqa_categoria)})</b>${refInfo}</div>
                    </div>
                `)
                .addTo(layerGroup);

            if (selectedAreaId && String(a.id) === String(selectedAreaId)) {
                map.fitBounds(geoLayer.getBounds(), { padding: [45, 45], maxZoom: 15 });
            }
        });

        talhoes.forEach((t) => {
            if (!t.geojson) return;
            const talhaoStyle = { color: '#059669', weight: 1.8, dashArray: '4 3', fillColor: '#10b981', fillOpacity: 0.34 };
            L.geoJSON(t.geojson, {
                style: talhaoStyle,
                onEachFeature: (_f, lyr) => {
                    lyr.on('mouseover', () => lyr.setStyle({ fillOpacity: 0.52, weight: 2.6 }));
                    lyr.on('mouseout', () => lyr.setStyle(talhaoStyle));
                },
            })
                .bindTooltip(`Talhão: ${EcoMining.escapeHtml(t.nome_talhao)}`, { sticky: true })
                .bindPopup(`
                    <strong style="color:#143732">${EcoMining.escapeHtml(t.nome_talhao)}</strong><br>
                    Área plantada: <b>${EcoMining.formatNumber(t.area_plantada_ha)} ha</b> (${Number(t.qtd_mudas).toLocaleString('pt-BR')} mudas)<br>
                    Espécies: ${EcoMining.escapeHtml(t.especies_nativas)}
                `)
                .addTo(layerGroup);
        });

        sensores.forEach((s) => {
            const cls = s.classificacao || s.ultima_classificacao || 'Normal';
            const valor = s.valor !== undefined ? s.valor : s.ultimo_valor;
            const distUrbana = s.distancia_borda_m !== undefined ? s.distancia_borda_m : s.distancia_borda_urbana_m;
            const pinState = s.status_operacional !== 'Online' && !replayAtivo
                ? 'offline'
                : cls.toLowerCase();

            const icon = L.divIcon({
                className: '',
                html: `<div class="iot-pin-wrapper iot-pin-${pinState}"><span class="iot-pin-ring"></span><span class="iot-pin-core"></span></div>`,
                iconSize: [22, 22],
                iconAnchor: [11, 11],
            });

            L.marker([s.latitude, s.longitude], { icon })
                .bindPopup(`
                    <strong>${EcoMining.escapeHtml(s.codigo)}</strong> — ${EcoMining.escapeHtml(s.nome)}<br>
                    Leitura: <b>${valor !== null && valor !== undefined ? `${EcoMining.formatNumber(valor)} ${EcoMining.escapeHtml(s.unidade || '')}` : '—'}</b> (${EcoMining.escapeHtml(cls)})
                    ${distUrbana ? `<br>Borda urbana: <b>${EcoMining.formatNumber(distUrbana, 0)} m</b>` : ''}
                `)
                .addTo(layerGroup);

            if (s.tipo_sensor === 'temperatura_foco' && ['Atencao', 'Alerta'].includes(cls) && bordaUrbana) {
                L.polyline(
                    [[s.latitude, s.longitude], [bordaUrbana.latitude, bordaUrbana.longitude]],
                    { color: cls === 'Alerta' ? '#c53030' : '#b7791f', weight: 2, dashArray: '6 6' }
                ).addTo(layerGroup);
            }
        });
    }

    function renderKpiView() {
        if (!payloadAtual) return;
        const areas = selectedAreaId
            ? (payloadAtual.areas || []).filter((a) => String(a.id) === String(selectedAreaId))
            : (payloadAtual.areas || []);
        const sensores = filtrarPorArea(payloadAtual.sensores || []);
        const alertas = filtrarPorArea(payloadAtual.alertas_ativos || []);

        const iqaMedia = areas.length
            ? areas.reduce((acc, a) => acc + Number(a.iqa_atual || 0), 0) / areas.length
            : 0;
        const online = sensores.filter((s) => s.status_operacional === 'Online').length;

        const desativadas = areas.filter((a) => a.tipo === 'desativada');
        const totalHa = desativadas.reduce((acc, a) => acc + Number(a.area_total_ha || 0), 0);
        const plantadoHa = desativadas.reduce((acc, a) => acc + Number(a.area_plantada_ha || 0), 0);
        const pctRef = totalHa > 0 ? Math.min(100, (plantadoHa / totalHa) * 100) : 0;

        document.getElementById('tkpi-iqa').textContent = EcoMining.formatNumber(iqaMedia, 1);
        document.getElementById('tkpi-iqa').style.color = EcoMining.corIqa(iqaMedia);
        document.getElementById('tkpi-iqa-cat').textContent = `${areas.length} área(s) selecionada(s)`;

        document.getElementById('tkpi-sensores').textContent = `${online}/${sensores.length}`;
        document.getElementById('tkpi-sensores-meta').textContent = 'Dispositivos ativos';

        document.getElementById('tkpi-alertas').textContent = String(alertas.length);
        document.getElementById('tkpi-acoes-meta').textContent = 'Alertas no escopo';

        document.getElementById('tkpi-reflorestamento').textContent = `${EcoMining.formatNumber(pctRef, 1)}%`;
        document.getElementById('tkpi-reflorestamento-meta').textContent = `${EcoMining.formatNumber(plantadoHa, 1)} ha plantados`;

        const tipo = document.getElementById('teste-serie-tipo').value;
        const serie = (payloadAtual.series_temporais && payloadAtual.series_temporais[tipo]) || [];
        const limiteCfg = (payloadAtual.limites || []).find((l) => l.tipo_sensor === tipo);
        const valores = serie.map((s) => Number(s.valor));

        const ctx = document.getElementById('teste-chart-kpi').getContext('2d');
        if (chartKpi) chartKpi.destroy();

        chartKpi = new Chart(ctx, {
            type: 'line',
            data: {
                labels: serie.map((s) => new Date(s.lido_em).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })),
                datasets: [
                    {
                        label: `Leitura (${limiteCfg ? limiteCfg.unidade : ''})`,
                        data: valores,
                        borderColor: '#14785F',
                        backgroundColor: 'rgba(20, 120, 95, 0.12)',
                        fill: true,
                        tension: 0.3,
                    },
                    {
                        label: 'Alerta',
                        data: valores.map(() => (limiteCfg ? Number(limiteCfg.limite_alerta) : null)),
                        borderColor: '#c53030',
                        borderDash: [5, 3],
                        pointRadius: 0,
                    },
                ],
            },
            options: { responsive: true, maintainAspectRatio: false },
        });
    }

    function alternarModoKpi() {
        modoKpi = !modoKpi;
        const kpiEl = document.getElementById('teste-kpi-view');
        const btn = document.getElementById('teste-btn-kpi');
        const lbl = document.getElementById('teste-btn-kpi-label');

        kpiEl.classList.toggle('open', modoKpi);
        btn.classList.toggle('active', modoKpi);
        lbl.textContent = modoKpi ? 'Ver Mapa' : 'Versão KPI';

        const legendEl = document.getElementById('teste-map-legend');
        if (legendEl) {
            legendEl.style.display = (replayAtivo || modoKpi) ? 'none' : 'flex';
        }

        if (modoKpi) {
            renderKpiView();
        } else if (map) {
            setTimeout(() => map.invalidateSize(), 100);
        }
    }

    function alternarSatelite() {
        modoSatelite = !modoSatelite;
        const btn = document.getElementById('teste-btn-sat');
        const lbl = document.getElementById('teste-btn-sat-label');

        if (modoSatelite) {
            map.removeLayer(osmLayer);
            satLayer.addTo(map);
            btn.classList.add('active');
            lbl.textContent = 'Mapa';
        } else {
            map.removeLayer(satLayer);
            osmLayer.addTo(map);
            btn.classList.remove('active');
            lbl.textContent = 'Satélite';
        }
    }

    async function alternarReplay() {
        const btn = document.getElementById('teste-btn-replay');
        const bar = document.getElementById('teste-replay-bar');

        if (replayAtivo) {
            pararReplay();
            replayAtivo = false;
            bar.classList.remove('open');
            btn.classList.remove('active');
            const legendEl = document.getElementById('teste-map-legend');
            if (legendEl && !modoKpi) legendEl.style.display = 'flex';
            renderMapa();
            return;
        }

        btn.disabled = true;
        try {
            const fim = new Date();
            const inicio = new Date(fim.getTime() - 24 * 3600 * 1000);
            const qs = new URLSearchParams({ inicio: inicio.toISOString(), fim: fim.toISOString() });
            const data = await EcoMining.apiFetch(`/api/telemetria/replay?${qs.toString()}`);
            replayFrames = data.frames || [];
            if (!replayFrames.length) return;

            if (modoKpi) alternarModoKpi();

            replayAtivo = true;
            bar.classList.add('open');
            btn.classList.add('active');
            const legendEl = document.getElementById('teste-map-legend');
            if (legendEl) legendEl.style.display = 'none';

            const slider = document.getElementById('teste-replay-slider');
            slider.max = String(replayFrames.length - 1);
            slider.value = '0';
            aplicarFrameReplay(0);
        } catch (err) {
            EcoMining.toast(err.message, 'erro');
        } finally {
            btn.disabled = false;
        }
    }

    function aplicarFrameReplay(idx) {
        const frame = replayFrames[idx];
        if (!frame) return;
        document.getElementById('teste-replay-hora').textContent = frame.rotulo_hora;
        document.getElementById('teste-replay-status').textContent = `${frame.alertas_no_quadro} alerta(s)`;
        renderMapa(frame.sensores || []);
    }

    function togglePlayReplay() {
        if (replayTimerId !== null) {
            pararReplay();
            return;
        }
        const slider = document.getElementById('teste-replay-slider');
        if (Number(slider.value) >= replayFrames.length - 1) slider.value = '0';

        document.getElementById('teste-replay-play').textContent = '⏸ Pause';
        const intervaloMs = replayVelocidade === 2 ? 480 : 950;

        replayTimerId = setInterval(() => {
            const next = Number(slider.value) + 1;
            if (next >= replayFrames.length) {
                pararReplay();
                return;
            }
            slider.value = String(next);
            aplicarFrameReplay(next);
        }, intervaloMs);
    }

    function pararReplay() {
        if (replayTimerId !== null) {
            clearInterval(replayTimerId);
            replayTimerId = null;
        }
        const btnPlay = document.getElementById('teste-replay-play');
        if (btnPlay) btnPlay.textContent = '▶ Play';
    }

    document.addEventListener('DOMContentLoaded', async () => {
        await EcoMining.initShell({
            activePage: 'dashboard',
            title: 'Dashboard',
            onRefresh: carregarDados,
        });

        initMap();
        await carregarDados();

        document.getElementById('teste-sel-area').addEventListener('change', (e) => {
            selectedAreaId = e.target.value;
            if (selectedAreaId && payloadAtual) {
                const area = (payloadAtual.areas || []).find((a) => String(a.id) === String(selectedAreaId));
                if (area) {
                    map.flyTo([area.latitude, area.longitude], 14, { duration: 0.6 });
                }
            } else {
                map.flyTo([-6.0585, -49.898], 13, { duration: 0.6 });
            }
            if (replayAtivo) {
                aplicarFrameReplay(Number(document.getElementById('teste-replay-slider').value));
            } else {
                renderMapa();
            }
            if (modoKpi) renderKpiView();
        });

        window.addEventListener('resize', () => {
            if (map && !modoKpi) {
                map.invalidateSize();
            }
        });

        document.getElementById('teste-btn-sat').addEventListener('click', alternarSatelite);
        document.getElementById('teste-btn-replay').addEventListener('click', alternarReplay);
        document.getElementById('teste-btn-kpi').addEventListener('click', alternarModoKpi);
        document.getElementById('teste-serie-tipo').addEventListener('change', renderKpiView);

        document.getElementById('teste-replay-play').addEventListener('click', togglePlayReplay);
        document.getElementById('teste-replay-slider').addEventListener('input', (e) => {
            pararReplay();
            aplicarFrameReplay(Number(e.target.value));
        });
        document.getElementById('teste-replay-speed').addEventListener('click', (e) => {
            replayVelocidade = replayVelocidade === 1 ? 2 : 1;
            e.currentTarget.textContent = `${replayVelocidade}x`;
            if (replayTimerId !== null) {
                pararReplay();
                togglePlayReplay();
            }
        });
    });
})();
