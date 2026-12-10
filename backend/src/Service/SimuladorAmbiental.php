<?php

declare(strict_types=1);

namespace EcoMining\Service;

use EcoMining\Domain\Sensor;
use EcoMining\Repository\LimiteRepository;
use EcoMining\Repository\SensorRepository;
use InvalidArgumentException;

/**
 * Motor OO de Simulacao Ambiental Inteligente & Console de Cenarios Ao Vivo (Admin).
 */
final class SimuladorAmbiental
{
    public function __construct(
        private SensorRepository $sensorRepo,
        private LimiteRepository $limiteRepo,
        private TelemetriaIngestor $ingestor
    ) {
    }

    /**
     * Gera payloads realistas para todos os sensores ativos e Online (sem persistir diretamente,
     * permitindo envio via HTTP POST /api/telemetria pelo daemon ou ingestao interna).
     *
     * @return array<int, array<string, mixed>>
     */
    public function gerarLoteTelemetriaRealista(): array
    {
        $sensores = $this->sensorRepo->listar();
        $limitesMap = $this->limiteRepo->mapaPorTipoSensor();
        $horaAtual = (int) date('G');
        $fatorSolar = ($horaAtual >= 11 && $horaAtual <= 16) ? 1.15 : (($horaAtual >= 22 || $horaAtual <= 5) ? 0.85 : 1.0);

        $lote = [];
        foreach ($sensores as $sensor) {
            if (!$sensor->isAtivo() || $sensor->getStatusOperacional() !== 'Online') {
                continue;
            }

            $cfg = $limitesMap[$sensor->getTipoSensor()] ?? null;
            if ($cfg === null) {
                continue;
            }

            $valor = $this->simularValorContinuo($sensor, $cfg, $fatorSolar);
            $bateria = $this->simularCurvaBateria($sensor->getBateriaPct(), $horaAtual);

            $lote[] = [
                'sensor_id' => $sensor->getId(),
                'codigo' => $sensor->getCodigo(),
                'valor' => $valor,
                'bateria_pct' => $bateria,
                'latitude' => $sensor->getLatitude(),
                'longitude' => $sensor->getLongitude(),
                'origem' => 'telemetria_auto',
                'metadados' => [
                    'fator_climatico' => $fatorSolar > 1.0 ? 'Insolação Amazônica Intensa' : 'Estabilidade Atmosférica',
                    'ciclo_diurno_h' => $horaAtual,
                ],
            ];
        }

        return $lote;
    }

    /**
     * Executa um ciclo completo de simulacao ingerindo as leituras geradas.
     */
    public function executarCicloAutomatico(): array
    {
        $lote = $this->gerarLoteTelemetriaRealista();
        $resultados = [];

        foreach ($lote as $item) {
            $resultados[] = $this->ingestor->ingerir($item, 'telemetria_auto');
        }

        // Garante execucao do Watchdog mesmo se nenhum sensor estiver Online
        $watchdog = $this->ingestor->executarWatchdog();

        return [
            'leituras_processadas' => count($resultados),
            'watchdog_novos_eventos' => count($watchdog),
            'resultados' => $resultados,
        ];
    }

    /**
     * Console de Simulacao de Cenarios (exclusivo Admin) para demonstracoes ao vivo.
     */
    public function dispararCenario(string $cenario, array $opcoes = []): array
    {
        return match ($cenario) {
            'pico_turbidez_igarape' => $this->cenarioPicoTurbidez(),
            'foco_calor_borda_urbana' => $this->cenarioFocoCalorBordaUrbana(),
            'nuvem_poeira_lavra_n5' => $this->cenarioPoeiraRuidoLavra(),
            'falha_sensor_watchdog' => $this->cenarioFalhaWatchdog((int) ($opcoes['sensor_id'] ?? 0)),
            'normalizar_ambiente' => $this->cenarioNormalizarParque(),
            'customizado' => $this->cenarioCustomizado($opcoes),
            default => throw new InvalidArgumentException('Cenário de simulação desconhecido: ' . $cenario),
        };
    }

