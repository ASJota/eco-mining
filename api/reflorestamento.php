<?php

declare(strict_types=1);

require_once __DIR__ . '/../config/database.php';

$method = requireHttpMethod(['GET', 'POST', 'DELETE']);

function calcularResumoReflorestamentoArea(PDO $pdo, int $areaId): ?array
{
    $stmt = $pdo->prepare(
        'SELECT a.id, a.nome, a.tipo, a.area_total_ha,
                COUNT(t.id) AS qtd_talhoes,
                COALESCE(SUM(t.area_plantada_ha), 0) AS total_plantado_ha,
                COALESCE(SUM(t.qtd_mudas), 0) AS total_mudas
         FROM areas_monitoradas a
         LEFT JOIN talhoes_reflorestamento t ON t.area_id = a.id
         WHERE a.id = :area_id
         GROUP BY a.id, a.nome, a.tipo, a.area_total_ha'
    );
    $stmt->execute([':area_id' => $areaId]);
    $row = $stmt->fetch();

    if (!$row) {
        return null;
    }

    $areaTotal = (float) $row['area_total_ha'];
    $plantado = (float) $row['total_plantado_ha'];
    $percentual = $areaTotal > 0 ? round(($plantado / $areaTotal) * 100, 2) : 0.0;

    return [
        'area_id' => (int) $row['id'],
        'area_nome' => $row['nome'],
        'area_tipo' => $row['tipo'],
        'area_total_ha' => $areaTotal,
        'qtd_talhoes' => (int) $row['qtd_talhoes'],
        'total_plantado_ha' => round($plantado, 2),
        'total_mudas' => (int) $row['total_mudas'],
        'percentual_reflorestado' => $percentual,
    ];
}

