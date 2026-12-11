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
        aplicarFiltroTabela();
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

    const ICON_EDIT = '<svg width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z"></path></svg>';
    const ICON_LOCK_CLOSED = '<svg width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z"></path></svg>';
    const ICON_LOCK_OPEN = '<svg width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M8 11V7a4 4 0 118 0m-4 8v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2z"></path></svg>';
    const ICON_TRASH = '<svg width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"></path></svg>';

    function renderTabela(lista) {
        const current = EcoMining.getUser();
        const tbody = document.getElementById('tbody-usuarios');

        if (!lista.length) {
            tbody.innerHTML = '<tr><td colspan="6" style="text-align:center;color:var(--slate-500)">Nenhum usuário encontrado.</td></tr>';
            return;
        }

        tbody.innerHTML = lista.map((u) => {
            const isSelf = current && current.id === u.id;
            const toggleLabel = u.ativo ? 'Bloquear' : 'Ativar';
            const toggleIcon = u.ativo ? ICON_LOCK_CLOSED : ICON_LOCK_OPEN;
            return `
                <tr>
                    <td><strong>${EcoMining.escapeHtml(u.nome)}</strong></td>
                    <td>${EcoMining.escapeHtml(u.email)}</td>
                    <td><span class="badge badge-info" style="text-transform:uppercase">${EcoMining.escapeHtml(u.perfil)}</span></td>
                    <td>${u.ativo ? '<span class="badge badge-normal">Ativo</span>' : '<span class="badge badge-offline">Bloqueado</span>'}</td>
                    <td>${EcoMining.formatDateTime(u.ultimo_login)}</td>
                    <td>
                        <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center">
                            <button type="button" class="btn btn-secondary btn-icon btn-usr-edit" data-id="${u.id}" title="Editar" aria-label="Editar">${ICON_EDIT}</button>
                            ${!isSelf ? `
                                <button type="button" class="btn btn-secondary btn-icon btn-usr-toggle" data-id="${u.id}" title="${toggleLabel}" aria-label="${toggleLabel}">${toggleIcon}</button>
                                <button type="button" class="btn btn-danger btn-icon btn-usr-del" data-id="${u.id}" title="Excluir" aria-label="Excluir">${ICON_TRASH}</button>
                            ` : ''}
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
        document.getElementById('usr-role-hint').innerHTML = DESCRICAO_PERFIL[u.perfil] || '';
        EcoMining.openModal('modal-usuario-crud');
        setTimeout(() => document.getElementById('usr-nome').focus(), 40);
    }

    function resetarFormulario() {
        document.getElementById('form-cadastro-usuario').reset();
        document.getElementById('usr-id').value = '';
        const senhaInput = document.getElementById('usr-senha');
        senhaInput.required = true;
        document.getElementById('lbl-usr-senha').textContent = 'Senha inicial (mín. 6 dígitos) *';
        document.getElementById('usr-form-title').textContent = 'Novo Usuário';
        document.getElementById('btn-usr-submit').textContent = 'Cadastrar Usuário';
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
        if (!confirm('Confirma a exclusão definitiva deste usuário?')) return;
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

        document.getElementById('btn-novo-usuario').addEventListener('click', () => {
            resetarFormulario();
            EcoMining.openModal('modal-usuario-crud');
            setTimeout(() => document.getElementById('usr-nome').focus(), 40);
        });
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
                EcoMining.closeModal('modal-usuario-crud');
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
            title: 'Usuários',
            allowedRoles: ['admin'],
            onRefresh: carregarUsuarios,
        });
    });
})();