    private function cenarioPicoTurbidez(): array
    {
        $sensor = $this->sensorRepo->buscarPorCodigo('SNS-HID-101') ?? $this->primeiroSensorDoTipo('turbidez');
        $valor = round(mt_rand(15800, 21500) / 100, 2);

        $res = $this->ingestor->ingerir([
            'sensor_id' => $sensor->getId(),
            'valor' => $valor,
            'bateria_pct' => max(25.0, $sensor->getBateriaPct() - 0.3),
            'origem' => 'simulador_cenario',
            'metadados' => [
                'cenario' => 'pico_turbidez_igarape',
                'causa_simulada' => 'Rompimento parcial de leira de contenção após tromba d\'água em Carajás',
            ],
        ], 'simulador_cenario');

        return [
            'cenario' => 'Pico Crítico de Turbidez Hídrica',
            'descricao' => sprintf('Injetado pico de %.2f NTU no sensor %s (Rio Parauapebas / Igarapé).', $valor, $sensor->getCodigo()),
            'telemetria' => $res,
        ];
    }

    private function cenarioFocoCalorBordaUrbana(): array
    {
        $sensor = $this->sensorRepo->buscarPorCodigo('SNS-THM-401') ?? $this->primeiroSensorDoTipo('temperatura_foco');
        $valor = round(mt_rand(6900, 8450) / 100, 2);

        // Coordenada proxima a borda urbana de Parauapebas (Cidade Jardim) para demonstrar calculo geodesico
        $latFoco = -6.0605000;
        $lonFoco = -49.8789000;

        $res = $this->ingestor->ingerir([
            'sensor_id' => $sensor->getId(),
            'valor' => $valor,
            'latitude' => $latFoco,
            'longitude' => $lonFoco,
            'origem' => 'simulador_cenario',
            'metadados' => [
                'cenario' => 'foco_calor_borda_urbana',
                'causa_simulada' => 'Foco de queimada em vegetação seca próximo ao perímetro urbano de Parauapebas',
            ],
        ], 'simulador_cenario');

        return [
            'cenario' => 'Foco Térmico Próximo à Borda Urbana',
            'descricao' => sprintf(
                'Injetado foco térmico de %.2f °C a %.0f metros da borda urbana de Parauapebas.',
                $valor,
                (float) ($res['distancia_borda_urbana_m'] ?? 0)
            ),
            'telemetria' => $res,
        ];
    }

    private function cenarioPoeiraRuidoLavra(): array
    {
        $sensorAr = $this->sensorRepo->buscarPorCodigo('SNS-AIR-201') ?? $this->primeiroSensorDoTipo('qualidade_ar');
        $sensorRuido = $this->sensorRepo->buscarPorCodigo('SNS-NOI-301') ?? $this->primeiroSensorDoTipo('ruido');

        $valAr = round(mt_rand(17800, 22800) / 100, 2);
        $valRuido = round(mt_rand(8850, 9620) / 100, 2);

        $resAr = $this->ingestor->ingerir([
            'sensor_id' => $sensorAr->getId(),
            'valor' => $valAr,
            'origem' => 'simulador_cenario',
            'metadados' => ['cenario' => 'nuvem_poeira_lavra_n5', 'evento' => 'Detonação controlada + rajada de vento seco'],
        ], 'simulador_cenario');

        $resRuido = $this->ingestor->ingerir([
            'sensor_id' => $sensorRuido->getId(),
            'valor' => $valRuido,
            'origem' => 'simulador_cenario',
            'metadados' => ['cenario' => 'nuvem_poeira_lavra_n5', 'evento' => 'Detonação controlada em bancada N5'],
        ], 'simulador_cenario');

        return [
            'cenario' => 'Detonação na Lavra N5 (Poeira PM10 + Ruído)',
            'descricao' => sprintf('Injetados %.2f µg/m³ de poeira e %.2f dB de pressão sonora na Serra Norte N5.', $valAr, $valRuido),
            'telemetria' => [$resAr, $resRuido],
        ];
    }

    private function cenarioFalhaWatchdog(int $sensorId): array
    {
        $alvo = $sensorId > 0
            ? $this->sensorRepo->buscarPorId($sensorId)
            : ($this->sensorRepo->buscarPorCodigo('SNS-HID-102') ?? $this->primeiroSensorOnline());

        if ($alvo === null) {
            throw new InvalidArgumentException('Nenhum sensor encontrado para simular queda de sinal.');
        }

        // Forca bateria critica (1%) em sensor Online e roda o Watchdog imediatamente
        $this->sensorRepo->atualizarEstadoTelemetria(
            (int) $alvo->getId(),
            $alvo->getUltimoValor() ?? 20.0,
            'Normal',
            1.0,
            'Online'
        );

        $eventos = $this->ingestor->executarWatchdog();

        return [
            'cenario' => 'Queda de Comunicação / Bateria Crítica (Watchdog)',
            'descricao' => sprintf('Sensor %s perdeu alimentação solar (1%%) e foi detectado automaticamente pelo Watchdog.', $alvo->getCodigo()),
            'watchdog_eventos' => $eventos,
        ];
    }

