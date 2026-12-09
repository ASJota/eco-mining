<?php

declare(strict_types=1);

require_once __DIR__ . '/../config/database.php';

$method = requireHttpMethod(['GET', 'POST', 'DELETE']);

try {
    $pdo = getDbConnection();

    if ($method === 'GET') {
        $areaId = isset($_GET['area_id']) && $_GET['area_id'] !== '' ? (int) $_GET['area_id'] : null;
        $indicador = trim((string) ($_GET['indicador'] ?? ''));
        $classificacao = trim((string) ($_GET['classificacao'] ?? ''));
        $dataInicio = trim((string) ($_GET['data_inicio'] ?? ''));
        $dataFim = trim((string) ($_GET['data_fim'] ?? ''));
        $ordem = strtolower(trim((string) ($_GET['ordem'] ?? 'desc'))) === 'asc' ? 'ASC' : 'DESC';

        $conditions = [];
        $params = [];

        if ($areaId !== null && $areaId > 0) {
            $conditions[] = 'm.area_id = :area_id';
            $params[':area_id'] = $areaId;
        }

        if ($indicador !== '') {
            $conditions[] = 'm.indicador = :indicador';
            $params[':indicador'] = $indicador;
        }

        if ($classificacao !== '') {
            if (!in_array($classificacao, ['Normal', 'Atencao', 'Alerta'], true)) {
                sendError('Classificacao invalida.', 400);
            }
            $conditions[] = 'm.classificacao = :classificacao';
            $params[':classificacao'] = $classificacao;
        }

        if ($dataInicio !== '') {
            $conditions[] = 'DATE(m.data_registro) >= :data_inicio';
            $params[':data_inicio'] = $dataInicio;
        }

        if ($dataFim !== '') {
            $conditions[] = 'DATE(m.data_registro) <= :data_fim';
            $params[':data_fim'] = $dataFim;
        }

        $where = $conditions !== [] ? 'WHERE ' . implode(' AND ', $conditions) : '';

        $stmt = $pdo->prepare(
            "SELECT m.id, m.area_id, a.nome AS area_nome, a.tipo AS area_tipo,
                    m.indicador, m.valor, m.unidade, m.latitude, m.longitude,
                    m.classificacao, m.responsavel, m.data_registro,
                    ac.id AS acao_id, ac.responsavel AS acao_responsavel,
                    ac.descricao AS acao_descricao, ac.prazo AS acao_prazo, ac.status AS acao_status
             FROM medicoes_ocorrencias m
             INNER JOIN areas_monitoradas a ON a.id = m.area_id
             LEFT JOIN acoes_corretivas ac ON ac.id = (
                 SELECT ac2.id FROM acoes_corretivas ac2
                 WHERE ac2.medicao_id = m.id
                 ORDER BY ac2.id DESC
                 LIMIT 1
             )
             {$where}
             ORDER BY m.data_registro {$ordem}, m.id {$ordem}"
        );
        $stmt->execute($params);

        $medicoes = array_map(static function (array $row): array {
            return [
                'id' => (int) $row['id'],
                'area_id' => (int) $row['area_id'],
                'area_nome' => $row['area_nome'],
                'area_tipo' => $row['area_tipo'],
                'indicador' => $row['indicador'],
                'valor' => (float) $row['valor'],
                'unidade' => $row['unidade'],
                'latitude' => (float) $row['latitude'],
                'longitude' => (float) $row['longitude'],
                'classificacao' => $row['classificacao'],
                'responsavel' => $row['responsavel'],
                'data_registro' => $row['data_registro'],
                'acao_id' => $row['acao_id'] !== null ? (int) $row['acao_id'] : null,
                'acao_responsavel' => $row['acao_responsavel'],
                'acao_descricao' => $row['acao_descricao'],
                'acao_prazo' => $row['acao_prazo'],
                'acao_status' => $row['acao_status'],
            ];
        }, $stmt->fetchAll());

        sendJson(['medicoes' => $medicoes]);
    }

    if ($method === 'POST') {
        $user = requireAuth();
        $body = readJsonBody();

        $areaId = (int) ($body['area_id'] ?? 0);
        $indicador = trim((string) ($body['indicador'] ?? ''));
        $valorRaw = $body['valor'] ?? null;
        $latitude = $body['latitude'] ?? null;
        $longitude = $body['longitude'] ?? null;
        $responsavel = trim((string) ($body['responsavel'] ?? $user['nome']));
        $dataRegistro = trim((string) ($body['data_registro'] ?? date('Y-m-d H:i:s')));

        if ($areaId <= 0) {
            sendError('Selecione uma area valida.', 400);
        }
        if ($indicador === '') {
            sendError('Selecione um indicador ambiental.', 400);
        }
        if (!is_numeric($valorRaw) || (float) $valorRaw < 0) {
            sendError('Valor da medicao deve ser um numero nao negativo.', 400);
        }

        // Busca area (tambem usada como fallback de coordenadas se nao informadas)
        $stmtArea = $pdo->prepare('SELECT id, nome, latitude, longitude FROM areas_monitoradas WHERE id = :id');
        $stmtArea->execute([':id' => $areaId]);
        $area = $stmtArea->fetch();
        if (!$area) {
            sendError('Area selecionada nao existe.', 404);
        }

        $lat = is_numeric($latitude) ? (float) $latitude : (float) $area['latitude'];
        $lon = is_numeric($longitude) ? (float) $longitude : (float) $area['longitude'];

        if ($lat < -90 || $lat > 90 || $lon < -180 || $lon > 180) {
            sendError('Coordenadas invalidas.', 400);
        }

        $limitCfg = findLimitConfig($pdo, $indicador);
        if (!$limitCfg) {
            sendError('Indicador nao possui limite configurado em limites_config.', 400);
        }

        $valor = round((float) $valorRaw, 2);
        $classificacao = classifyValueByConfig(
            $valor,
            (float) $limitCfg['limite_atencao'],
            (float) $limitCfg['limite_alerta']
        );

        // Normaliza formato datetime-local (YYYY-MM-DDTHH:MM) caso venha do HTML5
        $dataRegistro = str_replace('T', ' ', $dataRegistro);
        if (strlen($dataRegistro) === 16) {
            $dataRegistro .= ':00';
        }

        $stmt = $pdo->prepare(
            'INSERT INTO medicoes_ocorrencias (area_id, indicador, valor, unidade, latitude, longitude, classificacao, responsavel, data_registro)
             VALUES (:area_id, :indicador, :valor, :unidade, :lat, :lon, :classificacao, :responsavel, :data_registro)'
        );
        $stmt->execute([
            ':area_id' => $areaId,
            ':indicador' => $limitCfg['indicador'],
            ':valor' => $valor,
            ':unidade' => $limitCfg['unidade'],
            ':lat' => $lat,
            ':lon' => $lon,
            ':classificacao' => $classificacao,
            ':responsavel' => mb_substr($responsavel !== '' ? $responsavel : $user['nome'], 0, 80),
            ':data_registro' => $dataRegistro,
        ]);

        $newId = (int) $pdo->lastInsertId();
        sendJson([
            'mensagem' => sprintf('Registro gravado com classificacao "%s".', $classificacao),
            'medicao' => [
                'id' => $newId,
                'area_id' => $areaId,
                'area_nome' => $area['nome'],
                'indicador' => $limitCfg['indicador'],
                'valor' => $valor,
                'unidade' => $limitCfg['unidade'],
                'latitude' => $lat,
                'longitude' => $lon,
                'classificacao' => $classificacao,
                'responsavel' => $responsavel,
                'data_registro' => $dataRegistro,
            ],
        ], 201);
    }

    // DELETE
    requireRole(['gestor']);
    $id = (int) ($_GET['id'] ?? 0);
    if ($id <= 0) {
        sendError('ID da medicao e obrigatorio.', 400);
    }

    $stmt = $pdo->prepare('DELETE FROM medicoes_ocorrencias WHERE id = :id');
    $stmt->execute([':id' => $id]);
    if ($stmt->rowCount() === 0) {
        sendError('Medicao nao encontrada.', 404);
    }

    sendJson(['mensagem' => 'Medicao removida com sucesso.']);
} catch (Throwable $e) {
    sendError('Erro ao processar medicoes e ocorrencias.', 500, ['detalhe' => $e->getMessage()]);
}
