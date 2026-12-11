/**
 * EcoMining IoT — Tela Dedicada de Cadastro e Gestao de Usuarios (Exclusivo Admin)
 */
(() => {
    let usuariosCache = [];

    const DESCRICAO_PERFIL = {
        tecnico: '<strong>Técnico:</strong> opera ações SLA, checklist, fotos e vistorias.',
        gestor: '<strong>Gestor:</strong> áreas, limites, comparativo MTTR, homologação e relatórios.',
        admin: '<strong>Admin:</strong> acesso total, gestão de usuários, sensores e simulador IoT.',
    };

    async function carregarUsuarios() {
        const data = await EcoMining.apiFetch('/api/admin/usuarios');
        usuariosCache = data.usuarios || [];
        renderKpis(usuariosCache);
        aplicarFiltroTabela();
    }

    function renderKpis(lista) {
        const tecnicos = lista.filter((u) => u.perfil === 'tecnico').length;
        const gestores = lista.filter((u) => u.perfil === 'gestor').length;
        const admins = lista.filter((u) => u.perfil === 'admin').length;
        const ativos = lista.filter((u) => u.ativo).length;

        document.getElementById('usr-kpis').innerHTML = `
            <div class="kpi-card">
                <p class="kpi-label">Total de Contas</p>
                <p class="kpi-value">${lista.length}</p>
                <p class="kpi-meta">${ativos} ativas</p>
            </div>
            <div class="kpi-card">
                <p class="kpi-label">Técnicos</p>
                <p class="kpi-value">${tecnicos}</p>
                <p class="kpi-meta">Operação de campo</p>
            </div>
            <div class="kpi-card">
                <p class="kpi-label">Gestores</p>
                <p class="kpi-value">${gestores}</p>
                <p class="kpi-meta">Governança & SLA</p>
            </div>
            <div class="kpi-card">
                <p class="kpi-label">Administradores</p>
                <p class="kpi-value">${admins}</p>
                <p class="kpi-meta">Engenharia & acessos</p>
            </div>
        `;
    }

    function aplicarFiltroTabela() {
        const termo = document.getElementById('flt-usr-busca').value.trim().toLowerCase();
        const perfil = document.getElementById('flt-usr-perfil').value;

        const filtrados = usuariosCache.filter((u) => {
            const matchPerfil = !perfil || u.perfil === perfil;
            const matchBusca = !termo
                || u.nome.toLowerCase().includes(termo)
                || u.email.toLowerCase().includes(termo);
            return matchPerfil && matchBusca;
        });

        renderTabela(filtrados);
    }

    function renderTabela(lista) {
        const current = EcoMining.getUser();
        const tbody = document.getElementById('tbody-usuarios');

        if (!lista.length) {
            tbody.innerHTML = '<tr><td colspan="6" style="text-align:center;color:var(--slate-500)">Nenhum usuário encontrado.</td></tr>';
            return;
        }

        tbody.innerHTML = lista.map((u) => {
            const isSelf = current && current.id === u.id;
            return `
                <tr>
                    <td><strong>${EcoMining.escapeHtml(u.nome)}</strong></td>
                    <td>${EcoMining.escapeHtml(u.email)}</td>
                    <td><span class="badge badge-info" style="text-transform:uppercase">${EcoMining.escapeHtml(u.perfil)}</span></td>
                    <td>${u.ativo ? '<span class="badge badge-normal">Ativo</span>' : '<span class="badge badge-offline">Bloqueado</span>'}</td>
                    <td>${EcoMining.formatDateTime(u.ultimo_login)}</td>
                    <td>
                        <div style="display:flex;gap:6px;flex-wrap:wrap">
                            <button type="button" class="btn btn-secondary btn-sm btn-usr-edit" data-id="${u.id}">Editar</button>
                            ${!isSelf ? `
                                <button type="button" class="btn btn-secondary btn-sm btn-usr-toggle" data-id="${u.id}">
                                    ${u.ativo ? 'Bloquear' : 'Ativar'}
                                </button>
                                <button type="button" class="btn btn-danger btn-sm btn-usr-del" data-id="${u.id}">Excluir</button>
                            ` : '<span class="badge badge-neutral">Sua conta</span>'}
                        </div>
                    </td>
                </tr>
            `;
        }).join('');

        tbody.querySelectorAll('.btn-usr-edit').forEach((btn) => {
            btn.addEventListener('click', () => preencherFormularioEdicao(Number(btn.dataset.id)));
        });

        tbody.querySelectorAll('.btn-usr-toggle').forEach((btn) => {
            btn.addEventListener('click', () => alternarStatusAtivo(Number(btn.dataset.id)));
        });

        tbody.querySelectorAll('.btn-usr-del').forEach((btn) => {
            btn.addEventListener('click', () => removerUsuario(Number(btn.dataset.id)));
        });
    }

    function preencherFormularioEdicao(id) {
        const u = usuariosCache.find((x) => x.id === id);
        if (!u) return;

        document.getElementById('usr-id').value = String(u.id);
        document.getElementById('usr-nome').value = u.nome;
        document.getElementById('usr-email').value = u.email;
        document.getElementById('usr-perfil').value = u.perfil;
        document.getElementById('usr-ativo').value = u.ativo ? '1' : '0';

        const senhaInput = document.getElementById('usr-senha');
        senhaInput.value = '';
        senhaInput.required = false;
        document.getElementById('lbl-usr-senha').textContent = 'Nova senha (opcional ao editar)';

        document.getElementById('usr-form-title').textContent = `Editando: ${u.nome}`;
        document.getElementById('btn-usr-submit').textContent = 'Salvar Alterações';
        document.getElementById('btn-usr-limpar').style.display = 'inline-flex';
        document.getElementById('usr-role-hint').innerHTML = DESCRICAO_PERFIL[u.perfil] || '';
        document.getElementById('usr-nome').focus();
    }

    function resetarFormulario() {
        document.getElementById('form-cadastro-usuario').reset();
        document.getElementById('usr-id').value = '';
        const senhaInput = document.getElementById('usr-senha');
        senhaInput.required = true;
        document.getElementById('lbl-usr-senha').textContent = 'Senha inicial (mín. 6 dígitos) *';
        document.getElementById('usr-form-title').textContent = 'Novo Usuário';
        document.getElementById('btn-usr-submit').textContent = 'Cadastrar Usuário';
        document.getElementById('btn-usr-limpar').style.display = 'none';
        document.getElementById('usr-role-hint').innerHTML = DESCRICAO_PERFIL.tecnico;
    }

    async function alternarStatusAtivo(id) {
        const u = usuariosCache.find((x) => x.id === id);
        if (!u) return;
        try {
            await EcoMining.apiFetch(`/api/admin/usuarios/${id}`, {
                method: 'PUT',
                body: {
                    nome: u.nome,
                    email: u.email,
                    perfil: u.perfil,
                    ativo: !u.ativo,
                    senha: '',
                },
            });
            EcoMining.toast(u.ativo ? 'Usuário bloqueado.' : 'Usuário ativado.');
            await carregarUsuarios();
        } catch (err) {
            EcoMining.toast(err.message, 'erro');
        }
    }

    async function removerUsuario(id) {
        const ok = await EcoMining.confirmar({
            titulo: 'Excluir usuário',
            mensagem: 'Confirma a exclusão definitiva deste usuário?',
            textoConfirmar: 'Excluir',
        });
        if (!ok) return;
        try {
            await EcoMining.apiFetch(`/api/admin/usuarios/${id}`, { method: 'DELETE' });
            EcoMining.toast('Usuário excluído.');
            if (Number(document.getElementById('usr-id').value) === id) {
                resetarFormulario();
            }
            await carregarUsuarios();
        } catch (err) {
            EcoMining.toast(err.message, 'erro');
        }
    }

    document.addEventListener('DOMContentLoaded', () => {
        document.getElementById('usr-perfil').addEventListener('change', (e) => {
            document.getElementById('usr-role-hint').innerHTML = DESCRICAO_PERFIL[e.target.value] || '';
        });

        document.getElementById('btn-usr-limpar').addEventListener('click', resetarFormulario);
        document.getElementById('flt-usr-busca').addEventListener('input', aplicarFiltroTabela);
        document.getElementById('flt-usr-perfil').addEventListener('change', aplicarFiltroTabela);

        document.getElementById('form-cadastro-usuario').addEventListener('submit', async (e) => {
            e.preventDefault();
            const id = document.getElementById('usr-id').value;
            const btn = document.getElementById('btn-usr-submit');
            btn.disabled = true;

            const body = {
                nome: document.getElementById('usr-nome').value.trim(),
                email: document.getElementById('usr-email').value.trim(),
                perfil: document.getElementById('usr-perfil').value,
                ativo: document.getElementById('usr-ativo').value === '1',
                senha: document.getElementById('usr-senha').value,
            };

            try {
                if (id) {
                    await EcoMining.apiFetch(`/api/admin/usuarios/${id}`, { method: 'PUT', body });
                    EcoMining.toast('Usuário atualizado com sucesso.');
                } else {
                    await EcoMining.apiFetch('/api/admin/usuarios', { method: 'POST', body });
                    EcoMining.toast('Usuário cadastrado com sucesso.');
                }
                resetarFormulario();
                await carregarUsuarios();
            } catch (err) {
                EcoMining.toast(err.message, 'erro');
            } finally {
                btn.disabled = false;
            }
        });

        EcoMining.initShell({
            activePage: 'usuarios',
            title: 'Usuários & Perfis',
            allowedRoles: ['admin'],
            onRefresh: carregarUsuarios,
        });
    });
})();