    private function cenarioNormalizarParque(): array
    {
        $sensores = $this->sensorRepo->listar();
        $limitesMap = $this->limiteRepo->mapaPorTipoSensor();
        $processados = 0;

        foreach ($sensores as $s) {
            if (!$s->isAtivo()) {
                continue;
            }
            $cfg = $limitesMap[$s->getTipoSensor()] ?? null;
            $ideal = $cfg !== null ? (float) $cfg['valor_ideal'] : 25.0;
            $ruidoLeve = $ideal * (mt_rand(-8, 12) / 100);

            $this->ingestor->ingerir([
                'sensor_id' => $s->getId(),
                'valor' => max(1.0, round($ideal + $ruidoLeve, 2)),
                'bateria_pct' => round(mt_rand(920, 995) / 10, 1),
                'origem' => 'telemetria_auto',
                'metadados' => ['cenario' => 'normalizar_ambiente'],
            ], 'telemetria_auto');
            $processados++;
        }

        return [
            'cenario' => 'Estabilização Ambiental e Recarga do Parque IoT',
            'descricao' => sprintf('%d sensores reconectados em faixa normal com baterias solares recarregadas.', $processados),
            'sensores_normalizados' => $processados,
        ];
    }

    private function cenarioCustomizado(array $opcoes): array
    {
        if (empty($opcoes['sensor_id']) || !isset($opcoes['valor'])) {
            throw new InvalidArgumentException('Informe "sensor_id" e "valor" para injeção customizada.');
        }

        $res = $this->ingestor->ingerir([
            'sensor_id' => (int) $opcoes['sensor_id'],
            'valor' => (float) $opcoes['valor'],
            'bateria_pct' => isset($opcoes['bateria_pct']) ? (float) $opcoes['bateria_pct'] : null,
            'origem' => 'simulador_cenario',
            'metadados' => ['cenario' => 'injecao_manual_admin'],
        ], 'simulador_cenario');

        return [
            'cenario' => 'Injeção Customizada de Telemetria',
            'descricao' => sprintf(
                'Leitura %.2f %s injetada no sensor %s (%s).',
                $res['valor'],
                $res['unidade'],
                $res['sensor_codigo'],
                $res['classificacao']
            ),
            'telemetria' => $res,
        ];
    }

    /**
     * Passeio aleatorio com reversao suave a media (Ornstein-Uhlenbeck simplificado)
     * para gerar curvas temporais realistas nos graficos.
     */
    private function simularValorContinuo(Sensor $sensor, array $cfg, float $fatorSolar): float
    {
        $ideal = (float) $cfg['valor_ideal'] * $fatorSolar;
        $atencao = (float) $cfg['limite_atencao'];
        $anterior = $sensor->getUltimoValor() ?? $ideal;

        // Reversao gradual em direcao a faixa operacional normal + variacao estocastica
        $alvoBase = ($ideal * 0.72) + ($atencao * 0.25);
        $deltaReversao = ($alvoBase - $anterior) * 0.28;
        $amplitudeRuido = max(1.2, ($atencao - $ideal) * 0.16);
        $ruido = (mt_rand(-100, 105) / 100.0) * $amplitudeRuido;

        // Pequena chance (4%) de micro-pico operacional realista
        $pico = mt_rand(1, 100) <= 4 ? ($amplitudeRuido * 2.1) : 0.0;

        return round(max(1.0, $anterior + $deltaReversao + $ruido + $pico), 2);
    }

    private function simularCurvaBateria(float $atual, int $hora): float
    {
        // Durante o dia (7h as 17h) painel fotovoltaico recarrega levemente; a noite drena
        $delta = ($hora >= 7 && $hora <= 17)
            ? (mt_rand(2, 12) / 100.0)
            : -(mt_rand(5, 18) / 100.0);

        return round(max(3.0, min(100.0, $atual + $delta)), 2);
    }

    private function primeiroSensorDoTipo(string $tipo): Sensor
    {
        $lista = $this->sensorRepo->listar(null, $tipo);
        if ($lista === []) {
            throw new InvalidArgumentException("Nenhum sensor cadastrado para o tipo {$tipo}.");
        }
        return $lista[0];
    }

    private function primeiroSensorOnline(): ?Sensor
    {
        $lista = $this->sensorRepo->listar(null, null, 'Online');
        return $lista[0] ?? null;
    }
}
