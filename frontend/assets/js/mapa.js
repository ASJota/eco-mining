/**
 * EcoMining IoT — Mapa & Replay 24h (Foco 100% Visual e Geoespacial)
 */
(() => {
    let map = null;
    let osmLayer = null;
    let satLayer = null;
    let dynamicGroup = null;
    let drawnItems = null;
    let payloadAtual = null;

    let replayAtivo = false;
    let replayFrames = [];
    let replayTimerId = null;
    let replayVelocidade = 1;

    function initMap(user) {
        map = L.map('full-map').setView([-6.0585, -49.898], 13);

        osmLayer = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
            attribution: '© OpenStreetMap',
        }).addTo(map);

        satLayer = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
            attribution: 'Tiles © Esri',
        });

        dynamicGroup = L.layerGroup().addTo(map);
        drawnItems = new L.FeatureGroup().addTo(map);

        if (['gestor', 'admin'].includes(user.perfil)) {
            document.getElementById('box-gestor-geofence').style.display = 'block';

            const drawControl = new L.Control.Draw({
                edit: { featureGroup: drawnItems },
                draw: {
                    polygon: { allowIntersection: false, showArea: true },
                    rectangle: true,
                    polyline: false,
                    circle: false,
                    marker: true,
                    circlemarker: false,
                },
            });
            map.addControl(drawControl);

            map.on(L.Draw.Event.CREATED, (event) => {
                drawnItems.clearLayers();
                const layer = event.layer;
                drawnItems.addLayer(layer);
                const gj = layer.toGeoJSON();

                if (gj.geometry.type === 'Point') {
                    document.getElementById('geo-lon').value = gj.geometry.coordinates[0].toFixed(6);
                    document.getElementById('geo-lat').value = gj.geometry.coordinates[1].toFixed(6);
                } else {
                    const center = layer.getBounds().getCenter();
                    document.getElementById('geo-lat').value = center.lat.toFixed(6);
                    document.getElementById('geo-lon').value = center.lng.toFixed(6);
                    document.getElementById('geo-json').value = JSON.stringify(gj.geometry);
                }
                EcoMining.openModal('modal-nova-area-geo');
            });
        }
    }

    async function carregarDadosMapa() {
        payloadAtual = await EcoMining.apiFetch('/api/dashboard');
        if (!replayAtivo) {
            desenharCamadas(payloadAtual.sensores || []);
        }
    }

    function desenharCamadas(listaSensoresCustom = null) {
        if (!map || !payloadAtual) return;
        dynamicGroup.clearLayers();

        const areas = payloadAtual.areas || [];
        const talhoes = payloadAtual.talhoes || [];
        const sensores = listaSensoresCustom || payloadAtual.sensores || [];
        const mostrarVetores = document.getElementById('chk-vetores-foco').checked;
        const mostrarTalhoes = document.getElementById('chk-talhoes-layer').checked;

        const bordaUrbana = areas.find((a) => a.tipo === 'borda_urbana');
        const reservaApa = areas.find((a) => a.tipo === 'reserva');

        areas.forEach((a) => {
            if (!a.geojson) return;
            const cor = a.tipo === 'reserva' ? '#14785F'
                : a.tipo === 'desativada' ? '#b7791f'
                : a.tipo === 'borda_urbana' ? '#143732'
                : '#35524d';

            L.geoJSON(a.geojson, {
                style: { color: cor, weight: 2.1, fillColor: cor, fillOpacity: 0.14 },
            })
                .bindPopup(`<strong>${EcoMining.escapeHtml(a.nome)}</strong><br>IQA: <b>${EcoMining.formatNumber(a.iqa_atual, 1)} (${EcoMining.escapeHtml(a.iqa_categoria)})</b>`)
                .addTo(dynamicGroup);
        });

        if (mostrarTalhoes) {
            talhoes.forEach((t) => {
                if (!t.geojson) return;
                L.geoJSON(t.geojson, {
                    style: { color: '#14785F', weight: 1.8, dashArray: '4 4', fillColor: '#14785F', fillOpacity: 0.28 },
                })
                    .bindPopup(`<strong>${EcoMining.escapeHtml(t.nome_talhao)}</strong><br>${EcoMining.formatNumber(t.area_plantada_ha)} ha • ${EcoMining.escapeHtml(t.especies_nativas)}`)
                    .addTo(dynamicGroup);
            });
        }

        sensores.forEach((s) => {
            const classificacao = s.classificacao || s.ultima_classificacao || 'Normal';
            const valorAtual = s.valor !== undefined ? s.valor : s.ultimo_valor;
            const distUrbana = s.distancia_borda_m !== undefined ? s.distancia_borda_m : s.distancia_borda_urbana_m;

            const pinState = s.status_operacional !== 'Online' && !replayAtivo
                ? 'offline'
                : classificacao.toLowerCase();

            const icon = L.divIcon({
                className: '',
                html: `<div class="iot-pin-wrapper iot-pin-${pinState}"><span class="iot-pin-ring"></span><span class="iot-pin-core"></span></div>`,
                iconSize: [22, 22],
                iconAnchor: [11, 11],
            });

            const distTxt = distUrbana !== null && distUrbana !== undefined
                ? `<br>Borda urbana: <b>${EcoMining.formatNumber(distUrbana, 0)} m</b>`
                : '';

            L.marker([s.latitude, s.longitude], { icon })
                .bindPopup(`
                    <strong>${EcoMining.escapeHtml(s.codigo)}</strong> — ${EcoMining.escapeHtml(s.nome)}<br>
                    Leitura: <b>${valorAtual !== null && valorAtual !== undefined ? `${EcoMining.formatNumber(valorAtual)} ${EcoMining.escapeHtml(s.unidade || '')}` : '—'}</b> (${EcoMining.escapeHtml(classificacao)})
                    ${distTxt}
                `)
                .addTo(dynamicGroup);

            if (s.tipo_sensor === 'temperatura_foco' && ['Atencao', 'Alerta'].includes(classificacao)) {
                const raioCalor = Math.max(180, (Number(valorAtual) || 45) * 9);
                L.circle([s.latitude, s.longitude], {
                    radius: raioCalor,
                    color: classificacao === 'Alerta' ? '#c53030' : '#b7791f',
                    weight: 1.4,
                    fillOpacity: 0.16,
                }).addTo(dynamicGroup);

                if (mostrarVetores && bordaUrbana) {
                    L.polyline(
                        [[s.latitude, s.longitude], [bordaUrbana.latitude, bordaUrbana.longitude]],
                        { color: classificacao === 'Alerta' ? '#c53030' : '#b7791f', weight: 2.2, dashArray: '6 6' }
                    )
                        .bindTooltip(`Foco → Borda Urbana: ${EcoMining.formatNumber(distUrbana || 0, 0)} m`)
                        .addTo(dynamicGroup);
                }

                if (mostrarVetores && reservaApa) {
                    L.polyline(
                        [[s.latitude, s.longitude], [reservaApa.latitude, reservaApa.longitude]],
                        { color: '#14785F', weight: 1.6, dashArray: '4 5' }
                    ).addTo(dynamicGroup);
                }
            }
        });
    }

    async function alternarModoReplay() {
        const btnToggle = document.getElementById('btn-toggle-replay');
        const group = document.getElementById('replay-controls-group');

        if (replayAtivo) {
            pararAnimacaoReplay();
            replayAtivo = false;
            group.style.display = 'none';
            btnToggle.textContent = '⏱ Replay 24h';
            btnToggle.className = 'btn btn-secondary btn-sm';
            desenharCamadas(payloadAtual?.sensores || []);
            return;
        }

        btnToggle.disabled = true;
        try {
            const fim = new Date();
            const inicio = new Date(fim.getTime() - 24 * 3600 * 1000);
            const qs = new URLSearchParams({ inicio: inicio.toISOString(), fim: fim.toISOString() });
            const data = await EcoMining.apiFetch(`/api/telemetria/replay?${qs.toString()}`);
            replayFrames = data.frames || [];
            if (!replayFrames.length) return;

            replayAtivo = true;
            group.style.display = 'flex';
            btnToggle.textContent = '✕ Sair do Replay';
            btnToggle.className = 'btn btn-primary btn-sm';

            const slider = document.getElementById('replay-slider');
            slider.max = String(replayFrames.length - 1);
            slider.value = '0';
            aplicarFrameReplay(0);
        } catch (err) {
            EcoMining.toast(err.message, 'erro');
        } finally {
            btnToggle.disabled = false;
        }
    }

    function aplicarFrameReplay(idx) {
        const frame = replayFrames[idx];
        if (!frame) return;
        document.getElementById('replay-timestamp-lbl').textContent = frame.rotulo_hora;
        document.getElementById('replay-status-lbl').textContent = `${frame.alertas_no_quadro} alerta(s)`;
        desenharCamadas(frame.sensores || []);
    }

    function iniciarOuPausarReplay() {
        if (replayTimerId !== null) {
            pararAnimacaoReplay();
            return;
        }
        const slider = document.getElementById('replay-slider');
        if (Number(slider.value) >= replayFrames.length - 1) slider.value = '0';

        document.getElementById('btn-replay-play').textContent = '⏸ Pause';
        const intervaloMs = replayVelocidade === 2 ? 480 : 950;

        replayTimerId = setInterval(() => {
            const next = Number(slider.value) + 1;
            if (next >= replayFrames.length) {
                pararAnimacaoReplay();
                return;
            }
            slider.value = String(next);
            aplicarFrameReplay(next);
        }, intervaloMs);
    }

    function pararAnimacaoReplay() {
        if (replayTimerId !== null) {
            clearInterval(replayTimerId);
            replayTimerId = null;
        }
        const btnPlay = document.getElementById('btn-replay-play');
        if (btnPlay) btnPlay.textContent = '▶ Play';
    }

    document.addEventListener('DOMContentLoaded', async () => {
        const user = await EcoMining.initShell({
            activePage: 'mapa',
            title: 'Mapa & Replay',
            onRefresh: carregarDadosMapa,
        });
        if (!user) return;

        initMap(user);
        await carregarDadosMapa();

        document.getElementById('btn-toggle-replay').addEventListener('click', alternarModoReplay);
        document.getElementById('btn-replay-play').addEventListener('click', iniciarOuPausarReplay);
        document.getElementById('replay-slider').addEventListener('input', (e) => {
            pararAnimacaoReplay();
            aplicarFrameReplay(Number(e.target.value));
        });
        document.getElementById('btn-replay-speed').addEventListener('click', (e) => {
            replayVelocidade = replayVelocidade === 1 ? 2 : 1;
            e.currentTarget.textContent = `${replayVelocidade}x`;
            if (replayTimerId !== null) {
                pararAnimacaoReplay();
                iniciarOuPausarReplay();
            }
        });

        document.getElementById('btn-layer-osm').addEventListener('click', (e) => {
            map.removeLayer(satLayer);
            osmLayer.addTo(map);
            e.currentTarget.className = 'btn btn-primary btn-sm';
            document.getElementById('btn-layer-sat').className = 'btn btn-secondary btn-sm';
        });

        document.getElementById('btn-layer-sat').addEventListener('click', (e) => {
            map.removeLayer(osmLayer);
            satLayer.addTo(map);
            e.currentTarget.className = 'btn btn-primary btn-sm';
            document.getElementById('btn-layer-osm').className = 'btn btn-secondary btn-sm';
        });

        document.getElementById('chk-vetores-foco').addEventListener('change', () => {
            if (replayAtivo) aplicarFrameReplay(Number(document.getElementById('replay-slider').value));
            else desenharCamadas();
        });
        document.getElementById('chk-talhoes-layer').addEventListener('change', () => {
            if (replayAtivo) aplicarFrameReplay(Number(document.getElementById('replay-slider').value));
            else desenharCamadas();
        });
        document.getElementById('btn-nova-area-mapa')?.addEventListener('click', () => EcoMining.openModal('modal-nova-area-geo'));

        document.getElementById('form-area-geo').addEventListener('submit', async (e) => {
            e.preventDefault();
            try {
                await EcoMining.apiFetch('/api/areas', {
                    method: 'POST',
                    body: {
                        nome: document.getElementById('geo-nome').value.trim(),
                        tipo: document.getElementById('geo-tipo').value,
                        area_total_ha: Number(document.getElementById('geo-ha').value),
                        latitude: Number(document.getElementById('geo-lat').value),
                        longitude: Number(document.getElementById('geo-lon').value),
                        geojson: document.getElementById('geo-json').value.trim() || null,
                    },
                });
                EcoMining.toast('Área cadastrada.');
                EcoMining.closeModal('modal-nova-area-geo');
                e.target.reset();
                drawnItems.clearLayers();
                await carregarDadosMapa();
            } catch (err) {
                EcoMining.toast(err.message, 'erro');
            }
        });
    });
})();
