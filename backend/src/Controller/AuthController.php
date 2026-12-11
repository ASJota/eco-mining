<?php

declare(strict_types=1);

namespace EcoMining\Controller;

use EcoMining\Config\HttpResponse;
use EcoMining\Service\AuthService;

final class AuthController
{
    public function __construct(private AuthService $authService)
    {
    }

    public function me(): never
    {
        $usuario = $this->authService->usuarioAtualAtualizado();
        HttpResponse::json([
            'autenticado' => $usuario !== null,
            'usuario' => $usuario,
            'csrf_token' => $usuario !== null ? AuthService::obterCsrfToken() : null,
            'rota_inicial' => $usuario !== null
                ? AuthService::rotaInicialPorPerfil((string) $usuario['perfil'])
                : '/pages/login.html',
        ]);
    }

    public function login(): never
    {
        $body = HttpResponse::readJsonBody();
        $email = (string) ($body['email'] ?? '');
        $senha = (string) ($body['senha'] ?? '');

        $usuario = $this->authService->login($email, $senha);

        HttpResponse::json([
            'mensagem' => 'Autenticação realizada com sucesso.',
            'autenticado' => true,
            'usuario' => $usuario,
            'csrf_token' => AuthService::obterCsrfToken(),
            'redirect' => AuthService::rotaInicialPorPerfil((string) $usuario['perfil']),
        ]);
    }

    public function logout(): never
    {
        $this->authService->logout();
        HttpResponse::json([
            'mensagem' => 'Sessão encerrada com segurança.',
            'autenticado' => false,
        ]);
    }
}
