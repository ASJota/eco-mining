<?php

declare(strict_types=1);

namespace EcoMining\Service;

use DateTimeImmutable;
use EcoMining\Domain\Leitura;
use EcoMining\Domain\Sensor;
use EcoMining\Repository\AcaoCorretivaRepository;
use EcoMining\Repository\AlertaRepository;
use EcoMining\Repository\AreaRepository;
use EcoMining\Repository\LeituraRepository;
use EcoMining\Repository\SensorRepository;
use EcoMining\Repository\UsuarioRepository;
use InvalidArgumentException;
use PDO;

/**
 * Pipeline Central de Ingestao IoT:
 * 1. Valida sensor e calcula distancia geodesica (borda urbana / reserva)
 * 2. Classifica automaticamente (Normal / Atencao / Alerta)
 * 3. Persiste telemetria e atualiza saude do sensor
 * 4. Abre Alerta + Acao Corretiva com SLA e Timeline Imutavel em caso de desvio
 * 5. Recalcula IQA da area e executa Watchdog de sensores offline
 */
final class TelemetriaIngestor
{
    public function __construct(
        private PDO $pdo,
        private SensorRepository $sensorRepo,
        private AreaRepository $areaRepo,
        private LeituraRepository $leituraRepo,
        private AlertaRepository $alertaRepo,
        private AcaoCorretivaRepository $acaoRepo,
        private UsuarioRepository $usuarioRepo,
        private ClassificadorRisco $classificador,
        private GeoCalculo $geoCalculo,
        private ?NotificacaoService $notificacaoService = null
    ) {
    }

    /**
     * Ingere uma leitura unica de telemetria e executa toda a automacao de fluxo.
     */
    public function ingerir(array $payload, string $origemPadrao = 'api_externa'): array
    {
        $sensor = $this->resolverSensor($payload);
        if (!$sensor->isAtivo()) {
            throw new InvalidArgumentException(sprintf('O sensor %s está desativado.', $sensor->getCodigo()));
        }

        if (!isset($payload['valor']) || !is_numeric($payload['valor'])) {
            throw new InvalidArgumentException('O campo numérico "valor" é obrigatório na telemetria.');
        }

        $valor = round((float) $payload['valor'], 2);
        $bateria = isset($payload['bateria_pct']) && is_numeric($payload['bateria_pct'])
            ? max(0.0, min(100.0, (float) $payload['bateria_pct']))
            : $sensor->getBateriaPct();

        $lat = isset($payload['latitude']) && is_numeric($payload['latitude'])
            ? (float) $payload['latitude']
            : $sensor->getLatitude();
        $lon = isset($payload['longitude']) && is_numeric($payload['longitude'])
            ? (float) $payload['longitude']
            : $sensor->getLongitude();

        $origem = isset($payload['origem']) && in_array($payload['origem'], ['telemetria_auto', 'simulador_cenario', 'api_externa'], true)
            ? (string) $payload['origem']
            : $origemPadrao;

        $metadados = isset($payload['metadados']) && is_array($payload['metadados'])
            ? $payload['metadados']
            : null;

        $avaliacao = $this->classificador->classificarPorTipo($sensor->getTipoSensor(), $valor);
        $classificacao = (string) $avaliacao['classificacao'];

        $areas = $this->areaRepo->listar();
        $distanciaBordaM = $this->geoCalculo->menorDistanciaZonaSensivelMetros($lat, $lon, $areas, 'borda_urbana');
        $distanciaReservaM = $this->geoCalculo->menorDistanciaZonaSensivelMetros($lat, $lon, $areas, 'reserva');

        if ($distanciaReservaM !== null) {
            $metadados = array_merge($metadados ?? [], ['distancia_reserva_m' => $distanciaReservaM]);
        }

        $this->pdo->beginTransaction();
        try {
            $leitura = new Leitura(
                id: null,
                sensorId: (int) $sensor->getId(),
                areaId: $sensor->getAreaId(),
                tipoSensor: $sensor->getTipoSensor(),
                valor: $valor,
                unidade: (string) $avaliacao['unidade'],
                bateriaPct: $bateria,
                latitude: $lat,
                longitude: $lon,
                classificacao: $classificacao,
                distanciaBordaM: $distanciaBordaM,
                origem: $origem,
                metadados: $metadados
            );

            $leituraId = $this->leituraRepo->registrar($leitura);

            $novoStatusSensor = $bateria <= 1.0 ? 'Offline' : 'Online';
            $this->sensorRepo->atualizarEstadoTelemetria(
                (int) $sensor->getId(),
                $valor,
                $classificacao,
                $bateria,
                $novoStatusSensor
            );

            $alertaGeradoId = null;
            $acaoGeradaId = null;

            // Automacao de Fluxo: desvio (Atencao ou Alerta) gera Alerta e Acao Corretiva com SLA
            $forcarIncidente = ($origem === 'simulador_cenario');
            if (in_array($classificacao, ['Atencao', 'Alerta'], true)) {
                $janelaDeduplicacao = $classificacao === 'Alerta' ? 15 : 45;
                $jaExiste = !$forcarIncidente && $this->alertaRepo->existeAlertaAbertoRecente(
                    (int) $sensor->getId(),
                    $classificacao,
                    $janelaDeduplicacao
                );

                if (!$jaExiste) {
                    [$alertaGeradoId, $acaoGeradaId] = $this->abrirIncidenteAutomatico(
                        $leituraId,
                        $sensor,
                        $valor,
                        $avaliacao,
                        $distanciaBordaM
                    );
                }
            }

            $iqaInfo = $this->classificador->recalcularIqaArea($sensor->getAreaId());
            $watchdogEventos = $this->executarWatchdog();

            $this->pdo->commit();

            return [
                'leitura_id' => $leituraId,
                'sensor_codigo' => $sensor->getCodigo(),
                'area_id' => $sensor->getAreaId(),
                'tipo_sensor' => $sensor->getTipoSensor(),
                'valor' => $valor,
                'unidade' => $avaliacao['unidade'],
                'classificacao' => $classificacao,
                'distancia_borda_urbana_m' => $distanciaBordaM,
                'iqa_area' => $iqaInfo,
                'alerta_gerado_id' => $alertaGeradoId,
                'acao_corretiva_gerada_id' => $acaoGeradaId,
                'watchdog_acionados' => count($watchdogEventos),
            ];
        } catch (\Throwable $e) {
            if ($this->pdo->inTransaction()) {
                $this->pdo->rollBack();
            }
            throw $e;
        }
    }

