<?php

declare(strict_types=1);

namespace EcoMining\Controller;

use EcoMining\Config\HttpResponse;
use EcoMining\Domain\Area;
use EcoMining\Domain\Sensor;
use EcoMining\Domain\Usuario;
use EcoMining\Repository\AcaoCorretivaRepository;
use EcoMining\Repository\AlertaRepository;
use EcoMining\Repository\AreaRepository;
use EcoMining\Repository\LeituraRepository;
use EcoMining\Repository\LimiteRepository;
use EcoMining\Repository\SensorRepository;
use EcoMining\Repository\TalhaoRepository;
use EcoMining\Service\AuthService;
use EcoMining\Service\ClassificadorRisco;
use EcoMining\Service\GeoCalculo;
use PDO;

final class DashboardController
{
    public function __construct(
        private AuthService $authService,
        private AreaRepository $areaRepo,
        private SensorRepository $sensorRepo,
        private LeituraRepository $leituraRepo,
        private AlertaRepository $alertaRepo,
        private AcaoCorretivaRepository $acaoRepo,
        private LimiteRepository $limiteRepo,
        private TalhaoRepository $talhaoRepo,
        private GeoCalculo $geoCalculo,
        private ?PDO $pdo = null
    ) {
    }

    public function index(): never
    {
        $this->authService->exigirAutenticacao();

        $areasObj = $this->areaRepo->listar();
        $areas = array_map(static fn (Area $a): array => $a->toArray(), $areasObj);

        $somaIqa = 0.0;
        $totalDesativadaHa = 0.0;
        $totalPlantadaDesativadaHa = 0.0;

        foreach ($areas as $a) {
            $somaIqa += (float) $a['iqa_atual'];
            if ($a['tipo'] === 'desativada' || (float) $a['area_plantada_ha'] > 0) {
                $totalDesativadaHa += (float) $a['area_total_ha'];
                $totalPlantadaDesativadaHa += (float) $a['area_plantada_ha'];
            }
        }

        $iqaMedio = count($areas) > 0 ? round($somaIqa / count($areas), 2) : 100.0;
        $reflorestamentoPct = $totalDesativadaHa > 0
            ? round(min(100.0, ($totalPlantadaDesativadaHa / $totalDesativadaHa) * 100.0), 2)
            : 0.0;

        $sensoresObj = $this->sensorRepo->listar();
        $areasById = [];
        foreach ($areasObj as $ao) {
            $areasById[(int) $ao->getId()] = $ao;
        }

        $online = 0;
        $offline = 0;
        $sensores = [];
        foreach ($sensoresObj as $s) {
            $arr = $s->toArray();
            if ($s->getStatusOperacional() === 'Online') {
                $online++;
            } else {
                $offline++;
            }

            $arr['distancia_borda_urbana_m'] = $this->geoCalculo->menorDistanciaZonaSensivelMetros(
                $s->getLatitude(),
                $s->getLongitude(),
                $areasObj,
                'borda_urbana'
            );
            $arr['distancia_reserva_m'] = $this->geoCalculo->menorDistanciaZonaSensivelMetros(
                $s->getLatitude(),
                $s->getLongitude(),
                $areasObj,
                'reserva'
            );

            $areaVinculada = $areasById[$s->getAreaId()] ?? null;
            $arr['dentro_geofence'] = $areaVinculada !== null && $areaVinculada->getGeojson() !== null
                ? $this->geoCalculo->pontoDentroPoligono($s->getLatitude(), $s->getLongitude(), $areaVinculada->getGeojson())
                : true;

            $sensores[] = $arr;
        }

        $alertasAtivos = array_values(array_filter(
            $this->alertaRepo->listar(null, null, 60),
            static fn (array $al): bool => in_array($al['status'], ['Ativo', 'Em tratativa'], true)
        ));

        $acoes = $this->acaoRepo->listar();
        $acoesAbertas = 0;
        $acoesConcluidas = 0;
        $acoesPendentes = 0;
        $acoesEmCurso = 0;
        $acoesSlaVencido = 0;
        $somaMttrHoras = 0.0;
        $qtdMttr = 0;

        foreach ($acoes as $ac) {
            if ($ac['status'] === 'Concluida') {
                $acoesConcluidas++;
                if (!empty($ac['criado_em']) && !empty($ac['concluido_em'])) {
                    $iniTs = strtotime((string) $ac['criado_em']);
                    $fimTs = strtotime((string) $ac['concluido_em']);
                    if ($iniTs && $fimTs && $fimTs >= $iniTs) {
                        $somaMttrHoras += ($fimTs - $iniTs) / 3600.0;
                        $qtdMttr++;
                    }
                }
            } else {
                $acoesAbertas++;
                if ($ac['status'] === 'Pendente') {
                    $acoesPendentes++;
                } elseif ($ac['status'] === 'Em curso') {
                    $acoesEmCurso++;
                }
                if (!empty($ac['sla_vencido'])) {
                    $acoesSlaVencido++;
                }
            }
        }

        $totalAcoes = count($acoes);
        $slaCumpridoPct = $totalAcoes > 0
            ? round((($totalAcoes - $acoesSlaVencido) / $totalAcoes) * 100.0, 1)
            : 100.0;
        $mttrHoras = $qtdMttr > 0 ? round($somaMttrHoras / $qtdMttr, 1) : null;

        $limites = $this->limiteRepo->listarTodos();
        $series = [];
        foreach (Sensor::TIPOS_VALIDOS as $tipo) {
            $series[$tipo] = $this->leituraRepo->serieTemporalPorTipo($tipo, 24);
        }

        HttpResponse::json([
            'kpis' => [
                'iqa_medio_global' => $iqaMedio,
                'iqa_categoria_global' => ClassificadorRisco::categorizarIqa($iqaMedio),
                'areas_monitoradas' => count($areas),
                'sensores_total' => count($sensores),
                'sensores_online' => $online,
                'sensores_offline' => $offline,
                'alertas_ativos' => count($alertasAtivos),
                'acoes_abertas' => $acoesAbertas,
                'acoes_concluidas' => $acoesConcluidas,
                'acoes_pendentes' => $acoesPendentes,
                'acoes_em_curso' => $acoesEmCurso,
                'acoes_sla_vencido' => $acoesSlaVencido,
                'sla_cumprido_pct' => $slaCumpridoPct,
                'mttr_horas' => $mttrHoras,
                'area_reflorestada_pct' => $reflorestamentoPct,
                'total_plantado_ha' => round($totalPlantadaDesativadaHa, 2),
                'total_desativada_ha' => round($totalDesativadaHa, 2),
            ],
            'areas' => $areas,
            'talhoes' => $this->talhaoRepo->listar(),
            'sensores' => $sensores,
            'limites' => $limites,
            'series_temporais' => $series,
            'alertas_ativos' => array_slice($alertasAtivos, 0, 12),
            'acoes_recentes' => array_slice($acoes, 0, 8),
            'vistorias_recentes' => $this->talhaoRepo->listarVistorias(null, 8),
            'ultimas_leituras' => $this->leituraRepo->listarFiltrado([], 15),
            'servidor_hora' => date('c'),
        ]);
    }

