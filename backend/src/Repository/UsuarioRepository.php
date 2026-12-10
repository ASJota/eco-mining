<?php

declare(strict_types=1);

namespace EcoMining\Repository;

use EcoMining\Domain\Usuario;
use PDO;

final class UsuarioRepository
{
    public function __construct(private PDO $pdo)
    {
    }

    public function buscarPorEmail(string $email): ?Usuario
    {
        $stmt = $this->pdo->prepare(
            'SELECT id, nome, email, senha_hash, perfil, ativo, ultimo_login, criado_em
             FROM usuarios
             WHERE LOWER(email) = LOWER(:email)
             LIMIT 1'
        );
        $stmt->execute([':email' => trim($email)]);
        $row = $stmt->fetch();

        return $row ? Usuario::fromRow($row) : null;
    }

    public function buscarPorId(int $id): ?Usuario
    {
        $stmt = $this->pdo->prepare(
            'SELECT id, nome, email, senha_hash, perfil, ativo, ultimo_login, criado_em
             FROM usuarios
             WHERE id = :id
             LIMIT 1'
        );
        $stmt->execute([':id' => $id]);
        $row = $stmt->fetch();

        return $row ? Usuario::fromRow($row) : null;
    }

    /**
     * @return array<int, array<string, mixed>>
     */
    public function listarTodos(bool $apenasAtivos = false): array
    {
        $sql = 'SELECT id, nome, email, senha_hash, perfil, ativo, ultimo_login, criado_em
                FROM usuarios';
        if ($apenasAtivos) {
            $sql .= ' WHERE ativo = TRUE';
        }
        $sql .= ' ORDER BY id ASC';

        $rows = $this->pdo->query($sql)->fetchAll();
        return array_map(static fn (array $r): array => Usuario::fromRow($r)->toPublicArray(), $rows);
    }

    public function buscarResponsavelPadrao(): array
    {
        $stmt = $this->pdo->query(
            "SELECT id, nome
             FROM usuarios
             WHERE ativo = TRUE AND perfil IN ('tecnico', 'gestor')
             ORDER BY CASE WHEN perfil = 'tecnico' THEN 0 ELSE 1 END, id ASC
             LIMIT 1"
        );
        $row = $stmt->fetch();
        return $row ? ['id' => (int) $row['id'], 'nome' => (string) $row['nome']] : ['id' => null, 'nome' => 'Equipe Técnica de Plantão'];
    }

    public function registrarUltimoLogin(int $id): void
    {
        $stmt = $this->pdo->prepare('UPDATE usuarios SET ultimo_login = NOW() WHERE id = :id');
        $stmt->execute([':id' => $id]);
    }

    public function criar(string $nome, string $email, string $senhaHash, string $perfil, bool $ativo = true): int
    {
        $stmt = $this->pdo->prepare(
            'INSERT INTO usuarios (nome, email, senha_hash, perfil, ativo)
             VALUES (:nome, :email, :senha_hash, :perfil, :ativo)
             RETURNING id'
        );
        $stmt->bindValue(':nome', $nome);
        $stmt->bindValue(':email', strtolower(trim($email)));
        $stmt->bindValue(':senha_hash', $senhaHash);
        $stmt->bindValue(':perfil', $perfil);
        $stmt->bindValue(':ativo', $ativo, PDO::PARAM_BOOL);
        $stmt->execute();

        return (int) $stmt->fetchColumn();
    }

    public function atualizar(int $id, string $nome, string $email, string $perfil, bool $ativo, ?string $novaSenhaHash = null): bool
    {
        if ($novaSenhaHash !== null && $novaSenhaHash !== '') {
            $stmt = $this->pdo->prepare(
                'UPDATE usuarios
                 SET nome = :nome, email = :email, perfil = :perfil, ativo = :ativo, senha_hash = :senha_hash
                 WHERE id = :id'
            );
            $stmt->bindValue(':senha_hash', $novaSenhaHash);
        } else {
            $stmt = $this->pdo->prepare(
                'UPDATE usuarios
                 SET nome = :nome, email = :email, perfil = :perfil, ativo = :ativo
                 WHERE id = :id'
            );
        }

        $stmt->bindValue(':nome', $nome);
        $stmt->bindValue(':email', strtolower(trim($email)));
        $stmt->bindValue(':perfil', $perfil);
        $stmt->bindValue(':ativo', $ativo, PDO::PARAM_BOOL);
        $stmt->bindValue(':id', $id, PDO::PARAM_INT);
        $stmt->execute();

        return $stmt->rowCount() > 0;
    }

    public function remover(int $id): bool
    {
        $stmt = $this->pdo->prepare('DELETE FROM usuarios WHERE id = :id');
        $stmt->execute([':id' => $id]);
        return $stmt->rowCount() > 0;
    }
}
