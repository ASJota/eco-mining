<?php

declare(strict_types=1);

namespace EcoMining\Controller;

use EcoMining\Config\HttpResponse;
use EcoMining\Domain\Area;
use EcoMining\Domain\Sensor;
use EcoMining\Domain\Usuario;
use EcoMining\Repository\AreaRepository;
use EcoMining\Repository\AuditoriaRepository;
use EcoMining\Repository\SensorRepository;
use EcoMining\Repository\UsuarioRepository;
use EcoMining\Service\AuthService;
use EcoMining\Service\SimuladorAmbiental;
use InvalidArgumentException;
use PDO;

final class AdminSimuladorController
{
    public function __construct(
        private PDO $pdo,
        private AuthService $authService,
        private UsuarioRepository $usuarioRepo,
        private SensorRepository $sensorRepo,
        private AreaRepository $areaRepo,
        private SimuladorAmbiental $simulador,
        private AuditoriaRepository $auditoriaRepo
    ) {
    }

    public function resumoAdmin(): never
    {
        $this->authService->exigirPerfis([Usuario::PERFIL_ADMIN]);

        $contagens = [
            'usuarios' => (int) $this->pdo->query('SELECT COUNT(*) FROM usuarios')->fetchColumn(),
            'sensores' => (int) $this->pdo->query('SELECT COUNT(*) FROM sensores')->fetchColumn(),
            'leituras' => (int) $this->pdo->query('SELECT COUNT(*) FROM leituras_telemetria')->fetchColumn(),
            'alertas' => (int) $this->pdo->query('SELECT COUNT(*) FROM alertas')->fetchColumn(),
            'acoes' => (int) $this->pdo->query('SELECT COUNT(*) FROM acoes_corretivas')->fetchColumn(),
            'logs_auditoria' => (int) $this->pdo->query('SELECT COUNT(*) FROM auditoria_logs')->fetchColumn(),
        ];

        HttpResponse::json([
            'estatisticas' => $contagens,
            'usuarios' => $this->usuarioRepo->listarTodos(),
            'sensores' => array_map(static fn (Sensor $s): array => $s->toArray(), $this->sensorRepo->listar()),
            'areas' => array_map(static fn (Area $a): array => $a->toArray(), $this->areaRepo->listar()),
            'logs' => $this->auditoriaRepo->listar(null, null, 80),
        ]);
    }

    public function listarUsuarios(): never
    {
        $this->authService->exigirPerfis([Usuario::PERFIL_ADMIN]);
        HttpResponse::json(['usuarios' => $this->usuarioRepo->listarTodos()]);
    }

    public function criarUsuario(): never
    {
        $admin = $this->authService->exigirPerfis([Usuario::PERFIL_ADMIN]);
        $body = HttpResponse::readJsonBody();

        $nome = trim((string) ($body['nome'] ?? ''));
        $email = strtolower(trim((string) ($body['email'] ?? '')));
        $senha = (string) ($body['senha'] ?? '');
        $perfil = trim((string) ($body['perfil'] ?? Usuario::PERFIL_TECNICO));
        $ativo = isset($body['ativo']) ? (bool) $body['ativo'] : true;

        if ($nome === '' || $email === '' || !filter_var($email, FILTER_VALIDATE_EMAIL)) {
            throw new InvalidArgumentException('Informe nome completo e um e-mail institucional válido.');
        }
        if (!in_array($perfil, [Usuario::PERFIL_TECNICO, Usuario::PERFIL_GESTOR, Usuario::PERFIL_ADMIN], true)) {
            throw new InvalidArgumentException('Perfil de acesso inválido.');
        }
        if ($this->usuarioRepo->buscarPorEmail($email) !== null) {
            throw new InvalidArgumentException('Já existe um usuário cadastrado com este e-mail.');
        }

        $senhaHash = AuthService::gerarHashSenha($senha);
        $id = $this->usuarioRepo->criar($nome, $email, $senhaHash, $perfil, $ativo);

        $this->auditoriaRepo->registrar(
            (int) $admin['id'],
            (string) $admin['nome'],
            (string) $admin['perfil'],
            'ADMIN_USUARIOS',
            'CRIAR_USUARIO',
            ['novo_usuario_id' => $id, 'email' => $email, 'perfil' => $perfil],
            HttpResponse::clientIp()
        );

        HttpResponse::json(['mensagem' => 'Usuário criado com sucesso.', 'id' => $id], 201);
    }

