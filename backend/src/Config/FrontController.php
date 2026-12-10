<?php

declare(strict_types=1);

require_once __DIR__ . '/Autoloader.php';

use EcoMining\Config\Autoloader;
use EcoMining\Config\Database;
use EcoMining\Config\Env;
use EcoMining\Config\HttpResponse;
use EcoMining\Controller\AdminSimuladorController;
use EcoMining\Controller\AlertaAcaoController;
use EcoMining\Controller\AreaTalhaoController;
use EcoMining\Controller\AuthController;
use EcoMining\Controller\DashboardController;
use EcoMining\Controller\LimiteController;
use EcoMining\Controller\RelatorioAuditoriaController;
use EcoMining\Controller\SensorController;
use EcoMining\Controller\TelemetriaController;
use EcoMining\Repository\AcaoCorretivaRepository;
use EcoMining\Repository\AlertaRepository;
use EcoMining\Repository\AreaRepository;
use EcoMining\Repository\AuditoriaRepository;
use EcoMining\Repository\LeituraRepository;
use EcoMining\Repository\LimiteRepository;
use EcoMining\Repository\NotificacaoRepository;
use EcoMining\Repository\SensorRepository;
use EcoMining\Repository\TalhaoRepository;
use EcoMining\Repository\UsuarioRepository;
use EcoMining\Service\AuthService;
use EcoMining\Service\ClassificadorRisco;
use EcoMining\Service\GeoCalculo;
use EcoMining\Service\NotificacaoService;
use EcoMining\Service\SimuladorAmbiental;
use EcoMining\Service\TelemetriaIngestor;

Autoloader::register();
Env::load();

$uriPath = parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH) ?: '/';

// Suporte opcional ao servidor embutido do PHP (php -S localhost:8080 -t frontend backend/src/Config/FrontController.php)
if (PHP_SAPI === 'cli-server' && !str_starts_with($uriPath, '/api')) {
    $frontendRoot = dirname(__DIR__, 3) . '/frontend';
    if ($uriPath === '/' || $uriPath === '') {
        header('Location: /pages/login.html');
        exit;
    }
    if (str_starts_with($uriPath, '/uploads/evidencias/')) {
        $uploadsRoot = dirname(__DIR__, 2) . '/uploads/evidencias';
        $fileCandidate = realpath($uploadsRoot . '/' . basename($uriPath));
        if ($fileCandidate !== false && str_starts_with($fileCandidate, realpath($uploadsRoot) ?: '') && is_file($fileCandidate)) {
            $ext = strtolower(pathinfo($fileCandidate, PATHINFO_EXTENSION));
            $imgMimes = ['jpg' => 'image/jpeg', 'jpeg' => 'image/jpeg', 'png' => 'image/png', 'webp' => 'image/webp'];
            header('Content-Type: ' . ($imgMimes[$ext] ?? 'application/octet-stream'));
            readfile($fileCandidate);
            exit;
        }
    }
    $cleanRel = str_starts_with($uriPath, '/frontend/')
        ? substr($uriPath, strlen('/frontend'))
        : $uriPath;
    $candidate = realpath($frontendRoot . $cleanRel);
    if ($candidate !== false && str_starts_with($candidate, realpath($frontendRoot) ?: '') && is_file($candidate)) {
        $ext = strtolower(pathinfo($candidate, PATHINFO_EXTENSION));
        $mimes = [
            'html' => 'text/html; charset=utf-8',
            'css' => 'text/css; charset=utf-8',
            'js' => 'application/javascript; charset=utf-8',
            'json' => 'application/json; charset=utf-8',
            'svg' => 'image/svg+xml',
            'png' => 'image/png',
        ];
        header('Content-Type: ' . ($mimes[$ext] ?? 'application/octet-stream'));
        readfile($candidate);
        exit;
    }
}

$method = strtoupper($_SERVER['REQUEST_METHOD'] ?? 'GET');
if ($method === 'OPTIONS') {
    header('Allow: GET, POST, PUT, DELETE, OPTIONS');
    http_response_code(204);
    exit;
}

// Normaliza rota removendo barra final extra
$route = rtrim($uriPath, '/');
if ($route === '') {
    $route = '/';
}

