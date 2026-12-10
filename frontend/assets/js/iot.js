/**
 * EcoMining IoT — Central Unificada: Sensores (Todos) | Limites & SLA (Gestor/Admin) | Simulador (Admin)
 */
(() => {
    let sensoresCache = [];
    let chartSensor = null;
    let activeTab = 'sensores';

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

        host.innerHTML = lista.map((s) => {
            const bat = Number(s.bateria_pct || 0);
            const corBat = bat > 45 ? '#14785F' : bat > 18 ? '#b7791f' : '#c53030';

            return `
                <article class="card" style="display:flex;flex-direction:column;justify-content:space-between">
                    <div class="card-body" style="display:flex;flex-direction:column;gap:10px">
                        <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px">
                            <div>
                                <span style="font-size:11px;font-weight:700;color:var(--verde-claro)">${EcoMining.escapeHtml(s.codigo)}</span>
                                <h3 style="margin:2px 0 0;font-size:13.5px;font-weight:700;color:var(--verde-escuro)">${EcoMining.escapeHtml(s.nome)}</h3>
                                <p style="margin:2px 0 0;font-size:11px;color:var(--slate-500)">${EcoMining.escapeHtml(s.area_nome)}</p>
                            </div>
                            ${EcoMining.badgeStatusSensor(s.status_operacional)}
                        </div>

                        <div style="background:var(--fundo-tela);border:1px solid var(--borda-tela);border-radius:9px;padding:9px 11px;display:flex;justify-content:space-between;align-items:center">
                            <div>
                                <span style="font-size:10.5px;color:var(--slate-500);display:block">${EcoMining.escapeHtml(EcoMining.labelTipoSensor(s.tipo_sensor))}</span>
                                <strong style="font-size:18px;color:var(--verde-escuro)">
                                    ${s.ultimo_valor !== null ? `${EcoMining.formatNumber(s.ultimo_valor)} ${EcoMining.escapeHtml(s.unidade || '')}` : '—'}
                                </strong>
                            </div>
                            ${EcoMining.badgeClassificacao(s.ultima_classificacao)}
                        </div>

                        <div>
                            <div style="display:flex;justify-content:space-between;font-size:11px;margin-bottom:4px">
                                <span style="color:var(--slate-600)">Bateria</span>
                                <strong style="color:${corBat}">${EcoMining.formatNumber(bat, 0)}%</strong>
                            </div>
                            <div class="progress-track">
                                <div class="progress-fill" style="width:${Math.min(100, bat)}%;background:${corBat}"></div>
                            </div>
                        </div>
                    </div>

                    <div style="padding:9px 16px;border-top:1px solid var(--slate-100);background:var(--fundo-tela);display:flex;justify-content:space-between;align-items:center;gap:6px">
                        <button type="button" class="btn btn-secondary btn-sm btn-hist-sensor" data-id="${s.id}">Histórico</button>
                        ${isAdmin ? `
                            <div style="display:flex;gap:5px">
                                <button type="button" class="btn btn-secondary btn-sm btn-edit-sns" data-id="${s.id}">Editar</button>
                                <button type="button" class="btn btn-danger btn-sm btn-del-sns" data-id="${s.id}">✕</button>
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
                if (!confirm('Remover este sensor virtual?')) return;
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

        document.getElementById('modal-sensor-titulo').textContent = `${sensor.codigo} — ${sensor.nome}`;
        EcoMining.openModal('modal-sensor-hist');

        const data = await EcoMining.apiFetch(`/api/telemetria?sensor_id=${sensorId}&limit=20`);
        const leituras = data.leituras || [];

        document.getElementById('tbody-sensor-detalhe').innerHTML = leituras.slice(0, 10).map((l) => `
            <tr>
                <td>${EcoMining.formatDateTime(l.lido_em)}</td>
                <td><strong>${EcoMining.formatNumber(l.valor)} ${EcoMining.escapeHtml(l.unidade)}</strong></td>
                <td>${EcoMining.formatNumber(l.bateria_pct, 0)}%</td>
                <td>${EcoMining.badgeClassificacao(l.classificacao)}</td>
            </tr>
        `).join('');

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

        document.getElementById('modal-sns-titulo').textContent = `Editar ${s.codigo}`;
        document.getElementById('sns-id').value = String(s.id);
        document.getElementById('sns-codigo').value = s.codigo;
        document.getElementById('sns-codigo').disabled = true;
        document.getElementById('sns-nome').value = s.nome;
        document.getElementById('sns-tipo').value = s.tipo_sensor;
        document.getElementById('sns-area').value = String(s.area_id);
        document.getElementById('sns-status').value = s.status_operacional;
        document.getElementById('sns-lat').value = s.latitude;
        document.getElementById('sns-lon').value = s.longitude;
        document.getElementById('sns-bateria').value = s.bateria_pct;
        EcoMining.openModal('modal-sensor-crud');
    }

    async function carregarLimites() {
        const data = await EcoMining.apiFetch('/api/limites');
        const limites = data.limites || [];
        const host = document.getElementById('grid-cards-limites');

        host.innerHTML = limites.map((l) => `
            <form class="card form-limite-item" data-id="${l.id}">
                <div class="card-header">
                    <h3 class="card-title">${EcoMining.escapeHtml(l.indicador)} (${EcoMining.escapeHtml(l.unidade)})</h3>
                    <button type="submit" class="btn btn-primary btn-sm">Salvar</button>
                </div>
                <div class="card-body form-grid">
                    <div class="form-group">
                        <label class="form-label">Ideal</label>
                        <input name="valor_ideal" type="number" step="0.1" value="${l.valor_ideal}" class="form-control" required />
                    </div>
                    <div class="form-group">
                        <label class="form-label">Atenção</label>
                        <input name="limite_atencao" type="number" step="0.1" value="${l.limite_atencao}" class="form-control" required />
                    </div>
                    <div class="form-group">
                        <label class="form-label">Alerta</label>
                        <input name="limite_alerta" type="number" step="0.1" value="${l.limite_alerta}" class="form-control" required />
                    </div>
                    <div class="form-group">
                        <label class="form-label">SLA Atenção (h)</label>
                        <input name="sla_atencao_horas" type="number" min="1" value="${l.sla_atencao_horas}" class="form-control" required />
                    </div>
                    <div class="form-group">
                        <label class="form-label">SLA Alerta (h)</label>
                        <input name="sla_alerta_horas" type="number" min="1" value="${l.sla_alerta_horas}" class="form-control" required />
                    </div>
                </div>
            </form>
        `).join('');

        host.querySelectorAll('.form-limite-item').forEach((form) => {
            form.addEventListener('submit', async (e) => {
                e.preventDefault();
                const id = Number(form.dataset.id);
                const fd = new FormData(form);
                try {
                    const res = await EcoMining.apiFetch(`/api/limites/${id}`, {
                        method: 'PUT',
                        body: {
                            valor_ideal: Number(fd.get('valor_ideal')),
                            limite_atencao: Number(fd.get('limite_atencao')),
                            limite_alerta: Number(fd.get('limite_alerta')),
                            sla_atencao_horas: Number(fd.get('sla_atencao_horas')),
                            sla_alerta_horas: Number(fd.get('sla_alerta_horas')),
                        },
                    });
                    EcoMining.toast(res.mensagem);
                } catch (err) {
                    EcoMining.toast(err.message, 'erro');
                }
            });
        });
    }

    function trocarAba(tabId) {
        activeTab = tabId;
        document.querySelectorAll('[data-iot-tab]').forEach((btn) => {
            btn.classList.toggle('active', btn.dataset.iotTab === tabId);
        });
        document.getElementById('pane-iot-sensores').style.display = tabId === 'sensores' ? 'flex' : 'none';
        document.getElementById('pane-iot-limites').style.display = tabId === 'limites' ? 'flex' : 'none';
        document.getElementById('pane-iot-simulador').style.display = tabId === 'simulador' ? 'flex' : 'none';

        if (tabId === 'limites') carregarLimites();
    }

    document.addEventListener('DOMContentLoaded', async () => {
        document.getElementById('flt-iot-tipo').addEventListener('change', carregarSensores);
        document.getElementById('flt-iot-status').addEventListener('change', carregarSensores);

        document.querySelectorAll('[data-iot-tab]').forEach((btn) => {
            btn.addEventListener('click', () => trocarAba(btn.dataset.iotTab));
        });

        document.getElementById('btn-run-watchdog').addEventListener('click', async () => {
            try {
                const res = await EcoMining.apiFetch('/api/sensores/watchdog', { method: 'POST' });
                EcoMining.toast(res.mensagem);
                await carregarSensores();
            } catch (err) {
                EcoMining.toast(err.message, 'erro');
            }
        });

        document.getElementById('btn-novo-sensor').addEventListener('click', async () => {
            await popularAreasSelectAdmin();
            document.getElementById('modal-sns-titulo').textContent = 'Novo Sensor Virtual';
            document.getElementById('form-sensor-crud').reset();
            document.getElementById('sns-id').value = '';
            document.getElementById('sns-codigo').disabled = false;
            EcoMining.openModal('modal-sensor-crud');
        });

        document.getElementById('form-sensor-crud').addEventListener('submit', async (e) => {
            e.preventDefault();
            const id = document.getElementById('sns-id').value;
            const body = {
                codigo: document.getElementById('sns-codigo').value.trim(),
                nome: document.getElementById('sns-nome').value.trim(),
                tipo_sensor: document.getElementById('sns-tipo').value,
                area_id: Number(document.getElementById('sns-area').value),
                status_operacional: document.getElementById('sns-status').value,
                latitude: Number(document.getElementById('sns-lat').value),
                longitude: Number(document.getElementById('sns-lon').value),
                bateria_pct: Number(document.getElementById('sns-bateria').value),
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
                    document.getElementById('sim-console-output').textContent = `[${new Date().toLocaleTimeString('pt-BR')}] ${res.mensagem}`;
                    EcoMining.toast(res.mensagem);
                    await carregarSensores();
                } catch (err) {
                    EcoMining.toast(err.message, 'erro');
                } finally {
                    btn.disabled = false;
                }
            });
        });

        document.getElementById('form-injecao-custom').addEventListener('submit', async (e) => {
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
                document.getElementById('sim-console-output').textContent = `[${new Date().toLocaleTimeString('pt-BR')}] ${res.mensagem}`;
                EcoMining.toast(res.mensagem);
                document.getElementById('sim-custom-valor').value = '';
                await carregarSensores();
            } catch (err) {
                EcoMining.toast(err.message, 'erro');
            }
        });

        const user = await EcoMining.initShell({
            activePage: 'iot',
            title: 'Sensores IoT',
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
