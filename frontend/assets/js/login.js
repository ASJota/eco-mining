(() => {
    (async () => {
        try {
            const res = await fetch('/api/auth/me', { credentials: 'same-origin', cache: 'no-store' });
            const data = await res.json();
            if (data && data.autenticado) {
                window.location.replace(data.rota_inicial || '/pages/dashboard.html?v=4.7');
            }
        } catch {
        }
    })();

    const btnToggle = document.getElementById('btn-toggle-senha');
    if (btnToggle) {
        btnToggle.addEventListener('click', () => {
            const input = document.getElementById('senha');
            input.type = input.type === 'password' ? 'text' : 'password';
        });
    }

    const form = document.getElementById('form-login');
    if (form) {
        form.addEventListener('submit', async (e) => {
            e.preventDefault();
            const errEl = document.getElementById('login-error');
            const btn = document.getElementById('btn-submit-login');
            errEl.style.display = 'none';
            btn.disabled = true;

            try {
                const resp = await fetch('/api/auth/login', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    credentials: 'same-origin',
                    body: JSON.stringify({
                        email: document.getElementById('email').value.trim(),
                        senha: document.getElementById('senha').value,
                    }),
                });
                const payload = await resp.json();
                if (!resp.ok) {
                    throw new Error(payload.mensagem || 'Não foi possível autenticar.');
                }
                window.location.replace(payload.redirect || '/pages/dashboard.html?v=4.7');
            } catch (err) {
                errEl.textContent = err.message;
                errEl.style.display = 'block';
                btn.disabled = false;
            }
        });
    }
})();
