<?php

declare(strict_types=1);

namespace EcoMining\Controller;

use EcoMining\Config\HttpResponse;
use EcoMining\Domain\Area;
use EcoMining\Domain\Usuario;
use EcoMining\Repository\AcaoCorretivaRepository;
use EcoMining\Repository\AreaRepository;
use EcoMining\Repository\AuditoriaRepository;
use EcoMining\Repository\LeituraRepository;
use EcoMining\Repository\NotificacaoRepository;
use EcoMining\Service\AuthService;

final class RelatorioAuditoriaController
{
    public function __construct(
        private AuthService $authService,
        private LeituraRepository $leituraRepo,
        private AcaoCorretivaRepository $acaoRepo,
        private AreaRepository $areaRepo,
        private AuditoriaRepository $auditoriaRepo,
        private ?NotificacaoRepository $notificacaoRepo = null
    ) {
    }

    public function dadosRelatorio(): never
    {
        $this->authService->exigirPerfis([Usuario::PERFIL_GESTOR, Usuario::PERFIL_ADMIN]);

        $filtros = [
            'area_id' => $_GET['area_id'] ?? null,
            'tipo_sensor' => $_GET['tipo_sensor'] ?? null,
            'classificacao' => $_GET['classificacao'] ?? null,
            'data_inicio' => $_GET['data_inicio'] ?? null,
            'data_fim' => $_GET['data_fim'] ?? null,
        ];

        $leituras = $this->leituraRepo->listarFiltrado($filtros, 300);
        $acoes = $this->acaoRepo->listar(
            !empty($_GET['status_acao']) ? (string) $_GET['status_acao'] : null,
            !empty($_GET['area_id']) ? (int) $_GET['area_id'] : null
        );
        $areas = array_map(static fn (Area $a): array => $a->toArray(), $this->areaRepo->listar());
        $auditoria = $this->auditoriaRepo->listar(
            !empty($_GET['modulo']) ? (string) $_GET['modulo'] : null,
            !empty($_GET['perfil']) ? (string) $_GET['perfil'] : null,
            150
        );

        HttpResponse::json([
            'leituras' => $leituras,
            'acoes' => $acoes,
            'areas' => $areas,
            'auditoria' => $auditoria,
            'disparos_externos' => $this->notificacaoRepo
                ? $this->notificacaoRepo->listarDisparosExternos(null, 80)
                : [],
            'gerado_em' => date('c'),
        ]);
    }

    public function listarAuditoria(): never
    {
        $this->authService->exigirPerfis([Usuario::PERFIL_GESTOR, Usuario::PERFIL_ADMIN]);

        $modulo = !empty($_GET['modulo']) ? (string) $_GET['modulo'] : null;
        $perfil = !empty($_GET['perfil']) ? (string) $_GET['perfil'] : null;

        HttpResponse::json([
            'logs' => $this->auditoriaRepo->listar($modulo, $perfil, 200),
        ]);
    }

    public function exportarCsv(): never
    {
        $gestor = $this->authService->exigirPerfis([Usuario::PERFIL_GESTOR, Usuario::PERFIL_ADMIN]);

        $filtros = [
            'area_id' => $_GET['area_id'] ?? null,
            'tipo_sensor' => $_GET['tipo_sensor'] ?? null,
            'classificacao' => $_GET['classificacao'] ?? null,
            'data_inicio' => $_GET['data_inicio'] ?? null,
            'data_fim' => $_GET['data_fim'] ?? null,
        ];

        $leituras = $this->leituraRepo->listarFiltrado($filtros, 1500);

        $this->auditoriaRepo->registrar(
            (int) $gestor['id'],
            (string) $gestor['nome'],
            (string) $gestor['perfil'],
            'RELATORIOS',
            'EXPORTAR_CSV',
            ['registros' => count($leituras), 'filtros' => array_filter($filtros)],
            HttpResponse::clientIp()
        );

        $filename = 'ecomining_telemetria_auditoria_' . date('Ymd_His') . '.csv';
        header('Content-Type: text/csv; charset=utf-8');
        header('Content-Disposition: attachment; filename="' . $filename . '"');
        header('Cache-Control: no-store, no-cache');

        $out = fopen('php://output', 'wb');
        fwrite($out, "\xEF\xBB\xBF");
        fputcsv($out, [
            'ID',
            'Data_Hora',
            'Sensor_Codigo',
            'Sensor_Nome',
            'Area_Monitorada',
            'Tipo_Sensor',
            'Valor',
            'Unidade',
            'Classificacao',
            'Bateria_Pct',
            'Distancia_Borda_Urbana_m',
            'Latitude',
            'Longitude',
            'Origem',
        ], ';');

        foreach ($leituras as $row) {
            fputcsv($out, [
                $row['id'],
                $row['lido_em'],
                $row['sensor_codigo'],
                $row['sensor_nome'],
                $row['area_nome'],
                $row['tipo_sensor'],
                $row['valor'],
                $row['unidade'],
                $row['classificacao'],
                $row['bateria_pct'],
                $row['distancia_borda_m'] ?? '',
                $row['latitude'],
                $row['longitude'],
                $row['origem'],
            ], ';');
        }

        fclose($out);
        exit;
    }
}
