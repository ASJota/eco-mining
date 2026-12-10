<?php

declare(strict_types=1);

namespace EcoMining\Domain;

use DateTimeImmutable;

/**
 * Entidade de Dominio: Acao Corretiva com SLA e Validacao Gerencial.
 */
final class AcaoCorretiva
{
    public const STATUS_VALIDOS = ['Pendente', 'Em curso', 'Concluida'];
    public const PRIORIDADES_VALIDAS = ['Baixa', 'Media', 'Alta', 'Critica'];

    public function __construct(
        private ?int $id,
        private int $alertaId,
        private int $areaId,
        private ?int $responsavelId,
        private string $responsavelNome,
        private string $titulo,
        private string $descricao,
        private string $prioridade,
        private string $status,
        private string $prazoSla,
        private bool $validadoGestor = false,
        private ?string $validadoPor = null,
        private ?string $criadoEm = null,
        private ?string $atualizadoEm = null,
        private ?string $concluidoEm = null,
        private ?string $areaNome = null,
        private ?string $alertaNivel = null,
        private ?string $sensorCodigo = null,
        private ?float $valorDetectado = null,
        private ?string $unidade = null
    ) {
    }

    public static function fromRow(array $row): self
    {
        return new self(
            id: isset($row['id']) ? (int) $row['id'] : null,
            alertaId: (int) $row['alerta_id'],
            areaId: (int) $row['area_id'],
            responsavelId: isset($row['responsavel_id']) && $row['responsavel_id'] !== null ? (int) $row['responsavel_id'] : null,
            responsavelNome: (string) $row['responsavel_nome'],
            titulo: (string) $row['titulo'],
            descricao: (string) $row['descricao'],
            prioridade: (string) ($row['prioridade'] ?? 'Alta'),
            status: (string) ($row['status'] ?? 'Pendente'),
            prazoSla: (string) $row['prazo_sla'],
            validadoGestor: (bool) ($row['validado_gestor'] ?? false),
            validadoPor: isset($row['validado_por']) ? (string) $row['validado_por'] : null,
            criadoEm: isset($row['criado_em']) ? (string) $row['criado_em'] : null,
            atualizadoEm: isset($row['atualizado_em']) ? (string) $row['atualizado_em'] : null,
            concluidoEm: isset($row['concluido_em']) ? (string) $row['concluido_em'] : null,
            areaNome: isset($row['area_nome']) ? (string) $row['area_nome'] : null,
            alertaNivel: isset($row['alerta_nivel']) ? (string) $row['alerta_nivel'] : null,
            sensorCodigo: isset($row['sensor_codigo']) ? (string) $row['sensor_codigo'] : null,
            valorDetectado: isset($row['valor_detectado']) && $row['valor_detectado'] !== null ? (float) $row['valor_detectado'] : null,
            unidade: isset($row['unidade']) ? (string) $row['unidade'] : null
        );
    }

    public function slaVencido(): bool
    {
        if ($this->status === 'Concluida') {
            return false;
        }
        try {
            $prazo = new DateTimeImmutable($this->prazoSla);
            return $prazo < new DateTimeImmutable('now');
        } catch (\Throwable) {
            return false;
        }
    }

    public function minutosRestantesSla(): ?int
    {
        try {
            $prazo = new DateTimeImmutable($this->prazoSla);
            $ref = $this->concluidoEm !== null
                ? new DateTimeImmutable($this->concluidoEm)
                : new DateTimeImmutable('now');
            return (int) round(($prazo->getTimestamp() - $ref->getTimestamp()) / 60);
        } catch (\Throwable) {
            return null;
        }
    }

    public function toArray(): array
    {
        return [
            'id' => $this->id,
            'alerta_id' => $this->alertaId,
            'alerta_nivel' => $this->alertaNivel,
            'sensor_codigo' => $this->sensorCodigo,
            'valor_detectado' => $this->valorDetectado,
            'unidade' => $this->unidade,
            'area_id' => $this->areaId,
            'area_nome' => $this->areaNome,
            'responsavel_id' => $this->responsavelId,
            'responsavel_nome' => $this->responsavelNome,
            'titulo' => $this->titulo,
            'descricao' => $this->descricao,
            'prioridade' => $this->prioridade,
            'status' => $this->status,
            'prazo_sla' => $this->prazoSla,
            'sla_vencido' => $this->slaVencido(),
            'minutos_restantes_sla' => $this->minutosRestantesSla(),
            'validado_gestor' => $this->validadoGestor,
            'validado_por' => $this->validadoPor,
            'criado_em' => $this->criadoEm,
            'atualizado_em' => $this->atualizadoEm,
            'concluido_em' => $this->concluidoEm,
        ];
    }
}
