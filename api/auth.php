<?php

declare(strict_types=1);

require_once __DIR__ . '/../config/database.php';

$method = requireHttpMethod(['GET', 'POST', 'DELETE']);

try {
    startAppSession();

    if ($method === 'GET') {
        $user = currentUser();
        sendJson([
            'autenticado' => $user !== null,
            'usuario' => $user,
        ]);
    }

    if ($method === 'DELETE' || ($_GET['action'] ?? '') === 'logout') {
        $_SESSION = [];
        if (ini_get('session.use_cookies')) {
            $params = session_get_cookie_params();
            setcookie(session_name(), '', time() - 42000, $params['path'], $params['domain'], $params['secure'], $params['httponly']);
        }
        session_destroy();
        sendJson(['mensagem' => 'Sessao encerrada com sucesso.', 'autenticado' => false]);
    }

    $body = readJsonBody();
    if (($body['acao'] ?? '') === 'logout') {
        $_SESSION = [];
        session_destroy();
        sendJson(['mensagem' => 'Sessao encerrada com sucesso.', 'autenticado' => false]);
    }

    $email = strtolower(trim((string) ($body['email'] ?? '')));
    $senha = (string) ($body['senha'] ?? '');

    if ($email === '' || $senha === '') {
        sendError('E-mail e senha sao obrigatorios.', 400);
    }

    $pdo = getDbConnection();
    $stmt = $pdo->prepare(
        'SELECT id, nome, email, senha_hash, perfil
         FROM usuarios
         WHERE LOWER(email) = :email
         LIMIT 1'
    );
    $stmt->execute([':email' => $email]);
    $user = $stmt->fetch();

    if (!$user || !password_verify($senha, $user['senha_hash'])) {
        sendError('Credenciais invalidas. Verifique e-mail e senha.', 401);
    }

    session_regenerate_id(true);
    $sessionUser = [
        'id' => (int) $user['id'],
        'nome' => $user['nome'],
        'email' => $user['email'],
        'perfil' => $user['perfil'],
    ];
    $_SESSION['usuario'] = $sessionUser;

    sendJson([
        'mensagem' => 'Login realizado com sucesso.',
        'autenticado' => true,
        'usuario' => $sessionUser,
    ]);
} catch (Throwable $e) {
    sendError('Erro ao processar autenticacao.', 500, ['detalhe' => $e->getMessage()]);
}
