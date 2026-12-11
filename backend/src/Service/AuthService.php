<?php

declare(strict_types=1);

namespace EcoMining\Service;

use EcoMining\Config\HttpResponse;
use EcoMining\Domain\Usuario;
use EcoMining\Repository\AuditoriaRepository;
use EcoMining\Repository\UsuarioRepository;
use InvalidArgumentException;
use RuntimeException;

final class AuthService
{
    private const MAX_TENTATIVAS_LOGIN = 5;
    private const JANELA_BLOQUEIO_SEG = 900;
    private const TIMEOUT_SESSAO_SEG = 1800;

    public function __construct(
        private UsuarioRepository $usuarioRepo,
        private AuditoriaRepository $auditoriaRepo
    ) {
    }

    public static function iniciarSessao(): void
    {
        if (session_status() === PHP_SESSION_NONE) {
            $isHttps = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off')
                || (($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '') === 'https');
            session_name('ecomining_session');
            session_set_cookie_params([
                'lifetime' => 0,
                'path' => '/',
                'secure' => $isHttps,
                'httponly' => true,
                'samesite' => 'Lax',
            ]);
            session_start();
        }
    }

    private static function fingerprintAtual(): string
    {
        return hash('sha256', (string) ($_SERVER['HTTP_USER_AGENT'] ?? ''));
    }

    private static function encerrarSessaoInterna(): void
    {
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
        if (session_status() === PHP_SESSION_ACTIVE) {
            session_destroy();
        }
    }

    public static function obterCsrfToken(): string
    {
        self::iniciarSessao();
        if (empty($_SESSION['csrf_token']) || !is_string($_SESSION['csrf_token'])) {
            $_SESSION['csrf_token'] = bin2hex(random_bytes(32));
        }
        return $_SESSION['csrf_token'];
    }

    public static function validarCsrfToken(): void
    {
        self::iniciarSessao();
        $esperado = (string) ($_SESSION['csrf_token'] ?? '');
        $recebido = (string) ($_SERVER['HTTP_X_CSRF_TOKEN'] ?? '');
        if ($esperado === '' || $recebido === '' || !hash_equals($esperado, $recebido)) {
            HttpResponse::error('Token CSRF inválido ou ausente. Recarregue a página.', 403);
        }
    }

    private function chaveBruteForce(string $email): string
    {
        return hash('sha256', HttpResponse::clientIp() . '|' . strtolower(trim($email)));
    }

    private function arquivoBruteForce(): string
    {
        return sys_get_temp_dir() . DIRECTORY_SEPARATOR . 'ecomining_login_attempts.json';
    }

    private function verificarBloqueioBruteForce(string $email): void
    {
        $file = $this->arquivoBruteForce();
        if (!is_file($file)) {
            return;
        }
        $fp = @fopen($file, 'r');
        if ($fp === false) {
            return;
        }
        flock($fp, LOCK_SH);
        $raw = stream_get_contents($fp);
        flock($fp, LOCK_UN);
        fclose($fp);

        $data = json_decode($raw ?: '{}', true);
        if (!is_array($data)) {
            return;
        }
        $key = $this->chaveBruteForce($email);
        $entry = $data[$key] ?? null;
        if (!is_array($entry)) {
            return;
        }

        $agora = time();
        $bloqueadoAte = (int) ($entry['blocked_until'] ?? 0);
        if ($bloqueadoAte > $agora) {
            $restanteMin = (int) ceil(($bloqueadoAte - $agora) / 60);
            throw new RuntimeException(
                "Muitas tentativas de login inválidas. Aguarde {$restanteMin} minuto(s) e tente novamente.",
                429
            );
        }
    }

