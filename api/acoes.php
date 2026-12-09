<?php

declare(strict_types=1);

require_once __DIR__ . '/../config/database.php';

$method = requireHttpMethod(['GET', 'POST', 'PUT']);

try {
    $pdo = getDbConnection();

    if ($method === 'GET') {
        $statusFilter = trim((string) ($_GET['status'] ?? ''));

        // 1. Alertas ativos sem acao corretiva ou com acao nao concluida
        $stmtAlertas = $pdo->query(
            "SELECT m.id AS medicao_id, m.area_id, a.nome AS area_nome,
                    m.indicador, m.valor, m.unidade, m.latitude, m.longitude,
                    m.classificacao, m.responsavel AS medicao_responsavel, m.data_registro,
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
             WHERE m.classificacao = 'Alerta'
               AND (ac.id IS NULL OR ac.status <> 'Concluida')
             ORDER BY m.data_registro DESC"
        );
        $alertasAtivos = array_map(static function (array $row): array {
            return [
                'medicao_id' => (int) $row['medicao_id'],
                'area_id' => (int) $row['area_id'],
                'area_nome' => $row['area_nome'],
                'indicador' => $row['indicador'],
                'valor' => (float) $row['valor'],
                'unidade' => $row['unidade'],
                'latitude' => (float) $row['latitude'],
                'longitude' => (float) $row['longitude'],
                'classificacao' => $row['classificacao'],
                'medicao_responsavel' => $row['medicao_responsavel'],
                'data_registro' => $row['data_registro'],
                'acao_id' => $row['acao_id'] !== null ? (int) $row['acao_id'] : null,
                'acao_responsavel' => $row['acao_responsavel'],
                'acao_descricao' => $row['acao_descricao'],
                'acao_prazo' => $row['acao_prazo'],
                'acao_status' => $row['acao_status'],
            ];
        }, $stmtAlertas->fetchAll());

        // 2. Lista completa de acoes corretivas (com filtro opcional de status)
        $where = '';
        $params = [];
        if ($statusFilter !== '') {
            if (!in_array($statusFilter, ['Pendente', 'Em curso', 'Concluida'], true)) {
                sendError('Filtro "status" invalido.', 400);
            }
            $where = 'WHERE ac.status = :status';
            $params[':status'] = $statusFilter;
        }

        $stmtAcoes = $pdo->prepare(
            "SELECT ac.id, ac.medicao_id, ac.responsavel, ac.descricao, ac.prazo, ac.status,
                    m.indicador, m.valor, m.unidade, m.classificacao, m.data_registro,
                    a.nome AS area_nome
             FROM acoes_corretivas ac
             INNER JOIN medicoes_ocorrencias m ON m.id = ac.medicao_id
             INNER JOIN areas_monitoradas a ON a.id = m.area_id
             {$where}
             ORDER BY FIELD(ac.status, 'Pendente', 'Em curso', 'Concluida'), ac.prazo ASC, ac.id DESC"
        );
        $stmtAcoes->execute($params);

        $acoes = array_map(static function (array $row): array {
            return [
                'id' => (int) $row['id'],
                'medicao_id' => (int) $row['medicao_id'],
                'responsavel' => $row['responsavel'],
                'descricao' => $row['descricao'],
                'prazo' => $row['prazo'],
                'status' => $row['status'],
                'indicador' => $row['indicador'],
                'valor' => (float) $row['valor'],
                'unidade' => $row['unidade'],
                'classificacao' => $row['classificacao'],
                'data_registro' => $row['data_registro'],
                'area_nome' => $row['area_nome'],
            ];
        }, $stmtAcoes->fetchAll());

        sendJson([
            'alertas_ativos' => $alertasAtivos,
            'acoes' => $acoes,
        ]);
    }

    // Somente gestor cria ou atualiza acoes corretivas
    requireRole(['gestor']);
    $body = readJsonBody();

    if ($method === 'POST') {
        $medicaoId = (int) ($body['medicao_id'] ?? 0);
        $responsavel = trim((string) ($body['responsavel'] ?? ''));
        $descricao = trim((string) ($body['descricao'] ?? ''));
        $prazo = trim((string) ($body['prazo'] ?? ''));
        $status = trim((string) ($body['status'] ?? 'Pendente'));

        if ($medicaoId <= 0 || $responsavel === '' || $descricao === '' || $prazo === '') {
            sendError('Preencha medicao_id, responsavel, descricao e prazo.', 400);
        }
        if (!in_array($status, ['Pendente', 'Em curso', 'Concluida'], true)) {
            sendError('Status invalido.', 400);
        }

        $dt = DateTimeImmutable::createFromFormat('Y-m-d', $prazo);
        if (!$dt || $dt->format('Y-m-d') !== $prazo) {
            sendError('Prazo invalido (use YYYY-MM-DD).', 400);
        }

        $stmtMed = $pdo->prepare('SELECT id FROM medicoes_ocorrencias WHERE id = :id');
        $stmtMed->execute([':id' => $medicaoId]);
        if (!$stmtMed->fetch()) {
            sendError('Medicao vinculada nao encontrada.', 404);
        }

        $stmt = $pdo->prepare(
            'INSERT INTO acoes_corretivas (medicao_id, responsavel, descricao, prazo, status)
             VALUES (:medicao_id, :responsavel, :descricao, :prazo, :status)'
        );
        $stmt->execute([
            ':medicao_id' => $medicaoId,
            ':responsavel' => mb_substr($responsavel, 0, 80),
            ':descricao' => $descricao,
            ':prazo' => $prazo,
            ':status' => $status,
        ]);

        sendJson([
            'mensagem' => 'Acao corretiva criada com sucesso.',
            'id' => (int) $pdo->lastInsertId(),
        ], 201);
    }

    // PUT: Atualiza acao corretiva existente
    $id = (int) ($body['id'] ?? 0);
    $responsavel = trim((string) ($body['responsavel'] ?? ''));
    $descricao = trim((string) ($body['descricao'] ?? ''));
    $prazo = trim((string) ($body['prazo'] ?? ''));
    $status = trim((string) ($body['status'] ?? ''));

    if ($id <= 0 || $responsavel === '' || $descricao === '' || $prazo === '') {
        sendError('ID, responsavel, descricao e prazo sao obrigatorios.', 400);
    }
    if (!in_array($status, ['Pendente', 'Em curso', 'Concluida'], true)) {
        sendError('Status invalido.', 400);
    }

    $dt = DateTimeImmutable::createFromFormat('Y-m-d', $prazo);
    if (!$dt || $dt->format('Y-m-d') !== $prazo) {
        sendError('Prazo invalido (use YYYY-MM-DD).', 400);
    }

    $stmt = $pdo->prepare(
        'UPDATE acoes_corretivas
         SET responsavel = :responsavel, descricao = :descricao, prazo = :prazo, status = :status
         WHERE id = :id'
    );
    $stmt->execute([
        ':responsavel' => mb_substr($responsavel, 0, 80),
        ':descricao' => $descricao,
        ':prazo' => $prazo,
        ':status' => $status,
        ':id' => $id,
    ]);

    if ($stmt->rowCount() === 0) {
        // Verifica se existe (caso nenhum campo tenha mudado, rowCount pode ser 0)
        $chk = $pdo->prepare('SELECT id FROM acoes_corretivas WHERE id = :id');
        $chk->execute([':id' => $id]);
        if (!$chk->fetch()) {
            sendError('Acao corretiva nao encontrada.', 404);
        }
    }

    sendJson(['mensagem' => 'Acao corretiva atualizada com sucesso.']);
} catch (Throwable $e) {
    sendError('Erro ao gerenciar acoes corretivas.', 500, ['detalhe' => $e->getMessage()]);
}