    /**
     * Monitora a saude do parque de sensores (Watchdog) para detectar perda de sinal ou bateria esgotada.
     *
     * @return array<int, array<string, mixed>>
     */
    public function executarWatchdog(): array
    {
        $expirados = $this->sensorRepo->buscarSensoresExpiradosWatchdog();
        $eventos = [];

        foreach ($expirados as $row) {
            $sensorId = (int) $row['id'];
            $areaId = (int) $row['area_id'];
            $codigo = (string) $row['codigo'];
            $nome = (string) $row['nome'];
            $bateria = (float) $row['bateria_pct'];

            $this->sensorRepo->marcarOffline($sensorId);

            if ($this->alertaRepo->existeAlertaAbertoRecente($sensorId, 'Watchdog', 120)) {
                continue;
            }

            $motivo = $bateria <= 2.0
                ? sprintf('Bateria esgotada (%.1f%%)', $bateria)
                : 'Perda de heartbeat/telemetria acima do limite operacional';

            $alertaId = $this->alertaRepo->criar([
                'leitura_id' => null,
                'sensor_id' => $sensorId,
                'area_id' => $areaId,
                'nivel' => 'Watchdog',
                'titulo' => sprintf('Watchdog IoT: Sensor Offline (%s)', $codigo),
                'mensagem' => sprintf('O sensor "%s" (%s) entrou em estado Offline. Diagnóstico: %s.', $nome, $codigo, $motivo),
                'valor_detectado' => $bateria,
                'limite_referencia' => 15.0,
                'unidade' => '%',
                'status' => 'Ativo',
            ]);

            $resp = $this->usuarioRepo->buscarResponsavelPadrao();
            $prazoSla = (new DateTimeImmutable('+6 hours'))->format('Y-m-d H:i:sP');

            $acaoId = $this->acaoRepo->criar([
                'alerta_id' => $alertaId,
                'area_id' => $areaId,
                'responsavel_id' => $resp['id'],
                'responsavel_nome' => $resp['nome'],
                'titulo' => sprintf('Manutenção de Telemetria — Restabelecer %s', $codigo),
                'descricao' => sprintf('Inspecionar alimentação solar/bateria e link LoRaWAN do dispositivo %s (%s). %s.', $codigo, $nome, $motivo),
                'prioridade' => 'Alta',
                'status' => 'Pendente',
                'prazo_sla' => $prazoSla,
            ]);

            $this->acaoRepo->gerarChecklistPadrao($acaoId, 'watchdog');

            $this->acaoRepo->registrarEventoTimeline(
                $acaoId,
                null,
                'Watchdog IoT EcoMining',
                'sistema',
                'ABERTURA_AUTOMATICA',
                null,
                'Pendente',
                sprintf('Watchdog detectou ausência de telemetria no sensor %s. Ordem de manutenção aberta automaticamente (SLA: 6h).', $codigo)
            );

            $this->notificacaoService?->processarDisparoIncidente(
                $alertaId,
                $acaoId,
                'Watchdog',
                Sensor::fromRow($row),
                $bateria,
                '%',
                $resp['id'],
                $resp['nome'],
                6,
                null
            );

            $eventos[] = [
                'sensor_id' => $sensorId,
                'sensor_codigo' => $codigo,
                'alerta_id' => $alertaId,
                'acao_id' => $acaoId,
            ];
        }

        return $eventos;
    }

