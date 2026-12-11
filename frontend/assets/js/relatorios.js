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

    function renderTelemetria(leituras) {
        EcoMining.paginarTabela({
            tbodyId: 'tbody-rel-telemetria',
            itens: leituras,
            perPage: 10,
            emptyHtml: '<tr><td colspan="5" style="text-align:center;color:var(--slate-500)">Nenhum registro encontrado.</td></tr>',
            renderLinha: (l) => `
                <tr>
                    <td>${EcoMining.formatDateTime(l.lido_em)}</td>
                    <td><strong>${EcoMining.escapeHtml(l.sensor_codigo)}</strong></td>
                    <td>${EcoMining.escapeHtml(l.area_nome)}</td>
                    <td><strong>${EcoMining.formatNumber(l.valor)} ${EcoMining.escapeHtml(l.unidade)}</strong></td>
                    <td>${EcoMining.badgeClassificacao(l.classificacao)}</td>
                </tr>
            `,
        });
    }

    function renderAuditoria(logs) {
        EcoMining.paginarTabela({
            tbodyId: 'tbody-auditoria',
            itens: logs,
            perPage: 10,
            emptyHtml: '<tr><td colspan="6" style="text-align:center;color:var(--slate-500)">Nenhum log encontrado.</td></tr>',
            renderLinha: (log) => `
                <tr>
                    <td>${EcoMining.formatDateTime(log.criado_em)}</td>
                    <td><strong>${EcoMining.escapeHtml(log.usuario_nome)}</strong></td>
                    <td><span class="badge badge-neutral">${EcoMining.escapeHtml(log.usuario_perfil)}</span></td>
                    <td>${EcoMining.escapeHtml(log.modulo)}</td>
                    <td>${EcoMining.escapeHtml(log.acao)}</td>
                    <td><code style="font-size:11px;color:var(--slate-600)">${EcoMining.escapeHtml(log.detalhes ? JSON.stringify(log.detalhes) : '—')}</code></td>
                </tr>
            `,
        });
    }

    function renderDisparosExternos(disparos) {
        EcoMining.paginarTabela({
            tbodyId: 'tbody-disparos-auditoria',
            itens: disparos,
            perPage: 10,
            emptyHtml: '<tr><td colspan="5" style="text-align:center;color:var(--slate-500)">Nenhum disparo externo registrado.</td></tr>',
            renderLinha: (d) => {
                const statusLimpo = String(d.status_envio || 'Enviado').replace(/Simulado\s*\/?\s*/gi, '').trim() || 'Enviado';
                return `
                <tr>
                    <td>${EcoMining.formatDateTime(d.criado_em)}</td>
                    <td><span class="badge badge-info">${EcoMining.escapeHtml(d.canal)}</span></td>
                    <td><strong>${EcoMining.escapeHtml(d.destinatario)}</strong></td>
                    <td>${EcoMining.escapeHtml(d.area_nome || `Alerta #${d.alerta_id || '-'}`)}</td>
                    <td><span class="badge badge-normal">${EcoMining.escapeHtml(statusLimpo)}</span></td>
                </tr>
            `;
            },
        });
    }

    function descreverFiltrosPdf() {
        const areaSel = document.getElementById('rel-area');
        const tipoSel = document.getElementById('rel-tipo');
        const clsSel = document.getElementById('rel-class');
        const ini = document.getElementById('rel-inicio').value;
        const fim = document.getElementById('rel-fim').value;

        const partes = [];
        if (areaSel && areaSel.value) {
            partes.push(`Área: ${areaSel.options[areaSel.selectedIndex]?.textContent || areaSel.value}`);
        }
        if (tipoSel && tipoSel.value) {
            partes.push(`Sensor: ${tipoSel.options[tipoSel.selectedIndex]?.textContent || tipoSel.value}`);
        }
        if (clsSel && clsSel.value) {
            partes.push(`Classificação: ${clsSel.options[clsSel.selectedIndex]?.textContent || clsSel.value}`);
        }
        if (ini || fim) {
            partes.push(`Período: ${ini || '...'} até ${fim || '...'}`);
        }

        return partes.length ? partes.join(' • ') : 'Todos os registros (sem filtros restritivos)';
    }

    function badgeClassificacaoPdf(classificacao) {
        const cls = String(classificacao || 'Normal');
        if (cls === 'Alerta' || cls === 'Critica') {
            return `<span class="pill pill-danger">${EcoMining.escapeHtml(cls)}</span>`;
        }
        if (cls === 'Atencao') {
            return '<span class="pill pill-warn">Atenção</span>';
        }
        return `<span class="pill pill-ok">${EcoMining.escapeHtml(cls)}</span>`;
    }

    function badgeStatusAcaoPdf(status) {
        const s = String(status || 'Pendente');
        if (s === 'Concluida') return '<span class="pill pill-ok">Concluída</span>';
        if (s === 'Em curso') return '<span class="pill pill-warn">Em curso</span>';
        return '<span class="pill pill-neutral">Pendente</span>';
    }

    function emitirRelatorioPdf() {
        if (!dadosRelatorio) {
            EcoMining.toast('Aguarde o carregamento dos dados antes de emitir o PDF.', 'erro');
            return;
        }

        const win = window.open('', '_blank', 'width=1024,height=800');
        if (!win) {
            window.print();
            return;
        }

        const areas = dadosRelatorio.areas || [];
        const leituras = dadosRelatorio.leituras || [];
        const acoes = dadosRelatorio.acoes || [];
        const usuario = typeof EcoMining.getUser === 'function' ? EcoMining.getUser() : null;
        const emitidoEm = new Date().toLocaleString('pt-BR');

        const alertas = leituras.filter((l) => l.classificacao === 'Alerta').length;
        const atencoes = leituras.filter((l) => l.classificacao === 'Atencao').length;
        const concluidas = acoes.filter((a) => a.status === 'Concluida').length;
        const homologadas = acoes.filter((a) => a.validado_gestor).length;
        const iqaMedio = areas.length
            ? areas.reduce((acc, a) => acc + Number(a.iqa_atual || 0), 0) / areas.length
            : 0;

        const linhasAreas = areas.length
            ? areas.map((a) => {
                const iqa = Number(a.iqa_atual || 0);
                const corIqa = EcoMining.corIqa(iqa);
                const pctRefl = Math.max(0, Math.min(100, Number(a.percentual_reflorestado || 0)));
                return `
                    <tr>
                        <td><strong>${EcoMining.escapeHtml(a.nome)}</strong></td>
                        <td>${EcoMining.escapeHtml(EcoMining.labelTipoArea(a.tipo))}</td>
                        <td class="num">${EcoMining.formatNumber(a.area_total_ha)} ha</td>
                        <td>
                            <div class="progress-wrap">
                                <div class="progress-track"><div class="progress-fill" style="width:${pctRefl.toFixed(1)}%"></div></div>
                                <span class="progress-text">${EcoMining.formatNumber(pctRefl, 1)}%</span>
                            </div>
                        </td>
                        <td>
                            <span class="iqa-badge" style="color:${corIqa};border-color:${corIqa}33;background:${corIqa}14">
                                ${EcoMining.formatNumber(iqa, 1)} · ${EcoMining.escapeHtml(a.iqa_categoria)}
                            </span>
                        </td>
                    </tr>
                `;
            }).join('')
            : '<tr><td colspan="5" class="empty-cell">Nenhuma área monitorada encontrada.</td></tr>';

        const leiturasExibidas = leituras.slice(0, 30);
        const linhasLeituras = leiturasExibidas.length
            ? leiturasExibidas.map((l) => `
                <tr>
                    <td class="mono">${EcoMining.formatDateTime(l.lido_em)}</td>
                    <td class="mono"><strong>${EcoMining.escapeHtml(l.sensor_codigo)}</strong></td>
                    <td>${EcoMining.escapeHtml(l.area_nome)}</td>
                    <td class="num"><strong>${EcoMining.formatNumber(l.valor)}</strong> <span class="unit">${EcoMining.escapeHtml(l.unidade)}</span></td>
                    <td>${badgeClassificacaoPdf(l.classificacao)}</td>
                </tr>
            `).join('')
            : '<tr><td colspan="5" class="empty-cell">Nenhuma leitura de telemetria encontrada para os filtros aplicados.</td></tr>';

        const acoesExibidas = acoes.slice(0, 15);
        const secaoAcoes = acoesExibidas.length
            ? `
                <section class="section">
                    <div class="section-head">
                        <h2>3. Ações Corretivas & Homologação</h2>
                        <span class="section-meta">${acoesExibidas.length} de ${acoes.length} registro(s)</span>
                    </div>
                    <table>
                        <thead>
                            <tr>
                                <th>Ação</th>
                                <th>Área</th>
                                <th>Responsável</th>
                                <th>Status</th>
                                <th>Homologação</th>
                            </tr>
                        </thead>
                        <tbody>
                            ${acoesExibidas.map((ac) => `
                                <tr>
                                    <td><strong>${EcoMining.escapeHtml(ac.titulo || `Ação #${ac.id}`)}</strong></td>
                                    <td>${EcoMining.escapeHtml(ac.area_nome || '—')}</td>
                                    <td>${EcoMining.escapeHtml(ac.responsavel_nome || '—')}</td>
                                    <td>${badgeStatusAcaoPdf(ac.status)}</td>
                                    <td>${ac.validado_gestor ? '<span class="pill pill-ok">Homologada</span>' : '<span class="pill pill-neutral">Aguardando</span>'}</td>
                                </tr>
                            `).join('')}
                        </tbody>
                    </table>
                </section>
            `
            : '';

        const html = `
            <!DOCTYPE html>
            <html lang="pt-BR">
            <head>
                <meta charset="UTF-8" />
                <title>Relatório Ambiental EcoMining — ${EcoMining.escapeHtml(emitidoEm)}</title>
                <style>
                    @page {
                        size: A4;
                        margin: 13mm 14mm 15mm 14mm;
                    }
                    * {
                        box-sizing: border-box;
                        -webkit-print-color-adjust: exact !important;
                        print-color-adjust: exact !important;
                    }
                    body {
                        font-family: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Arial, sans-serif;
                        color: #1f3a36;
                        background: #ffffff;
                        margin: 0;
                        padding: 18px;
                        font-size: 11.5px;
                        line-height: 1.45;
                    }
                    .sheet {
                        max-width: 900px;
                        margin: 0 auto;
                    }
                    .print-toolbar {
                        display: flex;
                        justify-content: flex-end;
                        gap: 8px;
                        margin-bottom: 14px;
                    }
                    .btn-tool {
                        border: 1px solid #C8D7D2;
                        background: #ffffff;
                        color: #143732;
                        padding: 7px 14px;
                        border-radius: 7px;
                        font-size: 12px;
                        font-weight: 600;
                        cursor: pointer;
                    }
                    .btn-tool.primary {
                        background: #14785F;
                        border-color: #14785F;
                        color: #ffffff;
                    }
                    .report-header {
                        background: linear-gradient(135deg, #143732 0%, #14785F 100%);
                        color: #ffffff;
                        border-radius: 12px;
                        padding: 20px 24px;
                        display: flex;
                        justify-content: space-between;
                        align-items: center;
                        gap: 18px;
                        margin-bottom: 14px;
                    }
                    .brand-block {
                        display: flex;
                        align-items: center;
                        gap: 14px;
                    }
                    .brand-mark {
                        width: 44px;
                        height: 44px;
                        border-radius: 10px;
                        background: rgba(255, 255, 255, 0.14);
                        border: 1px solid rgba(255, 255, 255, 0.25);
                        display: flex;
                        align-items: center;
                        justify-content: center;
                        flex-shrink: 0;
                    }
                    .report-eyebrow {
                        font-size: 9.5px;
                        text-transform: uppercase;
                        letter-spacing: 0.1em;
                        color: #bfe8dc;
                        font-weight: 600;
                        margin: 0 0 3px;
                    }
                    .report-header h1 {
                        margin: 0;
                        font-size: 19px;
                        font-weight: 700;
                        letter-spacing: -0.01em;
                    }
                    .report-sub {
                        margin: 3px 0 0;
                        font-size: 11px;
                        color: #dcefeb;
                    }
                    .meta-box {
                        background: rgba(15, 43, 39, 0.45);
                        border: 1px solid rgba(255, 255, 255, 0.18);
                        border-radius: 8px;
                        padding: 10px 13px;
                        font-size: 10.5px;
                        min-width: 225px;
                        text-align: right;
                    }
                    .meta-box div + div {
                        margin-top: 3px;
                    }
                    .meta-label {
                        color: #b7ded3;
                    }
                    .filters-bar {
                        background: #F0F5F5;
                        border: 1px solid #C8D7D2;
                        border-left: 4px solid #14785F;
                        border-radius: 8px;
                        padding: 9px 13px;
                        margin-bottom: 16px;
                        font-size: 11px;
                        color: #35524d;
                    }
                    .filters-bar strong {
                        color: #143732;
                    }
                    .kpi-grid {
                        display: grid;
                        grid-template-columns: repeat(4, 1fr);
                        gap: 10px;
                        margin-bottom: 18px;
                    }
                    .kpi-box {
                        background: #ffffff;
                        border: 1px solid #C8D7D2;
                        border-top: 3px solid #14785F;
                        border-radius: 9px;
                        padding: 11px 13px;
                    }
                    .kpi-box.alert {
                        border-top-color: #c53030;
                    }
                    .kpi-label {
                        font-size: 9.5px;
                        text-transform: uppercase;
                        letter-spacing: 0.06em;
                        color: #63807b;
                        font-weight: 600;
                        margin: 0 0 4px;
                    }
                    .kpi-val {
                        font-size: 19px;
                        font-weight: 700;
                        color: #143732;
                        margin: 0;
                    }
                    .kpi-box.alert .kpi-val {
                        color: #c53030;
                    }
                    .kpi-foot {
                        font-size: 10px;
                        color: #63807b;
                        margin: 3px 0 0;
                    }
                    .section {
                        margin-bottom: 18px;
                    }
                    .section-head {
                        display: flex;
                        justify-content: space-between;
                        align-items: baseline;
                        border-bottom: 2px solid #14785F;
                        padding-bottom: 5px;
                        margin-bottom: 9px;
                    }
                    .section-head h2 {
                        margin: 0;
                        font-size: 13px;
                        font-weight: 700;
                        color: #143732;
                        text-transform: uppercase;
                        letter-spacing: 0.03em;
                    }
                    .section-meta {
                        font-size: 10.5px;
                        color: #63807b;
                        font-weight: 500;
                    }
                    table {
                        width: 100%;
                        border-collapse: collapse;
                        border: 1px solid #C8D7D2;
                        border-radius: 8px;
                        overflow: hidden;
                    }
                    thead th {
                        background: #143732;
                        color: #ffffff;
                        font-size: 10px;
                        font-weight: 600;
                        text-transform: uppercase;
                        letter-spacing: 0.04em;
                        padding: 8px 9px;
                        text-align: left;
                    }
                    tbody tr {
                        break-inside: avoid;
                    }
                    tbody tr:nth-child(even) {
                        background: #F6FAFA;
                    }
                    tbody td {
                        padding: 7px 9px;
                        border-top: 1px solid #dce7e3;
                        vertical-align: middle;
                        font-size: 11px;
                    }
                    .num {
                        text-align: right;
                        font-variant-numeric: tabular-nums;
                        white-space: nowrap;
                    }
                    .mono {
                        font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
                        font-size: 10.5px;
                        white-space: nowrap;
                    }
                    .unit {
                        color: #63807b;
                        font-size: 10px;
                    }
                    .empty-cell {
                        text-align: center;
                        color: #63807b;
                        padding: 16px;
                    }
                    .progress-wrap {
                        display: flex;
                        align-items: center;
                        gap: 7px;
                    }
                    .progress-track {
                        flex: 1;
                        height: 7px;
                        background: #e3ece9;
                        border-radius: 999px;
                        overflow: hidden;
                        min-width: 60px;
                    }
                    .progress-fill {
                        height: 100%;
                        background: #14785F;
                        border-radius: 999px;
                    }
                    .progress-text {
                        font-size: 10.5px;
                        font-weight: 600;
                        color: #143732;
                        min-width: 38px;
                        text-align: right;
                    }
                    .iqa-badge,
                    .pill {
                        display: inline-block;
                        padding: 2px 8px;
                        border-radius: 999px;
                        font-size: 10px;
                        font-weight: 600;
                        border: 1px solid transparent;
                        white-space: nowrap;
                    }
                    .pill-ok {
                        background: #e3f2ee;
                        color: #14785F;
                        border-color: #b7ddd2;
                    }
                    .pill-warn {
                        background: #fef3c7;
                        color: #975a16;
                        border-color: #f6d58e;
                    }
                    .pill-danger {
                        background: #fde8e8;
                        color: #c53030;
                        border-color: #f8b4b4;
                    }
                    .pill-neutral {
                        background: #edf2f2;
                        color: #4d6a65;
                        border-color: #C8D7D2;
                    }
                    .report-footer {
                        margin-top: 22px;
                        padding-top: 10px;
                        border-top: 1px solid #C8D7D2;
                        display: flex;
                        justify-content: space-between;
                        align-items: center;
                        font-size: 10px;
                        color: #63807b;
                    }
                    @media print {
                        body {
                            padding: 0;
                        }
                        .print-toolbar {
                            display: none !important;
                        }
                    }
                </style>
            </head>
            <body>
                <div class="sheet">
                    <div class="print-toolbar">
                        <button type="button" class="btn-tool" onclick="window.close()">Fechar</button>
                        <button type="button" class="btn-tool primary" onclick="window.print()">Imprimir / Salvar PDF</button>
                    </div>

                    <header class="report-header">
                        <div class="brand-block">
                            <div class="brand-mark">
                                <svg width="24" height="24" fill="none" stroke="#ffffff" stroke-width="2" viewBox="0 0 24 24">
                                    <path stroke-linecap="round" stroke-linejoin="round" d="M12 3c-4.5 2.5-7 6.5-7 10.5A7 7 0 0019 13.5C19 9.5 16.5 5.5 12 3z"></path>
                                    <path stroke-linecap="round" stroke-linejoin="round" d="M12 10v10"></path>
                                </svg>
                            </div>
                            <div>
                                <p class="report-eyebrow">EcoMining IoT • Gestão Ambiental</p>
                                <h1>Relatório Ambiental &amp; Auditoria</h1>
                                <p class="report-sub">Consolidado de áreas monitoradas, IQA, telemetria e conformidade operacional</p>
                            </div>
                        </div>
                        <div class="meta-box">
                            <div><span class="meta-label">Emitido em:</span> <strong>${EcoMining.escapeHtml(emitidoEm)}</strong></div>
                            <div><span class="meta-label">Responsável:</span> <strong>${EcoMining.escapeHtml(usuario?.nome || 'Gestor')}</strong></div>
                            <div><span class="meta-label">Perfil:</span> <strong>${EcoMining.escapeHtml(usuario?.perfil || 'gestor')}</strong></div>
                        </div>
                    </header>

                    <div class="filters-bar">
                        <strong>Escopo / Filtros aplicados:</strong> ${EcoMining.escapeHtml(descreverFiltrosPdf())}
                    </div>

                    <section class="kpi-grid">
                        <div class="kpi-box">
                            <p class="kpi-label">IQA Médio Geral</p>
                            <p class="kpi-val">${EcoMining.formatNumber(iqaMedio, 1)}</p>
                            <p class="kpi-foot">${areas.length} área(s) monitorada(s)</p>
                        </div>
                        <div class="kpi-box">
                            <p class="kpi-label">Amostras Filtradas</p>
                            <p class="kpi-val">${leituras.length}</p>
                            <p class="kpi-foot">${atencoes} em atenção</p>
                        </div>
                        <div class="kpi-box ${alertas > 0 ? 'alert' : ''}">
                            <p class="kpi-label">Leituras Críticas</p>
                            <p class="kpi-val">${alertas}</p>
                            <p class="kpi-foot">Classificação Alerta</p>
                        </div>
                        <div class="kpi-box">
                            <p class="kpi-label">Ações Corretivas</p>
                            <p class="kpi-val">${concluidas}/${acoes.length}</p>
                            <p class="kpi-foot">${homologadas} homologada(s)</p>
                        </div>
                    </section>

                    <section class="section">
                        <div class="section-head">
                            <h2>1. Áreas Monitoradas &amp; IQA</h2>
                            <span class="section-meta">${areas.length} área(s)</span>
                        </div>
                        <table>
                            <thead>
                                <tr>
                                    <th>Área</th>
                                    <th>Tipo</th>
                                    <th class="num">Extensão</th>
                                    <th>Reflorestamento</th>
                                    <th>IQA Atual</th>
                                </tr>
                            </thead>
                            <tbody>${linhasAreas}</tbody>
                        </table>
                    </section>

                    <section class="section">
                        <div class="section-head">
                            <h2>2. Telemetria Auditada</h2>
                            <span class="section-meta">Exibindo ${leiturasExibidas.length} de ${leituras.length} leitura(s)</span>
                        </div>
                        <table>
                            <thead>
                                <tr>
                                    <th>Data / Hora</th>
                                    <th>Sensor</th>
                                    <th>Área</th>
                                    <th class="num">Leitura</th>
                                    <th>Classificação</th>
                                </tr>
                            </thead>
                            <tbody>${linhasLeituras}</tbody>
                        </table>
                    </section>

                    ${secaoAcoes}

                    <footer class="report-footer">
                        <span>EcoMining IoT — Documento gerado para fins de auditoria e governança ambiental</span>
                        <span>Gerado em ${EcoMining.escapeHtml(emitidoEm)}</span>
                    </footer>
                </div>
                <script>
                    window.onload = () => {
                        setTimeout(() => { window.print(); }, 180);
                    };
                <\/script>
            </body>
            </html>
        `;

        win.document.open();
        win.document.write(html);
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
        document.getElementById('btn-export-excel').addEventListener('click', () => {
            if (!dadosRelatorio) {
                EcoMining.toast('Aguarde o carregamento dos dados.', 'erro');
                return;
            }

            const rowsTelemetria = (dadosRelatorio.leituras || []).map((l) => ({
                'Data / Hora': EcoMining.formatDateTime(l.lido_em),
                Sensor: l.sensor_codigo || '',
                'Área': l.area_nome || '',
                Valor: Number(l.valor ?? 0),
                Unidade: l.unidade || '',
                'Classificação': l.classificacao || '',
            }));

            const rowsAuditoria = (dadosRelatorio.auditoria || []).map((log) => ({
                'Data / Hora': EcoMining.formatDateTime(log.criado_em),
                'Usuário': log.usuario_nome || '',
                Perfil: log.usuario_perfil || '',
                'Módulo': log.modulo || '',
                'Operação': log.acao || '',
                Detalhes: log.detalhes ? JSON.stringify(log.detalhes) : '',
            }));

            const rowsDisparos = (dadosRelatorio.disparos_externos || []).map((d) => ({
                'Data / Hora': EcoMining.formatDateTime(d.criado_em),
                Canal: d.canal || '',
                'Destinatário': d.destinatario || '',
                'Área / Alerta': d.area_nome || `Alerta #${d.alerta_id || '-'}`,
                Status: String(d.status_envio || 'Enviado').replace(/Simulado\s*\/?\s*/gi, '').trim() || 'Enviado',
            }));

            if (typeof XLSX !== 'undefined') {
                const wb = XLSX.utils.book_new();
                XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rowsTelemetria), 'ecomining_telemetria');
                XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rowsAuditoria), 'ecomining_auditoria');
                XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rowsDisparos), 'ecomining_disparoexterno');
                XLSX.writeFile(wb, 'ecomining_auditoria.xlsx');
                EcoMining.toast('Planilha exportada com 3 abas.');
                return;
            }

            const escXml = (v) => String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
            const buildSheetXml = (name, rows) => {
                const cols = rows.length ? Object.keys(rows[0]) : ['Sem registros'];
                const header = `<Row>${cols.map((c) => `<Cell><Data ss:Type="String">${escXml(c)}</Data></Cell>`).join('')}</Row>`;
                const body = rows.map((r) => `<Row>${cols.map((c) => `<Cell><Data ss:Type="String">${escXml(r[c])}</Data></Cell>`).join('')}</Row>`).join('');
                return `<Worksheet ss:Name="${escXml(name)}"><Table>${header}${body}</Table></Worksheet>`;
            };
            const xml = `<?xml version="1.0"?><?mso-application progid="Excel.Sheet"?><Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">${buildSheetXml('ecomining_telemetria', rowsTelemetria)}${buildSheetXml('ecomining_auditoria', rowsAuditoria)}${buildSheetXml('ecomining_disparoexterno', rowsDisparos)}</Workbook>`;
            const blob = new Blob([xml], { type: 'application/vnd.ms-excel' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = 'ecomining_auditoria.xls';
            a.click();
            URL.revokeObjectURL(url);
            EcoMining.toast('Planilha exportada com 3 abas.');
        });
        document.getElementById('btn-import-excel').addEventListener('click', () => {
            document.getElementById('input-import-excel').click();
        });
        document.getElementById('input-import-excel').addEventListener('change', async (e) => {
            const file = e.target.files && e.target.files[0];
            if (!file) return;
            try {
                let qtd = 0;
                if (typeof XLSX !== 'undefined' && /\.(xlsx|xls)$/i.test(file.name)) {
                    const buf = await file.arrayBuffer();
                    const wb = XLSX.read(buf, { type: 'array' });
                    wb.SheetNames.forEach((name) => {
                        qtd += XLSX.utils.sheet_to_json(wb.Sheets[name]).length;
                    });
                } else {
                    const text = await file.text();
                    const linhas = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
                    qtd = Math.max(0, linhas.length - 1);
                }
                EcoMining.toast(`Planilha "${file.name}" importada (${qtd} registro(s)).`);
            } catch {
                EcoMining.toast('Não foi possível ler a planilha selecionada.', 'erro');
            } finally {
                e.target.value = '';
            }
        });

        EcoMining.initShell({
            activePage: 'relatorios',
            title: 'Auditoria',
            allowedRoles: ['admin'],
            onRefresh: carregarRelatorios,
        });
    });
})();