try {
    if ($method === 'GET' && $route === '/api/health') {
        $pdo = Database::getConnection();
        $pdo->query('SELECT 1');
        HttpResponse::json(['status' => 'ok', 'servico' => 'EcoMining IoT API', 'timestamp' => date('c')]);
    }

    // Composicao de Dependencias (Injecao de Dependencia Explicita OO)
    $pdo = Database::getConnection();

    $usuarioRepo = new UsuarioRepository($pdo);
    $areaRepo = new AreaRepository($pdo);
    $limiteRepo = new LimiteRepository($pdo);
    $sensorRepo = new SensorRepository($pdo);
    $leituraRepo = new LeituraRepository($pdo);
    $alertaRepo = new AlertaRepository($pdo);
    $acaoRepo = new AcaoCorretivaRepository($pdo);
    $talhaoRepo = new TalhaoRepository($pdo);
    $auditoriaRepo = new AuditoriaRepository($pdo);
    $notificacaoRepo = new NotificacaoRepository($pdo);

    $authService = new AuthService($usuarioRepo, $auditoriaRepo);
    $geoCalculo = new GeoCalculo();
    $classificador = new ClassificadorRisco($limiteRepo, $leituraRepo, $areaRepo);
    $notificacaoService = new NotificacaoService($notificacaoRepo);
    $ingestor = new TelemetriaIngestor(
        $pdo,
        $sensorRepo,
        $areaRepo,
        $leituraRepo,
        $alertaRepo,
        $acaoRepo,
        $usuarioRepo,
        $classificador,
        $geoCalculo,
        $notificacaoService
    );
    $simulador = new SimuladorAmbiental($sensorRepo, $limiteRepo, $ingestor);

    // 1. Autenticacao
    if (str_starts_with($route, '/api/auth')) {
        $ctrl = new AuthController($authService);
        if ($method === 'GET' && $route === '/api/auth/me') {
            $ctrl->me();
        }
        if ($method === 'POST' && $route === '/api/auth/login') {
            $ctrl->login();
        }
        if (($method === 'POST' || $method === 'DELETE') && $route === '/api/auth/logout') {
            $ctrl->logout();
        }
    }

    // 2. Telemetria IoT & Replay de Crise
    if (str_starts_with($route, '/api/telemetria')) {
        $ctrl = new TelemetriaController($authService, $ingestor, $simulador, $leituraRepo, $sensorRepo);
        if ($method === 'GET' && $route === '/api/telemetria') {
            $ctrl->listar();
        }
        if ($method === 'GET' && $route === '/api/telemetria/replay') {
            $ctrl->replay();
        }
        if ($method === 'POST' && $route === '/api/telemetria') {
            $ctrl->ingerir();
        }
        if ($method === 'POST' && $route === '/api/telemetria/pulso') {
            $ctrl->pulsoSimulado();
        }
    }

    // 3. Dashboard Operacional & Comparativo entre Areas
    if (str_starts_with($route, '/api/dashboard')) {
        $ctrl = new DashboardController(
            $authService,
            $areaRepo,
            $sensorRepo,
            $leituraRepo,
            $alertaRepo,
            $acaoRepo,
            $limiteRepo,
            $talhaoRepo,
            $geoCalculo,
            $pdo
        );
        if ($method === 'GET' && $route === '/api/dashboard') {
            $ctrl->index();
        }
        if ($method === 'GET' && $route === '/api/dashboard/comparativo') {
            $ctrl->comparativoAreas();
        }
    }

    // 4. Parque de Sensores IoT
    if (str_starts_with($route, '/api/sensores')) {
        $ctrl = new SensorController($authService, $sensorRepo, $areaRepo, $ingestor, $geoCalculo, $auditoriaRepo);
        if ($method === 'GET' && $route === '/api/sensores') {
            $ctrl->listar();
        }
        if ($method === 'POST' && $route === '/api/sensores/watchdog') {
            $ctrl->executarWatchdog();
        }
        if ($method === 'POST' && $route === '/api/sensores') {
            $ctrl->criar();
        }
        if (preg_match('#^/api/sensores/(\d+)$#', $route, $m)) {
            $id = (int) $m[1];
            if ($method === 'PUT') {
                $ctrl->atualizar($id);
            }
            if ($method === 'DELETE') {
                $ctrl->remover($id);
            }
        }
    }

    // 5. Alertas, Acoes Corretivas (Checklist + Evidencias) e Central de Notificacoes
    if (
        str_starts_with($route, '/api/alertas')
        || str_starts_with($route, '/api/acoes')
        || str_starts_with($route, '/api/notificacoes')
    ) {
        $ctrl = new AlertaAcaoController(
            $pdo,
            $authService,
            $alertaRepo,
            $acaoRepo,
            $usuarioRepo,
            $auditoriaRepo,
            $notificacaoRepo,
            $notificacaoService
        );
        if ($method === 'GET' && $route === '/api/notificacoes') {
            $ctrl->listarNotificacoes();
        }
        if ($method === 'POST' && $route === '/api/notificacoes/ler') {
            $ctrl->marcarNotificacoesLidas();
        }
        if ($method === 'GET' && $route === '/api/alertas') {
            $ctrl->listarAlertas();
        }
        if ($method === 'GET' && $route === '/api/acoes') {
            $ctrl->listarAcoes();
        }
        if ($method === 'GET' && preg_match('#^/api/acoes/(\d+)/timeline$#', $route, $m)) {
            $ctrl->timeline((int) $m[1]);
        }
        if ($method === 'POST' && preg_match('#^/api/acoes/(\d+)/status$#', $route, $m)) {
            $ctrl->atualizarStatus((int) $m[1]);
        }
        if ($method === 'POST' && preg_match('#^/api/acoes/(\d+)/diario$#', $route, $m)) {
            $ctrl->adicionarDiario((int) $m[1]);
        }
        if ($method === 'POST' && preg_match('#^/api/acoes/(\d+)/delegar$#', $route, $m)) {
            $ctrl->delegar((int) $m[1]);
        }
        if ($method === 'POST' && preg_match('#^/api/acoes/(\d+)/validar$#', $route, $m)) {
            $ctrl->validar((int) $m[1]);
        }
        if ($method === 'POST' && preg_match('#^/api/acoes/(\d+)/checklist$#', $route, $m)) {
            $ctrl->atualizarChecklist((int) $m[1]);
        }
        if ($method === 'POST' && preg_match('#^/api/acoes/(\d+)/evidencias$#', $route, $m)) {
            $ctrl->uploadEvidencia((int) $m[1]);
        }
    }

    // 6. Areas Monitoradas e Reflorestamento
    if (str_starts_with($route, '/api/areas') || str_starts_with($route, '/api/reflorestamento')) {
        $ctrl = new AreaTalhaoController($authService, $areaRepo, $talhaoRepo, $auditoriaRepo);
        if ($method === 'GET' && $route === '/api/areas') {
            $ctrl->listarAreas();
        }
        if ($method === 'POST' && $route === '/api/areas') {
            $ctrl->criarArea();
        }
        if (preg_match('#^/api/areas/(\d+)$#', $route, $m)) {
            $id = (int) $m[1];
            if ($method === 'PUT') {
                $ctrl->atualizarArea($id);
            }
            if ($method === 'DELETE') {
                $ctrl->removerArea($id);
            }
        }
        if ($method === 'GET' && $route === '/api/reflorestamento') {
            $ctrl->painelReflorestamento();
        }
        if ($method === 'POST' && $route === '/api/reflorestamento/talhoes') {
            $ctrl->criarTalhao();
        }
        if ($method === 'DELETE' && preg_match('#^/api/reflorestamento/talhoes/(\d+)$#', $route, $m)) {
            $ctrl->removerTalhao((int) $m[1]);
        }
        if ($method === 'POST' && $route === '/api/reflorestamento/vistorias') {
            $ctrl->registrarVistoria();
        }
    }

    // 7. Configuracao de Limites e Simulacao Historica
    if (str_starts_with($route, '/api/limites')) {
        $ctrl = new LimiteController($authService, $limiteRepo, $leituraRepo, $areaRepo, $classificador, $auditoriaRepo);
        if ($method === 'GET' && $route === '/api/limites') {
            $ctrl->listar();
        }
        if ($method === 'POST' && $route === '/api/limites/simular') {
            $ctrl->simular();
        }
        if ($method === 'PUT' && preg_match('#^/api/limites/(\d+)$#', $route, $m)) {
            $ctrl->atualizar((int) $m[1]);
        }
    }

    // 8. Relatorios e Trilha de Auditoria
    if (str_starts_with($route, '/api/relatorios') || str_starts_with($route, '/api/auditoria')) {
        $ctrl = new RelatorioAuditoriaController(
            $authService,
            $leituraRepo,
            $acaoRepo,
            $areaRepo,
            $auditoriaRepo,
            $notificacaoRepo
        );
        if ($method === 'GET' && $route === '/api/relatorios') {
            $ctrl->dadosRelatorio();
        }
        if ($method === 'GET' && $route === '/api/relatorios/exportar-csv') {
            $ctrl->exportarCsv();
        }
        if ($method === 'GET' && $route === '/api/auditoria') {
            $ctrl->listarAuditoria();
        }
    }

    // 9. Administracao & Console Simulador IoT
    if (str_starts_with($route, '/api/admin')) {
        $ctrl = new AdminSimuladorController(
            $pdo,
            $authService,
            $usuarioRepo,
            $sensorRepo,
            $areaRepo,
            $simulador,
            $auditoriaRepo
        );
        if ($method === 'GET' && $route === '/api/admin/resumo') {
            $ctrl->resumoAdmin();
        }
        if ($method === 'GET' && $route === '/api/admin/usuarios') {
            $ctrl->listarUsuarios();
        }
        if ($method === 'POST' && $route === '/api/admin/usuarios') {
            $ctrl->criarUsuario();
        }
        if (preg_match('#^/api/admin/usuarios/(\d+)$#', $route, $m)) {
            $id = (int) $m[1];
            if ($method === 'PUT') {
                $ctrl->atualizarUsuario($id);
            }
            if ($method === 'DELETE') {
                $ctrl->removerUsuario($id);
            }
        }
        if ($method === 'POST' && $route === '/api/admin/simulador/cenario') {
            $ctrl->dispararCenarioSimulacao();
        }
    }

    HttpResponse::error('Endpoint REST não encontrado: ' . $method . ' ' . $route, 404);
} catch (InvalidArgumentException $e) {
    HttpResponse::error($e->getMessage(), 400);
} catch (RuntimeException $e) {
    $code = (int) $e->getCode();
    $httpCode = ($code >= 400 && $code <= 599) ? $code : 500;
    HttpResponse::error($e->getMessage(), $httpCode);
} catch (Throwable $e) {
    HttpResponse::error('Erro interno ao processar requisição no servidor EcoMining.', 500, [
        'detalhe' => $e->getMessage(),
    ]);
}
