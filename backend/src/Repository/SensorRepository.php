<?php

declare(strict_types=1);

namespace EcoMining\Repository;

use EcoMining\Domain\Sensor;
use PDO;

final class SensorRepository
{
    public function __construct(private PDO $pdo)
    {
    }

    public function listar(?int $areaId = null, ?string $tipoSensor = null, ?string $status = null): array
    {
        $conds = [];
        $params = [];

        if ($areaId !== null && $areaId > 0) {
            $conds[] = 's.area_id = :area_id';
            $params[':area_id'] = $areaId;
        }
        if ($tipoSensor !== null && $tipoSensor !== '') {
            $conds[] = 's.tipo_sensor = :tipo';
            $params[':tipo'] = $tipoSensor;
        }
        if ($status !== null && $status !== '') {
            $conds[] = 's.status_operacional = :status';
            $params[':status'] = $status;
        }

        $where = $conds !== [] ? 'WHERE ' . implode(' AND ', $conds) : '';

        $stmt = $this->pdo->prepare(
            "SELECT s.*, a.nome AS area_nome, l.indicador, l.unidade
             FROM sensores s
             INNER JOIN areas_monitoradas a ON a.id = s.area_id
             INNER JOIN limites_config l ON l.tipo_sensor = s.tipo_sensor
             {$where}
             ORDER BY s.id ASC"
        );
        $stmt->execute($params);

        return array_map(static fn (array $r): Sensor => Sensor::fromRow($r), $stmt->fetchAll());
    }

    public function buscarPorId(int $id): ?Sensor
    {
        $stmt = $this->pdo->prepare(
            'SELECT s.*, a.nome AS area_nome, l.indicador, l.unidade
             FROM sensores s
             INNER JOIN areas_monitoradas a ON a.id = s.area_id
             INNER JOIN limites_config l ON l.tipo_sensor = s.tipo_sensor
             WHERE s.id = :id
             LIMIT 1'
        );
        $stmt->execute([':id' => $id]);
        $r = $stmt->fetch();

        return $r ? Sensor::fromRow($r) : null;
    }

    public function buscarPorCodigo(string $codigo): ?Sensor
    {
        $stmt = $this->pdo->prepare(
            'SELECT s.*, a.nome AS area_nome, l.indicador, l.unidade
             FROM sensores s
             INNER JOIN areas_monitoradas a ON a.id = s.area_id
             INNER JOIN limites_config l ON l.tipo_sensor = s.tipo_sensor
             WHERE UPPER(s.codigo) = UPPER(:codigo)
             LIMIT 1'
        );
        $stmt->execute([':codigo' => trim($codigo)]);
        $r = $stmt->fetch();

        return $r ? Sensor::fromRow($r) : null;
    }

    public function atualizarEstadoTelemetria(
        int $sensorId,
        float $valor,
        string $classificacao,
        float $bateriaPct,
        string $statusOperacional = 'Online'
    ): void {
        $stmt = $this->pdo->prepare(
            'UPDATE sensores
             SET ultimo_valor = :valor,
                 ultima_classificacao = :classificacao,
                 bateria_pct = :bateria,
                 status_operacional = :status,
                 ultima_leitura_em = NOW()
             WHERE id = :id'
        );
        $stmt->execute([
            ':valor' => round($valor, 2),
            ':classificacao' => $classificacao,
            ':bateria' => round(max(0.0, min(100.0, $bateriaPct)), 2),
            ':status' => $statusOperacional,
            ':id' => $sensorId,
        ]);
    }

    public function marcarOffline(int $sensorId, ?float $bateriaPct = null): void
    {
        if ($bateriaPct !== null) {
            $stmt = $this->pdo->prepare(
                "UPDATE sensores
                 SET status_operacional = 'Offline',
                     bateria_pct = :bateria,
                     ultima_leitura_em = NOW() - INTERVAL '30 minutes'
                 WHERE id = :id"
            );
            $stmt->execute([':bateria' => round($bateriaPct, 2), ':id' => $sensorId]);
            return;
        }

        $stmt = $this->pdo->prepare("UPDATE sensores SET status_operacional = 'Offline' WHERE id = :id");
        $stmt->execute([':id' => $sensorId]);
    }

