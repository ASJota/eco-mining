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

    let replayAtivo = false;
    let replayFrames = [];
    let replayTimerId = null;
    let replayVelocidade = 1;

    let initialBoundsFitted = false;

    function initMap() {
        map = L.map('teste-map', { zoomControl: false }).setView([-6.065, -50.15], 12);
        L.control.zoom({ position: 'bottomright' }).addTo(map);
        osmLayer = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
            attribution: '© OpenStreetMap',
        });
        satLayer = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
            attribution: 'Tiles © Esri',
        }).addTo(map);
        modoSatelite = true;
        const btnSat = document.getElementById('teste-btn-sat');
        const lblSat = document.getElementById('teste-btn-sat-label');
        if (btnSat) btnSat.classList.add('active');
        if (lblSat) lblSat.textContent = 'Mapa';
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

        const polyArea = (pts) => {
            if (!pts || pts.length < 3) return 0;
            let sum = 0;
            for (let i = 0; i < pts.length; i++) {
                const p1 = pts[i];
                const p2 = pts[(i + 1) % pts.length];
                sum += (p1[0] * p2[1]) - (p2[0] * p1[1]);
            }
            return Math.abs(sum) / 2;
        };

        const clipLeft = (pts, maxX) => {
            if (!pts || pts.length < 3) return [];
            const out = [];
            for (let i = 0; i < pts.length; i++) {
                const a = pts[i];
                const b = pts[(i + 1) % pts.length];
                const aIn = a[0] <= maxX;
                const bIn = b[0] <= maxX;
                const intersect = () => {
                    const dx = b[0] - a[0];
                    if (Math.abs(dx) < 1e-12) return [maxX, a[1]];
                    const t = (maxX - a[0]) / dx;
                    return [maxX, a[1] + t * (b[1] - a[1])];
                };
                if (aIn && bIn) {
                    out.push(b);
                } else if (aIn && !bIn) {
                    out.push(intersect());
                } else if (!aIn && bIn) {
                    out.push(intersect(), b);
                }
            }
            return out;
        };

        const recortarGeojsonFracao = (geojson, pct) => {
            const frac = Math.min(1, Math.max(0, Number(pct || 0) / 100));
            if (frac <= 0) return null;
            if (frac >= 0.999) return geojson;
            const ringRaw = geojson && geojson.type === 'Polygon' && Array.isArray(geojson.coordinates?.[0])
                ? geojson.coordinates[0]
                : null;
            if (!ringRaw || ringRaw.length < 3) return null;
            const ring = ringRaw.slice();
            if (ring.length > 1) {
                const f = ring[0];
                const l = ring[ring.length - 1];
                if (f[0] === l[0] && f[1] === l[1]) ring.pop();
            }
            const total = polyArea(ring);
            if (total <= 0) return null;
            const target = total * frac;
            let lo = Math.min(...ring.map((p) => p[0]));
            let hi = Math.max(...ring.map((p) => p[0]));
            let best = [];
            for (let iter = 0; iter < 24; iter++) {
                const mid = (lo + hi) / 2;
                const clipped = clipLeft(ring, mid);
                const area = polyArea(clipped);
                best = clipped;
                if (area < target) lo = mid;
                else hi = mid;
            }
            if (best.length < 3) return null;
            best.push(best[0]);
            return { type: 'Polygon', coordinates: [best] };
        };

        const estiloArea = (tipo) => {
            switch (tipo) {
                case 'reserva':
                    return { color: '#14785F', weight: 2.6, fillColor: '#14785F', fillOpacity: 0.26 };
                case 'desativada':
                    return { color: '#d97706', weight: 2.4, dashArray: '7 5', fillColor: '#f59e0b', fillOpacity: 0.28 };
                case 'operacional':
                    return { color: '#38bdf8', weight: 2.8, fillColor: '#0ea5e9', fillOpacity: 0.34 };
                case 'borda_urbana':
                    return { color: '#2563eb', weight: 2.2, dashArray: '5 5', fillColor: '#3b82f6', fillOpacity: 0.14 };
                default:
                    return { color: '#0f766e', weight: 2.2, fillColor: '#14b8a6', fillOpacity: 0.22 };
            }
        };

        const mineBounds = L.latLngBounds([]);

        areas.forEach((a) => {
            if (!a.geojson || a.tipo === 'borda_urbana') return;
            const baseStyle = estiloArea(a.tipo);
            const temRef = a.tipo === 'desativada' || Number(a.area_plantada_ha || 0) > 0;
            const refInfo = temRef
                ? `<br>Reflorestado: <b>${EcoMining.formatNumber(a.percentual_reflorestado, 1)}%</b> (${EcoMining.formatNumber(a.area_plantada_ha, 2)} ha / ${EcoMining.formatNumber(a.area_total_ha, 2)} ha)`
                : '';
            const tooltipTxt = temRef
                ? `${EcoMining.escapeHtml(a.nome)} • ${EcoMining.formatNumber(a.percentual_reflorestado, 1)}% reflorestado`
                : EcoMining.escapeHtml(a.nome);

            const geoLayer = L.geoJSON(a.geojson, {
                style: baseStyle,
                onEachFeature: (_f, lyr) => {
                    lyr.on('mouseover', () => lyr.setStyle({ weight: baseStyle.weight + 1.4, fillOpacity: Math.min(0.45, baseStyle.fillOpacity + 0.14) }));
                    lyr.on('mouseout', () => lyr.setStyle(baseStyle));
                },
            })
                .bindTooltip(tooltipTxt, { sticky: true, direction: 'top' })
                .bindPopup(`
                    <div style="min-width:190px;font-family:Inter,sans-serif">
                        <strong style="color:#143732;font-size:13px">${EcoMining.escapeHtml(a.nome)}</strong>
                        <div style="font-size:11px;color:#4d6a65;margin:3px 0 6px">${EcoMining.escapeHtml(EcoMining.labelTipoArea(a.tipo))} • ${EcoMining.formatNumber(a.area_total_ha)} ha</div>
                        <div style="font-size:12px">IQA Atual: <b style="color:${EcoMining.corIqa(a.iqa_atual)}">${EcoMining.formatNumber(a.iqa_atual, 1)} (${EcoMining.escapeHtml(a.iqa_categoria)})</b>${refInfo}</div>
                    </div>
                `)
                .addTo(layerGroup);

            if (a.tipo === 'desativada' && Number(a.percentual_reflorestado || 0) > 0) {
                const parteVerde = recortarGeojsonFracao(a.geojson, a.percentual_reflorestado);
                if (parteVerde) {
                    L.geoJSON(parteVerde, {
                        style: { color: '#059669', weight: 2, fillColor: '#10b981', fillOpacity: 0.48 },
                        interactive: false,
                    }).addTo(layerGroup);
                }
            }

            if (selectedAreaId && String(a.id) === String(selectedAreaId)) {
                map.fitBounds(geoLayer.getBounds(), { padding: [45, 45], maxZoom: 15 });
            } else if (['desativada', 'operacional', 'reserva'].includes(a.tipo) && typeof geoLayer.getBounds === 'function' && geoLayer.getBounds().isValid()) {
                mineBounds.extend(geoLayer.getBounds());
            }
        });

        if (!initialBoundsFitted && !selectedAreaId && mineBounds.isValid()) {
            initialBoundsFitted = true;
            map.fitBounds(mineBounds, { padding: [24, 24], maxZoom: 13 });
        }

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

    let serieAutoSelected = false;

    function calcularResumoIndicadores(sensores, limites) {
        const defs = [
            { tipo: 'turbidez', nome: 'Água', unidade: 'NTU', valId: 'env-agua-val', limId: 'env-agua-lim', badgeId: 'env-agua-badge' },
            { tipo: 'qualidade_ar', nome: 'Poeira', unidade: 'µg/m³', valId: 'env-poeira-val', limId: 'env-poeira-lim', badgeId: 'env-poeira-badge' },
            { tipo: 'ruido', nome: 'Ruído', unidade: 'dB', valId: 'env-ruido-val', limId: 'env-ruido-lim', badgeId: 'env-ruido-badge' },
            { tipo: 'temperatura_foco', nome: 'Queimada', unidade: '°C', valId: 'env-queimada-val', limId: 'env-queimada-lim', badgeId: 'env-queimada-badge' },
        ];

        return defs.map((def) => {
            const lista = sensores.filter((s) => s.tipo_sensor === def.tipo && s.ultimo_valor !== null && s.status_operacional === 'Online');
            const cfg = (limites || []).find((l) => l.tipo_sensor === def.tipo);
            const unidade = (lista[0] && lista[0].unidade) || (cfg && cfg.unidade) || def.unidade;
            const limiteAlerta = cfg ? Number(cfg.limite_alerta) : null;

            if (!lista.length) {
                return { ...def, unidade, valor: null, valorTexto: '—', limiteAlerta, status: 'Sem leitura', badgeClass: 'badge-neutral' };
            }
            const media = lista.reduce((acc, s) => acc + Number(s.ultimo_valor || 0), 0) / lista.length;
            const temAlerta = lista.some((s) => s.ultima_classificacao === 'Alerta');
            const temAtencao = lista.some((s) => s.ultima_classificacao === 'Atencao');
            const status = temAlerta ? 'Alerta' : (temAtencao ? 'Atenção' : 'Normal');
            const badgeClass = temAlerta ? 'badge-alerta' : (temAtencao ? 'badge-atencao' : 'badge-normal');
            return {
                ...def,
                unidade,
                valor: media,
                valorTexto: `${EcoMining.formatNumber(media)} ${unidade}`,
                limiteAlerta,
                status,
                badgeClass,
            };
        });
    }

    function renderKpiView() {
        if (!payloadAtual) return;
        const user = EcoMining.getUser();
        const isGestorPlus = user && ['gestor', 'admin'].includes(user.perfil);

        const btnExcel = document.getElementById('teste-btn-excel');
        const btnPdf = document.getElementById('teste-btn-pdf');
        if (btnExcel) btnExcel.style.display = (modoKpi && isGestorPlus) ? 'inline-flex' : 'none';
        if (btnPdf) btnPdf.style.display = (modoKpi && isGestorPlus) ? 'inline-flex' : 'none';

        const areas = selectedAreaId
            ? (payloadAtual.areas || []).filter((a) => String(a.id) === String(selectedAreaId))
            : (payloadAtual.areas || []);
        const sensores = filtrarPorArea(payloadAtual.sensores || []);
        const alertas = filtrarPorArea(payloadAtual.alertas_ativos || []);
        const acoes = filtrarPorArea(payloadAtual.acoes_recentes || []);
        const kpis = payloadAtual.kpis || {};

        const online = sensores.filter((s) => s.status_operacional === 'Online').length;
        const pctOnline = sensores.length > 0 ? Math.round((online / sensores.length) * 100) : 0;
        const desativadas = areas.filter((a) => a.tipo === 'desativada' || Number(a.area_plantada_ha || 0) > 0);
        const totalHa = desativadas.reduce((acc, a) => acc + Number(a.area_total_ha || 0), 0);
        const plantadoHa = desativadas.reduce((acc, a) => acc + Number(a.area_plantada_ha || 0), 0);
        const pctRef = totalHa > 0 ? Math.min(100, (plantadoHa / totalHa) * 100) : 0;

        document.getElementById('tkpi-sensores').textContent = `${online}/${sensores.length}`;
        document.getElementById('tkpi-sensores-bar').style.width = `${pctOnline}%`;

        document.getElementById('tkpi-alertas').textContent = String(alertas.length);

        document.getElementById('tkpi-reflorestamento').textContent = `${EcoMining.formatNumber(pctRef, 1)}%`;
        document.getElementById('tkpi-reflorestamento-bar').style.width = `${pctRef}%`;

        const slaLabel = document.getElementById('tkpi-sla-label');
        const slaVal = document.getElementById('tkpi-sla');
        if (isGestorPlus) {
            slaLabel.textContent = 'Conformidade SLA';
            slaVal.textContent = `${EcoMining.formatNumber(kpis.sla_cumprido_pct ?? 100, 1)}%`;
        } else {
            slaLabel.textContent = 'Ações em Aberto';
            slaVal.textContent = String(kpis.acoes_abertas || 0);
        }

        const selTipo = document.getElementById('teste-serie-tipo');
        if (!serieAutoSelected && payloadAtual.series_temporais) {
            const atualSerie = payloadAtual.series_temporais[selTipo.value] || [];
            if (!atualSerie.length) {
                const comDados = ['qualidade_ar', 'ruido', 'turbidez', 'temperatura_foco'].find(
                    (t) => (payloadAtual.series_temporais[t] || []).length > 0
                );
                if (comDados) selTipo.value = comDados;
            }
            serieAutoSelected = true;
        }

        const tipo = selTipo.value;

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
                        backgroundColor: 'rgba(20, 120, 95, 0.14)',
                        borderWidth: 2.4,
                        pointRadius: 2.5,
                        fill: true,
                        tension: 0.32,
                    },
                    {
                        label: 'Limite Alerta',
                        data: valores.map(() => (limiteCfg ? Number(limiteCfg.limite_alerta) : null)),
                        borderColor: '#c53030',
                        borderWidth: 1.8,
                        borderDash: [5, 4],
                        pointRadius: 0,
                    },
                ],
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                plugins: { legend: { position: 'top' } },
                scales: {
                    y: { beginAtZero: true, grid: { color: '#e6efef' } },
                    x: { grid: { display: false } },
                },
            },
        });

        const tbodyAcoes = document.getElementById('tbody-kpi-acoes');
        if (tbodyAcoes) {
            const recentes = acoes.slice(0, 5);
            tbodyAcoes.innerHTML = recentes.length
                ? recentes.map((ac) => `
                    <tr>
                        <td><strong>${EcoMining.escapeHtml(ac.titulo)}</strong></td>
                        <td>${EcoMining.escapeHtml(ac.area_nome)}</td>
                        <td>${EcoMining.escapeHtml(ac.responsavel_nome)}</td>
                        <td>${EcoMining.badgeStatusAcao(ac.status)}</td>
                        <td>${EcoMining.formatSla(ac.minutos_restantes_sla, ac.status)}</td>
                    </tr>
                `).join('')
                : '<tr><td colspan="5" style="text-align:center;color:var(--slate-500)">Nenhuma ocorrência recente no escopo.</td></tr>';
        }
    }

    function alternarModoKpi() {
        modoKpi = !modoKpi;
        const kpiEl = document.getElementById('teste-kpi-view');
        const btn = document.getElementById('teste-btn-kpi');
        const lbl = document.getElementById('teste-btn-kpi-label');

        kpiEl.classList.toggle('open', modoKpi);
        document.querySelector('.teste-main')?.classList.toggle('kpi-active', modoKpi);
        btn.classList.toggle('active', modoKpi);
        lbl.textContent = modoKpi ? 'Ver Mapa' : 'Versão KPI';

        const btnSat = document.getElementById('teste-btn-sat');
        const btnReplay = document.getElementById('teste-btn-replay');
        const btnExcel = document.getElementById('teste-btn-excel');
        const btnPdf = document.getElementById('teste-btn-pdf');
        const user = EcoMining.getUser();
        const isGestorPlus = user && ['gestor', 'admin'].includes(user.perfil);
        if (btnSat) btnSat.style.display = modoKpi ? 'none' : 'inline-flex';
        if (btnReplay) btnReplay.style.display = modoKpi ? 'none' : 'inline-flex';
        if (btnExcel) btnExcel.style.display = (modoKpi && isGestorPlus) ? 'inline-flex' : 'none';
        if (btnPdf) btnPdf.style.display = (modoKpi && isGestorPlus) ? 'inline-flex' : 'none';

        if (modoKpi && replayAtivo) {
            pararReplay();
            replayAtivo = false;
            document.getElementById('teste-replay-bar')?.classList.remove('open');
            btnReplay?.classList.remove('active');
            renderMapa();
        }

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
            const lastIdx = Math.max(0, replayFrames.length - 1);
            slider.max = String(lastIdx);
            slider.value = String(lastIdx);
            aplicarFrameReplay(lastIdx);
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

    function exportarExcelDashboard() {
        if (!payloadAtual) {
            EcoMining.toast('Aguarde o carregamento dos indicadores.', 'erro');
            return;
        }
        const areas = selectedAreaId
            ? (payloadAtual.areas || []).filter((a) => String(a.id) === String(selectedAreaId))
            : (payloadAtual.areas || []);
        const sensores = filtrarPorArea(payloadAtual.sensores || []);
        const acoes = filtrarPorArea(payloadAtual.acoes_recentes || []);
        const kpis = payloadAtual.kpis || {};
        const indicadores = calcularResumoIndicadores(sensores, payloadAtual.limites || []);

        const rowsKpi = [{
            'Sensores Ativos': `${sensores.filter((s) => s.status_operacional === 'Online').length}/${sensores.length}`,
            'Alertas Ativos': filtrarPorArea(payloadAtual.alertas_ativos || []).length,
            'Reflorestamento (%)': Number(kpis.area_reflorestada_pct || 0),
            'Plantado (ha)': Number(kpis.total_plantado_ha || 0),
            'Conformidade SLA (%)': Number(kpis.sla_cumprido_pct ?? 100),
            'MTTR (h)': kpis.mttr_horas ?? '—',
        }];
        const rowsInd = indicadores.map((i) => ({
            Indicador: i.nome,
            Leitura: i.valorTexto,
            'Limite Alerta': i.limiteAlerta !== null ? `${i.limiteAlerta} ${i.unidade}` : '—',
            Status: i.status,
        }));
        const rowsAreas = areas.map((a) => ({
            'Área': a.nome,
            Tipo: EcoMining.labelTipoArea(a.tipo),
            'Área Total (ha)': Number(a.area_total_ha || 0),
            'Área Plantada (ha)': Number(a.area_plantada_ha || 0),
            'Reflorestado (%)': Number(a.percentual_reflorestado || 0),
        }));
        const rowsAcoes = acoes.map((ac) => ({
            'Ocorrência': ac.titulo,
            'Área': ac.area_nome,
            'Responsável': ac.responsavel_nome,
            Prioridade: ac.prioridade,
            Status: ac.status,
            'Prazo SLA': EcoMining.formatDateTime(ac.prazo_sla),
        }));

        if (typeof XLSX !== 'undefined') {
            const wb = XLSX.utils.book_new();
            XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rowsKpi), 'Resumo_KPI');
            XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rowsInd), 'Indicadores');
            XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rowsAreas), 'Areas');
            XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rowsAcoes), 'Acoes_SLA');
            XLSX.writeFile(wb, 'ecomining_dashboard_kpi.xlsx');
            EcoMining.toast('Relatório KPI exportado em Excel.');
            return;
        }
        EcoMining.toast('Biblioteca Excel indisponível no momento.', 'erro');
    }

    function emitirPdfDashboard() {
        if (!payloadAtual) {
            EcoMining.toast('Aguarde o carregamento dos indicadores.', 'erro');
            return;
        }
        const win = window.open('', '_blank', 'width=1020,height=780');
        if (!win) {
            EcoMining.toast('Permita pop-ups para emitir o PDF.', 'erro');
            return;
        }

        const kpis = payloadAtual.kpis || {};
        const areas = selectedAreaId
            ? (payloadAtual.areas || []).filter((a) => String(a.id) === String(selectedAreaId))
            : (payloadAtual.areas || []);
        const sensores = filtrarPorArea(payloadAtual.sensores || []);
        const alertas = filtrarPorArea(payloadAtual.alertas_ativos || []);
        const acoes = filtrarPorArea(payloadAtual.acoes_recentes || []);
        const vistorias = payloadAtual.vistorias_recentes || [];
        const indicadores = calcularResumoIndicadores(sensores, payloadAtual.limites || []);
        const user = EcoMining.getUser();
        const emitidoEm = new Date().toLocaleString('pt-BR');

        const linhasInd = indicadores.map((i) => `
            <tr>
                <td><strong>${EcoMining.escapeHtml(i.nome)}</strong></td>
                <td><strong>${EcoMining.escapeHtml(i.valorTexto)}</strong></td>
                <td>${i.limiteAlerta !== null ? `${EcoMining.formatNumber(i.limiteAlerta)} ${EcoMining.escapeHtml(i.unidade)}` : '—'}</td>
                <td><span class="pill ${i.status === 'Alerta' ? 'pill-red' : (i.status === 'Atenção' ? 'pill-warn' : 'pill-ok')}">${EcoMining.escapeHtml(i.status)}</span></td>
            </tr>
        `).join('');

        const linhasAreas = areas.map((a) => `
            <tr>
                <td><strong>${EcoMining.escapeHtml(a.nome)}</strong></td>
                <td>${EcoMining.escapeHtml(EcoMining.labelTipoArea(a.tipo))}</td>
                <td style="text-align:right">${EcoMining.formatNumber(a.area_total_ha)} ha</td>
                <td style="text-align:right">${EcoMining.formatNumber(a.area_plantada_ha || 0)} ha</td>
                <td style="text-align:right"><strong>${EcoMining.formatNumber(a.percentual_reflorestado || 0, 1)}%</strong></td>
            </tr>
        `).join('') || '<tr><td colspan="5">Nenhuma área encontrada.</td></tr>';

        const linhasAcoes = acoes.slice(0, 8).map((ac) => `
            <tr>
                <td><strong>${EcoMining.escapeHtml(ac.titulo)}</strong></td>
                <td>${EcoMining.escapeHtml(ac.area_nome)}</td>
                <td>${EcoMining.escapeHtml(ac.responsavel_nome)}</td>
                <td>${EcoMining.escapeHtml(ac.status)}</td>
                <td>${EcoMining.formatDateTime(ac.prazo_sla)}</td>
            </tr>
        `).join('') || '<tr><td colspan="5">Nenhuma ocorrência registrada.</td></tr>';

        const linhasVist = vistorias.slice(0, 6).map((v) => `
            <tr>
                <td>${EcoMining.formatDateTime(v.data_vistoria)}</td>
                <td><strong>${EcoMining.escapeHtml(v.nome_talhao)}</strong></td>
                <td>${EcoMining.formatNumber(v.taxa_sobrevivencia_pct, 1)}%</td>
                <td>${EcoMining.escapeHtml(v.observacoes)}</td>
            </tr>
        `).join('') || '<tr><td colspan="4">Nenhuma vistoria registrada.</td></tr>';

        const html = `<!DOCTYPE html>
            <html lang="pt-BR">
            <head>
                <meta charset="UTF-8" />
                <title>EcoMining — Relatório de Monitoramento</title>
                <style>
                    * { box-sizing: border-box; }
                    body { font-family: Inter, Arial, sans-serif; color: #143732; margin: 24px; background: #fff; }
                    .banner { background: #143732; color: #fff; border-radius: 12px; padding: 18px 22px; display: flex; justify-content: space-between; align-items: center; gap: 16px; margin-bottom: 18px; }
                    .banner h1 { margin: 0; font-size: 19px; }
                    .banner-meta { display: flex; flex-direction: column; align-items: flex-end; gap: 4px; text-align: right; font-size: 11.5px; color: #d9eee8; line-height: 1.4; white-space: nowrap; flex-shrink: 0; }
                    .kpis { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; margin-bottom: 18px; }
                    .kpi { border: 1px solid #C8D7D2; border-top: 3px solid #14785F; border-radius: 9px; padding: 10px 12px; background: #F0F5F5; }
                    .kpi span { display: block; font-size: 11px; color: #526b65; font-weight: 600; }
                    .kpi strong { display: block; font-size: 18px; margin-top: 4px; color: #143732; }
                    h2 { font-size: 13.5px; margin: 18px 0 8px; color: #143732; border-left: 4px solid #14785F; padding-left: 8px; }
                    table { width: 100%; border-collapse: collapse; font-size: 11.5px; margin-bottom: 10px; }
                    th, td { border-bottom: 1px solid #C8D7D2; padding: 7px 9px; text-align: left; }
                    th { background: #F0F5F5; color: #143732; font-size: 10.5px; text-transform: uppercase; }
                    .pill { padding: 2px 7px; border-radius: 999px; font-size: 10px; font-weight: 700; }
                    .pill-ok { background: #e3f2ee; color: #143732; }
                    .pill-warn { background: #fef3c7; color: #92400e; }
                    .pill-red { background: #fde8e8; color: #9b2c2c; }
                </style>
            </head>
            <body>
                <div class="banner">
                    <div>
                        <h1>Relatório de Monitoramento</h1>
                    </div>
                    <div class="banner-meta">
                        <div>Emitido por: <strong>${EcoMining.escapeHtml(user ? user.nome : 'Usuário')}</strong></div>
                        <div>Data: ${EcoMining.escapeHtml(emitidoEm)}</div>
                    </div>
                </div>
                <div class="kpis">
                    <div class="kpi"><span>Sensores Ativos</span><strong>${sensores.filter((s) => s.status_operacional === 'Online').length}/${sensores.length}</strong></div>
                    <div class="kpi"><span>Alertas no Escopo</span><strong>${alertas.length}</strong></div>
                    <div class="kpi"><span>Reflorestamento</span><strong>${EcoMining.formatNumber(kpis.area_reflorestada_pct || 0, 1)}%</strong></div>
                    <div class="kpi"><span>Conformidade SLA</span><strong>${EcoMining.formatNumber(kpis.sla_cumprido_pct ?? 100, 1)}%</strong></div>
                </div>

                <h2>1. Indicadores Ambientais</h2>
                <table>
                    <thead><tr><th>Indicador</th><th>Leitura Atual</th><th>Limite Alerta</th><th>Status</th></tr></thead>
                    <tbody>${linhasInd}</tbody>
                </table>

                <h2>2. Áreas Monitoradas & Recuperação</h2>
                <table>
                    <thead><tr><th>Área</th><th>Tipo</th><th style="text-align:right">Área Total</th><th style="text-align:right">Plantado</th><th style="text-align:right">Reflorestado</th></tr></thead>
                    <tbody>${linhasAreas}</tbody>
                </table>

                <h2>3. Ações Corretivas & SLA</h2>
                <table>
                    <thead><tr><th>Ocorrência</th><th>Área</th><th>Responsável</th><th>Status</th><th>Prazo SLA</th></tr></thead>
                    <tbody>${linhasAcoes}</tbody>
                </table>

                <h2>4. Vistorias de Reflorestamento Recentes</h2>
                <table>
                    <thead><tr><th>Data</th><th>Área / Setor</th><th>Sobrevivência</th><th>Observações</th></tr></thead>
                    <tbody>${linhasVist}</tbody>
                </table>
                <script>window.onload = () => { setTimeout(() => { window.print(); }, 200); };<\/script>
            </body>
            </html>`;

        win.document.open();
        win.document.write(html);
        win.document.close();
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
        document.getElementById('teste-btn-pdf').addEventListener('click', emitirPdfDashboard);
        document.getElementById('teste-btn-excel').addEventListener('click', exportarExcelDashboard);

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
