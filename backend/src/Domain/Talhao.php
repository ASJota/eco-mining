<?php

declare(strict_types=1);

namespace EcoMining\Domain;

/**
 * Entidade de Dominio: Talhao de Reflorestamento com Especies Nativas.
 */
final class Talhao
{
    public function __construct(
        private ?int $id,
        private int $areaId,
        private string $nomeTalhao,
        private float $areaPlantadaHa,
        private string $especiesNativas,
        private int $qtdMudas,
        private float $taxaSobrevivenciaPct,
        private string $dataPlantio,
        private string $statusManejo = 'Em desenvolvimento',
        private ?array $geojson = null,
        private ?string $areaNome = null,
        private ?float $areaTotalHa = null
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
            areaId: (int) $row['area_id'],
            nomeTalhao: (string) $row['nome_talhao'],
            areaPlantadaHa: (float) $row['area_plantada_ha'],
            especiesNativas: (string) $row['especies_nativas'],
            qtdMudas: (int) ($row['qtd_mudas'] ?? 0),
            taxaSobrevivenciaPct: (float) ($row['taxa_sobrevivencia_pct'] ?? 92.0),
            dataPlantio: (string) $row['data_plantio'],
            statusManejo: (string) ($row['status_manejo'] ?? 'Em desenvolvimento'),
            geojson: is_array($geojson) ? $geojson : null,
            areaNome: isset($row['area_nome']) ? (string) $row['area_nome'] : null,
            areaTotalHa: isset($row['area_total_ha']) ? (float) $row['area_total_ha'] : null
        );
    }

    public function toArray(): array
    {
        return [
            'id' => $this->id,
            'area_id' => $this->areaId,
            'area_nome' => $this->areaNome,
            'area_total_ha' => $this->areaTotalHa,
            'nome_talhao' => $this->nomeTalhao,
            'area_plantada_ha' => round($this->areaPlantadaHa, 2),
            'especies_nativas' => $this->especiesNativas,
            'qtd_mudas' => $this->qtdMudas,
            'taxa_sobrevivencia_pct' => round($this->taxaSobrevivenciaPct, 2),
            'data_plantio' => $this->dataPlantio,
            'status_manejo' => $this->statusManejo,
            'geojson' => $this->geojson,
        ];
    }
}
