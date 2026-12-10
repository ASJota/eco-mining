<?php

declare(strict_types=1);

namespace EcoMining\Domain;

/**
 * Entidade de Dominio: Usuario do Sistema com RBAC (tecnico, gestor, admin).
 */
final class Usuario
{
    public const PERFIL_TECNICO = 'tecnico';
    public const PERFIL_GESTOR = 'gestor';
    public const PERFIL_ADMIN = 'admin';

    public function __construct(
        private ?int $id,
        private string $nome,
        private string $email,
        private string $senhaHash,
        private string $perfil = self::PERFIL_TECNICO,
        private bool $ativo = true,
        private ?string $ultimoLogin = null,
        private ?string $criadoEm = null
    ) {
    }

    public static function fromRow(array $row): self
    {
        return new self(
            id: isset($row['id']) ? (int) $row['id'] : null,
            nome: (string) $row['nome'],
            email: (string) $row['email'],
            senhaHash: (string) ($row['senha_hash'] ?? ''),
            perfil: (string) ($row['perfil'] ?? self::PERFIL_TECNICO),
            ativo: (bool) ($row['ativo'] ?? true),
            ultimoLogin: isset($row['ultimo_login']) ? (string) $row['ultimo_login'] : null,
            criadoEm: isset($row['criado_em']) ? (string) $row['criado_em'] : null
        );
    }

    public function getId(): ?int
    {
        return $this->id;
    }

    public function getNome(): string
    {
        return $this->nome;
    }

    public function getEmail(): string
    {
        return $this->email;
    }

    public function getSenhaHash(): string
    {
        return $this->senhaHash;
    }

    public function getPerfil(): string
    {
        return $this->perfil;
    }

    public function isAtivo(): bool
    {
        return $this->ativo;
    }

    public function verificarSenha(string $senhaPura): bool
    {
        return password_verify($senhaPura, $this->senhaHash);
    }

    public function isAdmin(): bool
    {
        return $this->perfil === self::PERFIL_ADMIN;
    }

    public function isGestorOuSuperior(): bool
    {
        return in_array($this->perfil, [self::PERFIL_GESTOR, self::PERFIL_ADMIN], true);
    }

    public function toPublicArray(): array
    {
        return [
            'id' => $this->id,
            'nome' => $this->nome,
            'email' => $this->email,
            'perfil' => $this->perfil,
            'ativo' => $this->ativo,
            'ultimo_login' => $this->ultimoLogin,
            'criado_em' => $this->criadoEm,
        ];
    }
}
