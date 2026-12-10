/**
 * EcoMining IoT — Dashboard Enxuto (KPIs, Grafico Temporal, Ultimas Leituras & Comparativo por Area)
 */
(() => {
    let dashboardData = null;
    let chartInstance = null;

    let selectedAreaIds = [];
    let chartCompIqa = null;
    let chartCompAlertas = null;
    let modoMultiploPermitido = false;

    const PALETA_SERIES = ['#14785F', '#143732', '#b7791f', '#2b6cb0', '#c53030', '#4d6a65'];

    async function carregarDashboard() {
        dashboardData = await EcoMining.apiFetch('/api/dashboard');
        renderKpis(dashboardData.kpis);
        renderGraficoTemporal();
        renderUltimasLeituras((dashboardData.ultimas_leituras || []).slice(0, 8));

        if (document.getElementById('pane-comparativo').style.display !== 'none') {
            await carregarComparativo();
        }
    }

    function renderKpis(kpis) {
        const iqaEl = document.getElementById('kpi-iqa');
        iqaEl.textContent = EcoMining.formatNumber(kpis.iqa_medio_global, 1);
        iqaEl.style.color = EcoMining.corIqa(kpis.iqa_medio_global);
        document.getElementById('kpi-iqa-cat').textContent = `${kpis.iqa_categoria_global} • ${kpis.areas_monitoradas} áreas`;

        document.getElementById('kpi-sensores').textContent = `${kpis.sensores_online}/${kpis.sensores_total}`;
        document.getElementById('kpi-sensores-meta').textContent = kpis.sensores_offline > 0
            ? `${kpis.sensores_offline} offline`
            : '100% conectados';

        document.getElementById('kpi-alertas').textContent = String(kpis.alertas_ativos);
        document.getElementById('kpi-acoes-meta').textContent = `${kpis.acoes_abertas} ação(ões) em aberto`;

        document.getElementById('kpi-reflorestamento').textContent = `${EcoMining.formatNumber(kpis.area_reflorestada_pct, 1)}%`;
        document.getElementById('kpi-reflorestamento-meta').textContent = `${EcoMining.formatNumber(kpis.total_plantado_ha, 1)} ha recuperados`;
    }

    function renderGraficoTemporal() {
        if (!dashboardData) return;
        const tipo = document.getElementById('sel-serie-tipo').value;
        const serie = (dashboardData.series_temporais && dashboardData.series_temporais[tipo]) || [];
        const limiteCfg = (dashboardData.limites || []).find((l) => l.tipo_sensor === tipo);

        const labels = serie.map((item) => {
            const d = new Date(item.lido_em);
            return Number.isNaN(d.getTime()) ? '' : d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
        });
        const valores = serie.map((item) => Number(item.valor));
        const tendencia = EcoMining.calcularTendenciaLinear(valores);
        const linhaAlerta = valores.map(() => (limiteCfg ? Number(limiteCfg.limite_alerta) : null));
        const linhaAtencao = valores.map(() => (limiteCfg ? Number(limiteCfg.limite_atencao) : null));

        const ctx = document.getElementById('chart-telemetria').getContext('2d');
        if (chartInstance) chartInstance.destroy();

        chartInstance = new Chart(ctx, {
            type: 'line',
            data: {
                labels,
                datasets: [
                    {
                        label: `Leitura (${limiteCfg ? limiteCfg.unidade : ''})`,
                        data: valores,
                        borderColor: '#14785F',
                        backgroundColor: 'rgba(20, 120, 95, 0.12)',
                        borderWidth: 2.3,
                        pointRadius: 3,
                        tension: 0.3,
                        fill: true,
                    },
                    {
                        label: 'Tendência',
                        data: tendencia,
                        borderColor: '#143732',
                        borderWidth: 1.7,
                        borderDash: [4, 4],
                        pointRadius: 0,
                        fill: false,
                    },
                    {
                        label: 'Atenção',
                        data: linhaAtencao,
                        borderColor: '#d69e2e',
                        borderWidth: 1.5,
                        borderDash: [6, 4],
                        pointRadius: 0,
                        fill: false,
                    },
                    {
                        label: 'Alerta',
                        data: linhaAlerta,
                        borderColor: '#c53030',
                        borderWidth: 1.8,
                        borderDash: [5, 3],
                        pointRadius: 0,
                        fill: false,
                    },
                ],
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                interaction: { mode: 'index', intersect: false },
                plugins: {
                    legend: { position: 'bottom', labels: { boxWidth: 12, font: { size: 11 } } },
                },
                scales: {
                    y: { beginAtZero: true, grid: { color: '#e6efef' } },
                    x: { grid: { display: false } },
                },
            },
        });
    }

    function renderUltimasLeituras(leituras) {
        const tbody = document.getElementById('tbody-ultimas-leituras');
        if (!leituras.length) {
            tbody.innerHTML = '<tr><td colspan="6" style="text-align:center;color:var(--slate-500)">Nenhuma leitura recente.</td></tr>';
            return;
        }

        tbody.innerHTML = leituras.map((l) => `
            <tr>
                <td>${EcoMining.formatDateTime(l.lido_em)}</td>
                <td><strong>${EcoMining.escapeHtml(l.sensor_codigo)}</strong></td>
                <td>${EcoMining.escapeHtml(l.area_nome)}</td>
                <td>${EcoMining.escapeHtml(EcoMining.labelTipoSensor(l.tipo_sensor))}</td>
                <td><strong>${EcoMining.formatNumber(l.valor)} ${EcoMining.escapeHtml(l.unidade)}</strong></td>
                <td>${EcoMining.badgeClassificacao(l.classificacao)}</td>
            </tr>
        `).join('');
    }

    async function carregarComparativo() {
        const qs = selectedAreaIds.length ? `?areas=${selectedAreaIds.join(',')}` : '';
        const data = await EcoMining.apiFetch(`/api/dashboard/comparativo${qs}`);
        modoMultiploPermitido = Boolean(data.modo_multiplo_permitido);

        const comparativo = data.comparativo || [];
        selectedAreaIds = comparativo.map((c) => c.area_id);

        const badgeRbac = document.getElementById('badge-modo-rbac-comp');
        badgeRbac.style.display = 'inline-flex';
        badgeRbac.textContent = modoMultiploPermitido
            ? 'Comparativo Multi-Área & MTTR'
            : 'Consulta Individual (Técnico)';
        document.getElementById('th-comp-mttr').style.display = modoMultiploPermitido ? '' : 'none';

        renderChipsAreas(data.areas_disponiveis || []);
        renderGraficosComparativo(data.rotulos_evolucao || [], comparativo);
        renderTabelaComparativo(comparativo);
    }

    function renderChipsAreas(areasDisp) {
        const host = document.getElementById('comp-area-chips');
        host.innerHTML = areasDisp.map((a) => {
            const isSel = selectedAreaIds.includes(a.id);
            return `
                <button type="button" class="area-chip ${isSel ? 'selected' : ''}" data-area-id="${a.id}">
                    <span>${isSel ? '✓' : '+'}</span>
                    <span>${EcoMining.escapeHtml(a.nome)}</span>
                </button>
            `;
        }).join('');

        host.querySelectorAll('.area-chip').forEach((btn) => {
            btn.addEventListener('click', async () => {
                const aid = Number(btn.dataset.areaId);
                if (!modoMultiploPermitido) {
                    selectedAreaIds = [aid];
                } else if (selectedAreaIds.includes(aid)) {
                    if (selectedAreaIds.length === 1) return;
                    selectedAreaIds = selectedAreaIds.filter((id) => id !== aid);
                } else {
                    selectedAreaIds.push(aid);
                }
                await carregarComparativo();
            });
        });
    }

    function renderGraficosComparativo(rotulos, comparativo) {
        const ctxIqa = document.getElementById('chart-comp-iqa').getContext('2d');
        if (chartCompIqa) chartCompIqa.destroy();

        chartCompIqa = new Chart(ctxIqa, {
            type: 'line',
            data: {
                labels: rotulos,
                datasets: comparativo.map((item, idx) => ({
                    label: item.nome,
                    data: item.evolucao_iqa,
                    borderColor: PALETA_SERIES[idx % PALETA_SERIES.length],
                    backgroundColor: 'transparent',
                    borderWidth: 2.3,
                    pointRadius: 3,
                    tension: 0.28,
                })),
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                scales: { y: { min: 0, max: 100 } },
                plugins: { legend: { position: 'bottom', labels: { boxWidth: 12, font: { size: 11 } } } },
            },
        });

        const ctxAl = document.getElementById('chart-comp-alertas').getContext('2d');
        if (chartCompAlertas) chartCompAlertas.destroy();

        const labelsAreas = comparativo.map((c) => (c.nome.length > 22 ? `${c.nome.slice(0, 22)}…` : c.nome));
        chartCompAlertas = new Chart(ctxAl, {
            type: 'bar',
            data: {
                labels: labelsAreas,
                datasets: [
                    {
                        label: 'Críticos',
                        data: comparativo.map((c) => c.alertas_severidade.Alerta || 0),
                        backgroundColor: '#c53030',
                    },
                    {
                        label: 'Atenção',
                        data: comparativo.map((c) => c.alertas_severidade.Atencao || 0),
                        backgroundColor: '#d69e2e',
                    },
                    {
                        label: '% Reflorestado',
                        data: comparativo.map((c) => c.percentual_reflorestado || 0),
                        backgroundColor: '#14785F',
                    },
                ],
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                plugins: { legend: { position: 'bottom', labels: { boxWidth: 12, font: { size: 11 } } } },
            },
        });
    }

    function renderTabelaComparativo(comparativo) {
        const tbody = document.getElementById('tbody-comp-metricas');
        tbody.innerHTML = comparativo.map((c) => `
            <tr>
                <td><strong>${EcoMining.escapeHtml(c.nome)}</strong></td>
                <td><strong style="color:${EcoMining.corIqa(c.iqa_atual)}">${EcoMining.formatNumber(c.iqa_atual, 1)} (${EcoMining.escapeHtml(c.iqa_categoria)})</strong></td>
                <td>
                    <span class="badge badge-alerta">Crítico: ${c.alertas_severidade.Alerta}</span>
                    <span class="badge badge-atencao">Atenção: ${c.alertas_severidade.Atencao}</span>
                </td>
                <td><strong>${EcoMining.formatNumber(c.percentual_reflorestado, 1)}%</strong></td>
                ${modoMultiploPermitido
                    ? `<td><strong>${EcoMining.formatNumber(c.mttr_horas, 2)} h</strong></td>`
                    : ''}
            </tr>
        `).join('');
    }

    document.addEventListener('DOMContentLoaded', async () => {
        document.getElementById('sel-serie-tipo').addEventListener('change', renderGraficoTemporal);

        const btnOp = document.getElementById('tab-btn-operacional');
        const btnComp = document.getElementById('tab-btn-comparativo');
        const paneOp = document.getElementById('pane-operacional');
        const paneComp = document.getElementById('pane-comparativo');

        btnOp.addEventListener('click', () => {
            btnOp.classList.add('active');
            btnComp.classList.remove('active');
            paneOp.style.display = 'flex';
            paneComp.style.display = 'none';
            document.getElementById('badge-modo-rbac-comp').style.display = 'none';
        });

        btnComp.addEventListener('click', async () => {
            btnComp.classList.add('active');
            btnOp.classList.remove('active');
            paneOp.style.display = 'none';
            paneComp.style.display = 'flex';
            await carregarComparativo();
        });

        const user = await EcoMining.initShell({
            activePage: 'dashboard',
            title: 'Dashboard',
            onRefresh: carregarDashboard,
        });

        if (user && user.perfil === 'tecnico') {
            btnComp.textContent = 'Análise da Área';
        }
    });
})();