    public function comparativoAreas(): never
    {
        $user = $this->authService->exigirAutenticacao();
        $isGestorOuAdmin = in_array($user['perfil'], [Usuario::PERFIL_GESTOR, Usuario::PERFIL_ADMIN], true);

        $todasAreas = array_map(static fn (Area $a): array => $a->toArray(), $this->areaRepo->listar());
        if ($todasAreas === []) {
            HttpResponse::json(['modo_multiplo_permitido' => $isGestorOuAdmin, 'comparativo' => []]);
        }

        $rawIds = trim((string) ($_GET['areas'] ?? ''));
        $idsSolicitados = [];
        if ($rawIds !== '') {
            foreach (explode(',', $rawIds) as $part) {
                if (is_numeric(trim($part)) && (int) trim($part) > 0) {
                    $idsSolicitados[] = (int) trim($part);
                }
            }
            $idsSolicitados = array_values(array_unique($idsSolicitados));
        }

        if ($idsSolicitados === []) {
            $idsSolicitados = $isGestorOuAdmin
                ? array_slice(array_map(static fn (array $a): int => (int) $a['id'], $todasAreas), 0, 3)
                : [(int) $todasAreas[0]['id']];
        }

        if (!$isGestorOuAdmin && count($idsSolicitados) > 1) {
            HttpResponse::error(
                'Permissão restrita: apenas perfis Gestor e Admin podem comparar múltiplas áreas e consultar MTTR.',
                403
            );
        }

        $areasMap = [];
        foreach ($todasAreas as $a) {
            $areasMap[(int) $a['id']] = $a;
        }

        $rotulosEvolucao = ['-20h', '-16h', '-12h', '-8h', '-4h', 'Atual'];
        $comparativo = [];

        foreach ($idsSolicitados as $aid) {
            if (!isset($areasMap[$aid])) {
                continue;
            }
            $area = $areasMap[$aid];

            $sev = ['Atencao' => 0, 'Alerta' => 0, 'Watchdog' => 0];
            $mttrHoras = null;
            $acoesConcluidas = 0;
            $acoesTotais = 0;
            $evolucaoIqa = array_fill(0, 6, round((float) $area['iqa_atual'], 2));

            if ($this->pdo !== null) {
                $stmtAl = $this->pdo->prepare(
                    'SELECT nivel, COUNT(*) AS qtd FROM alertas WHERE area_id = :aid GROUP BY nivel'
                );
                $stmtAl->execute([':aid' => $aid]);
                foreach ($stmtAl->fetchAll() as $r) {
                    $nv = (string) $r['nivel'];
                    if (isset($sev[$nv])) {
                        $sev[$nv] = (int) $r['qtd'];
                    }
                }

                if ($isGestorOuAdmin) {
                    $stmtMttr = $this->pdo->prepare(
                        "SELECT
                            COUNT(*) AS total_acoes,
                            SUM(CASE WHEN status = 'Concluida' THEN 1 ELSE 0 END) AS concluidas,
                            AVG(
                                CASE
                                    WHEN status = 'Concluida' AND concluido_em IS NOT NULL
                                        THEN EXTRACT(EPOCH FROM (concluido_em - criado_em)) / 3600.0
                                    ELSE EXTRACT(EPOCH FROM (NOW() - criado_em)) / 3600.0
                                END
                            ) AS mttr_h
                         FROM acoes_corretivas
                         WHERE area_id = :aid"
                    );
                    $stmtMttr->execute([':aid' => $aid]);
                    $mRow = $stmtMttr->fetch();
                    $acoesTotais = (int) ($mRow['total_acoes'] ?? 0);
                    $acoesConcluidas = (int) ($mRow['concluidas'] ?? 0);
                    $mttrHoras = $mRow && $mRow['mttr_h'] !== null ? round((float) $mRow['mttr_h'], 2) : 0.0;
                }

                $stmtHist = $this->pdo->prepare(
                    "SELECT
                        WIDTH_BUCKET(EXTRACT(EPOCH FROM (NOW() - lido_em)), 0, 86400, 5) AS faixa,
                        SUM(CASE WHEN classificacao = 'Alerta' THEN 14 WHEN classificacao = 'Atencao' THEN 6 ELSE 0 END) AS penalidade
                     FROM leituras_telemetria
                     WHERE area_id = :aid AND lido_em >= NOW() - INTERVAL '24 hours'
                     GROUP BY faixa"
                );
                $stmtHist->execute([':aid' => $aid]);
                $penalidades = [];
                foreach ($stmtHist->fetchAll() as $hr) {
                    $penalidades[(int) $hr['faixa']] = (float) $hr['penalidade'];
                }

                $iqaBase = min(98.0, max(55.0, (float) $area['iqa_atual'] + 8.0));
                $evolucaoIqa = [];
                for ($step = 5; $step >= 1; $step--) {
                    $pen = $penalidades[$step] ?? 0.0;
                    $evolucaoIqa[] = round(max(15.0, min(100.0, $iqaBase - $pen)), 2);
                }
                $evolucaoIqa[] = round((float) $area['iqa_atual'], 2);
            }

            $item = [
                'area_id' => $aid,
                'nome' => $area['nome'],
                'tipo' => $area['tipo'],
                'iqa_atual' => (float) $area['iqa_atual'],
                'iqa_categoria' => $area['iqa_categoria'],
                'percentual_reflorestado' => (float) $area['percentual_reflorestado'],
                'area_plantada_ha' => (float) $area['area_plantada_ha'],
                'area_total_ha' => (float) $area['area_total_ha'],
                'alertas_severidade' => $sev,
                'alertas_total' => array_sum($sev),
                'evolucao_iqa' => $evolucaoIqa,
            ];

            if ($isGestorOuAdmin) {
                $item['mttr_horas'] = $mttrHoras;
                $item['acoes_concluidas'] = $acoesConcluidas;
                $item['acoes_totais'] = $acoesTotais;
            }

            $comparativo[] = $item;
        }

        HttpResponse::json([
            'modo_multiplo_permitido' => $isGestorOuAdmin,
            'perfil_atual' => $user['perfil'],
            'rotulos_evolucao' => $rotulosEvolucao,
            'areas_disponiveis' => array_map(static fn (array $a): array => [
                'id' => $a['id'],
                'nome' => $a['nome'],
                'tipo' => $a['tipo'],
            ], $todasAreas),
            'comparativo' => $comparativo,
        ]);
    }
}
