window.EcoMining = (() => {
    let currentUser = null;
    let csrfToken = null;
    let liveIntervalId = null;
    const seenNotifIds = new Set();
    let initialNotifLoaded = false;
    const paginationState = {};

    async function verificarSessaoAtiva() {
        if (window.location.pathname.endsWith('login.html')) return;
        document.documentElement.style.visibility = 'hidden';
        try {
            const resp = await fetch('/api/auth/me', {
                method: 'GET',
                credentials: 'same-origin',
                cache: 'no-store',
            });
            const data = await resp.json().catch(() => null);
            if (!resp.ok || !data || !data.autenticado) {
                window.location.replace('/pages/login.html');
                return;
            }
            csrfToken = data.csrf_token || csrfToken;
            document.documentElement.style.visibility = '';
        } catch {
            window.location.replace('/pages/login.html');
        }
    }

    window.addEventListener('pageshow', (event) => {
        if (event.persisted) {
            verificarSessaoAtiva();
        }
    });

    async function apiUpload(endpoint, formData) {
        const headers = {};
        if (csrfToken) headers['X-CSRF-Token'] = csrfToken;
        const resp = await fetch(endpoint, {
            method: 'POST',
            headers,
            body: formData,
            credentials: 'same-origin',
            cache: 'no-store',
        });
        const payload = await resp.json().catch(() => null);
        if (resp.status === 401) {
            window.location.replace('/pages/login.html');
            throw new Error('Sessão expirada.');
        }
        if (!resp.ok) {
            throw new Error((payload && payload.mensagem) || `Erro HTTP ${resp.status}`);
        }
        return payload;
    }

    async function apiFetch(endpoint, options = {}) {
        const method = String(options.method || 'GET').toUpperCase();
        const isMutating = ['POST', 'PUT', 'PATCH', 'DELETE'].includes(method);
        const config = {
            method,
            headers: {
                ...(options.body ? { 'Content-Type': 'application/json' } : {}),
                ...(isMutating && csrfToken ? { 'X-CSRF-Token': csrfToken } : {}),
                ...(options.headers || {}),
            },
            credentials: 'same-origin',
            cache: 'no-store',
        };

        if (options.body && typeof options.body !== 'string') {
            config.body = JSON.stringify(options.body);
        } else if (typeof options.body === 'string') {
            config.body = options.body;
        }

        const resp = await fetch(endpoint, config);
        const contentType = resp.headers.get('content-type') || '';
        const payload = contentType.includes('application/json') ? await resp.json() : null;

        if (resp.status === 401 && !window.location.pathname.endsWith('login.html')) {
            window.location.replace('/pages/login.html');
            throw new Error('Sessão expirada.');
        }

        if (!resp.ok) {
            throw new Error((payload && payload.mensagem) || `Erro HTTP ${resp.status}`);
        }

        return payload;
    }

    function toast(mensagem, tipo = 'ok') {
        let stack = document.getElementById('toast-stack');
        if (!stack) {
            stack = document.createElement('div');
            stack.id = 'toast-stack';
            stack.className = 'toast-stack';
            document.body.appendChild(stack);
        }

        const el = document.createElement('div');
        el.className = `toast ${tipo === 'erro' ? 'toast-error' : ''}`;
        el.textContent = mensagem;
        stack.appendChild(el);

        setTimeout(() => {
            el.remove();
        }, 4200);
    }

    function escapeHtml(str) {
        if (str === null || str === undefined) return '';
        return String(str)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#039;');
    }

    function formatDateTime(iso) {
        if (!iso) return '—';
        const d = new Date(iso);
        if (Number.isNaN(d.getTime())) return String(iso);
        return d.toLocaleString('pt-BR', {
            day: '2-digit',
            month: '2-digit',
            year: 'numeric',
            hour: '2-digit',
            minute: '2-digit',
        });
    }

    function formatNumber(val, decimals = 2) {
        if (val === null || val === undefined || Number.isNaN(Number(val))) return '—';
        return Number(val).toLocaleString('pt-BR', {
            minimumFractionDigits: decimals,
            maximumFractionDigits: decimals,
        });
    }

    function badgeClassificacao(classificacao) {
        const c = String(classificacao || 'Normal');
        if (c === 'Alerta' || c === 'Watchdog' || c === 'Critica') {
            return `<span class="badge badge-alerta">${escapeHtml(c === 'Atencao' ? 'Atenção' : c)}</span>`;
        }
        if (c === 'Atencao' || c === 'Alta' || c === 'Media') {
            return `<span class="badge badge-atencao">${escapeHtml(c === 'Atencao' ? 'Atenção' : c)}</span>`;
        }
        return `<span class="badge badge-normal">${escapeHtml(c)}</span>`;
    }

    function badgeStatusSensor(status) {
        const s = String(status || 'Online');
        if (s === 'Online') return '<span class="badge badge-online">● Ativo</span>';
        if (s === 'Offline') return '<span class="badge badge-offline">● Offline</span>';
        return '<span class="badge badge-atencao">● Manutenção</span>';
    }

    function badgeStatusAcao(status) {
        if (status === 'Concluida') return '<span class="badge badge-concluida">Concluída</span>';
        if (status === 'Em curso') return '<span class="badge badge-em-curso">Em curso</span>';
        return '<span class="badge badge-pendente">Pendente</span>';
    }

    function formatSla(minutosRestantes, status) {
        if (status === 'Concluida') {
            return '<span class="badge badge-concluida">SLA Concluído</span>';
        }
        if (minutosRestantes === null || minutosRestantes === undefined) return '—';
        const min = Number(minutosRestantes);
        if (min < 0) {
            const atrasoH = Math.abs(Math.round(min / 60));
            return `<span class="badge badge-alerta">SLA Vencido (${atrasoH}h)</span>`;
        }
        if (min < 60) {
            return `<span class="badge badge-atencao">${min} min restantes</span>`;
        }
        const h = Math.floor(min / 60);
        const m = min % 60;
        return `<span class="badge badge-info">${h}h ${m}m restantes</span>`;
    }

    function corIqa(iqa) {
        const v = Number(iqa || 0);
        if (v >= 85) return '#14785F';
        if (v >= 70) return '#14785F';
        if (v >= 50) return '#b7791f';
        return '#c53030';
    }

    function labelTipoSensor(tipo) {
        const map = {
            turbidez: 'Água / Turbidez',
            qualidade_ar: 'Ar / Poeira PM10',
            ruido: 'Ruído Acústico',
            temperatura_foco: 'Foco Térmico / Queimada',
        };
        return map[tipo] || tipo;
    }

    function labelTipoArea(tipo) {
        const map = {
            operacional: 'Lavra Operacional',
            desativada: 'Área Desativada',
            reserva: 'Reserva Florestal',
            ponto_coleta: 'Estação de Coleta',
            borda_urbana: 'Borda Urbana',
        };
        return map[tipo] || tipo;
    }

    /**
     * Regressao linear simples (y = a + b*x) para linha de tendencia em graficos Chart.js.
     */
    function calcularTendenciaLinear(valores) {
        const n = valores.length;
        if (n < 2) return valores.slice();

        let sumX = 0;
        let sumY = 0;
        let sumXY = 0;
        let sumXX = 0;

        for (let i = 0; i < n; i++) {
            const y = Number(valores[i]) || 0;
            sumX += i;
            sumY += y;
            sumXY += i * y;
            sumXX += i * i;
        }

        const denom = n * sumXX - sumX * sumX;
        const slope = denom !== 0 ? (n * sumXY - sumX * sumY) / denom : 0;
        const intercept = (sumY - slope * sumX) / n;

        return valores.map((_, idx) => Number((intercept + slope * idx).toFixed(2)));
    }

    function openModal(id) {
        const el = document.getElementById(id);
        if (el) el.classList.add('open');
    }

    function closeModal(id) {
        const el = document.getElementById(id);
        if (el) el.classList.remove('open');
    }

    function bindModalDismiss() {
        document.querySelectorAll('[data-close-modal]').forEach((btn) => {
            btn.addEventListener('click', () => closeModal(btn.dataset.closeModal));
        });
        document.querySelectorAll('.modal-backdrop').forEach((backdrop) => {
            backdrop.addEventListener('click', (e) => {
                if (e.target === backdrop) backdrop.classList.remove('open');
            });
        });
    }

    const UI_VERSION = '4.7';

    async function initShell({ activePage, title, allowedRoles = ['tecnico', 'gestor', 'admin'], onRefresh = null }) {
        if (window.innerWidth > 980 && localStorage.getItem('ecomining_sidebar_collapsed') === '1') {
            document.body.classList.add('sidebar-collapsed');
        }
        const auth = await apiFetch('/api/auth/me');
        if (!auth.autenticado || !auth.usuario) {
            window.location.replace('/pages/login.html');
            return null;
        }

        currentUser = auth.usuario;
        csrfToken = auth.csrf_token || null;

        if (!allowedRoles.includes(currentUser.perfil)) {
            toast('Seu perfil não possui permissão para acessar este módulo.', 'erro');
            setTimeout(() => {
                window.location.replace('/pages/dashboard.html');
            }, 900);
            return null;
        }

        renderSidebar(activePage);
        renderTopbar(title, currentUser);
        bindModalDismiss();
        atualizarBadgeAlertas();
        atualizarCentralNotificacoes();
        verificarPopupSimulador(activePage);

        if (typeof onRefresh === 'function') {
            await onRefresh();
            liveIntervalId = setInterval(async () => {
                try {
                    await onRefresh(true);
                    atualizarBadgeAlertas();
                    atualizarCentralNotificacoes();
                } catch {
                    // Silencia falha transiente de polling
                }
            }, 14000);
        }

        return currentUser;
    }

    function renderSidebar(activePage) {
        const host = document.getElementById('app-sidebar');
        if (!host || !currentUser) return;

        const isGestorPlus = ['gestor', 'admin'].includes(currentUser.perfil);
        const isAdmin = currentUser.perfil === 'admin';

        const navItems = [
            { group: 'Monitoramento' },
            {
                id: 'dashboard',
                href: '/pages/dashboard.html',
                label: 'Dashboard',
                icon: '<svg width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M9 20l-5.447-2.724A1 1 0 013 16.382V5.618a1 1 0 011.447-.894L9 7m0 13l6-3m-6 3V7m6 10l4.553 2.276A1 1 0 0021 18.382V7.618a1 1 0 00-.553-.894L15 4m0 13V4m0 0L9 7"></path></svg>',
                show: true,
            },
            {
                id: 'reflorestamento',
                href: '/pages/reflorestamento.html',
                label: 'Reflorestamento',
                icon: '<svg width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24"><path d="M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.48 19 2c1 2 2 4.18 2 8 0 5.5-4.78 10-10 10Z"></path><path d="M2 21c0-3 1.85-5.36 5.08-6C9.5 14.52 12 13 13 12"></path></svg>',
                show: true,
            },
            {
                id: 'iot',
                href: '/pages/iot.html',
                label: 'Sensores',
                icon: '<svg width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M8.111 16.404a5.5 5.5 0 017.778 0M12 20h.01m-7.08-7.071c3.904-3.905 10.236-3.905 14.14 0M1.394 9.393c5.857-5.857 15.355-5.857 21.213 0"></path></svg>',
                show: true,
            },
            {
                id: 'alertas-acoes',
                href: '/pages/alertas-acoes.html',
                label: 'Alertas & Ações',
                icon: '<svg width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4"></path></svg>',
                show: true,
                badgeId: 'nav-alert-count',
            },
            { group: 'Gestão', show: isGestorPlus },
            {
                id: 'relatorios',
                href: '/pages/relatorios.html',
                label: 'Auditoria',
                icon: '<svg width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M9 17v-2m3 2v-4m3 4v-6m2 10H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"></path></svg>',
                show: isAdmin,
            },
            {
                id: 'usuarios',
                href: '/pages/usuarios.html',
                label: 'Usuários',
                icon: '<svg width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M12 4.354a4 4 0 110 5.292M15 21H3v-1a6 6 0 0112 0v1zm0 0h6v-1a6 6 0 00-9-5.197M13 7a4 4 0 11-8 0 4 4 0 018 0z"></path></svg>',
                show: isAdmin,
            },
        ];

        const linksHtml = navItems
            .filter((item) => item.show !== false)
            .map((item) => {
                if (item.group) {
                    return `<div class="nav-group-label">${escapeHtml(item.group)}</div>`;
                }
                const activeCls = item.id === activePage ? 'active' : '';
                const badgeHtml = item.badgeId ? `<span id="${item.badgeId}" class="nav-badge" style="display:none">0</span>` : '';
                return `
                    <a href="${item.href}?v=${UI_VERSION}" class="nav-link ${activeCls}" title="${escapeHtml(item.label)}">
                        <span class="nav-link-left">${item.icon}<span class="nav-link-text">${escapeHtml(item.label)}</span></span>
                        ${badgeHtml}
                    </a>
                `;
            })
            .join('');

        host.innerHTML = `
            <div>
                <div class="sidebar-brand">
                    <div class="sidebar-brand-left">
                        <div class="brand-icon">
                            <svg width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                                <path stroke-linecap="round" stroke-linejoin="round" d="M12 3c-4.5 2.5-7 6.5-7 10.5A7 7 0 0019 13.5C19 9.5 16.5 5.5 12 3z"></path>
                                <path stroke-linecap="round" stroke-linejoin="round" d="M12 10v10"></path>
                            </svg>
                        </div>
                        <p class="brand-title">EcoMining</p>
                    </div>
                    <button id="btn-toggle-sidebar" type="button" class="sidebar-collapse-btn" title="Recolher ou expandir menu">
                        <svg width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                            <path stroke-linecap="round" stroke-linejoin="round" d="M15 19l-7-7 7-7"></path>
                        </svg>
                    </button>
                </div>
                <nav class="sidebar-nav">${linksHtml}</nav>
            </div>
            <div class="sidebar-footer">
                <button id="btn-shell-logout" type="button" class="btn btn-logout" title="Sair">
                    <svg width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                        <path stroke-linecap="round" stroke-linejoin="round" d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a2 2 0 01-2 2H6a2 2 0 01-2-2V7a2 2 0 012-2h5a2 2 0 012 2v1"></path>
                    </svg>
                    <span class="btn-logout-text">Sair</span>
                </button>
            </div>
        `;

        document.getElementById('btn-toggle-sidebar')?.addEventListener('click', () => {
            if (window.innerWidth <= 980) {
                host.classList.remove('open');
                return;
            }
            const collapsed = document.body.classList.toggle('sidebar-collapsed');
            localStorage.setItem('ecomining_sidebar_collapsed', collapsed ? '1' : '0');
            setTimeout(() => window.dispatchEvent(new Event('resize')), 240);
        });

        document.getElementById('btn-shell-logout')?.addEventListener('click', async () => {
            try {
                await apiFetch('/api/auth/logout', { method: 'POST' });
            } finally {
                currentUser = null;
                csrfToken = null;
                if (liveIntervalId) {
                    clearInterval(liveIntervalId);
                    liveIntervalId = null;
                }
                sessionStorage.clear();
                window.location.replace('/pages/login.html');
            }
        });
    }

    function renderTopbar(title, user) {
        const host = document.getElementById('app-topbar');
        if (!host) return;

        const inicial = String((user && user.nome) || 'U').trim().charAt(0).toUpperCase();

        host.innerHTML = `
            <div style="display:flex;align-items:center;gap:10px;min-width:0;flex:1">
                <button id="btn-mobile-sidebar" type="button" class="btn btn-secondary btn-sm mobile-nav-btn" aria-label="Abrir menu">☰</button>
                <div class="topbar-title">
                    <h1>${escapeHtml(title)}</h1>
                </div>
            </div>
            <div class="topbar-actions no-print">
                <div class="notif-wrapper">
                    <button id="btn-notif-bell" type="button" class="notif-btn" title="Central de Notificações">
                        <svg width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                            <path stroke-linecap="round" stroke-linejoin="round" d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9"></path>
                        </svg>
                        <span id="notif-bell-count" class="notif-count">0</span>
                    </button>
                    <div id="notif-dropdown" class="notif-dropdown">
                        <div class="notif-dropdown-header">
                            <span>Notificações & Alertas</span>
                            <button id="btn-notif-mark-all" type="button" class="btn btn-primary btn-sm" style="padding:3px 8px;font-size:10.5px">
                                Limpar não lidas
                            </button>
                        </div>
                        <div id="notif-dropdown-list" class="notif-list"></div>
                    </div>
                </div>
                <div class="topbar-user" title="${escapeHtml((user && user.email) || '')}">
                    <span class="topbar-avatar">${escapeHtml(inicial)}</span>
                    <div class="topbar-user-info">
                        <span class="topbar-user-name">${escapeHtml((user && user.nome) || '')}</span>
                        <span class="topbar-role-badge">${escapeHtml((user && user.perfil) || '')}</span>
                    </div>
                </div>
            </div>
        `;

        const bellBtn = document.getElementById('btn-notif-bell');
        const dropEl = document.getElementById('notif-dropdown');
        bellBtn?.addEventListener('click', (ev) => {
            ev.stopPropagation();
            dropEl?.classList.toggle('open');
        });
        document.addEventListener('click', (ev) => {
            if (dropEl && !dropEl.contains(ev.target) && ev.target !== bellBtn) {
                dropEl.classList.remove('open');
            }
        });
        document.getElementById('btn-notif-mark-all')?.addEventListener('click', async () => {
            try {
                await apiFetch('/api/notificacoes/ler', { method: 'POST', body: {} });
                await atualizarCentralNotificacoes();
            } catch {
                // Ignora erro silencioso
            }
        });

        document.getElementById('btn-mobile-sidebar')?.addEventListener('click', (e) => {
            e.stopPropagation();
            document.getElementById('app-sidebar')?.classList.toggle('open');
        });
        document.addEventListener('click', (e) => {
            const sb = document.getElementById('app-sidebar');
            if (sb && sb.classList.contains('open') && !sb.contains(e.target) && !e.target.closest('#btn-mobile-sidebar')) {
                sb.classList.remove('open');
            }
        });
    }

    function isAlertBadgeVisible() {
        return localStorage.getItem('ecomining_show_alert_badge') !== '0';
    }

    function setAlertBadgeVisible(visible) {
        localStorage.setItem('ecomining_show_alert_badge', visible ? '1' : '0');
        atualizarBadgeAlertas();
    }

    async function atualizarBadgeAlertas() {
        const badge = document.getElementById('nav-alert-count');
        if (!badge) return;

        if (!isAlertBadgeVisible()) {
            badge.style.display = 'none';
            return;
        }

        try {
            const data = await apiFetch('/api/acoes');
            const acoes = data.acoes || [];
            const pendentes = acoes.filter((a) => a.status === 'Pendente').length;
            const emCurso = acoes.filter((a) => a.status === 'Em curso').length;
            const abertos = pendentes + emCurso;
            badge.textContent = abertos > 99 ? '99+' : String(abertos);
            badge.style.display = abertos > 0 ? 'inline-block' : 'none';
        } catch {
            // Ignora falha silenciosa
        }
    }

    async function atualizarCentralNotificacoes() {
        try {
            const data = await apiFetch('/api/notificacoes');
            const naoLidas = Number(data.nao_lidas || 0);
            const itens = data.itens || [];

            const cntEl = document.getElementById('notif-bell-count');
            if (cntEl) {
                cntEl.textContent = naoLidas > 99 ? '99+' : String(naoLidas);
                cntEl.style.display = naoLidas > 0 ? 'inline-flex' : 'none';
            }

            // Dispara toast automatico ao detectar novas notificacoes criticas/atribuicoes em tempo real
            itens.forEach((n) => {
                if (!seenNotifIds.has(n.id)) {
                    seenNotifIds.add(n.id);
                    if (initialNotifLoaded && !n.lida) {
                        toast(`🔔 ${n.titulo}`);
                    }
                }
            });
            initialNotifLoaded = true;

            const listEl = document.getElementById('notif-dropdown-list');
            if (!listEl) return;

            if (!itens.length) {
                listEl.innerHTML = '<div style="padding:18px;text-align:center;font-size:12px;color:var(--slate-500)">Nenhuma notificação recente.</div>';
                return;
            }

            listEl.innerHTML = itens.map((n) => `
                <div class="notif-item ${n.lida ? '' : 'unread'}" data-notif-id="${n.id}" data-acao-id="${n.acao_id || ''}">
                    <div style="display:flex;justify-content:space-between;gap:8px;margin-bottom:3px">
                        <strong style="color:var(--verde-escuro)">${escapeHtml(n.titulo)}</strong>
                        <span style="font-size:10.5px;color:var(--slate-500);white-space:nowrap">${formatDateTime(n.criado_em)}</span>
                    </div>
                    <div style="color:var(--slate-700);line-height:1.35">${escapeHtml(n.payload_resumo)}</div>
                </div>
            `).join('');

            listEl.querySelectorAll('.notif-item').forEach((row) => {
                row.addEventListener('click', async () => {
                    const nid = Number(row.dataset.notifId);
                    const aid = row.dataset.acaoId;
                    try {
                        await apiFetch('/api/notificacoes/ler', { method: 'POST', body: { id: nid } });
                    } catch {
                        // Continua navegacao
                    }
                    if (aid) {
                        window.location.href = `/pages/alertas-acoes.html?v=${UI_VERSION}&acao=${encodeURIComponent(aid)}`;
                    } else {
                        await atualizarCentralNotificacoes();
                    }
                });
            });
        } catch {
            // Silencia erro transiente
        }
    }

    function verificarPopupSimulador(activePage) {
        if (!['dashboard', 'alertas-acoes'].includes(activePage)) return;
        const raw = localStorage.getItem('ecomining_sim_alerta_popup');
        if (!raw) return;

        localStorage.removeItem('ecomining_sim_alerta_popup');
        let info = null;
        try {
            info = JSON.parse(raw);
        } catch {
            return;
        }
        if (!info || !info.mensagem) return;
        if (info.ts && (Date.now() - Number(info.ts)) > 15 * 60 * 1000) return;

        let modal = document.getElementById('modal-sim-alerta-popup');
        if (!modal) {
            modal = document.createElement('div');
            modal.id = 'modal-sim-alerta-popup';
            modal.className = 'modal-backdrop';
            modal.innerHTML = `
                <div class="modal-panel sim-alert-panel" role="alertdialog" aria-modal="true">
                    <div class="modal-header sim-alert-header">
                        <h3>Alerta Ambiental Disparado</h3>
                        <button type="button" class="modal-close" id="sim-popup-close" aria-label="Fechar">✕</button>
                    </div>
                    <div class="modal-body" style="gap:16px">
                        <div style="display:flex;align-items:flex-start;gap:12px">
                            <span class="sim-alert-badge" aria-hidden="true">
                                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>
                            </span>
                            <div style="display:flex;flex-direction:column;gap:4px">
                                <strong id="sim-popup-titulo" style="font-size:14px;color:var(--verde-escuro)">Ocorrência Crítica Detectada</strong>
                                <p id="sim-popup-msg" style="margin:0;font-size:13px;color:var(--slate-700);line-height:1.5"></p>
                            </div>
                        </div>
                        ${activePage === 'dashboard' ? `
                            <div style="display:flex;justify-content:center;padding-top:4px">
                                <a href="/pages/alertas-acoes.html?v=4.3" class="btn btn-primary btn-sm">Ir para Alertas & Ações</a>
                            </div>
                        ` : ''}
                    </div>
                </div>
            `;
            document.body.appendChild(modal);
        }

        document.getElementById('sim-popup-titulo').textContent = info.titulo || 'Ocorrência Crítica Detectada';
        document.getElementById('sim-popup-msg').textContent = info.mensagem;
        modal.classList.add('open');

        const fechar = () => modal.classList.remove('open');
        document.getElementById('sim-popup-close').onclick = fechar;
        modal.onclick = (e) => {
            if (e.target === modal) fechar();
        };
    }

    function paginarTabela({ tbodyId, itens = [], renderLinha, perPage = 10, emptyHtml = '', onRender = null }) {
        const tbody = document.getElementById(tbodyId);
        if (!tbody) return;

        const wrap = tbody.closest('.table-wrap');
        let pager = wrap ? wrap.parentElement?.querySelector(`.table-pagination[data-pager-for="${tbodyId}"]`) : null;
        if (!pager && wrap && wrap.parentElement) {
            pager = document.createElement('div');
            pager.className = 'table-pagination';
            pager.dataset.pagerFor = tbodyId;
            wrap.insertAdjacentElement('afterend', pager);
        }

        const total = itens.length;
        if (total === 0) {
            tbody.innerHTML = emptyHtml;
            if (pager) pager.style.display = 'none';
            return;
        }

        const totalPages = Math.max(1, Math.ceil(total / perPage));
        let page = paginationState[tbodyId] || 1;
        if (page > totalPages) page = totalPages;
        if (page < 1) page = 1;
        paginationState[tbodyId] = page;

        const start = (page - 1) * perPage;
        const end = Math.min(total, start + perPage);
        tbody.innerHTML = itens.slice(start, end).map(renderLinha).join('');
        if (typeof onRender === 'function') onRender();

        if (!pager) return;
        if (total <= perPage) {
            pager.style.display = 'none';
            return;
        }

        const pages = [];
        const addPage = (p) => {
            if (!pages.includes(p)) pages.push(p);
        };
        addPage(1);
        for (let i = Math.max(2, page - 1); i <= Math.min(totalPages - 1, page + 1); i++) addPage(i);
        addPage(totalPages);

        let btnsHtml = `<button type="button" class="page-btn" data-page="${page - 1}" ${page === 1 ? 'disabled' : ''} aria-label="Página anterior">‹</button>`;
        let prev = 0;
        pages.forEach((p) => {
            if (prev && p - prev > 1) {
                btnsHtml += '<span style="padding:0 4px;color:var(--slate-500)">…</span>';
            }
            btnsHtml += `<button type="button" class="page-btn ${p === page ? 'active' : ''}" data-page="${p}">${p}</button>`;
            prev = p;
        });
        btnsHtml += `<button type="button" class="page-btn" data-page="${page + 1}" ${page === totalPages ? 'disabled' : ''} aria-label="Próxima página">›</button>`;

        pager.style.display = 'flex';
        pager.innerHTML = `
            <span>Mostrando ${start + 1}–${end} de ${total}</span>
            <div class="table-pagination-btns">${btnsHtml}</div>
        `;

        pager.querySelectorAll('.page-btn[data-page]').forEach((btn) => {
            btn.addEventListener('click', () => {
                const next = Number(btn.dataset.page);
                if (next >= 1 && next <= totalPages && next !== page) {
                    paginationState[tbodyId] = next;
                    paginarTabela({ tbodyId, itens, renderLinha, perPage, emptyHtml, onRender });
                }
            });
        });
    }

    function getUser() {
        return currentUser;
    }

    function confirmar({ titulo = 'Confirmar exclusão', mensagem = 'Tem certeza que deseja continuar?', textoConfirmar = 'Excluir' } = {}) {
        return new Promise((resolve) => {
            let modal = document.getElementById('modal-confirm-ecomining');
            if (!modal) {
                modal = document.createElement('div');
                modal.id = 'modal-confirm-ecomining';
                modal.className = 'modal-backdrop';
                modal.innerHTML = `
                    <div class="modal-panel confirm-modal-panel" role="dialog" aria-modal="true" aria-labelledby="confirm-modal-title">
                        <div class="modal-header confirm-modal-header">
                            <h3 id="confirm-modal-title">Confirmar exclusão</h3>
                            <button type="button" class="modal-close" id="confirm-modal-close" aria-label="Fechar">✕</button>
                        </div>
                        <div class="modal-body" style="gap:16px">
                            <div style="display:flex;align-items:flex-start;gap:12px">
                                <span class="confirm-modal-icon" aria-hidden="true">
                                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/><line x1="10" y1="11" x2="10" y2="17"/><line x1="14" y1="11" x2="14" y2="17"/></svg>
                                </span>
                                <p id="confirm-modal-msg" style="margin:2px 0 0;font-size:13.5px;color:var(--verde-escuro);line-height:1.5"></p>
                            </div>
                            <div class="confirm-modal-actions">
                                <button type="button" id="confirm-modal-ok" class="btn btn-danger btn-sm" style="min-width:120px">Excluir</button>
                            </div>
                        </div>
                    </div>
                `;
                document.body.appendChild(modal);
            }

            const titleEl = document.getElementById('confirm-modal-title');
            const msgEl = document.getElementById('confirm-modal-msg');
            const okBtn = document.getElementById('confirm-modal-ok');
            const closeBtn = document.getElementById('confirm-modal-close');

            titleEl.textContent = titulo;
            msgEl.textContent = mensagem;
            okBtn.textContent = textoConfirmar;
            modal.classList.add('open');

            const cleanup = (res) => {
                modal.classList.remove('open');
                okBtn.onclick = null;
                closeBtn.onclick = null;
                modal.onclick = null;
                document.removeEventListener('keydown', onKey);
                resolve(res);
            };

            const onKey = (e) => {
                if (e.key === 'Escape') cleanup(false);
            };

            okBtn.onclick = () => cleanup(true);
            closeBtn.onclick = () => cleanup(false);
            modal.onclick = (e) => {
                if (e.target === modal) cleanup(false);
            };
            document.addEventListener('keydown', onKey);
        });
    }

    return {
        apiFetch,
        apiUpload,
        toast,
        confirmar,
        paginarTabela,
        escapeHtml,
        formatDateTime,
        formatNumber,
        badgeClassificacao,
        badgeStatusSensor,
        badgeStatusAcao,
        formatSla,
        corIqa,
        labelTipoSensor,
        labelTipoArea,
        calcularTendenciaLinear,
        openModal,
        closeModal,
        initShell,
        atualizarBadgeAlertas,
        isAlertBadgeVisible,
        setAlertBadgeVisible,
        atualizarCentralNotificacoes,
        getUser,
    };
})();
