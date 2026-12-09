<?php

declare(strict_types=1);

require_once __DIR__ . '/../config/database.php';

$method = requireHttpMethod(['GET', 'POST', 'PUT', 'DELETE']);

try {
    $pdo = getDbConnection();

    if ($method === 'GET') {
        $tipo = trim((string) ($_GET['tipo'] ?? ''));
        $busca = trim((string) ($_GET['busca'] ?? ''));

        $conditions = [];
        $params = [];

        if ($tipo !== '') {
            if (!in_array($tipo, ['operacional', 'desativada', 'reserva', 'ponto_coleta'], true)) {
                sendError('Filtro "tipo" invalido.', 400);
            }
            $conditions[] = 'a.tipo = :tipo';
            $params[':tipo'] = $tipo;
        }

        if ($busca !== '') {
            $conditions[] = 'a.nome LIKE :busca';
            $params[':busca'] = '%' . $busca . '%';
        }

        $where = $conditions !== [] ? 'WHERE ' . implode(' AND ', $conditions) : '';

        $stmt = $pdo->prepare(
            "SELECT a.id, a.nome, a.tipo, a.area_total_ha, a.latitude, a.longitude, a.geojson, a.status,
                    COUNT(t.id) AS qtd_talhoes,
                    COALESCE(SUM(t.area_plantada_ha), 0) AS area_plantada_ha,
                    COALESCE(SUM(t.qtd_mudas), 0) AS total_mudas
             FROM areas_monitoradas a
             LEFT JOIN talhoes_reflorestamento t ON t.area_id = a.id
             {$where}
             GROUP BY a.id, a.nome, a.tipo, a.area_total_ha, a.latitude, a.longitude, a.geojson, a.status
             ORDER BY a.id ASC"
        );
        $stmt->execute($params);

        $areas = array_map(static function (array $row): array {
            $totalHa = (float) $row['area_total_ha'];
            $plantadaHa = (float) $row['area_plantada_ha'];
            return [
                'id' => (int) $row['id'],
                'nome' => $row['nome'],
                'tipo' => $row['tipo'],
                'area_total_ha' => $totalHa,
                'latitude' => (float) $row['latitude'],
                'longitude' => (float) $row['longitude'],
                'geojson' => $row['geojson'] ? json_decode((string) $row['geojson'], true) : null,
                'status' => $row['status'],
                'qtd_talhoes' => (int) $row['qtd_talhoes'],
                'area_plantada_ha' => round($plantadaHa, 2),
                'total_mudas' => (int) $row['total_mudas'],
                'percentual_reflorestado' => $totalHa > 0 ? round(($plantadaHa / $totalHa) * 100, 2) : 0.0,
            ];
        }, $stmt->fetchAll());

        sendJson(['areas' => $areas]);
    }

    if ($method === 'POST') {
        requireAuth();
        $body = readJsonBody();

        $nome = trim((string) ($body['nome'] ?? ''));
        $tipo = trim((string) ($body['tipo'] ?? ''));
        $areaTotalHa = $body['area_total_ha'] ?? 0;
        $latitude = $body['latitude'] ?? null;
        $longitude = $body['longitude'] ?? null;
        $status = trim((string) ($body['status'] ?? 'Ativa'));
        $geojson = $body['geojson'] ?? null;

        if ($nome === '' || mb_strlen($nome) > 120) {
            sendError('Nome da area e obrigatorio (max. 120 caracteres).', 400);
        }

        if (!in_array($tipo, ['operacional', 'desativada', 'reserva', 'ponto_coleta'], true)) {
            sendError('Tipo de area invalido.', 400);
        }

        if (!is_numeric($areaTotalHa) || (float) $areaTotalHa < 0) {
            sendError('Area total (ha) deve ser um numero nao negativo.', 400);
        }

        if (!is_numeric($latitude) || !is_numeric($longitude)) {
            sendError('Latitude e longitude sao obrigatorias.', 400);
        }

        $lat = (float) $latitude;
        $lon = (float) $longitude;
        if ($lat < -90 || $lat > 90 || $lon < -180 || $lon > 180) {
            sendError('Coordenadas geograficas invalidas.', 400);
        }

        $geojsonStr = null;
        if ($geojson !== null && $geojson !== '') {
            if (is_array($geojson)) {
                $geom = ($geojson['type'] ?? '') === 'Feature' ? ($geojson['geometry'] ?? null) : $geojson;
                $geojsonStr = json_encode($geom, JSON_UNESCAPED_SLASHES);
            } elseif (is_string($geojson)) {
                $decoded = json_decode($geojson, true);
                if (!is_array($decoded)) {
                    sendError('GeoJSON invalido.', 400);
                }
                $geojsonStr = json_encode($decoded, JSON_UNESCAPED_SLASHES);
            }
        }

        $stmt = $pdo->prepare(
            'INSERT INTO areas_monitoradas (nome, tipo, area_total_ha, latitude, longitude, geojson, status)
             VALUES (:nome, :tipo, :area_total_ha, :lat, :lon, :geojson, :status)'
        );
        $stmt->execute([
            ':nome' => $nome,
            ':tipo' => $tipo,
            ':area_total_ha' => round((float) $areaTotalHa, 2),
            ':lat' => $lat,
            ':lon' => $lon,
            ':geojson' => $geojsonStr,
            ':status' => $status !== '' ? mb_substr($status, 0, 30) : 'Ativa',
        ]);

        $newId = (int) $pdo->lastInsertId();
        sendJson([
            'mensagem' => 'Area monitorada cadastrada com sucesso.',
            'id' => $newId,
        ], 201);
    }

    if ($method === 'PUT') {
        requireAuth();
        $body = readJsonBody();
        $id = (int) ($body['id'] ?? 0);
        if ($id <= 0) {
            sendError('ID da area e obrigatorio.', 400);
        }

        $nome = trim((string) ($body['nome'] ?? ''));
        $tipo = trim((string) ($body['tipo'] ?? ''));
        $areaTotalHa = $body['area_total_ha'] ?? null;
        $status = trim((string) ($body['status'] ?? ''));

        if ($nome === '' || !in_array($tipo, ['operacional', 'desativada', 'reserva', 'ponto_coleta'], true) || !is_numeric($areaTotalHa)) {
            sendError('Dados invalidos para atualizacao da area.', 400);
        }

        $stmt = $pdo->prepare(
            'UPDATE areas_monitoradas
             SET nome = :nome, tipo = :tipo, area_total_ha = :area_total_ha, status = :status
             WHERE id = :id'
        );
        $stmt->execute([
            ':nome' => $nome,
            ':tipo' => $tipo,
            ':area_total_ha' => round((float) $areaTotalHa, 2),
            ':status' => $status !== '' ? mb_substr($status, 0, 30) : 'Ativa',
            ':id' => $id,
        ]);

        sendJson(['mensagem' => 'Area atualizada com sucesso.']);
    }

    // DELETE
    requireRole(['gestor']);
    $id = (int) ($_GET['id'] ?? 0);
    if ($id <= 0) {
        sendError('ID da area e obrigatorio para exclusao.', 400);
    }

    $stmt = $pdo->prepare('DELETE FROM areas_monitoradas WHERE id = :id');
    $stmt->execute([':id' => $id]);
    if ($stmt->rowCount() === 0) {
        sendError('Area nao encontrada.', 404);
    }

    sendJson(['mensagem' => 'Area removida com sucesso.']);
} catch (Throwable $e) {
    sendError('Erro ao processar areas monitoradas.', 500, ['detalhe' => $e->getMessage()]);
}
