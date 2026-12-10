<?php

declare(strict_types=1);

namespace EcoMining\Repository;

use PDO;

final class NotificacaoRepository
{
    public function __construct(private PDO $pdo)
    {
    }

    public function registrar(array $dados): int
    {
        $stmt = $this->pdo->prepare(
            'INSERT INTO notificacoes_log (
                alerta_id, acao_id, usuario_destino_id, perfil_destino,
                tipo_registro, canal, destinatario, titulo, payload_resumo, status_envio, lida
             ) VALUES (
                :alerta_id, :acao_id, :usuario_id, :perfil,
                :tipo_registro, :canal, :destinatario, :titulo, :payload_resumo, :status_envio, :lida
             )
             RETURNING id'
        );
        $stmt->bindValue(':alerta_id', $dados['alerta_id'] ?? null, isset($dados['alerta_id']) ? PDO::PARAM_INT : PDO::PARAM_NULL);
        $stmt->bindValue(':acao_id', $dados['acao_id'] ?? null, isset($dados['acao_id']) ? PDO::PARAM_INT : PDO::PARAM_NULL);
        $stmt->bindValue(':usuario_id', $dados['usuario_destino_id'] ?? null, isset($dados['usuario_destino_id']) ? PDO::PARAM_INT : PDO::PARAM_NULL);
        $stmt->bindValue(':perfil', $dados['perfil_destino'] ?? null);
        $stmt->bindValue(':tipo_registro', (string) ($dados['tipo_registro'] ?? 'interna'));
        $stmt->bindValue(':canal', (string) ($dados['canal'] ?? 'SINO_WEB'));
        $stmt->bindValue(':destinatario', (string) $dados['destinatario']);
        $stmt->bindValue(':titulo', (string) $dados['titulo']);
        $stmt->bindValue(':payload_resumo', (string) $dados['payload_resumo']);
        $stmt->bindValue(':status_envio', (string) ($dados['status_envio'] ?? 'Simulado/Enviado'));
        $stmt->bindValue(':lida', (bool) ($dados['lida'] ?? false), PDO::PARAM_BOOL);
        $stmt->execute();

        return (int) $stmt->fetchColumn();
    }

    /**
     * Lista notificacoes internas destinadas ao usuario logado ou ao seu perfil RBAC.
     *
     * @return array{nao_lidas: int, itens: array<int, array<string, mixed>>}
     */
    public function listarInternasParaUsuario(int $usuarioId, string $perfil, int $limit = 25): array
    {
        $safeLimit = max(5, min(100, $limit));

        $whereVisibilidade = "tipo_registro = 'interna'
            AND (
                usuario_destino_id = :uid
                OR (usuario_destino_id IS NULL AND (perfil_destino IS NULL OR perfil_destino = :perfil))
                OR :perfil_gestao IN ('gestor', 'admin')
            )";

        $stmtCount = $this->pdo->prepare(
            "SELECT COUNT(*) FROM notificacoes_log WHERE {$whereVisibilidade} AND lida = FALSE"
        );
        $stmtCount->execute([
            ':uid' => $usuarioId,
            ':perfil' => $perfil,
            ':perfil_gestao' => $perfil,
        ]);
        $naoLidas = (int) $stmtCount->fetchColumn();

        $stmt = $this->pdo->prepare(
            "SELECT id, alerta_id, acao_id, canal, destinatario, titulo, payload_resumo, status_envio, lida, criado_em
             FROM notificacoes_log
             WHERE {$whereVisibilidade}
             ORDER BY lida ASC, criado_em DESC, id DESC
             LIMIT {$safeLimit}"
        );
        $stmt->execute([
            ':uid' => $usuarioId,
            ':perfil' => $perfil,
            ':perfil_gestao' => $perfil,
        ]);

        $itens = array_map(static fn (array $r): array => [
            'id' => (int) $r['id'],
            'alerta_id' => $r['alerta_id'] !== null ? (int) $r['alerta_id'] : null,
            'acao_id' => $r['acao_id'] !== null ? (int) $r['acao_id'] : null,
            'canal' => (string) $r['canal'],
            'destinatario' => (string) $r['destinatario'],
            'titulo' => (string) $r['titulo'],
            'payload_resumo' => (string) $r['payload_resumo'],
            'status_envio' => (string) $r['status_envio'],
            'lida' => (bool) $r['lida'],
            'criado_em' => (string) $r['criado_em'],
        ], $stmt->fetchAll());

        return [
            'nao_lidas' => $naoLidas,
            'itens' => $itens,
        ];
    }

    public function marcarComoLidas(int $usuarioId, string $perfil, ?int $notificacaoId = null): int
    {
        if ($notificacaoId !== null && $notificacaoId > 0) {
            $stmt = $this->pdo->prepare(
                "UPDATE notificacoes_log
                 SET lida = TRUE
                 WHERE id = :id AND tipo_registro = 'interna'"
            );
            $stmt->execute([':id' => $notificacaoId]);
            return $stmt->rowCount();
        }

        $stmt = $this->pdo->prepare(
            "UPDATE notificacoes_log
             SET lida = TRUE
             WHERE tipo_registro = 'interna'
               AND lida = FALSE
               AND (
                   usuario_destino_id = :uid
                   OR (usuario_destino_id IS NULL AND (perfil_destino IS NULL OR perfil_destino = :perfil))
                   OR :perfil_gestao IN ('gestor', 'admin')
               )"
        );
        $stmt->execute([
            ':uid' => $usuarioId,
            ':perfil' => $perfil,
            ':perfil_gestao' => $perfil,
        ]);

        return $stmt->rowCount();
    }

    /**
     * Lista logs de simulacao de disparo externo (EMAIL, WHATSAPP, WEBHOOK) para timeline e auditoria.
     *
     * @return array<int, array<string, mixed>>
     */
    public function listarDisparosExternos(?int $alertaId = null, int $limit = 80): array
    {
        $safeLimit = max(5, min(300, $limit));
        $where = "WHERE nl.tipo_registro = 'externa'";
        $params = [];

        if ($alertaId !== null && $alertaId > 0) {
            $where .= ' AND nl.alerta_id = :alerta_id';
            $params[':alerta_id'] = $alertaId;
        }

        $stmt = $this->pdo->prepare(
            "SELECT nl.id, nl.alerta_id, nl.acao_id, nl.canal, nl.destinatario, nl.titulo,
                    nl.payload_resumo, nl.status_envio, nl.criado_em,
                    al.nivel AS alerta_nivel, a.nome AS area_nome
             FROM notificacoes_log nl
             LEFT JOIN alertas al ON al.id = nl.alerta_id
             LEFT JOIN areas_monitoradas a ON a.id = al.area_id
             {$where}
             ORDER BY nl.criado_em DESC, nl.id DESC
             LIMIT {$safeLimit}"
        );
        $stmt->execute($params);

        return array_map(static fn (array $r): array => [
            'id' => (int) $r['id'],
            'alerta_id' => $r['alerta_id'] !== null ? (int) $r['alerta_id'] : null,
            'acao_id' => $r['acao_id'] !== null ? (int) $r['acao_id'] : null,
            'alerta_nivel' => $r['alerta_nivel'],
            'area_nome' => $r['area_nome'],
            'canal' => (string) $r['canal'],
            'destinatario' => (string) $r['destinatario'],
            'titulo' => (string) $r['titulo'],
            'payload_resumo' => (string) $r['payload_resumo'],
            'status_envio' => (string) $r['status_envio'],
            'criado_em' => (string) $r['criado_em'],
        ], $stmt->fetchAll());
    }
}
