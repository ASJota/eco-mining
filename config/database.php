<?php

declare(strict_types=1);

/**
 * EcoMining — Configuracao PDO (MySQL / MariaDB) e helpers compartilhados.
 */

if (!function_exists('getDatabaseConfig')) {
    function getDatabaseConfig(): array
    {
        return [
            'host' => getenv('DB_HOST') ?: '127.0.0.1',
            'port' => getenv('DB_PORT') ?: '3306',
            'dbname' => getenv('DB_NAME') ?: 'ecomining',
            'user' => getenv('DB_USER') ?: 'root',
            'password' => getenv('DB_PASS') !== false ? getenv('DB_PASS') : '',
        ];
    }
}

if (!function_exists('getDbConnection')) {
    function getDbConnection(): PDO
    {
        static $pdo = null;

        if ($pdo instanceof PDO) {
            return $pdo;
        }

        $cfg = getDatabaseConfig();
        $dsn = sprintf(
            'mysql:host=%s;port=%s;dbname=%s;charset=utf8mb4',
            $cfg['host'],
            $cfg['port'],
            $cfg['dbname']
        );

        $pdo = new PDO($dsn, $cfg['user'], $cfg['password'], [
            PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
            PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
            PDO::ATTR_EMULATE_PREPARES => false,
        ]);

        return $pdo;
    }
}

if (!function_exists('startAppSession')) {
    function startAppSession(): void
    {
        if (session_status() === PHP_SESSION_NONE) {
            session_name('ecomining_session');
            session_set_cookie_params([
                'lifetime' => 0,
                'path' => '/',
                'httponly' => true,
                'samesite' => 'Lax',
            ]);
            session_start();
        }
    }
}

if (!function_exists('currentUser')) {
    function currentUser(): ?array
    {
        startAppSession();
        return isset($_SESSION['usuario']) && is_array($_SESSION['usuario'])
            ? $_SESSION['usuario']
            : null;
    }
}

if (!function_exists('requireAuth')) {
    function requireAuth(): array
    {
        $user = currentUser();
        if ($user === null) {
            sendError('Autenticacao obrigatoria. Faca login para continuar.', 401);
        }
        return $user;
    }
}

if (!function_exists('requireRole')) {
    function requireRole(array $allowedRoles): array
    {
        $user = requireAuth();
        if (!in_array($user['perfil'] ?? '', $allowedRoles, true)) {
            sendError('Permissao insuficiente para esta operacao.', 403, [
                'perfil_atual' => $user['perfil'] ?? null,
                'perfis_permitidos' => $allowedRoles,
            ]);
        }
        return $user;
    }
}

if (!function_exists('sendJson')) {
    function sendJson(mixed $payload, int $statusCode = 200): never
    {
        http_response_code($statusCode);
        header('Content-Type: application/json; charset=utf-8');
        header('Cache-Control: no-store, no-cache, must-revalidate');

        echo json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        exit;
    }
}

if (!function_exists('sendError')) {
    function sendError(string $message, int $statusCode = 400, array $details = []): never
    {
        $body = [
            'erro' => true,
            'mensagem' => $message,
        ];
        if ($details !== []) {
            $body['detalhes'] = $details;
        }
        sendJson($body, $statusCode);
    }
}

if (!function_exists('readJsonBody')) {
    function readJsonBody(): array
    {
        $raw = file_get_contents('php://input');
        if ($raw === false || trim($raw) === '') {
            sendError('Corpo da requisicao JSON vazio.', 400);
        }

        $decoded = json_decode($raw, true);
        if (!is_array($decoded)) {
            sendError('JSON invalido no corpo da requisicao.', 400);
        }

        return $decoded;
    }
}

if (!function_exists('requireHttpMethod')) {
    function requireHttpMethod(array $allowedMethods): string
    {
        $method = strtoupper($_SERVER['REQUEST_METHOD'] ?? 'GET');
        if ($method === 'OPTIONS') {
            header('Allow: ' . implode(', ', $allowedMethods));
            http_response_code(204);
            exit;
        }

        if (!in_array($method, $allowedMethods, true)) {
            header('Allow: ' . implode(', ', $allowedMethods));
            sendError('Metodo HTTP nao permitido.', 405, ['permitidos' => $allowedMethods]);
        }

        return $method;
    }
}

if (!function_exists('classifyValueByConfig')) {
    /**
     * Classifica um valor numerico contra um limite de atencao e alerta.
     */
    function classifyValueByConfig(float $valor, float $limiteAtencao, float $limiteAlerta): string
    {
        if ($valor >= $limiteAlerta) {
            return 'Alerta';
        }
        if ($valor >= $limiteAtencao) {
            return 'Atencao';
        }
        return 'Normal';
    }
}

if (!function_exists('findLimitConfig')) {
    function findLimitConfig(PDO $pdo, string $indicador): ?array
    {
        $stmt = $pdo->prepare(
            'SELECT id, indicador, unidade, limite_atencao, limite_alerta
             FROM limites_config
             WHERE LOWER(indicador) = LOWER(:indicador)
             LIMIT 1'
        );
        $stmt->execute([':indicador' => trim($indicador)]);
        $row = $stmt->fetch();
        return $row ?: null;
    }
}
