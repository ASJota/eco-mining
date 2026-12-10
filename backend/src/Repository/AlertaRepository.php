<?php

declare(strict_types=1);

namespace EcoMining\Repository;

use EcoMining\Domain\Alerta;
use PDO;

final class AlertaRepository
{
    public function __construct(private PDO $pdo)
    {
    }

    public function criar(array $dados): int
    {
        $stmt = $this->pdo->prepare(
            'INSERT INTO alertas (
                leitura_id, sensor_id, area_id, nivel, titulo, mensagem,
                valor_detectado, limite_referencia, unidade, distancia_borda_m, status
             ) VALUES (
                :leitura_id, :sensor_id, :area_id, :nivel, :titulo, :mensagem,
                :valor, :limite, :unidade, :distancia, :status
             )
             RETURNING id'
        );
        $stmt->execute([
            ':leitura_id' => $dados['leitura_id'] ?? null,
            ':sensor_id' => $dados['sensor_id'] ?? null,
            ':area_id' => (int) $dados['area_id'],
            ':nivel' => (string) $dados['nivel'],
            ':titulo' => (string) $dados['titulo'],
            ':mensagem' => (string) $dados['mensagem'],
            ':valor' => isset($dados['valor_detectado']) ? round((float) $dados['valor_detectado'], 2) : null,
            ':limite' => isset($dados['limite_referencia']) ? round((float) $dados['limite_referencia'], 2) : null,
            ':unidade' => $dados['unidade'] ?? null,
            ':distancia' => isset($dados['distancia_borda_m']) && $dados['distancia_borda_m'] !== null
                ? round((float) $dados['distancia_borda_m'], 2)
                : null,
            ':status' => $dados['status'] ?? 'Ativo',
        ]);

        return (int) $stmt->fetchColumn();
    }

    /**
     * Verifica se ja existe alerta aberto recente para o mesmo sensor e nivel (evita spam em ciclos curtos).
     */
    public function existeAlertaAbertoRecente(int $sensorId, string $nivel, int $janelaMinutos = 20): bool
    {
        $stmt = $this->pdo->prepare(
            "SELECT 1
             FROM alertas
             WHERE sensor_id = :sensor_id
               AND nivel = :nivel
               AND status IN ('Ativo', 'Em tratativa')
               AND gerado_em >= NOW() - (:minutos || ' minutes')::interval
             LIMIT 1"
        );
        $stmt->execute([
            ':sensor_id' => $sensorId,
            ':nivel' => $nivel,
            ':minutos' => (string) $janelaMinutos,
        ]);

        return (bool) $stmt->fetchColumn();
    }

    /**
     * @return array<int, array<string, mixed>>
     */
    public function listar(?string $status = null, ?string $nivel = null, int $limit = 100): array
    {
        $conds = [];
        $params = [];

        if ($status !== null && $status !== '') {
            $conds[] = 'al.status = :status';
            $params[':status'] = $status;
        }
        if ($nivel !== null && $nivel !== '') {
            $conds[] = 'al.nivel = :nivel';
            $params[':nivel'] = $nivel;
        }

        $where = $conds !== [] ? 'WHERE ' . implode(' AND ', $conds) : '';
        $safeLimit = max(1, min(500, $limit));

        $stmt = $this->pdo->prepare(
            "SELECT al.*, a.nome AS area_nome, s.codigo AS sensor_codigo
             FROM alertas al
             INNER JOIN areas_monitoradas a ON a.id = al.area_id
             LEFT JOIN sensores s ON s.id = al.sensor_id
             {$where}
             ORDER BY CASE WHEN al.status = 'Ativo' THEN 0 WHEN al.status = 'Em tratativa' THEN 1 ELSE 2 END,
                      al.gerado_em DESC
             LIMIT {$safeLimit}"
        );
        $stmt->execute($params);

        return array_map(static fn (array $r): array => Alerta::fromRow($r)->toArray(), $stmt->fetchAll());
    }

    public function atualizarStatus(int $alertaId, string $status): void
    {
        if ($status === 'Resolvido') {
            $stmt = $this->pdo->prepare(
                'UPDATE alertas SET status = :status, resolvido_em = NOW() WHERE id = :id'
            );
        } else {
            $stmt = $this->pdo->prepare(
                'UPDATE alertas SET status = :status WHERE id = :id'
            );
        }
        $stmt->execute([':status' => $status, ':id' => $alertaId]);
    }
}
