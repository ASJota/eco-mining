<?php

declare(strict_types=1);

namespace EcoMining\Repository;

use PDO;

final class AuditoriaRepository
{
    public function __construct(private PDO $pdo)
    {
    }

    public function registrar(
        ?int $usuarioId,
        string $usuarioNome,
        string $usuarioPerfil,
        string $modulo,
        string $acao,
        ?array $detalhes = null,
        ?string $ipOrigem = null
    ): void {
        $stmt = $this->pdo->prepare(
            'INSERT INTO auditoria_logs (usuario_id, usuario_nome, usuario_perfil, modulo, acao, detalhes, ip_origem)
             VALUES (:usuario_id, :usuario_nome, :usuario_perfil, :modulo, :acao, :detalhes, :ip_origem)'
        );
        $stmt->execute([
            ':usuario_id' => $usuarioId,
            ':usuario_nome' => $usuarioNome,
            ':usuario_perfil' => $usuarioPerfil,
            ':modulo' => strtoupper($modulo),
            ':acao' => strtoupper($acao),
            ':detalhes' => $detalhes !== null ? json_encode($detalhes, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES) : null,
            ':ip_origem' => $ipOrigem,
        ]);
    }

    /**
     * @return array<int, array<string, mixed>>
     */
    public function listar(?string $modulo = null, ?string $perfil = null, int $limit = 120): array
    {
        $conds = [];
        $params = [];

        if ($modulo !== null && $modulo !== '') {
            $conds[] = 'modulo = :modulo';
            $params[':modulo'] = strtoupper(trim($modulo));
        }
        if ($perfil !== null && $perfil !== '') {
            $conds[] = 'usuario_perfil = :perfil';
            $params[':perfil'] = strtolower(trim($perfil));
        }

        $where = $conds !== [] ? 'WHERE ' . implode(' AND ', $conds) : '';
        $safeLimit = max(1, min(500, $limit));

        $stmt = $this->pdo->prepare(
            "SELECT id, usuario_id, usuario_nome, usuario_perfil, modulo, acao, detalhes, ip_origem, criado_em
             FROM auditoria_logs
             {$where}
             ORDER BY criado_em DESC, id DESC
             LIMIT {$safeLimit}"
        );
        $stmt->execute($params);

        return array_map(static function (array $r): array {
            $det = null;
            if (!empty($r['detalhes'])) {
                $det = is_array($r['detalhes']) ? $r['detalhes'] : json_decode((string) $r['detalhes'], true);
            }
            return [
                'id' => (int) $r['id'],
                'usuario_id' => $r['usuario_id'] !== null ? (int) $r['usuario_id'] : null,
                'usuario_nome' => $r['usuario_nome'],
                'usuario_perfil' => $r['usuario_perfil'],
                'modulo' => $r['modulo'],
                'acao' => $r['acao'],
                'detalhes' => $det,
                'ip_origem' => $r['ip_origem'],
                'criado_em' => $r['criado_em'],
            ];
        }, $stmt->fetchAll());
    }
}
