(() => {
    let sensoresCache = [];
    let chartSensor = null;
    let activeTab = 'sensores';
    let snsPickerMap = null;
    let snsPickerMarker = null;

    function initSensorPickerMap(lat = -6.065, lon = -50.15) {
        if (typeof L === 'undefined') return;
        const nLat = Number.isFinite(Number(lat)) ? Number(lat) : -6.065;
        const nLon = Number.isFinite(Number(lon)) ? Number(lon) : -50.15;

        if (!snsPickerMap) {
            snsPickerMap = L.map('sns-picker-map', { zoomControl: true }).setView([nLat, nLon], 13);
            L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
                attribution: 'Tiles © Esri',
            }).addTo(snsPickerMap);
            snsPickerMarker = L.marker([nLat, nLon], { draggable: true }).addTo(snsPickerMap);

            const syncInputs = (ll) => {
                document.getElementById('sns-lat').value = Number(ll.lat).toFixed(6);
                document.getElementById('sns-lon').value = Number(ll.lng).toFixed(6);
            };
            snsPickerMap.on('click', (e) => {
                snsPickerMarker.setLatLng(e.latlng);
                syncInputs(e.latlng);
            });
            snsPickerMarker.on('dragend', () => syncInputs(snsPickerMarker.getLatLng()));
        } else {
            snsPickerMarker.setLatLng([nLat, nLon]);
            snsPickerMap.setView([nLat, nLon], 13);
        }

        setTimeout(() => snsPickerMap && snsPickerMap.invalidateSize(), 180);
    }

    async function atualizarAbaAtiva() {
        await carregarSensores();
        const user = EcoMining.getUser();
        if (!user) return;

        if (activeTab === 'limites' && ['gestor', 'admin'].includes(user.perfil)) {
            await carregarLimites();
        }
        if (user.perfil === 'admin') {
            await popularAreasSelectAdmin();
        }
    }

    async function carregarSensores() {
        const tipo = document.getElementById('flt-iot-tipo').value;
        const status = document.getElementById('flt-iot-status').value;

        const qs = new URLSearchParams();
        if (tipo) qs.set('tipo_sensor', tipo);
        if (status) qs.set('status', status);

        const data = await EcoMining.apiFetch(`/api/sensores?${qs.toString()}`);
        sensoresCache = data.sensores || [];
        renderGrade(sensoresCache);

        const selSim = document.getElementById('sim-custom-sensor');
        if (selSim && sensoresCache.length) {
            selSim.innerHTML = sensoresCache.map((s) => `
                <option value="${s.id}">${EcoMining.escapeHtml(s.codigo)} — ${EcoMining.escapeHtml(s.nome)} (${EcoMining.escapeHtml(s.unidade || '')})</option>
            `).join('');
        }
    }

    async function popularAreasSelectAdmin() {
        const selArea = document.getElementById('sns-area');
        if (!selArea || selArea.options.length > 0) return;
        const data = await EcoMining.apiFetch('/api/areas');
        selArea.innerHTML = (data.areas || []).map((a) => `
            <option value="${a.id}">${EcoMining.escapeHtml(a.nome)}</option>
        `).join('');
    }

    function renderGrade(lista) {
        const host = document.getElementById('grid-sensores-iot');
        const user = EcoMining.getUser();
        const isAdmin = user && user.perfil === 'admin';

        if (!lista.length) {
            host.innerHTML = '<div class="card"><div class="card-body">Nenhum sensor encontrado.</div></div>';
            return;
        }

        const iconeTipo = (tipo) => {
            if (tipo === 'turbidez') {
                return '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2.69l5.66 5.66a8 8 0 1 1-11.31 0z"/></svg>';
            }
            if (tipo === 'qualidade_ar') {
                return '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17.7 7.7a2.5 2.5 0 1 1 1.8 4.3H2"/><path d="M9.6 4.6A2 2 0 1 1 11 8H2"/><path d="M12.6 19.4A2 2 0 1 0 14 16H2"/></svg>';
            }
            if (tipo === 'ruido') {
                return '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/></svg>';
            }
            return '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 14.76V3.5a2.5 2.5 0 0 0-5 0v11.26a4.5 4.5 0 1 0 5 0z"/></svg>';
        };

        host.innerHTML = lista.map((s) => {
            const bat = Number(s.bateria_pct || 0);
            const corBat = bat > 45 ? '#14785F' : bat > 18 ? '#d97706' : '#c53030';
            const isOffline = s.status_operacional === 'Offline';
            const clsCard = isOffline
                ? 'sensor-card--offline'
                : s.ultima_classificacao === 'Alerta'
                    ? 'sensor-card--alerta'
                    : s.ultima_classificacao === 'Atenção'
                        ? 'sensor-card--atencao'
                        : '';

            const bodyHtml = isOffline
                ? '<div class="sensor-offline-box">Sem comunicação no momento.<br>Consulte o histórico para ver as últimas leituras.</div>'
                : `
                        <div class="sensor-metric-box">
                            <div>
                                <div class="sensor-metric-label">${EcoMining.escapeHtml(EcoMining.labelTipoSensor(s.tipo_sensor))}</div>
                                <div class="sensor-metric-value">
                                    ${s.ultimo_valor !== null ? `${EcoMining.formatNumber(s.ultimo_valor)}<span class="sensor-metric-unit">${EcoMining.escapeHtml(s.unidade || '')}</span>` : '—'}
                                </div>
                            </div>
                            ${EcoMining.badgeClassificacao(s.ultima_classificacao)}
                        </div>

                        <div class="sensor-meta-row">
                            <span>Bateria</span>
                            <div class="sensor-battery">
                                <div class="sensor-battery-bar">
                                    <div class="sensor-battery-fill" style="width:${Math.min(100, bat)}%;background:${corBat}"></div>
                                </div>
                                <span style="color:${corBat}">${EcoMining.formatNumber(bat, 0)}%</span>
                            </div>
                        </div>
                    `;

            return `
                <article class="card sensor-card ${clsCard}">
                    <div class="sensor-card-header">
                        <div class="sensor-code-wrap">
                            <span class="sensor-type-icon" aria-hidden="true">${iconeTipo(s.tipo_sensor)}</span>
                            <div style="min-width:0">
                                <div class="sensor-code" title="${EcoMining.escapeHtml(s.nome)}">${EcoMining.escapeHtml(s.nome)}</div>
                            </div>
                        </div>
                        ${EcoMining.badgeStatusSensor(s.status_operacional)}
                    </div>

                    <div class="sensor-card-body">
                        ${bodyHtml}
                    </div>

                    <div class="sensor-card-footer">
                        <button type="button" class="btn btn-secondary btn-sm btn-hist-sensor" data-id="${s.id}">Histórico</button>
                        ${isAdmin ? `
                            <div class="sensor-card-actions">
                                <button type="button" class="btn btn-secondary btn-icon btn-edit-sns" data-id="${s.id}" title="Editar sensor" aria-label="Editar sensor">
                                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
                                </button>
                                <button type="button" class="btn btn-icon btn-icon-white btn-del-sns" data-id="${s.id}" title="Excluir sensor" aria-label="Excluir sensor">
                                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/><line x1="10" y1="11" x2="10" y2="17"/><line x1="14" y1="11" x2="14" y2="17"/></svg>
                                </button>
                            </div>
                        ` : ''}
                    </div>
                </article>
            `;
        }).join('');

        host.querySelectorAll('.btn-hist-sensor').forEach((btn) => {
            btn.addEventListener('click', () => abrirHistoricoSensor(Number(btn.dataset.id)));
        });

        host.querySelectorAll('.btn-edit-sns').forEach((btn) => {
            btn.addEventListener('click', () => abrirEdicaoSensor(Number(btn.dataset.id)));
        });

        host.querySelectorAll('.btn-del-sns').forEach((btn) => {
            btn.addEventListener('click', async () => {
                const ok = await EcoMining.confirmar({
                    titulo: 'Excluir sensor',
                    mensagem: 'Deseja remover este sensor virtual permanentemente?',
                    textoConfirmar: 'Excluir',
                });
                if (!ok) return;
                try {
                    await EcoMining.apiFetch(`/api/sensores/${btn.dataset.id}`, { method: 'DELETE' });
                    EcoMining.toast('Sensor removido.');
                    await carregarSensores();
                } catch (err) {
                    EcoMining.toast(err.message, 'erro');
                }
            });
        });
    }

    async function abrirHistoricoSensor(sensorId) {
        const sensor = sensoresCache.find((s) => s.id === sensorId);
        if (!sensor) return;

        document.getElementById('modal-sensor-titulo').textContent = sensor.nome;
        EcoMining.openModal('modal-sensor-hist');

        const data = await EcoMining.apiFetch(`/api/telemetria?sensor_id=${sensorId}&limit=20`);
        let leituras = data.leituras || [];
        if (!leituras.length && sensor.ultimo_valor !== null && sensor.ultimo_valor !== undefined) {
            leituras = [{
                lido_em: sensor.ultima_leitura_em || new Date().toISOString(),
                valor: sensor.ultimo_valor,
                unidade: sensor.unidade || '',
                bateria_pct: sensor.bateria_pct ?? 0,
                classificacao: sensor.ultima_classificacao || 'Normal',
            }];
        }

        EcoMining.paginarTabela({
            tbodyId: 'tbody-sensor-detalhe',
            itens: leituras,
            perPage: 10,
            emptyHtml: '<tr><td colspan="4" style="text-align:center;color:var(--slate-500)">Nenhuma leitura registrada.</td></tr>',
            renderLinha: (l) => `
                <tr>
                    <td>${EcoMining.formatDateTime(l.lido_em)}</td>
                    <td><strong>${EcoMining.formatNumber(l.valor)} ${EcoMining.escapeHtml(l.unidade)}</strong></td>
                    <td>${EcoMining.formatNumber(l.bateria_pct, 0)}%</td>
                    <td>${EcoMining.badgeClassificacao(l.classificacao)}</td>
                </tr>
            `,
        });

        const asc = leituras.slice().reverse();
        const ctx = document.getElementById('chart-sensor-detalhe').getContext('2d');
        if (chartSensor) chartSensor.destroy();

        chartSensor = new Chart(ctx, {
            type: 'line',
            data: {
                labels: asc.map((l) => new Date(l.lido_em).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })),
                datasets: [{
                    label: `${sensor.codigo} (${sensor.unidade || ''})`,
                    data: asc.map((l) => Number(l.valor)),
                    borderColor: '#14785F',
                    backgroundColor: 'rgba(20, 120, 95, 0.12)',
                    fill: true,
                    tension: 0.25,
                }],
            },
            options: { responsive: true, maintainAspectRatio: false },
        });
    }

    async function abrirEdicaoSensor(id) {
        await popularAreasSelectAdmin();
        const s = sensoresCache.find((x) => x.id === id);
        if (!s) return;

        document.getElementById('modal-sns-titulo').textContent = `Editar ${s.nome}`;
        document.getElementById('sns-id').value = String(s.id);
        document.getElementById('sns-nome').value = s.nome;
        document.getElementById('sns-tipo').value = s.tipo_sensor;
        document.getElementById('sns-area').value = String(s.area_id);
        document.getElementById('sns-lat').value = s.latitude;
        document.getElementById('sns-lon').value = s.longitude;
        EcoMining.openModal('modal-sensor-crud');
        initSensorPickerMap(s.latitude, s.longitude);
    }

    let limitesCache = [];

    function preencherCamposParametro(id) {
        const item = limitesCache.find((l) => l.id === id) || limitesCache[0];
        if (!item) return;
        document.getElementById('prm-ideal').value = item.valor_ideal;
        document.getElementById('prm-atencao').value = item.limite_atencao;
        document.getElementById('prm-alerta').value = item.limite_alerta;
        document.getElementById('prm-sla-atencao').value = item.sla_atencao_horas;
        document.getElementById('prm-sla-alerta').value = item.sla_alerta_horas;
    }

    async function carregarLimites() {
        const data = await EcoMining.apiFetch('/api/limites');
        limitesCache = data.limites || [];
        const sel = document.getElementById('sel-param-indicador');
        if (!sel || !limitesCache.length) return;

        const atual = Number(sel.value) || limitesCache[0].id;
        sel.innerHTML = limitesCache.map((l) => `
            <option value="${l.id}" ${l.id === atual ? 'selected' : ''}>
                ${EcoMining.escapeHtml(l.indicador)} (${EcoMining.escapeHtml(l.unidade)})
            </option>
        `).join('');

        preencherCamposParametro(Number(sel.value));
    }

    function trocarAba(tabId) {
        activeTab = tabId;
        document.querySelectorAll('[data-iot-tab]').forEach((btn) => {
            btn.classList.toggle('active', btn.dataset.iotTab === tabId);
        });
        document.getElementById('pane-iot-sensores').style.display = tabId === 'sensores' ? 'flex' : 'none';
        document.getElementById('pane-iot-limites').style.display = tabId === 'limites' ? 'flex' : 'none';
        document.getElementById('pane-iot-simulador').style.display = tabId === 'simulador' ? 'flex' : 'none';
        document.getElementById('iot-sensores-controls').style.display = tabId === 'sensores' ? 'flex' : 'none';

        if (tabId === 'limites') carregarLimites();
    }

    document.addEventListener('DOMContentLoaded', async () => {
        document.getElementById('flt-iot-tipo').addEventListener('change', carregarSensores);
        document.getElementById('flt-iot-status').addEventListener('change', carregarSensores);

        document.querySelectorAll('[data-iot-tab]').forEach((btn) => {
            btn.addEventListener('click', () => trocarAba(btn.dataset.iotTab));
        });

        document.getElementById('btn-novo-sensor').addEventListener('click', async () => {
            await popularAreasSelectAdmin();
            document.getElementById('modal-sns-titulo').textContent = 'Novo Sensor Virtual';
            document.getElementById('form-sensor-crud').reset();
            document.getElementById('sns-id').value = '';
            EcoMining.openModal('modal-sensor-crud');
            initSensorPickerMap(-6.065, -50.15);
        });

        const atualizarPinoPorInputs = () => {
            if (!snsPickerMap || !snsPickerMarker) return;
            const lat = Number(document.getElementById('sns-lat').value);
            const lon = Number(document.getElementById('sns-lon').value);
            if (Number.isFinite(lat) && Number.isFinite(lon)) {
                snsPickerMarker.setLatLng([lat, lon]);
                snsPickerMap.panTo([lat, lon]);
            }
        };
        document.getElementById('sns-lat').addEventListener('change', atualizarPinoPorInputs);
        document.getElementById('sns-lon').addEventListener('change', atualizarPinoPorInputs);

        document.getElementById('sel-param-indicador').addEventListener('change', (e) => {
            preencherCamposParametro(Number(e.target.value));
        });

        document.getElementById('form-parametro-unico').addEventListener('submit', async (e) => {
            e.preventDefault();
            const id = Number(document.getElementById('sel-param-indicador').value);
            if (!id) return;
            try {
                const res = await EcoMining.apiFetch(`/api/limites/${id}`, {
                    method: 'PUT',
                    body: {
                        valor_ideal: Number(document.getElementById('prm-ideal').value),
                        limite_atencao: Number(document.getElementById('prm-atencao').value),
                        limite_alerta: Number(document.getElementById('prm-alerta').value),
                        sla_atencao_horas: Number(document.getElementById('prm-sla-atencao').value),
                        sla_alerta_horas: Number(document.getElementById('prm-sla-alerta').value),
                    },
                });
                EcoMining.toast(res.mensagem);
                await carregarLimites();
            } catch (err) {
                EcoMining.toast(err.message, 'erro');
            }
        });

        document.getElementById('form-sensor-crud').addEventListener('submit', async (e) => {
            e.preventDefault();
            const id = document.getElementById('sns-id').value;
            const body = {
                nome: document.getElementById('sns-nome').value.trim(),
                tipo_sensor: document.getElementById('sns-tipo').value,
                area_id: Number(document.getElementById('sns-area').value),
                latitude: Number(document.getElementById('sns-lat').value),
                longitude: Number(document.getElementById('sns-lon').value),
            };
            try {
                if (id) {
                    await EcoMining.apiFetch(`/api/sensores/${id}`, { method: 'PUT', body });
                    EcoMining.toast('Sensor atualizado.');
                } else {
                    await EcoMining.apiFetch('/api/sensores', { method: 'POST', body });
                    EcoMining.toast('Sensor cadastrado.');
                }
                EcoMining.closeModal('modal-sensor-crud');
                await carregarSensores();
            } catch (err) {
                EcoMining.toast(err.message, 'erro');
            }
        });

        document.querySelectorAll('.btn-cenario').forEach((btn) => {
            btn.addEventListener('click', async () => {
                btn.disabled = true;
                try {
                    const res = await EcoMining.apiFetch('/api/admin/simulador/cenario', {
                        method: 'POST',
                        body: { cenario: btn.dataset.cenario },
                    });
                    const outEl = document.getElementById('sim-console-output');
                    if (outEl) outEl.textContent = `[${new Date().toLocaleTimeString('pt-BR')}] ${res.mensagem}`;
                    EcoMining.toast(res.mensagem);
                    const cardTitle = btn.closest('.sim-card')?.querySelector('h4')?.textContent?.trim() || 'Cenário Simulado';
                    localStorage.setItem('ecomining_sim_alerta_popup', JSON.stringify({
                        titulo: cardTitle,
                        mensagem: res.mensagem,
                        ts: Date.now(),
                    }));
                    await carregarSensores();
                } catch (err) {
                    EcoMining.toast(err.message, 'erro');
                } finally {
                    btn.disabled = false;
                }
            });
        });

        document.getElementById('form-injecao-custom')?.addEventListener('submit', async (e) => {
            e.preventDefault();
            try {
                const res = await EcoMining.apiFetch('/api/admin/simulador/cenario', {
                    method: 'POST',
                    body: {
                        cenario: 'customizado',
                        sensor_id: Number(document.getElementById('sim-custom-sensor').value),
                        valor: Number(document.getElementById('sim-custom-valor').value),
                    },
                });
                const outEl = document.getElementById('sim-console-output');
                    if (outEl) outEl.textContent = `[${new Date().toLocaleTimeString('pt-BR')}] ${res.mensagem}`;
                EcoMining.toast(res.mensagem);
                document.getElementById('sim-custom-valor').value = '';
                await carregarSensores();
            } catch (err) {
                EcoMining.toast(err.message, 'erro');
            }
        });

        const user = await EcoMining.initShell({
            activePage: 'iot',
            title: 'Sensores',
            onRefresh: atualizarAbaAtiva,
        });

        if (user && ['gestor', 'admin'].includes(user.perfil)) {
            document.getElementById('iot-tabs-bar').style.display = 'inline-flex';
            document.getElementById('tab-iot-limites').style.display = 'inline-block';
        }
        if (user && user.perfil === 'admin') {
            document.getElementById('tab-iot-simulador').style.display = 'inline-block';
            document.getElementById('btn-novo-sensor').style.display = 'inline-flex';
        }
    });
})();
