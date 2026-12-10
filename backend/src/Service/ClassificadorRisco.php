<?php

declare(strict_types=1);

namespace EcoMining\Service;

use EcoMining\Repository\AreaRepository;
use EcoMining\Repository\LeituraRepository;
use EcoMining\Repository\LimiteRepository;

/**
 * Servico de Classificacao Automatica de Risco Ambiental, Calculo de IQA (0..100)
 * e Simulacao Historica de Limites.
 */
final class ClassificadorRisco
{
    public function __construct(
        private LimiteRepository $limiteRepo,
        private LeituraRepository $leituraRepo,
        private AreaRepository $areaRepo
    ) {
    }

    public function classificarValor(float $valor, float $limiteAtencao, float $limiteAlerta): string
    {
        if ($valor >= $limiteAlerta) {
            return 'Alerta';
        }
        if ($valor >= $limiteAtencao) {
            return 'Atencao';
        }
        return 'Normal';
    }

    public function classificarPorTipo(string $tipoSensor, float $valor): array
    {
        $cfg = $this->limiteRepo->buscarPorTipoSensor($tipoSensor);
        if ($cfg === null) {
            return [
                'classificacao' => 'Normal',
                'unidade' => '',
                'indicador' => $tipoSensor,
                'limite_atencao' => 0.0,
                'limite_alerta' => 0.0,
                'sla_horas' => 24,
            ];
        }

        $classificacao = $this->classificarValor(
            $valor,
            (float) $cfg['limite_atencao'],
            (float) $cfg['limite_alerta']
        );

        $slaHoras = $classificacao === 'Alerta'
            ? (int) $cfg['sla_alerta_horas']
            : (int) $cfg['sla_atencao_horas'];

        return [
            'classificacao' => $classificacao,
            'unidade' => (string) $cfg['unidade'],
            'indicador' => (string) $cfg['indicador'],
            'limite_atencao' => (float) $cfg['limite_atencao'],
            'limite_alerta' => (float) $cfg['limite_alerta'],
            'sla_horas' => $slaHoras,
        ];
    }

    /**
     * Recalcula e persiste o Indice de Qualidade Ambiental (IQA: 0 a 100) de uma area
     * ponderando os ultimos sinais de telemetria dos sensores instalados nela.
     */
    public function recalcularIqaArea(int $areaId): array
    {
        $leituras = $this->leituraRepo->ultimasLeiturasDaAreaPorTipo($areaId);
        if ($leituras === []) {
            $this->areaRepo->atualizarIqa($areaId, 95.0, 'Ótimo');
            return ['iqa' => 95.0, 'categoria' => 'Ótimo'];
        }

        $limitesMap = $this->limiteRepo->mapaPorTipoSensor();
        $pesos = [
            'turbidez' => 1.35,
            'qualidade_ar' => 1.25,
            'temperatura_foco' => 1.40,
            'ruido' => 1.00,
        ];

        $somaPonderada = 0.0;
        $somaPesos = 0.0;

        foreach ($leituras as $l) {
            $tipo = (string) $l['tipo_sensor'];
            $valor = (float) $l['valor'];
            $cfg = $limitesMap[$tipo] ?? null;
            if ($cfg === null) {
                continue;
            }

            $ideal = (float) $cfg['valor_ideal'];
            $atencao = (float) $cfg['limite_atencao'];
            $alerta = (float) $cfg['limite_alerta'];

            $subScore = $this->calcularSubIndiceIqa($valor, $ideal, $atencao, $alerta);
            $peso = $pesos[$tipo] ?? 1.0;

            $somaPonderada += $subScore * $peso;
            $somaPesos += $peso;
        }

        $iqa = $somaPesos > 0 ? round($somaPonderada / $somaPesos, 2) : 92.0;
        $categoria = self::categorizarIqa($iqa);

        $this->areaRepo->atualizarIqa($areaId, $iqa, $categoria);

        return [
            'iqa' => $iqa,
            'categoria' => $categoria,
        ];
    }

    /**
     * Curva continua de qualidade ambiental por indicador:
     * - Valor <= Ideal -> 100 pts
     * - Ideal .. Limite Atencao -> 100 ate 72 pts
     * - Limite Atencao .. Limite Alerta -> 72 ate 42 pts
     * - Acima de Limite Alerta -> decai de 42 ate 10 pts
     */
    private function calcularSubIndiceIqa(float $valor, float $ideal, float $atencao, float $alerta): float
    {
        if ($valor <= $ideal) {
            return 100.0;
        }

        if ($valor < $atencao) {
            $faixa = max(0.01, $atencao - $ideal);
            $progresso = ($valor - $ideal) / $faixa;
            return round(100.0 - ($progresso * 28.0), 2);
        }

        if ($valor < $alerta) {
            $faixa = max(0.01, $alerta - $atencao);
            $progresso = ($valor - $atencao) / $faixa;
            return round(72.0 - ($progresso * 30.0), 2);
        }

        $excesso = ($valor - $alerta) / max(1.0, $alerta * 0.6);
        return round(max(10.0, 42.0 - ($excesso * 32.0)), 2);
    }

    public static function categorizarIqa(float $iqa): string
    {
        if ($iqa >= 85.0) {
            return 'Ótimo';
        }
        if ($iqa >= 70.0) {
            return 'Bom';
        }
        if ($iqa >= 50.0) {
            return 'Regular';
        }
        if ($iqa >= 30.0) {
            return 'Ruim';
        }
        return 'Crítico';
    }

    /**
     * Simula o impacto de novos limites (atencao e alerta) sobre o historico recente sem alterar dados gravados.
     */
    public function simularImpactoHistorico(string $tipoSensor, float $novoAtencao, float $novoAlerta): array
    {
        $cfg = $this->limiteRepo->buscarPorTipoSensor($tipoSensor);
        if ($cfg === null) {
            throw new \InvalidArgumentException('Tipo de sensor não encontrado para simulação.');
        }

        $leituras = $this->leituraRepo->serieTemporalPorTipo($tipoSensor, 80);
        $alertasAtuais = 0;
        $alertasSimulados = 0;
        $atencaoSimulados = 0;
        $novosAlertas = 0;

        foreach ($leituras as $l) {
            $val = (float) $l['valor'];
            $eraAlerta = $l['classificacao'] === 'Alerta';
            $novaClass = $this->classificarValor($val, $novoAtencao, $novoAlerta);

            if ($eraAlerta) {
                $alertasAtuais++;
            }
            if ($novaClass === 'Alerta') {
                $alertasSimulados++;
                if (!$eraAlerta) {
                    $novosAlertas++;
                }
            } elseif ($novaClass === 'Atencao') {
                $atencaoSimulados++;
            }
        }

        return [
            'tipo_sensor' => $cfg['tipo_sensor'],
            'indicador' => $cfg['indicador'],
            'unidade' => $cfg['unidade'],
            'limite_atencao_atual' => $cfg['limite_atencao'],
            'limite_alerta_atual' => $cfg['limite_alerta'],
            'novo_limite_atencao' => round($novoAtencao, 2),
            'novo_limite_alerta' => round($novoAlerta, 2),
            'amostras_avaliadas' => count($leituras),
            'alertas_atuais' => $alertasAtuais,
            'alertas_simulados' => $alertasSimulados,
            'atencao_simulados' => $atencaoSimulados,
            'novos_alertas_gerados' => $novosAlertas,
        ];
    }
}
