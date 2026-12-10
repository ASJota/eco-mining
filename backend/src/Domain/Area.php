<?php

declare(strict_types=1);

namespace EcoMining\Domain;

/**
 * Entidade de Dominio: Area Monitorada (Lavra, Desativada, Reserva, Ponto de Coleta, Borda Urbana).
 */
final class Area
{
    public const TIPOS_VALIDOS = ['operacional', 'desativada', 'reserva', 'ponto_coleta', 'borda_urbana'];

    public function __construct(
        private ?int $id,
        private string $nome,
        private string $tipo,
        private float $areaTotalHa,
        private float $latitude,
        private float $longitude,
        private ?array $geojson = null,
        private string $status = 'Ativa',
        private float $iqaAtual = 100.0,
        private string $iqaCategoria = 'Ótimo',
        private float $areaPlantadaHa = 0.0,
        private int $qtdTalhoes = 0,
        private int $totalMudas = 0,
        private int $qtdSensores = 0
    ) {
    }

    public static function fromRow(array $row): self
    {
        $geojson = null;
        if (!empty($row['geojson'])) {
            $geojson = is_array($row['geojson'])
                ? $row['geojson']
                : json_decode((string) $row['geojson'], true);
        }

        return new self(
            id: isset($row['id']) ? (int) $row['id'] : null,
            nome: (string) $row['nome'],
            tipo: (string) $row['tipo'],
            areaTotalHa: (float) ($row['area_total_ha'] ?? 0),
            latitude: (float) $row['latitude'],
            longitude: (float) $row['longitude'],
            geojson: is_array($geojson) ? $geojson : null,
            status: (string) ($row['status'] ?? 'Ativa'),
            iqaAtual: (float) ($row['iqa_atual'] ?? 100.0),
            iqaCategoria: (string) ($row['iqa_categoria'] ?? 'Ótimo'),
            areaPlantadaHa: (float) ($row['area_plantada_ha'] ?? 0),
            qtdTalhoes: (int) ($row['qtd_talhoes'] ?? 0),
            totalMudas: (int) ($row['total_mudas'] ?? 0),
            qtdSensores: (int) ($row['qtd_sensores'] ?? 0)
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

    public function getTipo(): string
    {
        return $this->tipo;
    }

    public function getAreaTotalHa(): float
    {
        return $this->areaTotalHa;
    }

    public function getLatitude(): float
    {
        return $this->latitude;
    }

    public function getLongitude(): float
    {
        return $this->longitude;
    }

    public function getGeojson(): ?array
    {
        return $this->geojson;
    }

    public function calcularPercentualReflorestado(): float
    {
        if ($this->areaTotalHa <= 0.0) {
            return 0.0;
        }
        return round(min(100.0, ($this->areaPlantadaHa / $this->areaTotalHa) * 100.0), 2);
    }

    public function toArray(): array
    {
        return [
            'id' => $this->id,
            'nome' => $this->nome,
            'tipo' => $this->tipo,
            'area_total_ha' => round($this->areaTotalHa, 2),
            'area_plantada_ha' => round($this->areaPlantadaHa, 2),
            'percentual_reflorestado' => $this->calcularPercentualReflorestado(),
            'qtd_talhoes' => $this->qtdTalhoes,
            'total_mudas' => $this->totalMudas,
            'qtd_sensores' => $this->qtdSensores,
            'latitude' => $this->latitude,
            'longitude' => $this->longitude,
            'geojson' => $this->geojson,
            'status' => $this->status,
            'iqa_atual' => round($this->iqaAtual, 2),
            'iqa_categoria' => $this->iqaCategoria,
        ];
    }
}
