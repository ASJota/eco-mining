<?php

declare(strict_types=1);

namespace EcoMining\Repository;

use EcoMining\Domain\Talhao;
use PDO;

final class TalhaoRepository
{
    public function __construct(private PDO $pdo)
    {
    }

    /**
     * @return array<int, array<string, mixed>>
     */
    public function listar(?int $areaId = null): array
    {
        $where = '';
        $params = [];
        if ($areaId !== null && $areaId > 0) {
            $where = 'WHERE t.area_id = :area_id';
            $params[':area_id'] = $areaId;
        }

        $stmt = $this->pdo->prepare(
            "SELECT t.*, a.nome AS area_nome, a.area_total_ha
             FROM talhoes_reflorestamento t
             INNER JOIN areas_monitoradas a ON a.id = t.area_id
             {$where}
             ORDER BY t.data_plantio DESC, t.id DESC"
        );
        $stmt->execute($params);

        return array_map(static fn (array $r): array => Talhao::fromRow($r)->toArray(), $stmt->fetchAll());
    }

    public function criar(array $dados): int
    {
        $stmt = $this->pdo->prepare(
            'INSERT INTO talhoes_reflorestamento (
                area_id, nome_talhao, area_plantada_ha, especies_nativas,
                qtd_mudas, taxa_sobrevivencia_pct, data_plantio, status_manejo, geojson
             ) VALUES (
                :area_id, :nome_talhao, :area_plantada_ha, :especies_nativas,
                :qtd_mudas, :taxa, :data_plantio, :status_manejo, :geojson
             )
             RETURNING id'
        );
        $stmt->execute([
            ':area_id' => (int) $dados['area_id'],
            ':nome_talhao' => trim((string) $dados['nome_talhao']),
            ':area_plantada_ha' => round((float) $dados['area_plantada_ha'], 2),
            ':especies_nativas' => trim((string) $dados['especies_nativas']),
            ':qtd_mudas' => (int) ($dados['qtd_mudas'] ?? 0),
            ':taxa' => round((float) ($dados['taxa_sobrevivencia_pct'] ?? 92.0), 2),
            ':data_plantio' => (string) $dados['data_plantio'],
            ':status_manejo' => (string) ($dados['status_manejo'] ?? 'Em desenvolvimento'),
            ':geojson' => $dados['geojson'] ?? null,
        ]);

        return (int) $stmt->fetchColumn();
    }

    public function remover(int $id): bool
    {
        $stmt = $this->pdo->prepare('DELETE FROM talhoes_reflorestamento WHERE id = :id');
        $stmt->execute([':id' => $id]);
        return $stmt->rowCount() > 0;
    }

    public function registrarVistoria(
        int $talhaoId,
        ?int $usuarioId,
        string $tecnicoNome,
        float $taxaSobrevivenciaPct,
        float $alturaMediaCm,
        string $observacoes
    ): int {
        $this->pdo->beginTransaction();
        try {
            $stmt = $this->pdo->prepare(
                'INSERT INTO vistorias_reflorestamento (
                    talhao_id, usuario_id, tecnico_nome, taxa_sobrevivencia_pct, altura_media_cm, observacoes
                 ) VALUES (
                    :talhao_id, :usuario_id, :tecnico_nome, :taxa, :altura, :obs
                 )
                 RETURNING id'
            );
            $stmt->execute([
                ':talhao_id' => $talhaoId,
                ':usuario_id' => $usuarioId,
                ':tecnico_nome' => $tecnicoNome,
                ':taxa' => round($taxaSobrevivenciaPct, 2),
                ':altura' => round($alturaMediaCm, 2),
                ':obs' => $observacoes,
            ]);
            $id = (int) $stmt->fetchColumn();

            $stmtUpd = $this->pdo->prepare(
                'UPDATE talhoes_reflorestamento SET taxa_sobrevivencia_pct = :taxa WHERE id = :id'
            );
            $stmtUpd->execute([':taxa' => round($taxaSobrevivenciaPct, 2), ':id' => $talhaoId]);

            $this->pdo->commit();
            return $id;
        } catch (\Throwable $e) {
            if ($this->pdo->inTransaction()) {
                $this->pdo->rollBack();
            }
            throw $e;
        }
    }

    /**
     * @return array<int, array<string, mixed>>
     */
    public function listarVistorias(?int $talhaoId = null, int $limit = 50): array
    {
        $where = '';
        $params = [];
        if ($talhaoId !== null && $talhaoId > 0) {
            $where = 'WHERE v.talhao_id = :talhao_id';
            $params[':talhao_id'] = $talhaoId;
        }
        $safeLimit = max(1, min(200, $limit));

        $stmt = $this->pdo->prepare(
            "SELECT v.*, t.nome_talhao, a.nome AS area_nome
             FROM vistorias_reflorestamento v
             INNER JOIN talhoes_reflorestamento t ON t.id = v.talhao_id
             INNER JOIN areas_monitoradas a ON a.id = t.area_id
             {$where}
             ORDER BY v.data_vistoria DESC, v.id DESC
             LIMIT {$safeLimit}"
        );
        $stmt->execute($params);

        return $stmt->fetchAll();
    }
}
