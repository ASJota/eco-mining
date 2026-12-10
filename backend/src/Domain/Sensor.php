<?php

declare(strict_types=1);

namespace EcoMining\Domain;

use DateTimeImmutable;

/**
 * Entidade de Dominio: Sensor Virtual IoT em Campo.
 */
final class Sensor
{
    public const TIPOS_VALIDOS = ['turbidez', 'qualidade_ar', 'ruido', 'temperatura_foco'];
    public const STATUS_VALIDOS = ['Online', 'Offline', 'Manutencao'];

    public function __construct(
        private ?int $id,
        private string $codigo,
        private string $nome,
        private int $areaId,
        private string $tipoSensor,
        private float $latitude,
        private float $longitude,
        private float $bateriaPct = 100.0,
        private string $statusOperacional = 'Online',
        private int $intervaloSegundos = 30,
        private ?string $ultimaLeituraEm = null,
        private ?float $ultimoValor = null,
        private string $ultimaClassificacao = 'Normal',
        private string $firmware = 'v2.4.1-carajas',
        private bool $ativo = true,
        private ?string $areaNome = null,
        private ?string $indicador = null,
        private ?string $unidade = null
    ) {
    }

    public static function fromRow(array $row): self
    {
        return new self(
            id: isset($row['id']) ? (int) $row['id'] : null,
            codigo: (string) $row['codigo'],
            nome: (string) $row['nome'],
            areaId: (int) $row['area_id'],
            tipoSensor: (string) $row['tipo_sensor'],
            latitude: (float) $row['latitude'],
            longitude: (float) $row['longitude'],
            bateriaPct: (float) ($row['bateria_pct'] ?? 100.0),
            statusOperacional: (string) ($row['status_operacional'] ?? 'Online'),
            intervaloSegundos: (int) ($row['intervalo_segundos'] ?? 30),
            ultimaLeituraEm: isset($row['ultima_leitura_em']) ? (string) $row['ultima_leitura_em'] : null,
            ultimoValor: isset($row['ultimo_valor']) && $row['ultimo_valor'] !== null ? (float) $row['ultimo_valor'] : null,
            ultimaClassificacao: (string) ($row['ultima_classificacao'] ?? 'Normal'),
            firmware: (string) ($row['firmware'] ?? 'v2.4.1-carajas'),
            ativo: (bool) ($row['ativo'] ?? true),
            areaNome: isset($row['area_nome']) ? (string) $row['area_nome'] : null,
            indicador: isset($row['indicador']) ? (string) $row['indicador'] : null,
            unidade: isset($row['unidade']) ? (string) $row['unidade'] : null
        );
    }

    public function getId(): ?int
    {
        return $this->id;
    }

    public function getCodigo(): string
    {
        return $this->codigo;
    }

    public function getNome(): string
    {
        return $this->nome;
    }

    public function getAreaId(): int
    {
        return $this->areaId;
    }

    public function getTipoSensor(): string
    {
        return $this->tipoSensor;
    }

    public function getLatitude(): float
    {
        return $this->latitude;
    }

    public function getLongitude(): float
    {
        return $this->longitude;
    }

    public function getBateriaPct(): float
    {
        return $this->bateriaPct;
    }

    public function getStatusOperacional(): string
    {
        return $this->statusOperacional;
    }

    public function getUltimoValor(): ?float
    {
        return $this->ultimoValor;
    }

    public function isAtivo(): bool
    {
        return $this->ativo;
    }

    public function segundosSemComunicacao(): ?int
    {
        if ($this->ultimaLeituraEm === null) {
            return null;
        }
        try {
            $dt = new DateTimeImmutable($this->ultimaLeituraEm);
            $agora = new DateTimeImmutable('now');
            return max(0, $agora->getTimestamp() - $dt->getTimestamp());
        } catch (\Throwable) {
            return null;
        }
    }

    public function toArray(): array
    {
        return [
            'id' => $this->id,
            'codigo' => $this->codigo,
            'nome' => $this->nome,
            'area_id' => $this->areaId,
            'area_nome' => $this->areaNome,
            'tipo_sensor' => $this->tipoSensor,
            'indicador' => $this->indicador,
            'unidade' => $this->unidade,
            'latitude' => $this->latitude,
            'longitude' => $this->longitude,
            'bateria_pct' => round($this->bateriaPct, 2),
            'status_operacional' => $this->statusOperacional,
            'intervalo_segundos' => $this->intervaloSegundos,
            'ultima_leitura_em' => $this->ultimaLeituraEm,
            'segundos_sem_comunicacao' => $this->segundosSemComunicacao(),
            'ultimo_valor' => $this->ultimoValor !== null ? round($this->ultimoValor, 2) : null,
            'ultima_classificacao' => $this->ultimaClassificacao,
            'firmware' => $this->firmware,
            'ativo' => $this->ativo,
        ];
    }
}
