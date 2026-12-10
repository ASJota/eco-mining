<?php

declare(strict_types=1);

namespace EcoMining\Repository;

use EcoMining\Domain\Area;
use PDO;

final class AreaRepository
{
    public function __construct(private PDO $pdo)
    {
    }

    /**
     * @return Area[]
     */
    public function listar(?string $tipo = null, ?string $busca = null): array
    {
        $conds = [];
        $params = [];

        if ($tipo !== null && $tipo !== '') {
            $conds[] = 'a.tipo = :tipo';
            $params[':tipo'] = $tipo;
        }
        if ($busca !== null && $busca !== '') {
            $conds[] = 'a.nome ILIKE :busca';
            $params[':busca'] = '%' . $busca . '%';
        }

        $where = $conds !== [] ? 'WHERE ' . implode(' AND ', $conds) : '';

        $stmt = $this->pdo->prepare(
            "SELECT a.id, a.nome, a.tipo, a.area_total_ha, a.latitude, a.longitude,
                    a.geojson, a.status, a.iqa_atual, a.iqa_categoria,
                    COALESCE((SELECT SUM(t.area_plantada_ha) FROM talhoes_reflorestamento t WHERE t.area_id = a.id), 0) AS area_plantada_ha,
                    COALESCE((SELECT COUNT(*) FROM talhoes_reflorestamento t WHERE t.area_id = a.id), 0) AS qtd_talhoes,
                    COALESCE((SELECT SUM(t.qtd_mudas) FROM talhoes_reflorestamento t WHERE t.area_id = a.id), 0) AS total_mudas,
                    COALESCE((SELECT COUNT(*) FROM sensores s WHERE s.area_id = a.id), 0) AS qtd_sensores
             FROM areas_monitoradas a
             {$where}
             ORDER BY a.id ASC"
        );
        $stmt->execute($params);

        return array_map(static fn (array $r): Area => Area::fromRow($r), $stmt->fetchAll());
    }

    public function buscarPorId(int $id): ?Area
    {
        $stmt = $this->pdo->prepare(
            'SELECT a.id, a.nome, a.tipo, a.area_total_ha, a.latitude, a.longitude,
                    a.geojson, a.status, a.iqa_atual, a.iqa_categoria,
                    COALESCE((SELECT SUM(t.area_plantada_ha) FROM talhoes_reflorestamento t WHERE t.area_id = a.id), 0) AS area_plantada_ha,
                    COALESCE((SELECT COUNT(*) FROM talhoes_reflorestamento t WHERE t.area_id = a.id), 0) AS qtd_talhoes,
                    COALESCE((SELECT SUM(t.qtd_mudas) FROM talhoes_reflorestamento t WHERE t.area_id = a.id), 0) AS total_mudas,
                    COALESCE((SELECT COUNT(*) FROM sensores s WHERE s.area_id = a.id), 0) AS qtd_sensores
             FROM areas_monitoradas a
             WHERE a.id = :id
             LIMIT 1'
        );
        $stmt->execute([':id' => $id]);
        $row = $stmt->fetch();

        return $row ? Area::fromRow($row) : null;
    }

    public function criar(array $dados): int
    {
        $stmt = $this->pdo->prepare(
            'INSERT INTO areas_monitoradas (nome, tipo, area_total_ha, latitude, longitude, geojson, status)
             VALUES (:nome, :tipo, :area_total_ha, :lat, :lon, :geojson, :status)
             RETURNING id'
        );
        $stmt->execute([
            ':nome' => $dados['nome'],
            ':tipo' => $dados['tipo'],
            ':area_total_ha' => round((float) $dados['area_total_ha'], 2),
            ':lat' => (float) $dados['latitude'],
            ':lon' => (float) $dados['longitude'],
            ':geojson' => $dados['geojson'] ?? null,
            ':status' => $dados['status'] ?? 'Ativa',
        ]);

        return (int) $stmt->fetchColumn();
    }

    public function atualizar(int $id, array $dados): bool
    {
        $stmt = $this->pdo->prepare(
            'UPDATE areas_monitoradas
             SET nome = :nome,
                 tipo = :tipo,
                 area_total_ha = :area_total_ha,
                 latitude = :lat,
                 longitude = :lon,
                 geojson = :geojson,
                 status = :status
             WHERE id = :id'
        );
        $stmt->execute([
            ':nome' => $dados['nome'],
            ':tipo' => $dados['tipo'],
            ':area_total_ha' => round((float) $dados['area_total_ha'], 2),
            ':lat' => (float) $dados['latitude'],
            ':lon' => (float) $dados['longitude'],
            ':geojson' => $dados['geojson'] ?? null,
            ':status' => $dados['status'] ?? 'Ativa',
            ':id' => $id,
        ]);

        return $stmt->rowCount() > 0;
    }

    public function atualizarIqa(int $areaId, float $iqa, string $categoria): void
    {
        $stmt = $this->pdo->prepare(
            'UPDATE areas_monitoradas
             SET iqa_atual = :iqa, iqa_categoria = :categoria
             WHERE id = :id'
        );
        $stmt->execute([
            ':iqa' => round(max(0.0, min(100.0, $iqa)), 2),
            ':categoria' => $categoria,
            ':id' => $areaId,
        ]);
    }

    public function remover(int $id): bool
    {
        $stmt = $this->pdo->prepare('DELETE FROM areas_monitoradas WHERE id = :id');
        $stmt->execute([':id' => $id]);
        return $stmt->rowCount() > 0;
    }
}
