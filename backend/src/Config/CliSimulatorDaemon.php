<?php

declare(strict_types=1);

/**
 * Daemon CLI de Telemetria IoT Continua (executado pelo container ecomining_iot_daemon).
 * Gera leituras realistas atraves do SimuladorAmbiental OO e publica via POST /api/telemetria.
 */

require_once __DIR__ . '/Autoloader.php';

use EcoMining\Config\Autoloader;
use EcoMining\Config\Database;
use EcoMining\Config\Env;
use EcoMining\Repository\AcaoCorretivaRepository;
use EcoMining\Repository\AlertaRepository;
use EcoMining\Repository\AreaRepository;
use EcoMining\Repository\LeituraRepository;
use EcoMining\Repository\LimiteRepository;
use EcoMining\Repository\NotificacaoRepository;
use EcoMining\Repository\SensorRepository;
use EcoMining\Repository\UsuarioRepository;
use EcoMining\Service\ClassificadorRisco;
use EcoMining\Service\GeoCalculo;
use EcoMining\Service\NotificacaoService;
use EcoMining\Service\SimuladorAmbiental;
use EcoMining\Service\TelemetriaIngestor;

if (PHP_SAPI !== 'cli') {
    http_response_code(403);
    exit('Execucao permitida apenas via CLI.');
}

Autoloader::register();
Env::load();

$intervalo = max(10, Env::getInt('SIM_INTERVAL_SECONDS', 25));
$apiUrl = Env::get('IOT_API_URL', 'http://app/api/telemetria');
$apiToken = Env::get('IOT_API_TOKEN', 'ecomining-iot-carajas-token');

fwrite(STDOUT, sprintf("[EcoMining IoT Daemon] Iniciado (ciclo: %ds | destino: %s)\n", $intervalo, $apiUrl));

// Aguarda inicializacao do banco e do servidor Apache
sleep(4);

while (true) {
    try {
        $pdo = Database::getConnection();
        $areaRepo = new AreaRepository($pdo);
        $limiteRepo = new LimiteRepository($pdo);
        $sensorRepo = new SensorRepository($pdo);
        $leituraRepo = new LeituraRepository($pdo);
        $alertaRepo = new AlertaRepository($pdo);
        $acaoRepo = new AcaoCorretivaRepository($pdo);
        $usuarioRepo = new UsuarioRepository($pdo);

        $geo = new GeoCalculo();
        $classificador = new ClassificadorRisco($limiteRepo, $leituraRepo, $areaRepo);
        $notificacaoService = new NotificacaoService(new NotificacaoRepository($pdo));
        $ingestor = new TelemetriaIngestor(
            $pdo,
            $sensorRepo,
            $areaRepo,
            $leituraRepo,
            $alertaRepo,
            $acaoRepo,
            $usuarioRepo,
            $classificador,
            $geo,
            $notificacaoService
        );
        $simulador = new SimuladorAmbiental($sensorRepo, $limiteRepo, $ingestor);

        $lote = $simulador->gerarLoteTelemetriaRealista();

        if ($lote !== []) {
            $jsonPayload = json_encode(['leituras' => $lote], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
            $context = stream_context_create([
                'http' => [
                    'method' => 'POST',
                    'header' => "Content-Type: application/json\r\nX-IoT-Token: {$apiToken}\r\n",
                    'content' => $jsonPayload ?: '{}',
                    'timeout' => 8,
                    'ignore_errors' => true,
                ],
            ]);

            $resp = @file_get_contents($apiUrl, false, $context);
            if ($resp === false) {
                // Fallback direto caso HTTP interno ainda esteja subindo
                $simulador->executarCicloAutomatico();
                fwrite(STDOUT, sprintf("[%s] Ciclo processado localmente (%d sensores)\n", date('H:i:s'), count($lote)));
            } else {
                fwrite(STDOUT, sprintf("[%s] POST /api/telemetria enviado (%d sensores)\n", date('H:i:s'), count($lote)));
            }
        }
    } catch (Throwable $e) {
        fwrite(STDERR, sprintf("[%s] Aviso no ciclo IoT: %s\n", date('H:i:s'), $e->getMessage()));
    }

    sleep($intervalo);
}
