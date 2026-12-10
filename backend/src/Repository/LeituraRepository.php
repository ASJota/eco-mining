<?php

declare(strict_types=1);

namespace EcoMining\Repository;

use EcoMining\Domain\Leitura;
use PDO;

final class LeituraRepository
{
    public function __construct(private PDO $pdo)
    {
    }

    public function registrar(Leitura $leitura): int
    {
        $stmt = $this->pdo->prepare(
            'INSERT INTO leituras_telemetria (
                sensor_id, area_id, tipo_sensor, valor, unidade, bateria_pct,
                latitude, longitude, classificacao, distancia_borda_m, origem, metadados, lido_em
             ) VALUES (
                :sensor_id, :area_id, :tipo_sensor, :valor, :unidade, :bateria_pct,
                :lat, :lon, :classificacao, :distancia_borda_m, :origem, :metadados, NOW()
             )
             RETURNING id'
        );

        $metaJson = $leitura->getMetadados() !== null
            ? json_encode($leitura->getMetadados(), JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES)
            : null;

        $stmt->execute([
            ':sensor_id' => $leitura->getSensorId(),
            ':area_id' => $leitura->getAreaId(),
            ':tipo_sensor' => $leitura->getTipoSensor(),
            ':valor' => round($leitura->getValor(), 2),
            ':unidade' => $leitura->getUnidade(),
            ':bateria_pct' => round($leitura->getBateriaPct(), 2),
            ':lat' => $leitura->getLatitude(),
            ':lon' => $leitura->getLongitude(),
            ':classificacao' => $leitura->getClassificacao(),
            ':distancia_borda_m' => $leitura->getDistanciaBordaM() !== null ? round($leitura->getDistanciaBordaM(), 2) : null,
            ':origem' => $leitura->getOrigem(),
            ':metadados' => $metaJson,
        ]);

        return (int) $stmt->fetchColumn();
    }

    /**
     * @return array<int, array<string, mixed>>
     */
    public function listarFiltrado(array $filtros = [], int $limit = 100): array
    {
        $conds = [];
        $params = [];

        if (!empty($filtros['area_id'])) {
            $conds[] = 'lt.area_id = :area_id';
            $params[':area_id'] = (int) $filtros['area_id'];
        }
        if (!empty($filtros['sensor_id'])) {
            $conds[] = 'lt.sensor_id = :sensor_id';
            $params[':sensor_id'] = (int) $filtros['sensor_id'];
        }
        if (!empty($filtros['tipo_sensor'])) {
            $conds[] = 'lt.tipo_sensor = :tipo_sensor';
            $params[':tipo_sensor'] = (string) $filtros['tipo_sensor'];
        }
        if (!empty($filtros['classificacao'])) {
            $conds[] = 'lt.classificacao = :classificacao';
            $params[':classificacao'] = (string) $filtros['classificacao'];
        }
        if (!empty($filtros['data_inicio'])) {
            $conds[] = 'lt.lido_em >= (:data_inicio)::date';
            $params[':data_inicio'] = (string) $filtros['data_inicio'];
        }
        if (!empty($filtros['data_fim'])) {
            $conds[] = "lt.lido_em < ((:data_fim)::date + INTERVAL '1 day')";
            $params[':data_fim'] = (string) $filtros['data_fim'];
        }

        $where = $conds !== [] ? 'WHERE ' . implode(' AND ', $conds) : '';
        $safeLimit = max(1, min(2000, $limit));

        $stmt = $this->pdo->prepare(
            "SELECT lt.*, s.codigo AS sensor_codigo, s.nome AS sensor_nome, a.nome AS area_nome
             FROM leituras_telemetria lt
             INNER JOIN sensores s ON s.id = lt.sensor_id
             INNER JOIN areas_monitoradas a ON a.id = lt.area_id
             {$where}
             ORDER BY lt.lido_em DESC, lt.id DESC
             LIMIT {$safeLimit}"
        );
        $stmt->execute($params);

        return array_map(static fn (array $r): array => Leitura::fromRow($r)->toArray(), $stmt->fetchAll());
    }

    /**
     * Retorna serie temporal ascendente para graficos Chart.js por tipo de sensor.
     *
     * @return array<int, array<string, mixed>>
     */
    public function serieTemporalPorTipo(string $tipoSensor, int $limit = 25): array
    {
        $safeLimit = max(5, min(200, $limit));
        $stmt = $this->pdo->prepare(
            "SELECT sub.*
             FROM (
                 SELECT lt.id, lt.sensor_id, lt.area_id, lt.tipo_sensor, lt.valor, lt.unidade,
                        lt.bateria_pct, lt.latitude, lt.longitude, lt.classificacao,
                        lt.distancia_borda_m, lt.origem, lt.metadados, lt.lido_em,
                        s.codigo AS sensor_codigo, s.nome AS sensor_nome, a.nome AS area_nome
                 FROM leituras_telemetria lt
                 INNER JOIN sensores s ON s.id = lt.sensor_id
                 INNER JOIN areas_monitoradas a ON a.id = lt.area_id
                 WHERE lt.tipo_sensor = :tipo
                 ORDER BY lt.lido_em DESC, lt.id DESC
                 LIMIT {$safeLimit}
             ) sub
             ORDER BY sub.lido_em ASC, sub.id ASC"
        );
        $stmt->execute([':tipo' => $tipoSensor]);

        return array_map(static fn (array $r): array => Leitura::fromRow($r)->toArray(), $stmt->fetchAll());
    }

    /**
     * Busca ultimas leituras por tipo de sensor dentro de uma area para calculo do IQA.
     *
     * @return array<int, array<string, mixed>>
     */
    public function ultimasLeiturasDaAreaPorTipo(int $areaId): array
    {
        $stmt = $this->pdo->prepare(
            'SELECT DISTINCT ON (lt.tipo_sensor)
                    lt.tipo_sensor, lt.valor, lt.classificacao, lt.lido_em
             FROM leituras_telemetria lt
             WHERE lt.area_id = :area_id
             ORDER BY lt.tipo_sensor, lt.lido_em DESC, lt.id DESC'
        );
        $stmt->execute([':area_id' => $areaId]);

        return $stmt->fetchAll();
    }

    /**
     * Lista leituras em ordem cronologica dentro de uma janela temporal para o Modo Replay de Crise.
     *
     * @return array<int, array<string, mixed>>
     */
    public function listarJanelaReplay(string $inicioIso, string $fimIso): array
    {
        $stmt = $this->pdo->prepare(
            'SELECT lt.id, lt.sensor_id, lt.area_id, lt.tipo_sensor, lt.valor, lt.unidade,
                    lt.bateria_pct, lt.latitude, lt.longitude, lt.classificacao,
                    lt.distancia_borda_m, lt.origem, lt.lido_em,
                    s.codigo AS sensor_codigo, s.nome AS sensor_nome, a.nome AS area_nome
             FROM leituras_telemetria lt
             INNER JOIN sensores s ON s.id = lt.sensor_id
             INNER JOIN areas_monitoradas a ON a.id = lt.area_id
             WHERE lt.lido_em >= :inicio::timestamptz
               AND lt.lido_em <= :fim::timestamptz
             ORDER BY lt.lido_em ASC, lt.id ASC
             LIMIT 2500'
        );
        $stmt->execute([
            ':inicio' => $inicioIso,
            ':fim' => $fimIso,
        ]);

        return array_map(static fn (array $r): array => Leitura::fromRow($r)->toArray(), $stmt->fetchAll());
    }
}
