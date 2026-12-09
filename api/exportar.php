<?php

declare(strict_types=1);

require_once __DIR__ . '/../config/database.php';

$method = requireHttpMethod(['GET', 'POST']);

try {
    $pdo = getDbConnection();

    // GET: Exporta historico filtrado em CSV
    if ($method === 'GET') {
        $areaId = isset($_GET['area_id']) && $_GET['area_id'] !== '' ? (int) $_GET['area_id'] : null;
        $indicador = trim((string) ($_GET['indicador'] ?? ''));
        $classificacao = trim((string) ($_GET['classificacao'] ?? ''));
        $dataInicio = trim((string) ($_GET['data_inicio'] ?? ''));
        $dataFim = trim((string) ($_GET['data_fim'] ?? ''));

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
            "SELECT m.id, a.nome AS area, m.indicador, m.valor, m.unidade,
                    m.classificacao, m.latitude, m.longitude, m.responsavel, m.data_registro,
                    COALESCE(ac.status, 'Sem acao') AS status_acao,
                    COALESCE(ac.responsavel, '') AS responsavel_acao,
                    COALESCE(ac.prazo, '') AS prazo_acao
             FROM medicoes_ocorrencias m
             INNER JOIN areas_monitoradas a ON a.id = m.area_id
             LEFT JOIN acoes_corretivas ac ON ac.id = (
                 SELECT ac2.id FROM acoes_corretivas ac2
                 WHERE ac2.medicao_id = m.id
                 ORDER BY ac2.id DESC
                 LIMIT 1
             )
             {$where}
             ORDER BY m.data_registro DESC, m.id DESC"
        );
        $stmt->execute($params);
        $rows = $stmt->fetchAll();

        $filename = 'ecomining_historico_' . date('Ymd_His') . '.csv';
        header('Content-Type: text/csv; charset=utf-8');
        header('Content-Disposition: attachment; filename="' . $filename . '"');

        $out = fopen('php://output', 'wb');
        fwrite($out, "\xEF\xBB\xBF");
        fputcsv($out, [
            'id',
            'area',
            'indicador',
            'valor',
            'unidade',
            'classificacao',
            'latitude',
            'longitude',
            'responsavel',
            'data_registro',
            'status_acao',
            'responsavel_acao',
            'prazo_acao',
        ], ';');

        foreach ($rows as $row) {
            fputcsv($out, [
                $row['id'],
                $row['area'],
                $row['indicador'],
                $row['valor'],
                $row['unidade'],
                $row['classificacao'],
                $row['latitude'],
                $row['longitude'],
                $row['responsavel'],
                $row['data_registro'],
                $row['status_acao'],
                $row['responsavel_acao'],
                $row['prazo_acao'],
            ], ';');
        }

        fclose($out);
        exit;
    }

    // POST: Importa medicoes/focos via arquivo CSV simples (multipart/form-data ou JSON csv_texto)
    $user = requireAuth();

    $csvContent = '';
    if (isset($_FILES['arquivo']) && $_FILES['arquivo']['error'] === UPLOAD_ERR_OK) {
        $raw = file_get_contents($_FILES['arquivo']['tmp_name']);
        $csvContent = $raw !== false ? $raw : '';
    } else {
        $rawBody = file_get_contents('php://input');
        $decoded = json_decode($rawBody ?: '', true);
        if (is_array($decoded) && isset($decoded['csv_texto'])) {
            $csvContent = (string) $decoded['csv_texto'];
        }
    }

    if (trim($csvContent) === '') {
        sendError('Envie um arquivo CSV valido (campo "arquivo") ou texto CSV.', 400);
    }

    // Remove UTF-8 BOM caso presente
    $csvContent = preg_replace('/^\xEF\xBB\xBF/', '', $csvContent) ?? $csvContent;
    $lines = preg_split('/\r\n|\r|\n/', trim($csvContent));
    if (!$lines || count($lines) < 2) {
        sendError('O CSV deve conter cabecalho e ao menos 1 linha de dados.', 400);
    }

    $delimiter = substr_count($lines[0], ';') >= substr_count($lines[0], ',') ? ';' : ',';
    $headers = array_map(
        static fn (string $h): string => strtolower(trim($h)),
        str_getcsv($lines[0], $delimiter)
    );

    // Mapeia areas e limites em memoria para validacao rapida
    $areasById = [];
    $areasByName = [];
    foreach ($pdo->query('SELECT id, nome, latitude, longitude FROM areas_monitoradas')->fetchAll() as $a) {
        $areasById[(int) $a['id']] = $a;
        $areasByName[mb_strtolower(trim($a['nome']))] = $a;
    }

    $limitesMap = [];
    foreach ($pdo->query('SELECT indicador, unidade, limite_atencao, limite_alerta FROM limites_config')->fetchAll() as $l) {
        $limitesMap[mb_strtolower(trim($l['indicador']))] = $l;
    }

    $pdo->beginTransaction();
    $stmtInsert = $pdo->prepare(
        'INSERT INTO medicoes_ocorrencias (area_id, indicador, valor, unidade, latitude, longitude, classificacao, responsavel, data_registro)
         VALUES (:area_id, :indicador, :valor, :unidade, :lat, :lon, :classificacao, :responsavel, :data_registro)'
    );

    $importados = 0;
    $erros = [];

    try {
        for ($i = 1; $i < count($lines); $i++) {
            $line = trim($lines[$i]);
            if ($line === '') {
                continue;
            }

            $cols = str_getcsv($line, $delimiter);
            $row = [];
            foreach ($headers as $idx => $key) {
                $row[$key] = isset($cols[$idx]) ? trim($cols[$idx]) : '';
            }

            // Aceita area_id ou area (nome)
            $area = null;
            if (!empty($row['area_id']) && is_numeric($row['area_id'])) {
                $area = $areasById[(int) $row['area_id']] ?? null;
            } elseif (!empty($row['area'])) {
                $area = $areasByName[mb_strtolower($row['area'])] ?? null;
            }

            if (!$area) {
                $erros[] = sprintf('Linha %d: area nao encontrada.', $i + 1);
                continue;
            }

            $indKey = mb_strtolower($row['indicador'] ?? '');
            $cfg = $limitesMap[$indKey] ?? null;
            if (!$cfg) {
                $erros[] = sprintf('Linha %d: indicador "%s" desconhecido.', $i + 1, $row['indicador'] ?? '');
                continue;
            }

            $valorNorm = str_replace(',', '.', $row['valor'] ?? '');
            if (!is_numeric($valorNorm) || (float) $valorNorm < 0) {
                $erros[] = sprintf('Linha %d: valor invalido.', $i + 1);
                continue;
            }

            $valor = round((float) $valorNorm, 2);
            $classificacao = classifyValueByConfig(
                $valor,
                (float) $cfg['limite_atencao'],
                (float) $cfg['limite_alerta']
            );

            $lat = !empty($row['latitude']) && is_numeric(str_replace(',', '.', $row['latitude']))
                ? (float) str_replace(',', '.', $row['latitude'])
                : (float) $area['latitude'];
            $lon = !empty($row['longitude']) && is_numeric(str_replace(',', '.', $row['longitude']))
                ? (float) str_replace(',', '.', $row['longitude'])
                : (float) $area['longitude'];

            $responsavel = !empty($row['responsavel']) ? $row['responsavel'] : $user['nome'];
            $dataReg = !empty($row['data_registro']) ? $row['data_registro'] : date('Y-m-d H:i:s');

            $stmtInsert->execute([
                ':area_id' => (int) $area['id'],
                ':indicador' => $cfg['indicador'],
                ':valor' => $valor,
                ':unidade' => $cfg['unidade'],
                ':lat' => $lat,
                ':lon' => $lon,
                ':classificacao' => $classificacao,
                ':responsavel' => mb_substr($responsavel, 0, 80),
                ':data_registro' => $dataReg,
            ]);

            $importados++;
        }

        $pdo->commit();
    } catch (Throwable $txEx) {
        if ($pdo->inTransaction()) {
            $pdo->rollBack();
        }
        throw $txEx;
    }

    sendJson([
        'mensagem' => sprintf('%d registro(s) importado(s) com classificacao automatica.', $importados),
        'importados' => $importados,
        'erros' => $erros,
    ], $importados > 0 ? 201 : 422);
} catch (Throwable $e) {
    sendError('Erro ao exportar/importar CSV.', 500, ['detalhe' => $e->getMessage()]);
}