    public function atualizarUsuario(int $id): never
    {
        $admin = $this->authService->exigirPerfis([Usuario::PERFIL_ADMIN]);
        $alvo = $this->usuarioRepo->buscarPorId($id);
        if ($alvo === null) {
            HttpResponse::error('Usuário não encontrado.', 404);
        }

        $body = HttpResponse::readJsonBody();
        $nome = trim((string) ($body['nome'] ?? $alvo->getNome()));
        $email = strtolower(trim((string) ($body['email'] ?? $alvo->getEmail())));
        $perfil = trim((string) ($body['perfil'] ?? $alvo->getPerfil()));
        $ativo = isset($body['ativo']) ? (bool) $body['ativo'] : $alvo->isAtivo();
        $novaSenha = (string) ($body['senha'] ?? '');

        if (!in_array($perfil, [Usuario::PERFIL_TECNICO, Usuario::PERFIL_GESTOR, Usuario::PERFIL_ADMIN], true)) {
            throw new InvalidArgumentException('Perfil inválido.');
        }
        if ($id === (int) $admin['id'] && (!$ativo || $perfil !== Usuario::PERFIL_ADMIN)) {
            throw new InvalidArgumentException('Você não pode desativar ou remover privilégio Admin da própria conta logada.');
        }

        $senhaHash = $novaSenha !== '' ? AuthService::gerarHashSenha($novaSenha) : null;
        $this->usuarioRepo->atualizar($id, $nome, $email, $perfil, $ativo, $senhaHash);

        $this->auditoriaRepo->registrar(
            (int) $admin['id'],
            (string) $admin['nome'],
            (string) $admin['perfil'],
            'ADMIN_USUARIOS',
            'ATUALIZAR_USUARIO',
            ['usuario_id' => $id, 'perfil' => $perfil, 'ativo' => $ativo],
            HttpResponse::clientIp()
        );

        HttpResponse::json(['mensagem' => 'Usuário atualizado com sucesso.']);
    }

    public function removerUsuario(int $id): never
    {
        $admin = $this->authService->exigirPerfis([Usuario::PERFIL_ADMIN]);
        if ($id === (int) $admin['id']) {
            throw new InvalidArgumentException('Não é permitido excluir o próprio usuário autenticado.');
        }

        $alvo = $this->usuarioRepo->buscarPorId($id);
        if ($alvo === null) {
            HttpResponse::error('Usuário não encontrado.', 404);
        }

        $this->usuarioRepo->remover($id);
        $this->auditoriaRepo->registrar(
            (int) $admin['id'],
            (string) $admin['nome'],
            (string) $admin['perfil'],
            'ADMIN_USUARIOS',
            'REMOVER_USUARIO',
            ['usuario_id' => $id, 'email' => $alvo->getEmail()],
            HttpResponse::clientIp()
        );

        HttpResponse::json(['mensagem' => 'Usuário removido do sistema.']);
    }

    public function dispararCenarioSimulacao(): never
    {
        $admin = $this->authService->exigirPerfis([Usuario::PERFIL_ADMIN]);
        $body = HttpResponse::readJsonBody();

        $cenario = trim((string) ($body['cenario'] ?? ''));
        if ($cenario === '') {
            throw new InvalidArgumentException('Informe o identificador do cenário a ser simulado.');
        }

        $resultado = $this->simulador->dispararCenario($cenario, $body);

        $this->auditoriaRepo->registrar(
            (int) $admin['id'],
            (string) $admin['nome'],
            (string) $admin['perfil'],
            'SIMULADOR_IOT',
            'INJETAR_CENARIO',
            ['cenario' => $cenario, 'descricao' => $resultado['descricao'] ?? ''],
            HttpResponse::clientIp()
        );

        HttpResponse::json([
            'mensagem' => $resultado['descricao'] ?? 'Cenário simulado com sucesso.',
            'resultado' => $resultado,
        ], 201);
    }
}
