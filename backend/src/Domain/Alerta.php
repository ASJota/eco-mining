<?php

declare(strict_types=1);

namespace EcoMining\Domain;

/**
 * Entidade de Dominio: Alerta Ambiental ou de Watchdog IoT.
 */
final class Alerta
{
    public function __construct(
        private ?int $id,
        private ?int $leituraId,
        private ?int $sensorId,
        private int $areaId,
        private string $nivel,
        private string $titulo,
        private string $mensagem,
        private ?float $valorDetectado = null,
        private ?float $limiteReferencia = null,
        private ?string $unidade = null,
        private ?float $distanciaBordaM = null,
        private string $status = 'Ativo',
        private ?string $geradoEm = null,
        private ?string $resolvidoEm = null,
        private ?string $areaNome = null,
        private ?string $sensorCodigo = null
    ) {
    }

    public static function fromRow(array $row): self
    {
        return new self(
            id: isset($row['id']) ? (int) $row['id'] : null,
            leituraId: isset($row['leitura_id']) && $row['leitura_id'] !== null ? (int) $row['leitura_id'] : null,
            sensorId: isset($row['sensor_id']) && $row['sensor_id'] !== null ? (int) $row['sensor_id'] : null,
            areaId: (int) $row['area_id'],
            nivel: (string) $row['nivel'],
            titulo: (string) $row['titulo'],
            mensagem: (string) $row['mensagem'],
            valorDetectado: isset($row['valor_detectado']) && $row['valor_detectado'] !== null ? (float) $row['valor_detectado'] : null,
            limiteReferencia: isset($row['limite_referencia']) && $row['limite_referencia'] !== null ? (float) $row['limite_referencia'] : null,
            unidade: isset($row['unidade']) ? (string) $row['unidade'] : null,
            distanciaBordaM: isset($row['distancia_borda_m']) && $row['distancia_borda_m'] !== null ? (float) $row['distancia_borda_m'] : null,
            status: (string) ($row['status'] ?? 'Ativo'),
            geradoEm: isset($row['gerado_em']) ? (string) $row['gerado_em'] : null,
            resolvidoEm: isset($row['resolvido_em']) ? (string) $row['resolvido_em'] : null,
            areaNome: isset($row['area_nome']) ? (string) $row['area_nome'] : null,
            sensorCodigo: isset($row['sensor_codigo']) ? (string) $row['sensor_codigo'] : null
        );
    }

    public function getId(): ?int
    {
        return $this->id;
    }

    public function toArray(): array
    {
        return [
            'id' => $this->id,
            'leitura_id' => $this->leituraId,
            'sensor_id' => $this->sensorId,
            'sensor_codigo' => $this->sensorCodigo,
            'area_id' => $this->areaId,
            'area_nome' => $this->areaNome,
            'nivel' => $this->nivel,
            'titulo' => $this->titulo,
            'mensagem' => $this->mensagem,
            'valor_detectado' => $this->valorDetectado !== null ? round($this->valorDetectado, 2) : null,
            'limite_referencia' => $this->limiteReferencia !== null ? round($this->limiteReferencia, 2) : null,
            'unidade' => $this->unidade,
            'distancia_borda_m' => $this->distanciaBordaM !== null ? round($this->distanciaBordaM, 2) : null,
            'status' => $this->status,
            'gerado_em' => $this->geradoEm,
            'resolvido_em' => $this->resolvidoEm,
        ];
    }
}
