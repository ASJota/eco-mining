<?php

declare(strict_types=1);

namespace EcoMining\Repository;

use PDO;

final class LimiteRepository
{
    public function __construct(private PDO $pdo)
    {
    }

    /**
     * @return array<int, array<string, mixed>>
     */
    public function listarTodos(): array
    {
        $rows = $this->pdo->query(
            'SELECT id, tipo_sensor, indicador, unidade, valor_ideal,
                    limite_atencao, limite_alerta, sla_atencao_horas, sla_alerta_horas, atualizado_em
             FROM limites_config
             ORDER BY id ASC'
        )->fetchAll();

        return array_map(static fn (array $r): array => [
            'id' => (int) $r['id'],
            'tipo_sensor' => (string) $r['tipo_sensor'],
            'indicador' => (string) $r['indicador'],
            'unidade' => (string) $r['unidade'],
            'valor_ideal' => (float) $r['valor_ideal'],
            'limite_atencao' => (float) $r['limite_atencao'],
            'limite_alerta' => (float) $r['limite_alerta'],
            'sla_atencao_horas' => (int) $r['sla_atencao_horas'],
            'sla_alerta_horas' => (int) $r['sla_alerta_horas'],
            'atualizado_em' => $r['atualizado_em'],
        ], $rows);
    }

    /**
     * @return array<string, array<string, mixed>>
     */
    public function mapaPorTipoSensor(): array
    {
        $map = [];
        foreach ($this->listarTodos() as $item) {
            $map[$item['tipo_sensor']] = $item;
        }
        return $map;
    }

    public function buscarPorTipoSensor(string $tipoSensor): ?array
    {
        $stmt = $this->pdo->prepare(
            'SELECT id, tipo_sensor, indicador, unidade, valor_ideal,
                    limite_atencao, limite_alerta, sla_atencao_horas, sla_alerta_horas, atualizado_em
             FROM limites_config
             WHERE LOWER(tipo_sensor) = LOWER(:tipo)
             LIMIT 1'
        );
        $stmt->execute([':tipo' => trim($tipoSensor)]);
        $r = $stmt->fetch();
        if (!$r) {
            return null;
        }

        return [
            'id' => (int) $r['id'],
            'tipo_sensor' => (string) $r['tipo_sensor'],
            'indicador' => (string) $r['indicador'],
            'unidade' => (string) $r['unidade'],
            'valor_ideal' => (float) $r['valor_ideal'],
            'limite_atencao' => (float) $r['limite_atencao'],
            'limite_alerta' => (float) $r['limite_alerta'],
            'sla_atencao_horas' => (int) $r['sla_atencao_horas'],
            'sla_alerta_horas' => (int) $r['sla_alerta_horas'],
            'atualizado_em' => $r['atualizado_em'],
        ];
    }

    public function buscarPorId(int $id): ?array
    {
        $stmt = $this->pdo->prepare(
            'SELECT id, tipo_sensor, indicador, unidade, valor_ideal,
                    limite_atencao, limite_alerta, sla_atencao_horas, sla_alerta_horas, atualizado_em
             FROM limites_config
             WHERE id = :id
             LIMIT 1'
        );
        $stmt->execute([':id' => $id]);
        $r = $stmt->fetch();
        if (!$r) {
            return null;
        }

        return [
            'id' => (int) $r['id'],
            'tipo_sensor' => (string) $r['tipo_sensor'],
            'indicador' => (string) $r['indicador'],
            'unidade' => (string) $r['unidade'],
            'valor_ideal' => (float) $r['valor_ideal'],
            'limite_atencao' => (float) $r['limite_atencao'],
            'limite_alerta' => (float) $r['limite_alerta'],
            'sla_atencao_horas' => (int) $r['sla_atencao_horas'],
            'sla_alerta_horas' => (int) $r['sla_alerta_horas'],
            'atualizado_em' => $r['atualizado_em'],
        ];
    }

    public function atualizar(int $id, float $valorIdeal, float $atencao, float $alerta, int $slaAtencaoH, int $slaAlertaH): bool
    {
        $stmt = $this->pdo->prepare(
            'UPDATE limites_config
             SET valor_ideal = :ideal,
                 limite_atencao = :atencao,
                 limite_alerta = :alerta,
                 sla_atencao_horas = :sla_atencao,
                 sla_alerta_horas = :sla_alerta,
                 atualizado_em = NOW()
             WHERE id = :id'
        );
        $stmt->execute([
            ':ideal' => round($valorIdeal, 2),
            ':atencao' => round($atencao, 2),
            ':alerta' => round($alerta, 2),
            ':sla_atencao' => $slaAtencaoH,
            ':sla_alerta' => $slaAlertaH,
            ':id' => $id,
        ]);

        return $stmt->rowCount() > 0;
    }
}
