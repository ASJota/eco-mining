<?php

declare(strict_types=1);

namespace EcoMining\Repository;

use EcoMining\Domain\AcaoCorretiva;
use PDO;

final class AcaoCorretivaRepository
{
    public function __construct(private PDO $pdo)
    {
    }

    public function criar(array $dados): int
    {
        $stmt = $this->pdo->prepare(
            'INSERT INTO acoes_corretivas (
                alerta_id, area_id, responsavel_id, responsavel_nome,
                titulo, descricao, prioridade, status, prazo_sla
             ) VALUES (
                :alerta_id, :area_id, :responsavel_id, :responsavel_nome,
                :titulo, :descricao, :prioridade, :status, :prazo_sla
             )
             RETURNING id'
        );
        $stmt->execute([
            ':alerta_id' => (int) $dados['alerta_id'],
            ':area_id' => (int) $dados['area_id'],
            ':responsavel_id' => $dados['responsavel_id'] ?? null,
            ':responsavel_nome' => (string) $dados['responsavel_nome'],
            ':titulo' => (string) $dados['titulo'],
            ':descricao' => (string) $dados['descricao'],
            ':prioridade' => (string) ($dados['prioridade'] ?? 'Alta'),
            ':status' => (string) ($dados['status'] ?? 'Pendente'),
            ':prazo_sla' => (string) $dados['prazo_sla'],
        ]);

