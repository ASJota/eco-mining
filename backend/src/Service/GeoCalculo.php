<?php

declare(strict_types=1);

namespace EcoMining\Service;

use EcoMining\Domain\Area;

final class GeoCalculo
{
    private const RAIO_TERRA_METROS = 6371000.0;

    public function distanciaMetros(float $lat1, float $lon1, float $lat2, float $lon2): float
    {
        $dLat = deg2rad($lat2 - $lat1);
        $dLon = deg2rad($lon2 - $lon1);

        $a = sin($dLat / 2) ** 2
            + cos(deg2rad($lat1)) * cos(deg2rad($lat2)) * (sin($dLon / 2) ** 2);

        $c = 2 * atan2(sqrt($a), sqrt(max(0.0, 1.0 - $a)));

        return round(self::RAIO_TERRA_METROS * $c, 2);
    }

    public function pontoDentroPoligono(float $lat, float $lon, ?array $geojson): bool
    {
        $anel = $this->extrairAnelExterior($geojson);
        if (count($anel) < 3) {
            return false;
        }

        $dentro = false;
        $n = count($anel);
        for ($i = 0, $j = $n - 1; $i < $n; $j = $i++) {
            $xi = (float) $anel[$i][0];
            $yi = (float) $anel[$i][1];
            $xj = (float) $anel[$j][0];
            $yj = (float) $anel[$j][1];

            $intersecta = (($yi > $lat) !== ($yj > $lat))
                && ($lon < ($xj - $xi) * ($lat - $yi) / (($yj - $yi) ?: 1e-12) + $xi);

            if ($intersecta) {
                $dentro = !$dentro;
            }
        }

        return $dentro;
    }

    public function menorDistanciaZonaSensivelMetros(float $lat, float $lon, array $areas, string $tipoAlvo = 'borda_urbana'): ?float
    {
        $menor = null;

        foreach ($areas as $area) {
            if ($area->getTipo() !== $tipoAlvo) {
                continue;
            }

            if ($this->pontoDentroPoligono($lat, $lon, $area->getGeojson())) {
                return 0.0;
            }

            $distCentro = $this->distanciaMetros($lat, $lon, $area->getLatitude(), $area->getLongitude());
            $menor = $menor === null ? $distCentro : min($menor, $distCentro);

            $anel = $this->extrairAnelExterior($area->getGeojson());
            $qtd = count($anel);
            for ($i = 0; $i < $qtd; $i++) {
                $vLon = (float) $anel[$i][0];
                $vLat = (float) $anel[$i][1];
                $dVert = $this->distanciaMetros($lat, $lon, $vLat, $vLon);
                $menor = min($menor, $dVert);

                if ($i + 1 < $qtd) {
                    $mLon = ($vLon + (float) $anel[$i + 1][0]) / 2.0;
                    $mLat = ($vLat + (float) $anel[$i + 1][1]) / 2.0;
                    $dMeio = $this->distanciaMetros($lat, $lon, $mLat, $mLon);
                    $menor = min($menor, $dMeio);
                }
            }
        }

        return $menor !== null ? round($menor, 2) : null;
    }

    private function extrairAnelExterior(?array $geojson): array
    {
        if ($geojson === null) {
            return [];
        }

        if (($geojson['type'] ?? '') === 'Feature' && isset($geojson['geometry']) && is_array($geojson['geometry'])) {
            $geojson = $geojson['geometry'];
        }

        if (($geojson['type'] ?? '') === 'Polygon' && isset($geojson['coordinates'][0]) && is_array($geojson['coordinates'][0])) {
            return $geojson['coordinates'][0];
        }

        return [];
    }
}