    public function buscarSensoresExpiradosWatchdog(): array
    {
        $stmt = $this->pdo->query(
            "SELECT s.*, a.nome AS area_nome
             FROM sensores s
             INNER JOIN areas_monitoradas a ON a.id = s.area_id
             WHERE s.ativo = TRUE
               AND s.status_operacional = 'Online'
               AND (
                   s.bateria_pct <= 2.0
                   OR (
                       s.ultima_leitura_em IS NOT NULL
                       AND EXTRACT(EPOCH FROM (NOW() - s.ultima_leitura_em)) > GREATEST(s.intervalo_segundos * 8, 300)
                   )
               )"
        );

        return $stmt->fetchAll();
    }

    public function criar(array $dados): int
    {
        $stmt = $this->pdo->prepare(
            'INSERT INTO sensores (codigo, nome, area_id, tipo_sensor, latitude, longitude, bateria_pct, status_operacional, intervalo_segundos, firmware, ativo)
             VALUES (:codigo, :nome, :area_id, :tipo_sensor, :lat, :lon, :bateria, :status, :intervalo, :firmware, :ativo)
             RETURNING id'
        );
        $stmt->bindValue(':codigo', strtoupper(trim((string) $dados['codigo'])));
        $stmt->bindValue(':nome', trim((string) $dados['nome']));
        $stmt->bindValue(':area_id', (int) $dados['area_id'], PDO::PARAM_INT);
        $stmt->bindValue(':tipo_sensor', (string) $dados['tipo_sensor']);
        $stmt->bindValue(':lat', (float) $dados['latitude']);
        $stmt->bindValue(':lon', (float) $dados['longitude']);
        $stmt->bindValue(':bateria', round((float) ($dados['bateria_pct'] ?? 100.0), 2));
        $stmt->bindValue(':status', (string) ($dados['status_operacional'] ?? 'Online'));
        $stmt->bindValue(':intervalo', max(5, (int) ($dados['intervalo_segundos'] ?? 30)), PDO::PARAM_INT);
        $stmt->bindValue(':firmware', (string) ($dados['firmware'] ?? 'v2.4.1-carajas'));
        $stmt->bindValue(':ativo', (bool) ($dados['ativo'] ?? true), PDO::PARAM_BOOL);
        $stmt->execute();

        return (int) $stmt->fetchColumn();
    }

    public function atualizar(int $id, array $dados): bool
    {
        $stmt = $this->pdo->prepare(
            'UPDATE sensores
             SET nome = :nome,
                 area_id = :area_id,
                 tipo_sensor = :tipo_sensor,
                 latitude = :lat,
                 longitude = :lon,
                 bateria_pct = :bateria,
                 status_operacional = :status,
                 intervalo_segundos = :intervalo,
                 firmware = :firmware,
                 ativo = :ativo
             WHERE id = :id'
        );
        $stmt->bindValue(':nome', trim((string) $dados['nome']));
        $stmt->bindValue(':area_id', (int) $dados['area_id'], PDO::PARAM_INT);
        $stmt->bindValue(':tipo_sensor', (string) $dados['tipo_sensor']);
        $stmt->bindValue(':lat', (float) $dados['latitude']);
        $stmt->bindValue(':lon', (float) $dados['longitude']);
        $stmt->bindValue(':bateria', round((float) ($dados['bateria_pct'] ?? 100.0), 2));
        $stmt->bindValue(':status', (string) ($dados['status_operacional'] ?? 'Online'));
        $stmt->bindValue(':intervalo', max(5, (int) ($dados['intervalo_segundos'] ?? 30)), PDO::PARAM_INT);
        $stmt->bindValue(':firmware', (string) ($dados['firmware'] ?? 'v2.4.1-carajas'));
        $stmt->bindValue(':ativo', (bool) ($dados['ativo'] ?? true), PDO::PARAM_BOOL);
        $stmt->bindValue(':id', $id, PDO::PARAM_INT);
        $stmt->execute();

        return $stmt->rowCount() > 0;
    }

    public function atualizarStatus(int $id, string $status): bool
    {
        $stmt = $this->pdo->prepare('UPDATE sensores SET status_operacional = :status WHERE id = :id');
        $stmt->execute([':status' => $status, ':id' => $id]);

        return $stmt->rowCount() > 0;
    }

    public function remover(int $id): bool
    {
        $stmt = $this->pdo->prepare('DELETE FROM sensores WHERE id = :id');
        $stmt->execute([':id' => $id]);
        return $stmt->rowCount() > 0;
    }
}
