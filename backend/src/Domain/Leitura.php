<?php

declare(strict_types=1);

namespace EcoMining\Domain;

/**
 * Entidade de Dominio: Leitura de Telemetria IoT.
 */
final class Leitura
{
    public function __construct(
        private ?int $id,
        private int $sensorId,
        private int $areaId,
        private string $tipoSensor,
        private float $valor,
        private string $unidade,
        private float $bateriaPct,
        private float $latitude,
        private float $longitude,
        private string $classificacao,
        private ?float $distanciaBordaM = null,
        private string $origem = 'telemetria_auto',
        private ?array $metadados = null,
        private ?string $lidoEm = null,
        private ?string $sensorCodigo = null,
        private ?string $sensorNome = null,
        private ?string $areaNome = null
    ) {
    }

    public static function fromRow(array $row): self
    {
        $meta = null;
        if (!empty($row['metadados'])) {
            $meta = is_array($row['metadados'])
                ? $row['metadados']
                : json_decode((string) $row['metadados'], true);
        }

        return new self(
            id: isset($row['id']) ? (int) $row['id'] : null,
            sensorId: (int) $row['sensor_id'],
            areaId: (int) $row['area_id'],
            tipoSensor: (string) $row['tipo_sensor'],
            valor: (float) $row['valor'],
            unidade: (string) $row['unidade'],
            bateriaPct: (float) ($row['bateria_pct'] ?? 100.0),
            latitude: (float) $row['latitude'],
            longitude: (float) $row['longitude'],
            classificacao: (string) $row['classificacao'],
            distanciaBordaM: isset($row['distancia_borda_m']) && $row['distancia_borda_m'] !== null
                ? (float) $row['distancia_borda_m']
                : null,
            origem: (string) ($row['origem'] ?? 'telemetria_auto'),
            metadados: is_array($meta) ? $meta : null,
            lidoEm: isset($row['lido_em']) ? (string) $row['lido_em'] : null,
            sensorCodigo: isset($row['sensor_codigo']) ? (string) $row['sensor_codigo'] : null,
            sensorNome: isset($row['sensor_nome']) ? (string) $row['sensor_nome'] : null,
            areaNome: isset($row['area_nome']) ? (string) $row['area_nome'] : null
        );
    }

    public function getId(): ?int
    {
        return $this->id;
    }

    public function getSensorId(): int
    {
        return $this->sensorId;
    }

    public function getAreaId(): int
    {
        return $this->areaId;
    }

    public function getTipoSensor(): string
    {
        return $this->tipoSensor;
    }

    public function getValor(): float
    {
        return $this->valor;
    }

    public function getUnidade(): string
    {
        return $this->unidade;
    }

    public function getBateriaPct(): float
    {
        return $this->bateriaPct;
    }

    public function getLatitude(): float
    {
        return $this->latitude;
    }

    public function getLongitude(): float
    {
        return $this->longitude;
    }

    public function getClassificacao(): string
    {
        return $this->classificacao;
    }

    public function getDistanciaBordaM(): ?float
    {
        return $this->distanciaBordaM;
    }

    public function getOrigem(): string
    {
        return $this->origem;
    }

    public function getMetadados(): ?array
    {
        return $this->metadados;
    }

    public function toArray(): array
    {
        return [
            'id' => $this->id,
            'sensor_id' => $this->sensorId,
            'sensor_codigo' => $this->sensorCodigo,
            'sensor_nome' => $this->sensorNome,
            'area_id' => $this->areaId,
            'area_nome' => $this->areaNome,
            'tipo_sensor' => $this->tipoSensor,
            'valor' => round($this->valor, 2),
            'unidade' => $this->unidade,
            'bateria_pct' => round($this->bateriaPct, 2),
            'latitude' => $this->latitude,
            'longitude' => $this->longitude,
            'classificacao' => $this->classificacao,
            'distancia_borda_m' => $this->distanciaBordaM !== null ? round($this->distanciaBordaM, 2) : null,
            'origem' => $this->origem,
            'metadados' => $this->metadados,
            'lido_em' => $this->lidoEm,
        ];
    }
}