try {
    $pdo = getDbConnection();

    if ($method === 'GET') {
        $areaId = isset($_GET['area_id']) && $_GET['area_id'] !== '' ? (int) $_GET['area_id'] : null;

        $where = '';
        $params = [];
        if ($areaId !== null && $areaId > 0) {
            $where = 'WHERE t.area_id = :area_id';
            $params[':area_id'] = $areaId;
        }

        $stmt = $pdo->prepare(
            "SELECT t.id, t.area_id, t.nome_talhao, t.area_plantada_ha, t.especies_flora,
                    t.qtd_mudas, t.data_plantio, t.geojson,
                    a.nome AS area_nome, a.tipo AS area_tipo, a.area_total_ha
             FROM talhoes_reflorestamento t
             INNER JOIN areas_monitoradas a ON a.id = t.area_id
             {$where}
             ORDER BY t.data_plantio DESC, t.id DESC"
        );
        $stmt->execute($params);

        $talhoes = array_map(static function (array $row): array {
            return [
                'id' => (int) $row['id'],
                'area_id' => (int) $row['area_id'],
                'area_nome' => $row['area_nome'],
                'area_tipo' => $row['area_tipo'],
                'area_total_ha' => (float) $row['area_total_ha'],
                'nome_talhao' => $row['nome_talhao'],
                'area_plantada_ha' => (float) $row['area_plantada_ha'],
                'especies_flora' => $row['especies_flora'],
                'qtd_mudas' => (int) $row['qtd_mudas'],
                'data_plantio' => $row['data_plantio'],
                'geojson' => $row['geojson'] ? json_decode((string) $row['geojson'], true) : null,
            ];
        }, $stmt->fetchAll());

        // Resumo das areas desativadas (calculo (SUM(area_plantada_ha) / area_total_ha) * 100)
        $stmtRes = $pdo->query(
            "SELECT a.id AS area_id, a.nome AS area_nome, a.tipo AS area_tipo, a.area_total_ha,
                    COUNT(t.id) AS qtd_talhoes,
                    COALESCE(SUM(t.area_plantada_ha), 0) AS total_plantado_ha,
                    COALESCE(SUM(t.qtd_mudas), 0) AS total_mudas,
                    ROUND((COALESCE(SUM(t.area_plantada_ha), 0) / NULLIF(a.area_total_ha, 0)) * 100, 2) AS percentual_reflorestado
             FROM areas_monitoradas a
             LEFT JOIN talhoes_reflorestamento t ON t.area_id = a.id
             WHERE a.tipo = 'desativada'
             GROUP BY a.id, a.nome, a.tipo, a.area_total_ha
             ORDER BY a.id ASC"
        );

        $resumoAreas = array_map(static function (array $row): array {
            return [
                'area_id' => (int) $row['area_id'],
                'area_nome' => $row['area_nome'],
                'area_tipo' => $row['area_tipo'],
                'area_total_ha' => (float) $row['area_total_ha'],
                'qtd_talhoes' => (int) $row['qtd_talhoes'],
                'total_plantado_ha' => round((float) $row['total_plantado_ha'], 2),
                'total_mudas' => (int) $row['total_mudas'],
                'percentual_reflorestado' => (float) ($row['percentual_reflorestado'] ?? 0),
            ];
        }, $stmtRes->fetchAll());

        sendJson([
            'talhoes' => $talhoes,
            'resumo_areas' => $resumoAreas,
        ]);
    }

    if ($method === 'POST') {
        requireAuth();
        $body = readJsonBody();

        $areaId = (int) ($body['area_id'] ?? 0);
        $nomeTalhao = trim((string) ($body['nome_talhao'] ?? ''));
        $areaPlantadaHa = $body['area_plantada_ha'] ?? null;
        $especiesFlora = trim((string) ($body['especies_flora'] ?? ''));
        $qtdMudas = $body['qtd_mudas'] ?? 0;
        $dataPlantio = trim((string) ($body['data_plantio'] ?? date('Y-m-d')));
        $geojson = $body['geojson'] ?? null;

        if ($areaId <= 0) {
            sendError('Selecione uma area valida para o talhao.', 400);
        }
        if ($nomeTalhao === '' || mb_strlen($nomeTalhao) > 100) {
            sendError('Nome do talhao e obrigatorio (max. 100 caracteres).', 400);
        }
        if (!is_numeric($areaPlantadaHa) || (float) $areaPlantadaHa <= 0) {
            sendError('Area plantada (ha) deve ser maior que zero.', 400);
        }
        if ($especiesFlora === '') {
            sendError('Informe as especies de flora plantadas.', 400);
        }
        if (!is_numeric($qtdMudas) || (int) $qtdMudas < 0) {
            sendError('Quantidade de mudas deve ser um inteiro nao negativo.', 400);
        }

        $dt = DateTimeImmutable::createFromFormat('Y-m-d', $dataPlantio);
        if (!$dt || $dt->format('Y-m-d') !== $dataPlantio) {
            sendError('Data de plantio invalida (use YYYY-MM-DD).', 400);
        }

        $geojsonStr = null;
        if ($geojson !== null && $geojson !== '') {
            if (is_array($geojson)) {
                $geom = ($geojson['type'] ?? '') === 'Feature' ? ($geojson['geometry'] ?? null) : $geojson;
                $geojsonStr = json_encode($geom, JSON_UNESCAPED_SLASHES);
            } elseif (is_string($geojson)) {
                $geojsonStr = $geojson;
            }
        }

        $pdo->beginTransaction();

        try {
            $stmtArea = $pdo->prepare('SELECT id, nome, tipo, area_total_ha FROM areas_monitoradas WHERE id = :id');
            $stmtArea->execute([':id' => $areaId]);
            $area = $stmtArea->fetch();

            if (!$area) {
                $pdo->rollBack();
                sendError('Area monitorada nao encontrada.', 404);
            }

            if ($area['tipo'] !== 'desativada') {
                $pdo->rollBack();
                sendError('Talhoes de reflorestamento devem ser vinculados a uma area do tipo "desativada".', 422);
            }

            $stmtInsert = $pdo->prepare(
                'INSERT INTO talhoes_reflorestamento (area_id, nome_talhao, area_plantada_ha, especies_flora, qtd_mudas, data_plantio, geojson)
                 VALUES (:area_id, :nome_talhao, :area_plantada_ha, :especies_flora, :qtd_mudas, :data_plantio, :geojson)'
            );
            $stmtInsert->execute([
                ':area_id' => $areaId,
                ':nome_talhao' => $nomeTalhao,
                ':area_plantada_ha' => round((float) $areaPlantadaHa, 2),
                ':especies_flora' => $especiesFlora,
                ':qtd_mudas' => (int) $qtdMudas,
                ':data_plantio' => $dataPlantio,
                ':geojson' => $geojsonStr,
            ]);

            $talhaoId = (int) $pdo->lastInsertId();
            $resumoArea = calcularResumoReflorestamentoArea($pdo, $areaId);
            $pdo->commit();

            sendJson([
                'mensagem' => sprintf(
                    'Talhao cadastrado! "%s" atingiu %.2f%% de reflorestamento.',
                    $area['nome'],
                    $resumoArea['percentual_reflorestado'] ?? 0
                ),
                'talhao_id' => $talhaoId,
                'resumo_area' => $resumoArea,
            ], 201);
        } catch (Throwable $txEx) {
            if ($pdo->inTransaction()) {
                $pdo->rollBack();
            }
            throw $txEx;
        }
    }

    // DELETE
    requireAuth();
    $id = (int) ($_GET['id'] ?? 0);
    if ($id <= 0) {
        sendError('ID do talhao e obrigatorio.', 400);
    }

    $stmt = $pdo->prepare('DELETE FROM talhoes_reflorestamento WHERE id = :id');
    $stmt->execute([':id' => $id]);
    if ($stmt->rowCount() === 0) {
        sendError('Talhao nao encontrado.', 404);
    }

    sendJson(['mensagem' => 'Talhao removido com sucesso.']);
} catch (Throwable $e) {
    sendError('Erro ao gerenciar reflorestamento.', 500, ['detalhe' => $e->getMessage()]);
}
