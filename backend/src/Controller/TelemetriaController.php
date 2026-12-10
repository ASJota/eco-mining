<?php

declare(strict_types=1);

namespace EcoMining\Controller;

use DateTimeImmutable;
use EcoMining\Config\Env;
use EcoMining\Config\HttpResponse;
use EcoMining\Domain\Sensor;
use EcoMining\Repository\LeituraRepository;
use EcoMining\Repository\SensorRepository;
use EcoMining\Service\AuthService;
use EcoMining\Service\SimuladorAmbiental;
use EcoMining\Service\TelemetriaIngestor;

final class TelemetriaController
{
    public function __construct(
        private AuthService $authService,
        private TelemetriaIngestor $ingestor,
        private SimuladorAmbiental $simulador,
        private LeituraRepository $leituraRepo,
        private ?SensorRepository $sensorRepo = null
    ) {
    }

    /**
     * POST /api/telemetria — Recebe leitura unica ou lote de sensores virtuais IoT.
     */
    public function ingerir(): never
    {
        $this->autorizarCanalIotOuSessao();
        $body = HttpResponse::readJsonBody();

        // Suporta lote {"leituras": [...]} ou objeto unico {"codigo": "SNS-...", "valor": 42.5}
        if (isset($body['leituras']) && is_array($body['leituras'])) {
            $processadas = [];
            foreach ($body['leituras'] as $item) {
                if (is_array($item)) {
                    $processadas[] = $this->ingestor->ingerir($item, 'telemetria_auto');
                }
            }

            HttpResponse::json([
                'mensagem' => sprintf('%d leitura(s) de telemetria ingerida(s) com sucesso.', count($processadas)),
                'total' => count($processadas),
                'resultados' => $processadas,
            ], 201);
        }

        $resultado = $this->ingestor->ingerir($body, 'api_externa');

        HttpResponse::json([
            'mensagem' => 'Telemetria processada com sucesso.',
            'resultado' => $resultado,
        ], 201);
    }

    /**
     * POST /api/telemetria/pulso — Executa um pulso de telemetria simulada realista sob demanda.
     */
    public function pulsoSimulado(): never
    {
        $this->autorizarCanalIotOuSessao();
        $resumo = $this->simulador->executarCicloAutomatico();

        HttpResponse::json([
            'mensagem' => sprintf('Pulso IoT concluído (%d sensores sincronizados).', $resumo['leituras_processadas']),
            'resumo' => $resumo,
        ]);
    }

    /**
     * GET /api/telemetria — Lista historico recente de leituras com filtros.
     */
    public function listar(): never
    {
        $this->authService->exigirAutenticacao();

        $filtros = [
            'area_id' => $_GET['area_id'] ?? null,
            'sensor_id' => $_GET['sensor_id'] ?? null,
            'tipo_sensor' => $_GET['tipo_sensor'] ?? null,
            'classificacao' => $_GET['classificacao'] ?? null,
            'data_inicio' => $_GET['data_inicio'] ?? null,
            'data_fim' => $_GET['data_fim'] ?? null,
        ];
        $limit = isset($_GET['limit']) && is_numeric($_GET['limit']) ? (int) $_GET['limit'] : 100;

        HttpResponse::json([
            'leituras' => $this->leituraRepo->listarFiltrado($filtros, $limit),
        ]);
    }