    private function registrarFalhaBruteForce(string $email): void
    {
        $file = $this->arquivoBruteForce();
        $fp = @fopen($file, 'c+');
        if ($fp === false) {
            return;
        }
        flock($fp, LOCK_EX);
        $raw = stream_get_contents($fp);
        $data = json_decode($raw ?: '{}', true);
        if (!is_array($data)) {
            $data = [];
        }

        $agora = time();
        foreach ($data as $k => $v) {
            if (!is_array($v) || (($agora - (int) ($v['last_attempt'] ?? 0)) > self::JANELA_BLOQUEIO_SEG && (int) ($v['blocked_until'] ?? 0) < $agora)) {
                unset($data[$k]);
            }
        }

        $key = $this->chaveBruteForce($email);
        $entry = $data[$key] ?? ['count' => 0, 'first_attempt' => $agora, 'last_attempt' => $agora, 'blocked_until' => 0];
        if (($agora - (int) ($entry['first_attempt'] ?? $agora)) > self::JANELA_BLOQUEIO_SEG) {
            $entry = ['count' => 0, 'first_attempt' => $agora, 'last_attempt' => $agora, 'blocked_until' => 0];
        }

        $entry['count'] = (int) $entry['count'] + 1;
        $entry['last_attempt'] = $agora;
        if ($entry['count'] >= self::MAX_TENTATIVAS_LOGIN) {
            $entry['blocked_until'] = $agora + self::JANELA_BLOQUEIO_SEG;
        }
        $data[$key] = $entry;

        ftruncate($fp, 0);
        rewind($fp);
        fwrite($fp, (string) json_encode($data));
        fflush($fp);
        flock($fp, LOCK_UN);
        fclose($fp);
    }

    private function limparFalhasBruteForce(string $email): void
    {
        $file = $this->arquivoBruteForce();
        if (!is_file($file)) {
            return;
        }
        $fp = @fopen($file, 'c+');
        if ($fp === false) {
            return;
        }
        flock($fp, LOCK_EX);
        $raw = stream_get_contents($fp);
        $data = json_decode($raw ?: '{}', true);
        if (is_array($data)) {
            unset($data[$this->chaveBruteForce($email)]);
            ftruncate($fp, 0);
            rewind($fp);
            fwrite($fp, (string) json_encode($data));
            fflush($fp);
        }
        flock($fp, LOCK_UN);
        fclose($fp);
    }

    public function login(string $email, string $senha): array
    {
        self::iniciarSessao();

        $emailLimpo = strtolower(trim($email));
        if ($emailLimpo === '' || $senha === '') {
            throw new InvalidArgumentException('E-mail e senha são obrigatórios.');
        }

        $this->verificarBloqueioBruteForce($emailLimpo);

        $usuario = $this->usuarioRepo->buscarPorEmail($emailLimpo);
        if ($usuario === null || !$usuario->verificarSenha($senha)) {
            $this->registrarFalhaBruteForce($emailLimpo);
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

        $this->limparFalhasBruteForce($emailLimpo);
        session_regenerate_id(true);
        $this->usuarioRepo->registrarUltimoLogin((int) $usuario->getId());

        $payload = [
            'id' => (int) $usuario->getId(),
            'nome' => $usuario->getNome(),
            'email' => $usuario->getEmail(),
            'perfil' => $usuario->getPerfil(),
        ];

        $_SESSION['usuario'] = $payload;
        $_SESSION['ultima_atividade'] = time();
        $_SESSION['fingerprint'] = self::fingerprintAtual();
        $_SESSION['csrf_token'] = bin2hex(random_bytes(32));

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

        self::encerrarSessaoInterna();
    }

    public function usuarioAtual(): ?array
    {
        self::iniciarSessao();
        if (!isset($_SESSION['usuario']) || !is_array($_SESSION['usuario'])) {
            return null;
        }

        $ultimaAtividade = (int) ($_SESSION['ultima_atividade'] ?? 0);
        if ($ultimaAtividade > 0 && (time() - $ultimaAtividade) > self::TIMEOUT_SESSAO_SEG) {
            self::encerrarSessaoInterna();
            return null;
        }

        $fp = (string) ($_SESSION['fingerprint'] ?? '');
        if ($fp !== '' && !hash_equals($fp, self::fingerprintAtual())) {
            self::encerrarSessaoInterna();
            return null;
        }

        $_SESSION['ultima_atividade'] = time();
        return $_SESSION['usuario'];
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
        $user = $this->usuarioAtual();
        if ($user === null) {
            HttpResponse::error('Autenticação obrigatória. Faça login para acessar este recurso.', 401);
        }
        return $user;
    }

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