        return (int) $stmt->fetchColumn();
    }

    public function buscarPorId(int $id): ?array
    {
        $stmt = $this->pdo->prepare(
            'SELECT ac.*, a.nome AS area_nome, al.nivel AS alerta_nivel,
                    al.valor_detectado, al.unidade, s.codigo AS sensor_codigo, s.tipo_sensor,
                    (SELECT COUNT(*) FROM acao_evidencias ae WHERE ae.acao_id = ac.id) AS qtd_evidencias,
                    (SELECT COUNT(*) FROM acao_checklist_itens ci WHERE ci.acao_id = ac.id AND ci.obrigatorio = TRUE AND ci.concluido = FALSE) AS pendencias_checklist
             FROM acoes_corretivas ac
             INNER JOIN areas_monitoradas a ON a.id = ac.area_id
             INNER JOIN alertas al ON al.id = ac.alerta_id
             LEFT JOIN sensores s ON s.id = al.sensor_id
             WHERE ac.id = :id
             LIMIT 1'
        );
        $stmt->execute([':id' => $id]);
        $row = $stmt->fetch();

        if (!$row) {
            return null;
        }

        $arr = AcaoCorretiva::fromRow($row)->toArray();
        $arr['tipo_sensor'] = $row['tipo_sensor'] ?? ($row['alerta_nivel'] === 'Watchdog' ? 'watchdog' : 'turbidez');
        $arr['qtd_evidencias'] = (int) ($row['qtd_evidencias'] ?? 0);
        $arr['pendencias_checklist'] = (int) ($row['pendencias_checklist'] ?? 0);

        return $arr;
    }

    /**
     * @return array<int, array<string, mixed>>
     */
    public function listar(?string $status = null, ?int $areaId = null): array
    {
        $conds = [];
        $params = [];

        if ($status !== null && $status !== '') {
            $conds[] = 'ac.status = :status';
            $params[':status'] = $status;
        }
        if ($areaId !== null && $areaId > 0) {
            $conds[] = 'ac.area_id = :area_id';
            $params[':area_id'] = $areaId;
        }

        $where = $conds !== [] ? 'WHERE ' . implode(' AND ', $conds) : '';

        $stmt = $this->pdo->prepare(
            "SELECT ac.*, a.nome AS area_nome, al.nivel AS alerta_nivel,
                    al.valor_detectado, al.unidade, s.codigo AS sensor_codigo, s.tipo_sensor,
                    (SELECT COUNT(*) FROM acao_evidencias ae WHERE ae.acao_id = ac.id) AS qtd_evidencias,
                    (SELECT COUNT(*) FROM acao_checklist_itens ci WHERE ci.acao_id = ac.id AND ci.obrigatorio = TRUE AND ci.concluido = FALSE) AS pendencias_checklist
             FROM acoes_corretivas ac
             INNER JOIN areas_monitoradas a ON a.id = ac.area_id
             INNER JOIN alertas al ON al.id = ac.alerta_id
             LEFT JOIN sensores s ON s.id = al.sensor_id
             {$where}
             ORDER BY CASE ac.status
                        WHEN 'Pendente' THEN 0
                        WHEN 'Em curso' THEN 1
                        ELSE 2
                      END,
                      ac.prazo_sla ASC,
                      ac.id DESC"
        );
        $stmt->execute($params);

        return array_map(static function (array $r): array {
            $arr = AcaoCorretiva::fromRow($r)->toArray();
            $arr['tipo_sensor'] = $r['tipo_sensor'] ?? ($r['alerta_nivel'] === 'Watchdog' ? 'watchdog' : 'turbidez');
            $arr['qtd_evidencias'] = (int) ($r['qtd_evidencias'] ?? 0);
            $arr['pendencias_checklist'] = (int) ($r['pendencias_checklist'] ?? 0);
            return $arr;
        }, $stmt->fetchAll());
    }

    public function atualizarStatus(int $id, string $novoStatus, ?int $responsavelId = null, ?string $responsavelNome = null): void
    {
        $concluidoSql = $novoStatus === 'Concluida' ? 'NOW()' : 'concluido_em';
        if ($responsavelNome !== null && $responsavelNome !== '') {
            $stmt = $this->pdo->prepare(
                "UPDATE acoes_corretivas
                 SET status = :status,
                     responsavel_id = :resp_id,
                     responsavel_nome = :resp_nome,
                     atualizado_em = NOW(),
                     concluido_em = {$concluidoSql}
                 WHERE id = :id"
            );
            $stmt->execute([
                ':status' => $novoStatus,
                ':resp_id' => $responsavelId,
                ':resp_nome' => $responsavelNome,
                ':id' => $id,
            ]);
            return;
        }

        $stmt = $this->pdo->prepare(
            "UPDATE acoes_corretivas
             SET status = :status,
                 atualizado_em = NOW(),
                 concluido_em = {$concluidoSql}
             WHERE id = :id"
        );
        $stmt->execute([':status' => $novoStatus, ':id' => $id]);
    }

    public function delegar(int $id, ?int $responsavelId, string $responsavelNome, string $prioridade, string $prazoSla): void
    {
        $stmt = $this->pdo->prepare(
            'UPDATE acoes_corretivas
             SET responsavel_id = :resp_id,
                 responsavel_nome = :resp_nome,
                 prioridade = :prioridade,
                 prazo_sla = :prazo_sla,
                 atualizado_em = NOW()
             WHERE id = :id'
        );
        $stmt->execute([
            ':resp_id' => $responsavelId,
            ':resp_nome' => $responsavelNome,
            ':prioridade' => $prioridade,
            ':prazo_sla' => $prazoSla,
            ':id' => $id,
        ]);
    }

    public function validarGestor(int $id, string $gestorNome): void
    {
        $stmt = $this->pdo->prepare(
            'UPDATE acoes_corretivas
             SET validado_gestor = TRUE,
                 validado_por = :gestor,
                 atualizado_em = NOW()
             WHERE id = :id'
        );
        $stmt->execute([':gestor' => $gestorNome, ':id' => $id]);
    }

    /**
     * Insere evento imutavel na timeline do incidente (somente INSERT permitido).
     */
    public function registrarEventoTimeline(
        int $acaoId,
        ?int $usuarioId,
        string $autorNome,
        string $autorPerfil,
        string $tipoEvento,
        ?string $statusAnterior,
        ?string $statusNovo,
        string $comentario
    ): int {
        $stmt = $this->pdo->prepare(
            'INSERT INTO acao_timeline (
                acao_id, usuario_id, autor_nome, autor_perfil,
                tipo_evento, status_anterior, status_novo, comentario
             ) VALUES (
                :acao_id, :usuario_id, :autor_nome, :autor_perfil,
                :tipo_evento, :status_anterior, :status_novo, :comentario
             )
             RETURNING id'
        );
        $stmt->execute([
            ':acao_id' => $acaoId,
            ':usuario_id' => $usuarioId,
            ':autor_nome' => $autorNome,
            ':autor_perfil' => $autorPerfil,
            ':tipo_evento' => $tipoEvento,
            ':status_anterior' => $statusAnterior,
            ':status_novo' => $statusNovo,
            ':comentario' => $comentario,
        ]);

        return (int) $stmt->fetchColumn();
    }

    /**
     * @return array<int, array<string, mixed>>
     */
    public function listarTimeline(int $acaoId): array
    {
        $stmt = $this->pdo->prepare(
            'SELECT id, acao_id, usuario_id, autor_nome, autor_perfil,
                    tipo_evento, status_anterior, status_novo, comentario, registrado_em
             FROM acao_timeline
             WHERE acao_id = :acao_id
             ORDER BY registrado_em ASC, id ASC'
        );
        $stmt->execute([':acao_id' => $acaoId]);

        return $stmt->fetchAll();
    }

    /**
     * Semeia checklist dinamico conforme o tipo de indicador/ocorrencia.
     */
    public function gerarChecklistPadrao(int $acaoId, string $tipoIndicador): void
    {
        $catalogo = match ($tipoIndicador) {
            'qualidade_ar' => [
                ['AR_01', 'Aspersão de via operacional acionada'],
                ['AR_02', 'Inspeção visual dos aspersores e fontes realizada'],
                ['AR_03', 'Concentração de material particulado estabilizada'],
            ],
            'temperatura_foco' => [
                ['FOCO_01', 'Brigada florestal posicionada no local'],
                ['FOCO_02', 'Aceiro aberto e perímetro térmico contido'],
                ['FOCO_03', 'Rescaldo e aferição térmica de segurança concluídos'],
            ],
            'ruido' => [
                ['RUI_01', 'Inspeção acústica de britadores e frota pesada realizada'],
                ['RUI_02', 'Barreiras acústicas perimetrais verificadas'],
            ],
            'watchdog' => [
                ['WDG_01', 'Inspeção de painel solar e bateria LiFePO4 executada'],
                ['WDG_02', 'Link LoRaWAN restabelecido com envio de heartbeat'],
            ],
            default => [
                ['TURB_01', 'Inspeção física da bacia de contenção e barreiras de silte'],
                ['TURB_02', 'Reforço de manta geotêxtil na drenagem pluvial'],
                ['TURB_03', 'Coleta de contraprova hídrica a jusante realizada'],
            ],
        };

        $stmt = $this->pdo->prepare(
            'INSERT INTO acao_checklist_itens (acao_id, codigo_item, descricao, obrigatorio, concluido)
             VALUES (:acao_id, :codigo, :descricao, TRUE, FALSE)
             ON CONFLICT (acao_id, codigo_item) DO NOTHING'
        );

        foreach ($catalogo as [$codigo, $descricao]) {
            $stmt->execute([
                ':acao_id' => $acaoId,
                ':codigo' => $codigo,
                ':descricao' => $descricao,
            ]);
        }
    }

    /**
     * @return array<int, array<string, mixed>>
     */
    public function listarChecklist(int $acaoId, string $tipoFallback = 'turbidez'): array
    {
        $stmt = $this->pdo->prepare(
            'SELECT id, acao_id, codigo_item, descricao, obrigatorio, concluido, concluido_por, concluido_em
             FROM acao_checklist_itens
             WHERE acao_id = :acao_id
             ORDER BY id ASC'
        );
        $stmt->execute([':acao_id' => $acaoId]);
        $rows = $stmt->fetchAll();

        if ($rows === []) {
            $this->gerarChecklistPadrao($acaoId, $tipoFallback);
            $stmt->execute([':acao_id' => $acaoId]);
            $rows = $stmt->fetchAll();
        }

        return array_map(static fn (array $r): array => [
            'id' => (int) $r['id'],
            'acao_id' => (int) $r['acao_id'],
            'codigo_item' => (string) $r['codigo_item'],
            'descricao' => (string) $r['descricao'],
            'obrigatorio' => (bool) $r['obrigatorio'],
            'concluido' => (bool) $r['concluido'],
            'concluido_por' => $r['concluido_por'],
            'concluido_em' => $r['concluido_em'],
        ], $rows);
    }

    public function atualizarItemChecklist(int $acaoId, int $itemId, bool $concluido, string $autorNome): bool
    {
        if ($concluido) {
            $stmt = $this->pdo->prepare(
                'UPDATE acao_checklist_itens
                 SET concluido = TRUE, concluido_por = :autor, concluido_em = NOW()
                 WHERE id = :id AND acao_id = :acao_id'
            );
            $stmt->execute([':autor' => $autorNome, ':id' => $itemId, ':acao_id' => $acaoId]);
        } else {
            $stmt = $this->pdo->prepare(
                'UPDATE acao_checklist_itens
                 SET concluido = FALSE, concluido_por = NULL, concluido_em = NULL
                 WHERE id = :id AND acao_id = :acao_id'
            );
            $stmt->execute([':id' => $itemId, ':acao_id' => $acaoId]);
        }

        return $stmt->rowCount() > 0;
    }

    public function registrarEvidencia(array $dados): int
    {
        $stmt = $this->pdo->prepare(
            'INSERT INTO acao_evidencias (
                acao_id, usuario_id, enviado_por, nome_original, arquivo_hash,
                mime_type, tamanho_bytes, caminho_url, observacao
             ) VALUES (
                :acao_id, :usuario_id, :enviado_por, :nome_original, :arquivo_hash,
                :mime_type, :tamanho_bytes, :caminho_url, :observacao
             )
             RETURNING id'
        );
        $stmt->execute([
            ':acao_id' => (int) $dados['acao_id'],
            ':usuario_id' => $dados['usuario_id'] ?? null,
            ':enviado_por' => (string) $dados['enviado_por'],
            ':nome_original' => (string) $dados['nome_original'],
            ':arquivo_hash' => (string) $dados['arquivo_hash'],
            ':mime_type' => (string) $dados['mime_type'],
            ':tamanho_bytes' => (int) $dados['tamanho_bytes'],
            ':caminho_url' => (string) $dados['caminho_url'],
            ':observacao' => $dados['observacao'] ?? null,
        ]);

        return (int) $stmt->fetchColumn();
    }

    /**
     * @return array<int, array<string, mixed>>
     */
    public function listarEvidencias(int $acaoId): array
    {
        $stmt = $this->pdo->prepare(
            'SELECT id, acao_id, usuario_id, enviado_por, nome_original,
                    mime_type, tamanho_bytes, caminho_url, observacao, criado_em
             FROM acao_evidencias
             WHERE acao_id = :acao_id
             ORDER BY criado_em ASC, id ASC'
        );
        $stmt->execute([':acao_id' => $acaoId]);

        return array_map(static fn (array $r): array => [
            'id' => (int) $r['id'],
            'acao_id' => (int) $r['acao_id'],
            'enviado_por' => (string) $r['enviado_por'],
            'nome_original' => (string) $r['nome_original'],
            'mime_type' => (string) $r['mime_type'],
            'tamanho_bytes' => (int) $r['tamanho_bytes'],
            'caminho_url' => (string) $r['caminho_url'],
            'observacao' => $r['observacao'],
            'criado_em' => (string) $r['criado_em'],
        ], $stmt->fetchAll());
    }

    /**
     * Verifica cumprimento estrito do checklist obrigatorio + evidencia fotografica minima.
     *
     * @return array{total_obrigatorios: int, concluidos_obrigatorios: int, checklist_completo: bool, total_evidencias: int, apto_conclusao: bool}
     */
    public function resumoRequisitosConclusao(int $acaoId, string $tipoFallback = 'turbidez'): array
    {
        $itens = $this->listarChecklist($acaoId, $tipoFallback);
        $obrigatorios = array_filter($itens, static fn (array $i): bool => (bool) $i['obrigatorio']);
        $concluidos = array_filter($obrigatorios, static fn (array $i): bool => (bool) $i['concluido']);

        $stmtEv = $this->pdo->prepare('SELECT COUNT(*) FROM acao_evidencias WHERE acao_id = :acao_id');
        $stmtEv->execute([':acao_id' => $acaoId]);
        $totalEvidencias = (int) $stmtEv->fetchColumn();

        $totalObrig = count($obrigatorios);
        $totalConc = count($concluidos);
        $checklistCompleto = $totalObrig > 0 && $totalConc === $totalObrig;

        return [
            'total_obrigatorios' => $totalObrig,
            'concluidos_obrigatorios' => $totalConc,
            'checklist_completo' => $checklistCompleto,
            'total_evidencias' => $totalEvidencias,
            'apto_conclusao' => $checklistCompleto && $totalEvidencias >= 1,
        ];
    }
}
