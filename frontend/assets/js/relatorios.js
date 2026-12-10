/**
 * EcoMining IoT — Relatorios & Auditoria Enxuto (Abas Telemetria | Auditoria | Disparos + CSV/PDF)
 */
(() => {
    let dadosRelatorio = null;

    function montarQueryFiltros() {
        const qs = new URLSearchParams();
        const area = document.getElementById('rel-area').value;
        const tipo = document.getElementById('rel-tipo').value;
        const cls = document.getElementById('rel-class').value;
        const ini = document.getElementById('rel-inicio').value;
        const fim = document.getElementById('rel-fim').value;
        const mod = document.getElementById('flt-auditoria-modulo').value;

        if (area) qs.set('area_id', area);
        if (tipo) qs.set('tipo_sensor', tipo);
        if (cls) qs.set('classificacao', cls);
        if (ini) qs.set('data_inicio', ini);
        if (fim) qs.set('data_fim', fim);
        if (mod) qs.set('modulo', mod);

        return qs;
    }

    async function carregarRelatorios() {
        const qs = montarQueryFiltros();
        dadosRelatorio = await EcoMining.apiFetch(`/api/relatorios?${qs.toString()}`);

        popularSelectAreas(dadosRelatorio.areas || []);
        renderKpis(dadosRelatorio.leituras || [], dadosRelatorio.acoes || []);
        renderTelemetria(dadosRelatorio.leituras || []);
        renderAuditoria(dadosRelatorio.auditoria || []);
        renderDisparosExternos(dadosRelatorio.disparos_externos || []);
    }

    function popularSelectAreas(areas) {
        const sel = document.getElementById('rel-area');
        if (sel.options.length > 1) return;
        areas.forEach((a) => {
            const opt = document.createElement('option');
            opt.value = String(a.id);
            opt.textContent = a.nome;
            sel.appendChild(opt);
        });
    }

    function renderKpis(leituras, acoes) {
        const alertas = leituras.filter((l) => l.classificacao === 'Alerta').length;
        const concluidas = acoes.filter((a) => a.status === 'Concluida').length;
        const homologadas = acoes.filter((a) => a.validado_gestor).length;

        document.getElementById('rel-kpis').innerHTML = `
            <div class="kpi-card">
                <p class="kpi-label">Amostras</p>
                <p class="kpi-value">${leituras.length}</p>
            </div>
            <div class="kpi-card">
                <p class="kpi-label">Críticas</p>
                <p class="kpi-value" style="color:var(--danger-600)">${alertas}</p>
            </div>
            <div class="kpi-card">
                <p class="kpi-label">Ações Concluídas</p>
                <p class="kpi-value" style="color:var(--verde-claro)">${concluidas}/${acoes.length}</p>
            </div>
            <div class="kpi-card">
                <p class="kpi-label">Homologadas</p>
                <p class="kpi-value">${homologadas}</p>
            </div>
        `;
    }

    function renderTelemetria(leituras) {
        const tbody = document.getElementById('tbody-rel-telemetria');
        if (!leituras.length) {
            tbody.innerHTML = '<tr><td colspan="5" style="text-align:center;color:var(--slate-500)">Nenhum registro encontrado.</td></tr>';
            return;
        }
        tbody.innerHTML = leituras.slice(0, 60).map((l) => `
            <tr>
                <td>${EcoMining.formatDateTime(l.lido_em)}</td>
                <td><strong>${EcoMining.escapeHtml(l.sensor_codigo)}</strong></td>
                <td>${EcoMining.escapeHtml(l.area_nome)}</td>
                <td><strong>${EcoMining.formatNumber(l.valor)} ${EcoMining.escapeHtml(l.unidade)}</strong></td>
                <td>${EcoMining.badgeClassificacao(l.classificacao)}</td>
            </tr>
        `).join('');
    }

    function renderAuditoria(logs) {
        document.getElementById('tbody-auditoria').innerHTML = logs.slice(0, 60).map((log) => `
            <tr>
                <td>${EcoMining.formatDateTime(log.criado_em)}</td>
                <td><strong>${EcoMining.escapeHtml(log.usuario_nome)}</strong></td>
                <td><span class="badge badge-neutral">${EcoMining.escapeHtml(log.usuario_perfil)}</span></td>
                <td>${EcoMining.escapeHtml(log.modulo)}</td>
                <td>${EcoMining.escapeHtml(log.acao)}</td>
                <td><code style="font-size:11px;color:var(--slate-600)">${EcoMining.escapeHtml(log.detalhes ? JSON.stringify(log.detalhes) : '—')}</code></td>
            </tr>
        `).join('');
    }

    function renderDisparosExternos(disparos) {
        const tbody = document.getElementById('tbody-disparos-auditoria');
        if (!disparos.length) {
            tbody.innerHTML = '<tr><td colspan="5" style="text-align:center;color:var(--slate-500)">Nenhum disparo externo registrado.</td></tr>';
            return;
        }
        tbody.innerHTML = disparos.map((d) => `
            <tr>
                <td>${EcoMining.formatDateTime(d.criado_em)}</td>
                <td><span class="badge badge-info">${EcoMining.escapeHtml(d.canal)}</span></td>
                <td><strong>${EcoMining.escapeHtml(d.destinatario)}</strong></td>
                <td>${EcoMining.escapeHtml(d.area_nome || `Alerta #${d.alerta_id || '-'}`)}</td>
                <td><span class="badge badge-normal">${EcoMining.escapeHtml(d.status_envio)}</span></td>
            </tr>
        `).join('');
    }

    function emitirRelatorioPdf() {
        if (!dadosRelatorio) return;
        const win = window.open('', '_blank', 'width=980,height=760');
        if (!win) {
            window.print();
            return;
        }

        const linhasAreas = (dadosRelatorio.areas || []).map((a) => `
            <tr>
                <td>${EcoMining.escapeHtml(a.nome)}</td>
                <td>${EcoMining.escapeHtml(EcoMining.labelTipoArea(a.tipo))}</td>
                <td>${EcoMining.formatNumber(a.area_total_ha)} ha</td>
                <td>${EcoMining.formatNumber(a.percentual_reflorestado, 1)}%</td>
                <td><b>${EcoMining.formatNumber(a.iqa_atual, 1)} (${EcoMining.escapeHtml(a.iqa_categoria)})</b></td>
            </tr>
        `).join('');

        const linhasLeituras = (dadosRelatorio.leituras || []).slice(0, 30).map((l) => `
            <tr>
                <td>${EcoMining.formatDateTime(l.lido_em)}</td>
                <td>${EcoMining.escapeHtml(l.sensor_codigo)}</td>
                <td>${EcoMining.escapeHtml(l.area_nome)}</td>
                <td>${EcoMining.formatNumber(l.valor)} ${EcoMining.escapeHtml(l.unidade)}</td>
                <td>${EcoMining.escapeHtml(l.classificacao)}</td>
            </tr>
        `).join('');

        win.document.write(`
            <!DOCTYPE html>
            <html lang="pt-BR">
            <head>
                <meta charset="UTF-8" />
                <title>Relatório EcoMining</title>
                <style>
                    body { font-family: Arial, sans-serif; color: #143732; margin: 28px; font-size: 12px; }
                    h1 { color: #143732; margin: 0 0 4px; font-size: 20px; }
                    h2 { color: #143732; font-size: 14px; border-bottom: 2px solid #14785F; padding-bottom: 4px; margin-top: 22px; }
                    table { width: 100%; border-collapse: collapse; margin-top: 8px; }
                    th, td { border: 1px solid #C8D7D2; padding: 6px 8px; text-align: left; }
                    th { background: #F0F5F5; font-size: 11px; text-transform: uppercase; }
                </style>
            </head>
            <body>
                <h1>EcoMining — Relatório Ambiental</h1>
                <p>Emitido em: ${new Date().toLocaleString('pt-BR')}</p>
                <h2>Áreas Monitoradas & IQA</h2>
                <table>
                    <thead><tr><th>Área</th><th>Tipo</th><th>Hectares</th><th>Reflorestado</th><th>IQA</th></tr></thead>
                    <tbody>${linhasAreas}</tbody>
                </table>
                <h2>Telemetria Auditada</h2>
                <table>
                    <thead><tr><th>Data/Hora</th><th>Sensor</th><th>Área</th><th>Leitura</th><th>Status</th></tr></thead>
                    <tbody>${linhasLeituras}</tbody>
                </table>
                <script>window.onload = () => { window.print(); };<\/script>
            </body>
            </html>
        `);
        win.document.close();
    }

    document.addEventListener('DOMContentLoaded', () => {
        document.querySelectorAll('[data-rel-tab]').forEach((btn) => {
            btn.addEventListener('click', () => {
                const tab = btn.dataset.relTab;
                document.querySelectorAll('[data-rel-tab]').forEach((b) => b.classList.toggle('active', b === btn));
                document.getElementById('sec-rel-telemetria').style.display = tab === 'telemetria' ? 'block' : 'none';
                document.getElementById('sec-rel-auditoria').style.display = tab === 'auditoria' ? 'block' : 'none';
                document.getElementById('sec-rel-disparos').style.display = tab === 'disparos' ? 'block' : 'none';
            });
        });

        document.getElementById('btn-aplicar-rel').addEventListener('click', carregarRelatorios);
        document.getElementById('flt-auditoria-modulo').addEventListener('change', carregarRelatorios);
        document.getElementById('btn-export-csv').addEventListener('click', () => {
            window.location.href = `/api/relatorios/exportar-csv?${montarQueryFiltros().toString()}`;
        });
        document.getElementById('btn-export-pdf').addEventListener('click', emitirRelatorioPdf);

        EcoMining.initShell({
            activePage: 'relatorios',
            title: 'Relatórios',
            allowedRoles: ['gestor', 'admin'],
            onRefresh: carregarRelatorios,
        });
    });
})();
