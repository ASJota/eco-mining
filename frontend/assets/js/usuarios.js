(() => {
    let usuariosCache = [];
    let editingUserAtivo = true;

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

    function renderTabela(lista) {
        const tbody = document.getElementById('tbody-usuarios');

        EcoMining.paginarTabela({
            tbodyId: 'tbody-usuarios',
            itens: lista,
            perPage: 10,
            emptyHtml: '<tr><td colspan="6" style="text-align:center;color:var(--slate-500)">Nenhum usuário encontrado.</td></tr>',
            renderLinha: (u) => `
                <tr>
                    <td><strong>${EcoMining.escapeHtml(u.nome)}</strong></td>
                    <td>${EcoMining.escapeHtml(u.email)}</td>
                    <td><span class="badge badge-perfil" style="text-transform:uppercase">${EcoMining.escapeHtml(u.perfil)}</span></td>
                    <td>${u.ativo ? '<span class="badge badge-normal">Ativo</span>' : '<span class="badge badge-offline">Bloqueado</span>'}</td>
                    <td>${EcoMining.formatDateTime(u.ultimo_login)}</td>
                    <td>
                        <div style="display:flex;gap:6px;align-items:center">
                            <button type="button" class="btn btn-secondary btn-icon btn-usr-edit" data-id="${u.id}" title="Editar usuário" aria-label="Editar usuário">
                                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
                            </button>
                            <button type="button" class="btn btn-secondary btn-icon btn-usr-toggle" data-id="${u.id}" title="${u.ativo ? 'Bloquear usuário' : 'Ativar usuário'}" aria-label="${u.ativo ? 'Bloquear usuário' : 'Ativar usuário'}">
                                ${u.ativo
                                    ? '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>'
                                    : '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>'}
                            </button>
                            <button type="button" class="btn btn-icon btn-icon-white btn-usr-del" data-id="${u.id}" title="Excluir usuário" aria-label="Excluir usuário">
                                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/><line x1="10" y1="11" x2="10" y2="17"/><line x1="14" y1="11" x2="14" y2="17"/></svg>
                            </button>
                        </div>
                    </td>
                </tr>
            `,
            onRender: () => {
                tbody.querySelectorAll('.btn-usr-edit').forEach((btn) => {
                    btn.addEventListener('click', () => preencherFormularioEdicao(Number(btn.dataset.id)));
                });

                tbody.querySelectorAll('.btn-usr-toggle').forEach((btn) => {
                    btn.addEventListener('click', () => alternarStatusAtivo(Number(btn.dataset.id)));
                });

                tbody.querySelectorAll('.btn-usr-del').forEach((btn) => {
                    btn.addEventListener('click', () => removerUsuario(Number(btn.dataset.id)));
                });
            },
        });
    }

    function preencherFormularioEdicao(id) {
        const u = usuariosCache.find((x) => x.id === id);
        if (!u) return;

        document.getElementById('usr-id').value = String(u.id);
        document.getElementById('usr-nome').value = u.nome;
        document.getElementById('usr-email').value = u.email;
        document.getElementById('usr-perfil').value = u.perfil;
        editingUserAtivo = Boolean(u.ativo);

        const senhaInput = document.getElementById('usr-senha');
        senhaInput.value = '';
        senhaInput.required = false;
        document.getElementById('lbl-usr-senha').textContent = 'Nova senha (opcional ao editar)';

        document.getElementById('usr-form-title').textContent = `Editando: ${u.nome}`;
        document.getElementById('btn-usr-submit').textContent = 'Salvar Alterações';
        document.getElementById('usr-role-hint').innerHTML = DESCRICAO_PERFIL[u.perfil] || '';
        EcoMining.openModal('modal-usuario-crud');
        document.getElementById('usr-nome').focus();
    }

    function resetarFormulario() {
        document.getElementById('form-cadastro-usuario').reset();
        document.getElementById('usr-id').value = '';
        editingUserAtivo = true;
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

        document.getElementById('btn-novo-usuario').addEventListener('click', () => {
            resetarFormulario();
            EcoMining.openModal('modal-usuario-crud');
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
                ativo: id ? editingUserAtivo : true,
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
                EcoMining.closeModal('modal-usuario-crud');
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
