/**
 * EcoMining — Frontend Application
 */

(() => {
    'use strict';

    const API_BASE = '../api';
    const PARAUAPEBAS_CENTER = [-6.06, -49.90];

    const TIPO_LABELS = {
        operacional: 'Operacional',
        desativada: 'Desativada',
        reserva: 'Reserva',
        ponto_coleta: 'Ponto de Coleta',
    };

    const state = {
        user: null,
        dashboard: null,
        areas: [],
        limites: [],
        drawnGeoJson: null,
        map: null,
        osmLayer: null,
        satLayer: null,
        areasLayerGroup: null,
        talhoesLayerGroup: null,
        medicoesLayerGroup: null,
        drawnItems: null,
        chartInstance: null,
    };

    // -------------------------------------------------------------------------
    // Helpers
    // -------------------------------------------------------------------------
    const escapeHtml = (val) => {
        const div = document.createElement('div');
        div.textContent = String(val ?? '');
        return div.innerHTML;
    };

    const fmtNum = (val, dec = 2) =>
        Number(val ?? 0).toLocaleString('pt-BR', {
            minimumFractionDigits: dec,
            maximumFractionDigits: dec,
        });

    const fmtDateTime = (dtStr) => {
        if (!dtStr) return '—';
        const d = new Date(dtStr.replace(' ', 'T'));
        if (Number.isNaN(d.getTime())) return dtStr;
        return d.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
    };

    function showToast(msg, type = 'info') {
        const container = document.getElementById('toast-container');
        const styles = {
            success: 'bg-emerald-900 text-white border-emerald-700',
            error: 'bg-red-700 text-white border-red-900',
            warning: 'bg-amber-600 text-white border-amber-800',
            info: 'bg-slate-800 text-white border-slate-700',
        };
        const el = document.createElement('div');
        el.className = `rounded-lg border px-4 py-2.5 text-xs font-medium shadow-lg transition-opacity duration-300 ${styles[type] || styles.info}`;
        el.textContent = msg;
        container.appendChild(el);
        setTimeout(() => {
            el.style.opacity = '0';
            setTimeout(() => el.remove(), 300);
        }, 4000);
    }

    async function apiFetch(endpoint, options = {}) {
        const isFormData = options.body instanceof FormData;
        const headers = isFormData
            ? { ...(options.headers || {}) }
            : { 'Content-Type': 'application/json', ...(options.headers || {}) };

        const res = await fetch(`${API_BASE}/${endpoint}`, {
            ...options,
            headers,
        });

        let data = null;
        try {
            data = await res.json();
        } catch {
            data = null;
        }

        if (res.status === 401) {
            window.location.href = 'login.html';
            throw new Error('Sessão expirada.');
        }

        if (!res.ok) {
            throw new Error(data?.mensagem || `Erro HTTP ${res.status}`);
        }
        return data;
    }

    function classificacaoBadge(cls) {
        if (cls === 'Alerta') {
            return '<span class="inline-flex px-2 py-0.5 rounded-full text-[11px] font-semibold bg-red-100 text-red-700 border border-red-200">Alerta</span>';
        }
        if (cls === 'Atencao') {
            return '<span class="inline-flex px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-100 text-amber-800 border border-amber-200">Atenção</span>';
        }
        return '<span class="inline-flex px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-100 text-emerald-700 border border-emerald-200">Normal</span>';
    }

    function acaoStatusBadge(status) {
        if (!status) return '<span class="text-slate-400 text-[11px]">Sem tratativa</span>';
        if (status === 'Concluida') {
            return '<span class="inline-flex px-2 py-0.5 rounded text-[11px] font-semibold bg-emerald-100 text-emerald-700">Concluída</span>';
        }
        if (status === 'Em curso') {
            return '<span class="inline-flex px-2 py-0.5 rounded text-[11px] font-semibold bg-blue-100 text-blue-700">Em curso</span>';
        }
        return '<span class="inline-flex px-2 py-0.5 rounded text-[11px] font-semibold bg-amber-100 text-amber-800">Pendente</span>';
    }

    // -------------------------------------------------------------------------
    // Authentication & Role Setup
    // -------------------------------------------------------------------------
    async function checkAuth() {
        const data = await apiFetch('auth.php');
        if (!data.autenticado || !data.usuario) {
            window.location.href = 'login.html';
            return false;
        }
        state.user = data.usuario;
        document.getElementById('user-name').textContent = state.user.nome;
        document.getElementById('user-email').textContent = state.user.email;
        document.getElementById('user-role-badge').textContent =
            state.user.perfil === 'gestor' ? 'Gestor' : 'Técnico';

        const btnAplicarLimite = document.getElementById('btn-aplicar-limite');
        if (state.user.perfil === 'gestor') {
            btnAplicarLimite.classList.remove('hidden');
        } else {
            btnAplicarLimite.classList.add('hidden');
        }
        return true;
    }

    document.getElementById('btn-logout').addEventListener('click', async () => {
        await fetch(`${API_BASE}/auth.php?action=logout`, { method: 'DELETE' });
        window.location.href = 'login.html';
    });

    // Mobile sidebar toggle
    document.getElementById('btn-mobile-menu').addEventListener('click', () => {
        document.getElementById('sidebar-nav').classList.toggle('hidden');
    });

    // -------------------------------------------------------------------------
    // View Navigation
    // -------------------------------------------------------------------------
    function switchView(viewName) {
        document.querySelectorAll('.nav-item').forEach((btn) => {
            btn.classList.toggle('active', btn.dataset.view === viewName);
        });
        document.querySelectorAll('.view-section').forEach((sec) => {
            sec.classList.toggle('hidden', sec.id !== `view-${viewName}`);
        });

        if (viewName === 'visao-geral') {
            loadDashboard();
            setTimeout(() => state.map?.invalidateSize(), 150);
        } else if (viewName === 'areas-reflorestamento') {
            loadAreasReflorestamento();
        } else if (viewName === 'medicoes-queimadas') {
            loadMedicoesView();
        } else if (viewName === 'alertas-ativos') {
            loadAlertasAtivos();
        } else if (viewName === 'acoes-corretivas') {
            loadAcoesCorretivas();
        } else if (viewName === 'historico-relatorios') {
            loadHistoricoView();
        }
    }

    document.querySelectorAll('.nav-item').forEach((btn) => {
        btn.addEventListener('click', () => switchView(btn.dataset.view));
    });

    document.querySelectorAll('[data-jump-view]').forEach((btn) => {
        btn.addEventListener('click', () => switchView(btn.dataset.jumpView));
    });

    // -------------------------------------------------------------------------
    // Modals Helper
    // -------------------------------------------------------------------------
    function openModal(id) {
        document.getElementById(id).classList.remove('hidden');
    }

    function closeModal(id) {
        document.getElementById(id).classList.add('hidden');
    }

    document.querySelectorAll('[data-close-modal]').forEach((btn) => {
        btn.addEventListener('click', () => closeModal(btn.dataset.closeModal));
    });

    // -------------------------------------------------------------------------
    // Leaflet Map Setup (Visao Geral)
    // -------------------------------------------------------------------------
    function initMap() {
        state.osmLayer = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
            maxZoom: 19,
            attribution: '&copy; OpenStreetMap',
        });

        state.satLayer = L.tileLayer(
            'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
            { maxZoom: 19, attribution: 'Tiles &copy; Esri' }
        );

        state.map = L.map('map', {
            center: PARAUAPEBAS_CENTER,
            zoom: 13,
            layers: [state.osmLayer],
        });

        state.areasLayerGroup = L.layerGroup().addTo(state.map);
        state.talhoesLayerGroup = L.layerGroup().addTo(state.map);
        state.medicoesLayerGroup = L.layerGroup().addTo(state.map);
        state.drawnItems = new L.FeatureGroup().addTo(state.map);

        const drawControl = new L.Control.Draw({
            position: 'topleft',
            draw: {
                polygon: {
                    allowIntersection: false,
                    shapeOptions: { color: '#14532d', weight: 2.5 },
                },
                polyline: false,
                rectangle: false,
                circle: false,
                marker: true,
                circlemarker: false,
            },
            edit: {
                featureGroup: state.drawnItems,
                remove: true,
            },
        });
        state.map.addControl(drawControl);

        state.map.on(L.Draw.Event.CREATED, (e) => {
            state.drawnItems.clearLayers();
            state.drawnItems.addLayer(e.layer);
            const gj = e.layer.toGeoJSON();
            if (gj.geometry?.type === 'Polygon') {
                state.drawnGeoJson = gj.geometry;
                const center = e.layer.getBounds().getCenter();
                document.getElementById('area-lat').value = center.lat.toFixed(6);
                document.getElementById('area-lon').value = center.lng.toFixed(6);
                document.getElementById('area-geojson-hint').textContent =
                    'Polígono desenhado no mapa pronto para ser salvo na nova área.';
                showToast('Polígono capturado! Você pode usá-lo ao cadastrar uma nova área.', 'success');
            } else if (gj.geometry?.type === 'Point') {
                const [lon, lat] = gj.geometry.coordinates;
                document.getElementById('reg-med-lat').value = lat.toFixed(6);
                document.getElementById('reg-med-lon').value = lon.toFixed(6);
                showToast(`Ponto marcado: ${lat.toFixed(5)}, ${lon.toFixed(5)}`, 'info');
            }
        });

        state.map.on('click', (e) => {
            document.getElementById('reg-med-lat').value = e.latlng.lat.toFixed(6);
            document.getElementById('reg-med-lon').value = e.latlng.lng.toFixed(6);
            document.getElementById('area-lat').value = e.latlng.lat.toFixed(6);
            document.getElementById('area-lon').value = e.latlng.lng.toFixed(6);
        });

        const btnOsm = document.getElementById('btn-map-osm');
        const btnSat = document.getElementById('btn-map-sat');
        btnOsm.addEventListener('click', () => {
            state.map.removeLayer(state.satLayer);
            state.map.addLayer(state.osmLayer);
            btnOsm.classList.add('active');
            btnSat.classList.remove('active');
        });
        btnSat.addEventListener('click', () => {
            state.map.removeLayer(state.osmLayer);
            state.map.addLayer(state.satLayer);
            btnSat.classList.add('active');
            btnOsm.classList.remove('active');
        });
    }

    function renderMapFeatures(mapaData) {
        state.areasLayerGroup.clearLayers();
        state.talhoesLayerGroup.clearLayers();
        state.medicoesLayerGroup.clearLayers();

        const areaColors = {
            reserva: '#16a34a',
            desativada: '#d97706',
            operacional: '#475569',
            ponto_coleta: '#2563eb',
        };

        (mapaData.areas || []).forEach((a) => {
            const color = areaColors[a.tipo] || '#334155';
            const popupHtml = `
                <div class="text-xs space-y-1">
                    <p class="font-bold text-slate-900">${escapeHtml(a.nome)}</p>
                    <p>Tipo: <strong>${escapeHtml(TIPO_LABELS[a.tipo] || a.tipo)}</strong></p>
                    <p>Área total: ${fmtNum(a.area_total_ha)} ha</p>
                    ${
                        a.tipo === 'desativada'
                            ? `<p class="text-emerald-700 font-semibold">Reflorestada: ${fmtNum(a.percentual_reflorestado)}% (${fmtNum(a.area_plantada_ha)} ha)</p>`
                            : ''
                    }
                    <p>Status: ${escapeHtml(a.status)}</p>
                </div>
            `;

            if (a.geojson && a.geojson.type) {
                L.geoJSON(a.geojson, {
                    style: {
                        color,
                        weight: 2,
                        fillColor: color,
                        fillOpacity: a.tipo === 'desativada' ? 0.22 : 0.18,
                    },
                })
                    .bindPopup(popupHtml)
                    .addTo(state.areasLayerGroup);
            } else {
                L.circleMarker([a.latitude, a.longitude], {
                    radius: 7,
                    color,
                    weight: 2,
                    fillColor: color,
                    fillOpacity: 0.75,
                })
                    .bindPopup(popupHtml)
                    .addTo(state.areasLayerGroup);
            }
        });

        // Talhoes plantados
        (mapaData.talhoes || []).forEach((t) => {
            if (!t.geojson) return;
            L.geoJSON(t.geojson, {
                style: {
                    color: '#14532d',
                    weight: 1.5,
                    dashArray: '4 3',
                    fillColor: '#22c55e',
                    fillOpacity: 0.42,
                },
            })
                .bindPopup(`
                    <div class="text-xs space-y-1">
                        <p class="font-bold text-[#14532d]">${escapeHtml(t.nome_talhao)}</p>
                        <p>Área: ${escapeHtml(t.area_nome)}</p>
                        <p>Plantado: <strong>${fmtNum(t.area_plantada_ha)} ha</strong> (${t.qtd_mudas.toLocaleString('pt-BR')} mudas)</p>
                        <p class="text-[11px] text-slate-600">${escapeHtml(t.especies_flora)}</p>
                    </div>
                `)
                .addTo(state.talhoesLayerGroup);
        });

        // Medicoes / Focos de Queimada por cor de classificacao
        const statusColors = {
            Alerta: '#ef4444',
            Atencao: '#f59e0b',
            Normal: '#22c55e',
        };

        (mapaData.medicoes || []).forEach((m) => {
            const c = statusColors[m.classificacao] || '#22c55e';
            const isFire = m.indicador === 'Raio de Queimada';
            L.circleMarker([m.latitude, m.longitude], {
                radius: isFire ? 9 : 6,
                color: '#ffffff',
                weight: 1.5,
                fillColor: c,
                fillOpacity: 0.92,
            })
                .bindPopup(`
                    <div class="text-xs space-y-1">
                        <p class="font-bold">${escapeHtml(m.indicador)}: ${fmtNum(m.valor)} ${escapeHtml(m.unidade)}</p>
                        <p>Área: ${escapeHtml(m.area_nome)}</p>
                        <p>Status: <strong>${escapeHtml(m.classificacao)}</strong></p>
                        <p class="text-[11px] text-slate-500">${fmtDateTime(m.data_registro)}</p>
                    </div>
                `)
                .addTo(state.medicoesLayerGroup);
        });
    }

    // -------------------------------------------------------------------------
    // Chart.js + Live Limit Simulator
    // -------------------------------------------------------------------------
    async function updateSimulationChart() {
        const indicador = document.getElementById('sim-indicador').value;
        const limitCfg = state.limites.find((l) => l.indicador === indicador);
        const slider = document.getElementById('sim-slider');
        const input = document.getElementById('sim-input');

        const medRes = await apiFetch(
            `medicoes.php?indicador=${encodeURIComponent(indicador)}&ordem=asc`
        );
        const series = medRes.medicoes || [];

        const maxSeries = series.reduce((acc, item) => Math.max(acc, item.valor), 0);
        const baseLimit = limitCfg ? limitCfg.limite_alerta : 100;
        const maxBound = Math.max(Math.ceil(Math.max(maxSeries, baseLimit) * 1.4), 100);

        slider.min = 1;
        slider.max = maxBound;

        let simValue = Number(input.dataset.indicador === indicador ? input.value : baseLimit);
        if (!simValue || simValue <= 0) simValue = baseLimit;
        input.dataset.indicador = indicador;
        input.value = simValue;
        slider.value = Math.min(simValue, maxBound);

        document.getElementById('sim-valor-label').textContent = `${fmtNum(simValue)} ${limitCfg?.unidade || ''}`;

        // Fetch simulation impact without altering saved records
        const simRes = await apiFetch(
            `limites.php?simular=1&indicador=${encodeURIComponent(indicador)}&novo_limite_alerta=${encodeURIComponent(simValue)}`
        );

        const simBox = document.getElementById('sim-resultado');
        simBox.innerHTML = `
            <span>Alertas atuais: <strong class="text-slate-900">${simRes.alertas_atuais}</strong></span>
            <span>Com limite simulado: <strong class="text-red-600">${simRes.alertas_simulados}</strong></span>
            <span class="font-semibold text-[#14532d]">
                ${simRes.mudariam_para_alerta} registro(s) mudariam para Alerta
            </span>
        `;

        // Render Chart.js with dashed simulated limit line
        const labels = series.map((s) => fmtDateTime(s.data_registro));
        const values = series.map((s) => s.valor);
        const limitLine = series.map(() => simValue);

        const ctx = document.getElementById('chart-evolucao').getContext('2d');
        if (state.chartInstance) {
            state.chartInstance.destroy();
        }

        state.chartInstance = new Chart(ctx, {
            type: 'line',
            data: {
                labels: labels.length ? labels : ['Sem dados'],
                datasets: [
                    {
                        label: `${indicador} (${limitCfg?.unidade || ''})`,
                        data: values.length ? values : [0],
                        borderColor: '#14532d',
                        backgroundColor: 'rgba(20, 83, 45, 0.12)',
                        borderWidth: 2.5,
                        tension: 0.25,
                        fill: true,
                        pointRadius: 5,
                        pointBackgroundColor: series.map((s) =>
                            s.valor >= simValue
                                ? '#ef4444'
                                : s.classificacao === 'Atencao'
                                  ? '#f59e0b'
                                  : '#22c55e'
                        ),
                    },
                    {
                        label: `Limite Simulado (${fmtNum(simValue)})`,
                        data: limitLine.length ? limitLine : [simValue],
                        borderColor: '#dc2626',
                        borderWidth: 2,
                        borderDash: [6, 6],
                        pointRadius: 0,
                        fill: false,
                    },
                ],
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                plugins: {
                    legend: {
                        position: 'bottom',
                        labels: { boxWidth: 12, font: { size: 11 } },
                    },
                },
                scales: {
                    x: { ticks: { font: { size: 10 } } },
                    y: { beginAtZero: true, ticks: { font: { size: 10 } } },
                },
            },
        });
    }

    document.getElementById('sim-indicador').addEventListener('change', () => {
        document.getElementById('sim-input').dataset.indicador = '';
        updateSimulationChart();
    });

    document.getElementById('sim-slider').addEventListener('input', (e) => {
        document.getElementById('sim-input').value = e.target.value;
        updateSimulationChart();
    });

    document.getElementById('sim-input').addEventListener('change', () => {
        updateSimulationChart();
    });

    document.getElementById('btn-aplicar-limite').addEventListener('click', async () => {
        const indicador = document.getElementById('sim-indicador').value;
        const novoAlerta = parseFloat(document.getElementById('sim-input').value);
        const cfg = state.limites.find((l) => l.indicador === indicador);
        if (!cfg || Number.isNaN(novoAlerta)) return;

        const atencao = Math.min(cfg.limite_atencao, Math.max(0, novoAlerta * 0.6));
        try {
            const res = await apiFetch('limites.php', {
                method: 'PUT',
                body: JSON.stringify({
                    indicador,
                    limite_atencao: Number(atencao.toFixed(2)),
                    limite_alerta: novoAlerta,
                }),
            });
            showToast(res.mensagem, 'success');
            await loadDashboard();
        } catch (err) {
            showToast(err.message, 'error');
        }
    });

    // -------------------------------------------------------------------------
    // Load Dashboard (Visao Geral)
    // -------------------------------------------------------------------------
    async function loadDashboard() {
        try {
            const data = await apiFetch('dashboard.php');
            state.dashboard = data;
            state.limites = data.limites || [];
            state.areas = data.mapa?.areas || [];

            const k = data.kpis;
            document.getElementById('kpi-areas').textContent = k.areas_monitoradas;
            document.getElementById('kpi-reflorestada').textContent = `${fmtNum(k.area_reflorestada_pct, 1)}%`;
            document.getElementById('kpi-reflorestada-detalhe').textContent =
                `${fmtNum(k.total_plantado_ha)} ha de ${fmtNum(k.total_desativada_ha)} ha desativados`;
            document.getElementById('kpi-alertas').textContent = k.alertas_ativos;
            document.getElementById('badge-alertas-sidebar').textContent = k.alertas_ativos;
            document.getElementById('kpi-acoes').textContent = k.acoes_corretivas_abertas;
            document.getElementById('kpi-acoes-detalhe').textContent =
                `${k.acoes_corretivas_concluidas} concluída(s) de ${k.acoes_corretivas_total}`;

            renderMapFeatures(data.mapa);
            populateAreaSelects();
            renderUltimosRegistros(data.ultimos_registros || []);
            await updateSimulationChart();
        } catch (err) {
            showToast(err.message, 'error');
        }
    }

    function renderUltimosRegistros(rows) {
        const tbody = document.getElementById('tbody-ultimos-registros');
        if (!rows.length) {
            tbody.innerHTML = '<tr><td colspan="7" class="px-4 py-6 text-center text-slate-400">Nenhum registro encontrado.</td></tr>';
            return;
        }

        tbody.innerHTML = rows
            .map(
                (r) => `
                <tr class="hover:bg-slate-50">
                    <td class="px-4 py-2.5 text-slate-600 whitespace-nowrap">${fmtDateTime(r.data_registro)}</td>
                    <td class="px-4 py-2.5 font-medium text-slate-900">${escapeHtml(r.area_nome)}</td>
                    <td class="px-4 py-2.5">${escapeHtml(r.indicador)}</td>
                    <td class="px-4 py-2.5 font-semibold">${fmtNum(r.valor)} ${escapeHtml(r.unidade)}</td>
                    <td class="px-4 py-2.5">${classificacaoBadge(r.classificacao)}</td>
                    <td class="px-4 py-2.5">${acaoStatusBadge(r.acao_status)}</td>
                    <td class="px-4 py-2.5 text-right">
                        <button type="button" class="btn-tratar-acao text-xs font-semibold text-[#14532d] hover:underline"
                            data-medicao-id="${r.id}"
                            data-acao-id="${r.acao_id || ''}"
                            data-area="${escapeHtml(r.area_nome)}"
                            data-indicador="${escapeHtml(r.indicador)} (${fmtNum(r.valor)} ${escapeHtml(r.unidade)})"
                            data-resp="${escapeHtml(r.acao_responsavel || state.user?.nome || '')}"
                            data-desc="${escapeHtml(r.acao_descricao || '')}"
                            data-prazo="${escapeHtml(r.acao_prazo || '')}"
                            data-status="${escapeHtml(r.acao_status || 'Pendente')}">
                            ${r.acao_id ? 'Editar Ação' : 'Abrir Ação'}
                        </button>
                    </td>
                </tr>
            `
            )
            .join('');

        tbody.querySelectorAll('.btn-tratar-acao').forEach((btn) => {
            btn.addEventListener('click', () => openAcaoModalFromDataset(btn.dataset));
        });
    }

    function populateAreaSelects() {
        const allAreas = state.areas || [];
        const optionsHtml = allAreas
            .map((a) => `<option value="${a.id}">${escapeHtml(a.nome)} (${escapeHtml(TIPO_LABELS[a.tipo] || a.tipo)})</option>`)
            .join('');

        const filterHtml = '<option value="">Todas as áreas</option>' + optionsHtml;
        document.getElementById('med-filtro-area').innerHTML = filterHtml;
        document.getElementById('hist-area').innerHTML = filterHtml;
        document.getElementById('reg-med-area').innerHTML = optionsHtml;

        const desativadas = allAreas.filter((a) => a.tipo === 'desativada');
        document.getElementById('reg-tal-area').innerHTML = desativadas
            .map((a) => `<option value="${a.id}">${escapeHtml(a.nome)} (${fmtNum(a.area_total_ha)} ha)</option>`)
            .join('');
    }

    // -------------------------------------------------------------------------
    // Modal: + Novo Registro
    // -------------------------------------------------------------------------
    document.getElementById('btn-novo-registro').addEventListener('click', () => {
        document.getElementById('reg-med-resp').value = state.user?.nome || '';
        document.getElementById('reg-tal-data').value = new Date().toISOString().slice(0, 10);
        openModal('modal-registro');
    });

    document.getElementById('btn-abrir-modal-medicao').addEventListener('click', () => {
        document.getElementById('reg-med-resp').value = state.user?.nome || '';
        openModal('modal-registro');
    });

    document.getElementById('btn-abrir-modal-talhao').addEventListener('click', () => {
        document.getElementById('reg-tal-data').value = new Date().toISOString().slice(0, 10);
        openModal('modal-registro');
        document.querySelector('[data-reg-type="talhao"]').click();
    });

    document.querySelectorAll('.reg-type-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
            document.querySelectorAll('.reg-type-btn').forEach((b) => {
                b.classList.remove('active', 'bg-white', 'shadow-xs', 'text-[#14532d]');
                b.classList.add('text-slate-600');
            });
            btn.classList.add('active', 'bg-white', 'shadow-xs', 'text-[#14532d]');
            btn.classList.remove('text-slate-600');

            const type = btn.dataset.regType;
            const formMed = document.getElementById('form-novo-medicao');
            const formTal = document.getElementById('form-novo-talhao');

            if (type === 'talhao') {
                formMed.classList.add('hidden');
                formTal.classList.remove('hidden');
            } else {
                formTal.classList.add('hidden');
                formMed.classList.remove('hidden');
                if (type === 'queimada') {
                    document.getElementById('reg-med-indicador').value = 'Raio de Queimada';
                } else if (document.getElementById('reg-med-indicador').value === 'Raio de Queimada') {
                    document.getElementById('reg-med-indicador').value = 'Turbidez';
                }
            }
        });
    });

    document.getElementById('form-novo-medicao').addEventListener('submit', async (e) => {
        e.preventDefault();
        try {
            const payload = {
                area_id: Number(document.getElementById('reg-med-area').value),
                indicador: document.getElementById('reg-med-indicador').value,
                valor: Number(document.getElementById('reg-med-valor').value),
                latitude: Number(document.getElementById('reg-med-lat').value),
                longitude: Number(document.getElementById('reg-med-lon').value),
                responsavel: document.getElementById('reg-med-resp').value.trim(),
            };
            const dtVal = document.getElementById('reg-med-data').value;
            if (dtVal) payload.data_registro = dtVal;

            const res = await apiFetch('medicoes.php', {
                method: 'POST',
                body: JSON.stringify(payload),
            });
            showToast(res.mensagem, res.medicao?.classificacao === 'Alerta' ? 'warning' : 'success');
            closeModal('modal-registro');
            document.getElementById('reg-med-valor').value = '';
            await loadDashboard();
            await loadMedicoesView();
        } catch (err) {
            showToast(err.message, 'error');
        }
    });

    document.getElementById('form-novo-talhao').addEventListener('submit', async (e) => {
        e.preventDefault();
        try {
            const payload = {
                area_id: Number(document.getElementById('reg-tal-area').value),
                nome_talhao: document.getElementById('reg-tal-nome').value.trim(),
                area_plantada_ha: Number(document.getElementById('reg-tal-ha').value),
                especies_flora: document.getElementById('reg-tal-especies').value.trim(),
                qtd_mudas: Number(document.getElementById('reg-tal-mudas').value),
                data_plantio: document.getElementById('reg-tal-data').value,
                geojson: state.drawnGeoJson,
            };
            const res = await apiFetch('reflorestamento.php', {
                method: 'POST',
                body: JSON.stringify(payload),
            });
            showToast(res.mensagem, 'success');
            state.drawnGeoJson = null;
            state.drawnItems?.clearLayers();
            closeModal('modal-registro');
            document.getElementById('reg-tal-nome').value = '';
            document.getElementById('reg-tal-ha').value = '';
            await loadDashboard();
            await loadAreasReflorestamento();
        } catch (err) {
            showToast(err.message, 'error');
        }
    });

    // -------------------------------------------------------------------------
    // View 2: Areas e Reflorestamento
    // -------------------------------------------------------------------------
    async function loadAreasReflorestamento() {
        const tipo = document.getElementById('filtro-area-tipo').value;
        const query = tipo ? `?tipo=${encodeURIComponent(tipo)}` : '';

        const [areasRes, refRes] = await Promise.all([
            apiFetch(`areas.php${query}`),
            apiFetch('reflorestamento.php'),
        ]);

        if (!tipo) {
            state.areas = areasRes.areas || [];
            populateAreaSelects();
        }

        // Reforestation summary cards
        const cards = document.getElementById('cards-reflorestamento');
        cards.innerHTML = (refRes.resumo_areas || [])
            .map(
                (r) => `
                <div class="bg-white rounded-xl border border-slate-200 p-4 shadow-sm space-y-2.5">
                    <div class="flex items-start justify-between gap-2">
                        <div>
                            <h3 class="text-sm font-bold text-slate-900">${escapeHtml(r.area_nome)}</h3>
                            <p class="text-[11px] text-slate-500">${r.qtd_talhoes} talhão(ões) • ${r.total_mudas.toLocaleString('pt-BR')} mudas plantadas</p>
                        </div>
                        <span class="px-2.5 py-1 rounded-full text-xs font-bold bg-emerald-100 text-[#14532d]">
                            ${fmtNum(r.percentual_reflorestado, 1)}%
                        </span>
                    </div>
                    <div class="w-full h-2.5 rounded-full bg-slate-100 overflow-hidden">
                        <div class="h-full bg-[#14532d] rounded-full" style="width: ${Math.min(100, r.percentual_reflorestado)}%"></div>
                    </div>
                    <p class="text-[11px] text-slate-500">
                        ${fmtNum(r.total_plantado_ha)} ha reflorestados de ${fmtNum(r.area_total_ha)} ha totais da área desativada
                    </p>
                </div>
            `
            )
            .join('');

        // Areas Table
        const tbodyAreas = document.getElementById('tbody-areas');
        tbodyAreas.innerHTML = (areasRes.areas || [])
            .map(
                (a) => `
                <tr class="hover:bg-slate-50">
                    <td class="px-4 py-2.5 font-semibold text-slate-900">${escapeHtml(a.nome)}</td>
                    <td class="px-4 py-2.5">${escapeHtml(TIPO_LABELS[a.tipo] || a.tipo)}</td>
                    <td class="px-4 py-2.5">${fmtNum(a.area_total_ha)} ha</td>
                    <td class="px-4 py-2.5">${a.tipo === 'desativada' ? `${fmtNum(a.percentual_reflorestado)}% (${fmtNum(a.area_plantada_ha)} ha)` : '—'}</td>
                    <td class="px-4 py-2.5 text-slate-500">${Number(a.latitude).toFixed(4)}, ${Number(a.longitude).toFixed(4)}</td>
                    <td class="px-4 py-2.5">${escapeHtml(a.status)}</td>
                    <td class="px-4 py-2.5 text-right">
                        ${
                            state.user?.perfil === 'gestor'
                                ? `<button type="button" data-del-area="${a.id}" class="text-red-600 hover:underline font-medium">Excluir</button>`
                                : '<span class="text-slate-400">—</span>'
                        }
                    </td>
                </tr>
            `
            )
            .join('');

        tbodyAreas.querySelectorAll('[data-del-area]').forEach((btn) => {
            btn.addEventListener('click', async () => {
                if (!confirm('Excluir esta área e seus vínculos?')) return;
                try {
                    const res = await apiFetch(`areas.php?id=${btn.dataset.delArea}`, { method: 'DELETE' });
                    showToast(res.mensagem, 'success');
                    await loadAreasReflorestamento();
                    await loadDashboard();
                } catch (err) {
                    showToast(err.message, 'error');
                }
            });
        });

        // Talhoes Table
        const tbodyTalhoes = document.getElementById('tbody-talhoes');
        tbodyTalhoes.innerHTML = (refRes.talhoes || [])
            .map(
                (t) => `
                <tr class="hover:bg-slate-50">
                    <td class="px-4 py-2.5 font-semibold text-slate-900">${escapeHtml(t.nome_talhao)}</td>
                    <td class="px-4 py-2.5">${escapeHtml(t.area_nome)}</td>
                    <td class="px-4 py-2.5 font-semibold text-[#14532d]">${fmtNum(t.area_plantada_ha)} ha</td>
                    <td class="px-4 py-2.5">${t.qtd_mudas.toLocaleString('pt-BR')}</td>
                    <td class="px-4 py-2.5 text-slate-600">${escapeHtml(t.especies_flora)}</td>
                    <td class="px-4 py-2.5">${escapeHtml(t.data_plantio)}</td>
                    <td class="px-4 py-2.5 text-right">
                        <button type="button" data-del-talhao="${t.id}" class="text-red-600 hover:underline font-medium">Excluir</button>
                    </td>
                </tr>
            `
            )
            .join('');

        tbodyTalhoes.querySelectorAll('[data-del-talhao]').forEach((btn) => {
            btn.addEventListener('click', async () => {
                if (!confirm('Remover talhão de reflorestamento?')) return;
                try {
                    const res = await apiFetch(`reflorestamento.php?id=${btn.dataset.delTalhao}`, { method: 'DELETE' });
                    showToast(res.mensagem, 'success');
                    await loadAreasReflorestamento();
                    await loadDashboard();
                } catch (err) {
                    showToast(err.message, 'error');
                }
            });
        });
    }

    document.getElementById('filtro-area-tipo').addEventListener('change', loadAreasReflorestamento);
    document.getElementById('btn-abrir-modal-area').addEventListener('click', () => openModal('modal-area'));

    document.getElementById('form-nova-area').addEventListener('submit', async (e) => {
        e.preventDefault();
        try {
            const payload = {
                nome: document.getElementById('area-nome').value.trim(),
                tipo: document.getElementById('area-tipo').value,
                area_total_ha: Number(document.getElementById('area-ha').value),
                latitude: Number(document.getElementById('area-lat').value),
                longitude: Number(document.getElementById('area-lon').value),
                status: document.getElementById('area-status').value.trim(),
                geojson: state.drawnGeoJson,
            };
            const res = await apiFetch('areas.php', {
                method: 'POST',
                body: JSON.stringify(payload),
            });
            showToast(res.mensagem, 'success');
            state.drawnGeoJson = null;
            state.drawnItems?.clearLayers();
            closeModal('modal-area');
            document.getElementById('area-nome').value = '';
            await loadAreasReflorestamento();
            await loadDashboard();
        } catch (err) {
            showToast(err.message, 'error');
        }
    });

    // -------------------------------------------------------------------------
    // View 3: Medicoes e Queimadas (+ CSV Import)
    // -------------------------------------------------------------------------
    async function loadMedicoesView() {
        const params = new URLSearchParams();
        const area = document.getElementById('med-filtro-area').value;
        const ind = document.getElementById('med-filtro-indicador').value;
        const cls = document.getElementById('med-filtro-class').value;
        if (area) params.set('area_id', area);
        if (ind) params.set('indicador', ind);
        if (cls) params.set('classificacao', cls);

        const data = await apiFetch(`medicoes.php?${params.toString()}`);
        const tbody = document.getElementById('tbody-medicoes');
        tbody.innerHTML = (data.medicoes || [])
            .map(
                (m) => `
                <tr class="hover:bg-slate-50">
                    <td class="px-4 py-2.5 text-slate-600">${fmtDateTime(m.data_registro)}</td>
                    <td class="px-4 py-2.5 font-medium text-slate-900">${escapeHtml(m.area_nome)}</td>
                    <td class="px-4 py-2.5">${escapeHtml(m.indicador)}</td>
                    <td class="px-4 py-2.5 font-semibold">${fmtNum(m.valor)} ${escapeHtml(m.unidade)}</td>
                    <td class="px-4 py-2.5">${classificacaoBadge(m.classificacao)}</td>
                    <td class="px-4 py-2.5">${escapeHtml(m.responsavel)}</td>
                    <td class="px-4 py-2.5 text-right">
                        ${
                            state.user?.perfil === 'gestor'
                                ? `<button type="button" data-del-med="${m.id}" class="text-red-600 hover:underline font-medium">Excluir</button>`
                                : '<span class="text-slate-400">—</span>'
                        }
                    </td>
                </tr>
            `
            )
            .join('');

        tbody.querySelectorAll('[data-del-med]').forEach((btn) => {
            btn.addEventListener('click', async () => {
                if (!confirm('Excluir medição?')) return;
                try {
                    const res = await apiFetch(`medicoes.php?id=${btn.dataset.delMed}`, { method: 'DELETE' });
                    showToast(res.mensagem, 'success');
                    await loadMedicoesView();
                    await loadDashboard();
                } catch (err) {
                    showToast(err.message, 'error');
                }
            });
        });
    }

    document.getElementById('btn-filtrar-medicoes').addEventListener('click', loadMedicoesView);

    document.getElementById('form-importar-csv').addEventListener('submit', async (e) => {
        e.preventDefault();
        const file = document.getElementById('input-csv-arquivo').files[0];
        if (!file) return;

        const formData = new FormData();
        formData.append('arquivo', file);

        try {
            const res = await apiFetch('exportar.php', {
                method: 'POST',
                body: formData,
            });
            showToast(res.mensagem, 'success');
            if (res.erros?.length) {
                showToast(`Avisos no CSV: ${res.erros.slice(0, 2).join(' | ')}`, 'warning');
            }
            document.getElementById('input-csv-arquivo').value = '';
            await loadMedicoesView();
            await loadDashboard();
        } catch (err) {
            showToast(err.message, 'error');
        }
    });

    document.getElementById('btn-baixar-modelo-csv').addEventListener('click', () => {
        const sample =
            'area_id;indicador;valor;latitude;longitude;responsavel;data_registro\n' +
            '5;Turbidez;112.5;-6.0675;-49.8895;Carlos Silva;2026-12-08 15:00:00\n' +
            '4;Poeira;95.0;-6.0545;-49.8855;Carlos Silva;2026-12-08 15:30:00\n';
        const blob = new Blob(['\uFEFF' + sample], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'modelo_ecomining.csv';
        a.click();
        URL.revokeObjectURL(url);
    });

    // -------------------------------------------------------------------------
    // View 4 & 5: Alertas Ativos & Acoes Corretivas
    // -------------------------------------------------------------------------
    function openAcaoModalFromDataset(ds) {
        if (state.user?.perfil !== 'gestor') {
            showToast('Somente o perfil Gestor pode criar ou atualizar ações corretivas.', 'warning');
            return;
        }
        document.getElementById('acao-id').value = ds.acaoId || '';
        document.getElementById('acao-medicao-id').value = ds.medicaoId || '';
        document.getElementById('modal-acao-titulo').textContent = ds.acaoId
            ? 'Atualizar Ação Corretiva'
            : 'Nova Ação Corretiva';
        document.getElementById('acao-contexto').innerHTML = `
            <p class="font-semibold text-slate-900">${escapeHtml(ds.area)}</p>
            <p class="text-[11px] text-slate-600">${escapeHtml(ds.indicador)}</p>
        `;
        document.getElementById('acao-responsavel').value = ds.resp || state.user?.nome || '';
        document.getElementById('acao-descricao').value = ds.desc || '';
        document.getElementById('acao-prazo').value = ds.prazo || new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10);
        document.getElementById('acao-status').value = ds.status || 'Pendente';
        openModal('modal-acao');
    }

    async function loadAlertasAtivos() {
        const data = await apiFetch('acoes.php');
        const container = document.getElementById('lista-alertas-ativos');
        const alertas = data.alertas_ativos || [];

        if (!alertas.length) {
            container.innerHTML =
                '<div class="col-span-full bg-white rounded-xl border border-slate-200 p-6 text-center text-xs text-slate-500">Nenhum alerta ativo pendente no momento.</div>';
            return;
        }

        container.innerHTML = alertas
            .map(
                (a) => `
                <div class="bg-white rounded-xl border border-red-200 p-4 shadow-sm space-y-2.5">
                    <div class="flex items-start justify-between gap-2">
                        <div>
                            <p class="text-sm font-bold text-slate-900">${escapeHtml(a.area_nome)}</p>
                            <p class="text-xs text-red-600 font-semibold">${escapeHtml(a.indicador)}: ${fmtNum(a.valor)} ${escapeHtml(a.unidade)}</p>
                        </div>
                        ${classificacaoBadge(a.classificacao)}
                    </div>
                    <div class="text-[11px] text-slate-500 flex justify-between">
                        <span>Registro: ${fmtDateTime(a.data_registro)}</span>
                        <span>Resp.: ${escapeHtml(a.medicao_responsavel)}</span>
                    </div>
                    <div class="pt-2 border-t border-slate-100 flex items-center justify-between">
                        <div>${acaoStatusBadge(a.acao_status)}</div>
                        <button type="button" class="btn-alerta-acao text-xs font-semibold text-[#14532d] hover:underline"
                            data-medicao-id="${a.medicao_id}"
                            data-acao-id="${a.acao_id || ''}"
                            data-area="${escapeHtml(a.area_nome)}"
                            data-indicador="${escapeHtml(a.indicador)} (${fmtNum(a.valor)} ${escapeHtml(a.unidade)})"
                            data-resp="${escapeHtml(a.acao_responsavel || state.user?.nome || '')}"
                            data-desc="${escapeHtml(a.acao_descricao || '')}"
                            data-prazo="${escapeHtml(a.acao_prazo || '')}"
                            data-status="${escapeHtml(a.acao_status || 'Pendente')}">
                            ${a.acao_id ? 'Atualizar tratativa' : 'Criar ação corretiva'}
                        </button>
                    </div>
                </div>
            `
            )
            .join('');

        container.querySelectorAll('.btn-alerta-acao').forEach((btn) => {
            btn.addEventListener('click', () => openAcaoModalFromDataset(btn.dataset));
        });
    }

    async function loadAcoesCorretivas() {
        const status = document.getElementById('filtro-acoes-status').value;
        const query = status ? `?status=${encodeURIComponent(status)}` : '';
        const data = await apiFetch(`acoes.php${query}`);

        const tbody = document.getElementById('tbody-acoes');
        tbody.innerHTML = (data.acoes || [])
            .map(
                (ac) => `
                <tr class="hover:bg-slate-50">
                    <td class="px-4 py-2.5 font-medium">${escapeHtml(ac.indicador)} (${fmtNum(ac.valor)} ${escapeHtml(ac.unidade)})</td>
                    <td class="px-4 py-2.5">${escapeHtml(ac.area_nome)}</td>
                    <td class="px-4 py-2.5 text-slate-600 max-w-xs">${escapeHtml(ac.descricao)}</td>
                    <td class="px-4 py-2.5">${escapeHtml(ac.responsavel)}</td>
                    <td class="px-4 py-2.5 whitespace-nowrap">${escapeHtml(ac.prazo)}</td>
                    <td class="px-4 py-2.5">${acaoStatusBadge(ac.status)}</td>
                    <td class="px-4 py-2.5 text-right">
                        <button type="button" class="btn-edit-acao text-xs font-semibold text-[#14532d] hover:underline"
                            data-medicao-id="${ac.medicao_id}"
                            data-acao-id="${ac.id}"
                            data-area="${escapeHtml(ac.area_nome)}"
                            data-indicador="${escapeHtml(ac.indicador)} (${fmtNum(ac.valor)} ${escapeHtml(ac.unidade)})"
                            data-resp="${escapeHtml(ac.responsavel)}"
                            data-desc="${escapeHtml(ac.descricao)}"
                            data-prazo="${escapeHtml(ac.prazo)}"
                            data-status="${escapeHtml(ac.status)}">
                            Editar
                        </button>
                    </td>
                </tr>
            `
            )
            .join('');

        tbody.querySelectorAll('.btn-edit-acao').forEach((btn) => {
            btn.addEventListener('click', () => openAcaoModalFromDataset(btn.dataset));
        });
    }

    document.getElementById('filtro-acoes-status').addEventListener('change', loadAcoesCorretivas);

    document.getElementById('form-acao').addEventListener('submit', async (e) => {
        e.preventDefault();
        const acaoId = document.getElementById('acao-id').value;
        const isEdit = Boolean(acaoId);

        const payload = {
            id: acaoId ? Number(acaoId) : undefined,
            medicao_id: Number(document.getElementById('acao-medicao-id').value),
            responsavel: document.getElementById('acao-responsavel').value.trim(),
            descricao: document.getElementById('acao-descricao').value.trim(),
            prazo: document.getElementById('acao-prazo').value,
            status: document.getElementById('acao-status').value,
        };

        try {
            const res = await apiFetch('acoes.php', {
                method: isEdit ? 'PUT' : 'POST',
                body: JSON.stringify(payload),
            });
            showToast(res.mensagem, 'success');
            closeModal('modal-acao');
            await loadDashboard();
            await loadAlertasAtivos();
            await loadAcoesCorretivas();
        } catch (err) {
            showToast(err.message, 'error');
        }
    });

    // -------------------------------------------------------------------------
    // View 6: Historico, Exportacao CSV & Limites Configurados
    // -------------------------------------------------------------------------
    function getHistoricoQueryParams() {
        const params = new URLSearchParams();
        const area = document.getElementById('hist-area').value;
        const ind = document.getElementById('hist-indicador').value;
        const cls = document.getElementById('hist-class').value;
        const inicio = document.getElementById('hist-inicio').value;
        const fim = document.getElementById('hist-fim').value;

        if (area) params.set('area_id', area);
        if (ind) params.set('indicador', ind);
        if (cls) params.set('classificacao', cls);
        if (inicio) params.set('data_inicio', inicio);
        if (fim) params.set('data_fim', fim);
        return params;
    }

    async function loadHistoricoView() {
        const params = getHistoricoQueryParams();
        const [medRes, limRes] = await Promise.all([
            apiFetch(`medicoes.php?${params.toString()}`),
            apiFetch('limites.php'),
        ]);

        const tbody = document.getElementById('tbody-historico');
        tbody.innerHTML = (medRes.medicoes || [])
            .map(
                (m) => `
                <tr class="hover:bg-slate-50">
                    <td class="px-4 py-2.5 text-slate-600">${fmtDateTime(m.data_registro)}</td>
                    <td class="px-4 py-2.5 font-medium text-slate-900">${escapeHtml(m.area_nome)}</td>
                    <td class="px-4 py-2.5">${escapeHtml(m.indicador)}</td>
                    <td class="px-4 py-2.5 font-semibold">${fmtNum(m.valor)} ${escapeHtml(m.unidade)}</td>
                    <td class="px-4 py-2.5">${classificacaoBadge(m.classificacao)}</td>
                    <td class="px-4 py-2.5">${escapeHtml(m.responsavel)}</td>
                    <td class="px-4 py-2.5">${acaoStatusBadge(m.acao_status)}</td>
                </tr>
            `
            )
            .join('');

        const isGestor = state.user?.perfil === 'gestor';
        const grid = document.getElementById('grid-limites');
        grid.innerHTML = (limRes.limites || [])
            .map(
                (l) => `
                <div class="rounded-lg border border-slate-200 p-3 flex flex-wrap items-center justify-between gap-2 bg-slate-50">
                    <div>
                        <p class="text-xs font-bold text-slate-900">${escapeHtml(l.indicador)} (${escapeHtml(l.unidade)})</p>
                        <p class="text-[11px] text-slate-500">
                            Atenção: <strong>${fmtNum(l.limite_atencao)}</strong> | Alerta: <strong class="text-red-600">${fmtNum(l.limite_alerta)}</strong>
                        </p>
                    </div>
                    ${
                        isGestor
                            ? `
                            <div class="flex items-center gap-1.5">
                                <input type="number" step="0.1" value="${l.limite_atencao}" data-lim-at="${l.id}" class="w-16 rounded border border-slate-300 px-1.5 py-1 text-xs bg-white" title="Atenção" />
                                <input type="number" step="0.1" value="${l.limite_alerta}" data-lim-al="${l.id}" class="w-16 rounded border border-slate-300 px-1.5 py-1 text-xs bg-white" title="Alerta" />
                                <button type="button" data-save-lim="${l.id}" data-lim-ind="${escapeHtml(l.indicador)}"
                                    class="rounded bg-[#14532d] hover:bg-[#166534] text-white text-[11px] font-semibold px-2.5 py-1">
                                    Salvar
                                </button>
                            </div>
                        `
                            : ''
                    }
                </div>
            `
            )
            .join('');

        grid.querySelectorAll('[data-save-lim]').forEach((btn) => {
            btn.addEventListener('click', async () => {
                const id = btn.dataset.saveLim;
                const indicador = btn.dataset.limInd;
                const atencao = Number(grid.querySelector(`[data-lim-at="${id}"]`).value);
                const alerta = Number(grid.querySelector(`[data-lim-al="${id}"]`).value);
                try {
                    const res = await apiFetch('limites.php', {
                        method: 'PUT',
                        body: JSON.stringify({
                            indicador,
                            limite_atencao: atencao,
                            limite_alerta: alerta,
                        }),
                    });
                    showToast(res.mensagem, 'success');
                    await loadHistoricoView();
                    await loadDashboard();
                } catch (err) {
                    showToast(err.message, 'error');
                }
            });
        });
    }

    document.getElementById('btn-filtrar-historico').addEventListener('click', loadHistoricoView);
    document.getElementById('btn-exportar-csv').addEventListener('click', () => {
        const params = getHistoricoQueryParams();
        window.location.href = `${API_BASE}/exportar.php?${params.toString()}`;
    });

    // -------------------------------------------------------------------------
    // Bootstrap
    // -------------------------------------------------------------------------
    async function init() {
        const ok = await checkAuth();
        if (!ok) return;
        initMap();
        await loadDashboard();
    }

    init();
})();
