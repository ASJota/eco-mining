<?php

declare(strict_types=1);

require_once __DIR__ . '/../config/database.php';

requireHttpMethod(['GET']);

try {
    $pdo = getDbConnection();

    // 1. KPI: Total de areas monitoradas
    $totalAreas = (int) $pdo->query('SELECT COUNT(*) FROM areas_monitoradas')->fetchColumn();

    // 2. KPI: Percentual reflorestado em areas desativadas
    $stmtRef = $pdo->query(
        "SELECT
            COALESCE(SUM(a.area_total_ha), 0) AS total_desativada_ha,
            COALESCE((
                SELECT SUM(t.area_plantada_ha)
                FROM talhoes_reflorestamento t
                INNER JOIN areas_monitoradas a2 ON a2.id = t.area_id
                WHERE a2.tipo = 'desativada'
            ), 0) AS total_plantada_ha
         FROM areas_monitoradas a
         WHERE a.tipo = 'desativada'"
    );
    $refRow = $stmtRef->fetch();
    $totalDesativadaHa = (float) ($refRow['total_desativada_ha'] ?? 0);
    $totalPlantadaHa = (float) ($refRow['total_plantada_ha'] ?? 0);
    $pctReflorestada = $totalDesativadaHa > 0
        ? round(($totalPlantadaHa / $totalDesativadaHa) * 100, 2)
        : 0.0;

    // 3. KPI: Alertas ativos (classificacao = 'Alerta' sem acao concluida)
    $stmtAlertas = $pdo->query(
        "SELECT COUNT(*)
         FROM medicoes_ocorrencias m
         WHERE m.classificacao = 'Alerta'
           AND NOT EXISTS (
               SELECT 1 FROM acoes_corretivas ac
               WHERE ac.medicao_id = m.id AND ac.status = 'Concluida'
           )"
    );
    $alertasAtivos = (int) $stmtAlertas->fetchColumn();

    // 4. KPI: Acoes corretivas em aberto (Pendente ou Em curso) e totais
    $stmtAcoes = $pdo->query(
        "SELECT
            COUNT(*) AS total,
            SUM(CASE WHEN status IN ('Pendente', 'Em curso') THEN 1 ELSE 0 END) AS em_aberto,
            SUM(CASE WHEN status = 'Concluida' THEN 1 ELSE 0 END) AS concluidas
         FROM acoes_corretivas"
    );
    $acoesRow = $stmtAcoes->fetch();

    // 5. Dados para o mapa: areas com % reflorestada + talhoes + medicoes
    $stmtAreas = $pdo->query(
        'SELECT a.id, a.nome, a.tipo, a.area_total_ha, a.latitude, a.longitude, a.geojson, a.status,
                COALESCE(SUM(t.area_plantada_ha), 0) AS area_plantada_ha
         FROM areas_monitoradas a
         LEFT JOIN talhoes_reflorestamento t ON t.area_id = a.id
         GROUP BY a.id, a.nome, a.tipo, a.area_total_ha, a.latitude, a.longitude, a.geojson, a.status
         ORDER BY a.id ASC'
    );
    $areas = array_map(static function (array $row): array {
        $total = (float) $row['area_total_ha'];
        $plantada = (float) $row['area_plantada_ha'];
        return [
            'id' => (int) $row['id'],
            'nome' => $row['nome'],
            'tipo' => $row['tipo'],
            'area_total_ha' => $total,
            'area_plantada_ha' => round($plantada, 2),
            'percentual_reflorestado' => $total > 0 ? round(($plantada / $total) * 100, 2) : 0.0,
            'latitude' => (float) $row['latitude'],
            'longitude' => (float) $row['longitude'],
            'geojson' => $row['geojson'] ? json_decode((string) $row['geojson'], true) : null,
            'status' => $row['status'],
        ];
    }, $stmtAreas->fetchAll());

    $stmtTalhoes = $pdo->query(
        'SELECT t.id, t.area_id, t.nome_talhao, t.area_plantada_ha, t.especies_flora, t.qtd_mudas, t.data_plantio, t.geojson,
                a.nome AS area_nome
         FROM talhoes_reflorestamento t
         INNER JOIN areas_monitoradas a ON a.id = t.area_id
         ORDER BY t.data_plantio DESC'
    );
    $talhoes = array_map(static function (array $row): array {
        return [
            'id' => (int) $row['id'],
            'area_id' => (int) $row['area_id'],
            'area_nome' => $row['area_nome'],
            'nome_talhao' => $row['nome_talhao'],
            'area_plantada_ha' => (float) $row['area_plantada_ha'],
            'especies_flora' => $row['especies_flora'],
            'qtd_mudas' => (int) $row['qtd_mudas'],
            'data_plantio' => $row['data_plantio'],
            'geojson' => $row['geojson'] ? json_decode((string) $row['geojson'], true) : null,
        ];
    }, $stmtTalhoes->fetchAll());

    // Ultimos registros e acoes corretivas (base da dashboard)
    $stmtRegistros = $pdo->query(
        'SELECT m.id, m.area_id, a.nome AS area_nome, a.tipo AS area_tipo,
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
         ORDER BY m.data_registro DESC, m.id DESC
         LIMIT 12'
    );
    $ultimosRegistros = array_map(static function (array $row): array {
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
    }, $stmtRegistros->fetchAll());

    $stmtLimites = $pdo->query(
        'SELECT id, indicador, unidade, limite_atencao, limite_alerta
         FROM limites_config
         ORDER BY id ASC'
    );
    $limites = array_map(static function (array $row): array {
        return [
            'id' => (int) $row['id'],
            'indicador' => $row['indicador'],
            'unidade' => $row['unidade'],
            'limite_atencao' => (float) $row['limite_atencao'],
            'limite_alerta' => (float) $row['limite_alerta'],
        ];
    }, $stmtLimites->fetchAll());

    sendJson([
        'kpis' => [
            'areas_monitoradas' => $totalAreas,
            'area_reflorestada_pct' => $pctReflorestada,
            'total_plantado_ha' => round($totalPlantadaHa, 2),
            'total_desativada_ha' => round($totalDesativadaHa, 2),
            'alertas_ativos' => $alertasAtivos,
            'acoes_corretivas_abertas' => (int) ($acoesRow['em_aberto'] ?? 0),
            'acoes_corretivas_concluidas' => (int) ($acoesRow['concluidas'] ?? 0),
            'acoes_corretivas_total' => (int) ($acoesRow['total'] ?? 0),
        ],
        'mapa' => [
            'areas' => $areas,
            'talhoes' => $talhoes,
            'medicoes' => $ultimosRegistros,
        ],
        'ultimos_registros' => $ultimosRegistros,
        'limites' => $limites,
    ]);
} catch (Throwable $e) {
    sendError('Erro ao carregar dados do dashboard.', 500, ['detalhe' => $e->getMessage()]);
}