    /**
     * @return array{0: int, 1: int}
     */
    private function abrirIncidenteAutomatico(
        int $leituraId,
        Sensor $sensor,
        float $valor,
        array $avaliacao,
        ?float $distanciaBordaM
    ): array {
        $classificacao = (string) $avaliacao['classificacao'];
        $limiteRef = $classificacao === 'Alerta'
            ? (float) $avaliacao['limite_alerta']
            : (float) $avaliacao['limite_atencao'];
        $slaHoras = max(1, (int) $avaliacao['sla_horas']);

        $sufixoDist = ($sensor->getTipoSensor() === 'temperatura_foco' && $distanciaBordaM !== null)
            ? sprintf(' Distância até a borda urbana de Parauapebas: %s m.', number_format($distanciaBordaM, 0, ',', '.'))
            : '';

        $tituloAlerta = sprintf(
            '%s de %s — %s',
            $classificacao === 'Alerta' ? 'Alerta Crítico' : 'Desvio em Atenção',
            $avaliacao['indicador'],
            $sensor->getCodigo()
        );

        $mensagemAlerta = sprintf(
            'Telemetria automática registrou %.2f %s no sensor %s (%s), acima do gatilho de %s (%.2f %s).%s',
            $valor,
            $avaliacao['unidade'],
            $sensor->getCodigo(),
            $sensor->getNome(),
            strtolower($classificacao),
            $limiteRef,
            $avaliacao['unidade'],
            $sufixoDist
        );

        $alertaId = $this->alertaRepo->criar([
            'leitura_id' => $leituraId,
            'sensor_id' => $sensor->getId(),
            'area_id' => $sensor->getAreaId(),
            'nivel' => $classificacao,
            'titulo' => $tituloAlerta,
            'mensagem' => $mensagemAlerta,
            'valor_detectado' => $valor,
            'limite_referencia' => $limiteRef,
            'unidade' => $avaliacao['unidade'],
            'distancia_borda_m' => $distanciaBordaM,
            'status' => 'Ativo',
        ]);

        $resp = $this->usuarioRepo->buscarResponsavelPadrao();
        $prioridade = $classificacao === 'Alerta' ? 'Critica' : 'Media';
        $prazoSla = (new DateTimeImmutable("+{$slaHoras} hours"))->format('Y-m-d H:i:sP');

        $planoPadrao = match ($sensor->getTipoSensor()) {
            'turbidez' => 'Vistoriar bacias de contenção/drenagem pluvial, verificar barreiras de silte e coletar amostra para análise físico-química.',
            'qualidade_ar' => 'Acionar caminhões-pipa para umectação de vias operacionais e inspecionar aspersores de britagem.',
            'ruido' => 'Auditar fontes sonoras de maquinário pesado, barreiras acústicas e operação próxima ao perímetro.',
            'temperatura_foco' => 'Acionar imediatamente brigada florestal Carajás, verificar aceiros e monitorar propagação térmica georreferenciada.',
            default => 'Executar protocolo padrão de inspeção ambiental em campo.',
        };

        $acaoId = $this->acaoRepo->criar([
            'alerta_id' => $alertaId,
            'area_id' => $sensor->getAreaId(),
            'responsavel_id' => $resp['id'],
            'responsavel_nome' => $resp['nome'],
            'titulo' => sprintf('Mitigação Automática: %s (%s)', $avaliacao['indicador'], $sensor->getCodigo()),
            'descricao' => $planoPadrao . $sufixoDist,
            'prioridade' => $prioridade,
            'status' => 'Pendente',
            'prazo_sla' => $prazoSla,
        ]);

        $this->acaoRepo->gerarChecklistPadrao($acaoId, $sensor->getTipoSensor());

        $this->acaoRepo->registrarEventoTimeline(
            $acaoId,
            null,
            'Motor IoT EcoMining',
            'sistema',
            'ABERTURA_AUTOMATICA',
            null,
            'Pendente',
            sprintf(
                'Incidente aberto automaticamente por telemetria (%.2f %s | Gatilho: %.2f %s | SLA: %dh). Designado inicialmente a %s.',
                $valor,
                $avaliacao['unidade'],
                $limiteRef,
                $avaliacao['unidade'],
                $slaHoras,
                $resp['nome']
            )
        );

        $this->notificacaoService?->processarDisparoIncidente(
            $alertaId,
            $acaoId,
            $classificacao,
            $sensor,
            $valor,
            (string) $avaliacao['unidade'],
            $resp['id'],
            $resp['nome'],
            $slaHoras,
            $distanciaBordaM
        );

        return [$alertaId, $acaoId];
    }

    private function resolverSensor(array $payload): Sensor
    {
        $sensor = null;
        if (!empty($payload['sensor_id']) && is_numeric($payload['sensor_id'])) {
            $sensor = $this->sensorRepo->buscarPorId((int) $payload['sensor_id']);
        } elseif (!empty($payload['codigo']) || !empty($payload['sensor_codigo'])) {
            $cod = (string) ($payload['codigo'] ?? $payload['sensor_codigo']);
            $sensor = $this->sensorRepo->buscarPorCodigo($cod);
        }

        if ($sensor === null) {
            throw new InvalidArgumentException('Sensor virtual não encontrado. Informe "sensor_id" ou "codigo" válido.');
        }

        return $sensor;
    }
}
