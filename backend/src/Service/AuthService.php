<?php

declare(strict_types=1);

namespace EcoMining\Service;

use EcoMining\Config\HttpResponse;
use EcoMining\Domain\Usuario;
use EcoMining\Repository\AuditoriaRepository;
use EcoMining\Repository\UsuarioRepository;
use InvalidArgumentException;
use RuntimeException;

/**
 * Servico de Autenticacao Segura (password_hash / sessoes PHP) e RBAC em 3 Niveis.
 */
final class AuthService
{
    public function __construct(
        private UsuarioRepository $usuarioRepo,
        private AuditoriaRepository $auditoriaRepo
    ) {
    }

    public static function iniciarSessao(): void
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

    public function login(string $email, string $senha): array
    {
        self::iniciarSessao();

        $emailLimpo = strtolower(trim($email));
        if ($emailLimpo === '' || $senha === '') {
            throw new InvalidArgumentException('E-mail e senha são obrigatórios.');
        }

        $usuario = $this->usuarioRepo->buscarPorEmail($emailLimpo);
        if ($usuario === null || !$usuario->verificarSenha($senha)) {
            $this->auditoriaRepo->registrar(
                null,
                $emailLimpo,
                'anonimo',
                'AUTH',
                'LOGIN_FALHA',
                ['email' => $emailLimpo],
                HttpResponse::clientIp()
            );
            throw new RuntimeException('Credenciais inválidas. Verifique seu e-mail e senha.', 401);
        }

        if (!$usuario->isAtivo()) {
            throw new RuntimeException('Conta desativada pelo administrador do sistema.', 403);
        }

        session_regenerate_id(true);
        $this->usuarioRepo->registrarUltimoLogin((int) $usuario->getId());

        $payload = [
            'id' => (int) $usuario->getId(),
            'nome' => $usuario->getNome(),
            'email' => $usuario->getEmail(),
            'perfil' => $usuario->getPerfil(),
        ];

        $_SESSION['usuario'] = $payload;

        $this->auditoriaRepo->registrar(
            (int) $usuario->getId(),
            $usuario->getNome(),
            $usuario->getPerfil(),
            'AUTH',
            'LOGIN_SUCESSO',
            ['perfil' => $usuario->getPerfil()],
            HttpResponse::clientIp()
        );

        return $payload;
    }

    public function logout(): void
    {
        self::iniciarSessao();
        $atual = $this->usuarioAtual();

        if ($atual !== null) {
            $this->auditoriaRepo->registrar(
                (int) $atual['id'],
                (string) $atual['nome'],
                (string) $atual['perfil'],
                'AUTH',
                'LOGOUT',
                null,
                HttpResponse::clientIp()
            );
        }

        $_SESSION = [];
        if (ini_get('session.use_cookies')) {
            $params = session_get_cookie_params();
            setcookie(
                session_name(),
                '',
                time() - 42000,
                $params['path'],
                $params['domain'],
                $params['secure'],
                $params['httponly']
            );
        }
        session_destroy();
    }

    public function usuarioAtual(): ?array
    {
        self::iniciarSessao();
        return isset($_SESSION['usuario']) && is_array($_SESSION['usuario'])
            ? $_SESSION['usuario']
            : null;
    }

    public function usuarioAtualAtualizado(): ?array
    {
        $sess = $this->usuarioAtual();
        if ($sess === null || empty($sess['id'])) {
            return null;
        }
        $dbUser = $this->usuarioRepo->buscarPorId((int) $sess['id']);
        if ($dbUser === null || !$dbUser->isAtivo()) {
            return null;
        }
        $fresh = [
            'id' => (int) $dbUser->getId(),
            'nome' => $dbUser->getNome(),
            'email' => $dbUser->getEmail(),
            'perfil' => $dbUser->getPerfil(),
        ];
        $_SESSION['usuario'] = $fresh;
        return $fresh;
    }

    public function exigirAutenticacao(): array
    {
        $user = $this->usuarioAtualAtualizado();
        if ($user === null) {
            HttpResponse::error('Autenticação obrigatória. Faça login para acessar este recurso.', 401);
        }
        return $user;
    }

    /**
     * Garante que o usuario autenticado possua um dos perfis exigidos (RBAC).
     *
     * @param string[] $perfisPermitidos
     */
    public function exigirPerfis(array $perfisPermitidos): array
    {
        $user = $this->exigirAutenticacao();
        $perfil = (string) ($user['perfil'] ?? '');

        if (!in_array($perfil, $perfisPermitidos, true)) {
            HttpResponse::error('Permissão insuficiente para executar esta operação.', 403, [
                'perfil_atual' => $perfil,
                'perfis_permitidos' => $perfisPermitidos,
            ]);
        }

        return $user;
    }

    public static function gerarHashSenha(string $senhaPura): string
    {
        if (mb_strlen($senhaPura) < 6) {
            throw new InvalidArgumentException('A senha deve possuir no mínimo 6 caracteres.');
        }
        return password_hash($senhaPura, PASSWORD_BCRYPT, ['cost' => 12]);
    }

    public static function rotaInicialPorPerfil(string $perfil): string
    {
        return match ($perfil) {
            Usuario::PERFIL_ADMIN => '/pages/dashboard.html?v=4.3',
            Usuario::PERFIL_GESTOR => '/pages/dashboard.html?v=4.3',
            default => '/pages/dashboard.html?v=4.3',
        };
    }
}