    /**
     * GET /api/telemetria/replay?inicio=...&fim=...
     * Constrói 25 quadros horários (últimas 24h) para animação do Modo Replay de Crise no mapa.
     */
    public function replay(): never
    {
        $this->authService->exigirAutenticacao();

        try {
            $fim = !empty($_GET['fim'])
                ? new DateTimeImmutable((string) $_GET['fim'])
                : new DateTimeImmutable('now');
            $inicio = !empty($_GET['inicio'])
                ? new DateTimeImmutable((string) $_GET['inicio'])
                : $fim->modify('-24 hours');
        } catch (\Throwable) {
            $fim = new DateTimeImmutable('now');
            $inicio = $fim->modify('-24 hours');
        }

        if ($inicio >= $fim) {
            $inicio = $fim->modify('-24 hours');
        }

        $leituras = $this->leituraRepo->listarJanelaReplay(
            $inicio->format('c'),
            $fim->format('c')
        );

        $sensoresBase = [];
        if ($this->sensorRepo !== null) {
            foreach ($this->sensorRepo->listar() as $s) {
                $arr = $s->toArray();
                $sensoresBase[(int) $arr['id']] = [
                    'sensor_id' => (int) $arr['id'],
                    'codigo' => $arr['codigo'],
                    'nome' => $arr['nome'],
                    'area_id' => $arr['area_id'],
                    'area_nome' => $arr['area_nome'],
                    'tipo_sensor' => $arr['tipo_sensor'],
                    'unidade' => $arr['unidade'] ?? '',
                    'latitude' => (float) $arr['latitude'],
                    'longitude' => (float) $arr['longitude'],
                    'valor' => $arr['ultimo_valor'] ?? 20.0,
                    'classificacao' => 'Normal',
                    'distancia_borda_m' => null,
                    'status_operacional' => $arr['status_operacional'],
                ];
            }
        }

        // Inicializa o estado inicial de cada sensor com sua primeira leitura conhecida para continuidade suave
        $estadoAcumulado = $sensoresBase;
        foreach ($leituras as $l) {
            $sid = (int) $l['sensor_id'];
            if (isset($estadoAcumulado[$sid]) && !isset($estadoAcumulado[$sid]['_init'])) {
                $estadoAcumulado[$sid]['valor'] = (float) $l['valor'];
                $estadoAcumulado[$sid]['classificacao'] = (string) $l['classificacao'];
                $estadoAcumulado[$sid]['latitude'] = (float) $l['latitude'];
                $estadoAcumulado[$sid]['longitude'] = (float) $l['longitude'];
                $estadoAcumulado[$sid]['distancia_borda_m'] = $l['distancia_borda_m'];
                $estadoAcumulado[$sid]['_init'] = true;
            }
        }

        $passos = 24;
        $duracaoTotal = max(3600, $fim->getTimestamp() - $inicio->getTimestamp());
        $passoSeg = (int) round($duracaoTotal / $passos);

        $frames = [];
        $idxLeitura = 0;
        $totalLeituras = count($leituras);

        for ($i = 0; $i <= $passos; $i++) {
            $tsAlvo = $inicio->getTimestamp() + ($i * $passoSeg);
            if ($i === $passos) {
                $tsAlvo = $fim->getTimestamp();
            }

            $eventosNaHora = 0;
            while ($idxLeitura < $totalLeituras) {
                $tsL = strtotime((string) $leituras[$idxLeitura]['lido_em']) ?: 0;
                if ($tsL > $tsAlvo) {
                    break;
                }
                $l = $leituras[$idxLeitura];
                $sid = (int) $l['sensor_id'];
                if (isset($estadoAcumulado[$sid])) {
                    $estadoAcumulado[$sid]['valor'] = (float) $l['valor'];
                    $estadoAcumulado[$sid]['classificacao'] = (string) $l['classificacao'];
                    $estadoAcumulado[$sid]['latitude'] = (float) $l['latitude'];
                    $estadoAcumulado[$sid]['longitude'] = (float) $l['longitude'];
                    $estadoAcumulado[$sid]['distancia_borda_m'] = $l['distancia_borda_m'];
                }
                $eventosNaHora++;
                $idxLeitura++;
            }

            $sensoresFrame = [];
            $qtdAlertas = 0;
            $qtdAtencao = 0;
            foreach ($estadoAcumulado as $st) {
                unset($st['_init']);
                if ($st['classificacao'] === 'Alerta') {
                    $qtdAlertas++;
                } elseif ($st['classificacao'] === 'Atencao') {
                    $qtdAtencao++;
                }
                $sensoresFrame[] = $st;
            }

            $frames[] = [
                'indice' => $i,
                'timestamp' => date('c', $tsAlvo),
                'rotulo_hora' => date('d/m H:i', $tsAlvo),
                'eventos_registrados' => $eventosNaHora,
                'alertas_no_quadro' => $qtdAlertas,
                'atencao_no_quadro' => $qtdAtencao,
                'sensores' => $sensoresFrame,
            ];
        }

        HttpResponse::json([
            'inicio' => $inicio->format('c'),
            'fim' => $fim->format('c'),
            'total_frames' => count($frames),
            'total_leituras_analisadas' => $totalLeituras,
            'frames' => $frames,
        ]);
    }

    private function autorizarCanalIotOuSessao(): void
    {
        $tokenEsperado = Env::get('IOT_API_TOKEN', 'ecomining-iot-carajas-token');
        $headerToken = $_SERVER['HTTP_X_IOT_TOKEN'] ?? '';

        if ($headerToken !== '' && hash_equals($tokenEsperado, (string) $headerToken)) {
            return;
        }

        if ($this->authService->usuarioAtual() !== null) {
            return;
        }

        HttpResponse::error('Acesso negado ao barramento IoT. Forneça X-IoT-Token válido ou sessão autenticada.', 401);
    }
}
