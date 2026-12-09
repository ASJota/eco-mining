<?php

declare(strict_types=1);

require_once __DIR__ . '/../config/database.php';

$method = requireHttpMethod(['GET', 'POST', 'PUT']);

function simularLimiteHistorico(PDO $pdo, string $indicador, float $novoLimiteAlerta): array
{
    $cfg = findLimitConfig($pdo, $indicador);
    if (!$cfg) {
        sendError('Indicador nao encontrado em limites_config.', 404);
    }

    $stmt = $pdo->prepare(
        'SELECT m.id, m.valor, m.classificacao, m.data_registro, a.nome AS area_nome
         FROM medicoes_ocorrencias m
         INNER JOIN areas_monitoradas a ON a.id = m.area_id
         WHERE m.indicador = :indicador
         ORDER BY m.data_registro ASC'
    );
    $stmt->execute([':indicador' => $cfg['indicador']]);
    $rows = $stmt->fetchAll();

    $total = count($rows);
    $alertasAtuais = 0;
    $alertasSimulados = 0;
    $mudariamParaAlerta = 0;
    $deixariamDeSerAlerta = 0;
    $afetados = [];

    foreach ($rows as $row) {
        $valor = (float) $row['valor'];
        $eraAlerta = $row['classificacao'] === 'Alerta';
        $seriaAlerta = $valor >= $novoLimiteAlerta;

        if ($eraAlerta) {
            $alertasAtuais++;
        }
        if ($seriaAlerta) {
            $alertasSimulados++;
        }
        if (!$eraAlerta && $seriaAlerta) {
            $mudariamParaAlerta++;
            $afetados[] = [
                'id' => (int) $row['id'],
                'area_nome' => $row['area_nome'],
                'valor' => $valor,
                'classificacao_atual' => $row['classificacao'],
                'classificacao_simulada' => 'Alerta',
                'data_registro' => $row['data_registro'],
            ];
        } elseif ($eraAlerta && !$seriaAlerta) {
            $deixariamDeSerAlerta++;
        }
    }

    return [
        'indicador' => $cfg['indicador'],
        'unidade' => $cfg['unidade'],
        'limite_atencao_atual' => (float) $cfg['limite_atencao'],
        'limite_alerta_atual' => (float) $cfg['limite_alerta'],
        'novo_limite_alerta_simulado' => round($novoLimiteAlerta, 2),
        'total_registros' => $total,
        'alertas_atuais' => $alertasAtuais,
        'alertas_simulados' => $alertasSimulados,
        'mudariam_para_alerta' => $mudariamParaAlerta,
        'deixariam_de_ser_alerta' => $deixariamDeSerAlerta,
        'registros_afetados' => $afetados,
    ];
}

try {
    $pdo = getDbConnection();

    if ($method === 'GET') {
        if (isset($_GET['simular']) && $_GET['simular'] === '1') {
            $indicador = trim((string) ($_GET['indicador'] ?? ''));
            $novoLimite = $_GET['novo_limite_alerta'] ?? null;

            if ($indicador === '' || !is_numeric($novoLimite) || (float) $novoLimite <= 0) {
                sendError('Informe "indicador" e "novo_limite_alerta" positivo para simular.', 400);
            }

            sendJson(simularLimiteHistorico($pdo, $indicador, (float) $novoLimite));
        }

        $stmt = $pdo->query(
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
        }, $stmt->fetchAll());

        sendJson(['limites' => $limites]);
    }

    $body = readJsonBody();

    // POST com acao=simular executa simulacao sem alterar dados gravados
    if ($method === 'POST' && ($body['acao'] ?? '') === 'simular') {
        $indicador = trim((string) ($body['indicador'] ?? ''));
        $novoLimite = $body['novo_limite_alerta'] ?? null;

        if ($indicador === '' || !is_numeric($novoLimite) || (float) $novoLimite <= 0) {
            sendError('Informe "indicador" e "novo_limite_alerta" positivo para simular.', 400);
        }

        sendJson(simularLimiteHistorico($pdo, $indicador, (float) $novoLimite));
    }

    // Somente gestor pode persistir novos limites oficiais
    requireRole(['gestor']);

    $indicador = trim((string) ($body['indicador'] ?? ''));
    $limiteAtencao = $body['limite_atencao'] ?? null;
    $limiteAlerta = $body['limite_alerta'] ?? null;

    if ($indicador === '' || !is_numeric($limiteAtencao) || !is_numeric($limiteAlerta)) {
        sendError('Indicador, limite_atencao e limite_alerta sao obrigatorios.', 400);
    }

    $atencao = round((float) $limiteAtencao, 2);
    $alerta = round((float) $limiteAlerta, 2);

    if ($atencao < 0 || $alerta <= $atencao) {
        sendError('O limite de alerta deve ser estritamente maior que o limite de atencao.', 400);
    }

    $cfg = findLimitConfig($pdo, $indicador);
    if (!$cfg) {
        sendError('Indicador nao encontrado.', 404);
    }

    $stmt = $pdo->prepare(
        'UPDATE limites_config
         SET limite_atencao = :atencao, limite_alerta = :alerta
         WHERE id = :id'
    );
    $stmt->execute([
        ':atencao' => $atencao,
        ':alerta' => $alerta,
        ':id' => (int) $cfg['id'],
    ]);

    sendJson([
        'mensagem' => sprintf('Limites de "%s" atualizados com sucesso.', $cfg['indicador']),
        'limite' => [
            'id' => (int) $cfg['id'],
            'indicador' => $cfg['indicador'],
            'unidade' => $cfg['unidade'],
            'limite_atencao' => $atencao,
            'limite_alerta' => $alerta,
        ],
    ]);
} catch (Throwable $e) {
    sendError('Erro ao processar limites ambientais.', 500, ['detalhe' => $e->getMessage()]);
}
