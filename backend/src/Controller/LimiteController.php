<?php

declare(strict_types=1);

namespace EcoMining\Controller;

use EcoMining\Config\HttpResponse;
use EcoMining\Domain\Usuario;
use EcoMining\Repository\AreaRepository;
use EcoMining\Repository\AuditoriaRepository;
use EcoMining\Repository\LeituraRepository;
use EcoMining\Repository\LimiteRepository;
use EcoMining\Service\AuthService;
use EcoMining\Service\ClassificadorRisco;
use InvalidArgumentException;

final class LimiteController
{
    public function __construct(
        private AuthService $authService,
        private LimiteRepository $limiteRepo,
        private LeituraRepository $leituraRepo,
        private AreaRepository $areaRepo,
        private ClassificadorRisco $classificador,
        private AuditoriaRepository $auditoriaRepo
    ) {
    }

    public function listar(): never
    {
        $this->authService->exigirAutenticacao();
        $limites = $this->limiteRepo->listarTodos();
        $series = [];
        foreach ($limites as $l) {
            $tipo = (string) $l['tipo_sensor'];
            $series[$tipo] = $this->leituraRepo->serieTemporalPorTipo($tipo, 35);
        }

        HttpResponse::json([
            'limites' => $limites,
            'series' => $series,
        ]);
    }

    public function simular(): never
    {
        $this->authService->exigirAutenticacao();
        $body = HttpResponse::readJsonBody();

        $tipoSensor = trim((string) ($body['tipo_sensor'] ?? ''));
        $novoAtencao = $body['limite_atencao'] ?? null;
        $novoAlerta = $body['limite_alerta'] ?? null;

        if ($tipoSensor === '' || !is_numeric($novoAtencao) || !is_numeric($novoAlerta)) {
            throw new InvalidArgumentException('Informe tipo_sensor, limite_atencao e limite_alerta para simular.');
        }

        if ((float) $novoAlerta <= (float) $novoAtencao || (float) $novoAtencao <= 0) {
            throw new InvalidArgumentException('O limite de alerta deve ser estritamente superior ao limite de atenção.');
        }

        $resultado = $this->classificador->simularImpactoHistorico(
            $tipoSensor,
            (float) $novoAtencao,
            (float) $novoAlerta
        );

        HttpResponse::json($resultado);
    }

    public function atualizar(int $id): never
    {
        $gestor = $this->authService->exigirPerfis([Usuario::PERFIL_GESTOR, Usuario::PERFIL_ADMIN]);
        $atual = $this->limiteRepo->buscarPorId($id);
        if ($atual === null) {
            HttpResponse::error('Configuração de limite não encontrada.', 404);
        }

        $body = HttpResponse::readJsonBody();
        $ideal = isset($body['valor_ideal']) && is_numeric($body['valor_ideal'])
            ? (float) $body['valor_ideal']
            : (float) $atual['valor_ideal'];
        $atencao = $body['limite_atencao'] ?? null;
        $alerta = $body['limite_alerta'] ?? null;
        $slaAtencao = (int) ($body['sla_atencao_horas'] ?? $atual['sla_atencao_horas']);
        $slaAlerta = (int) ($body['sla_alerta_horas'] ?? $atual['sla_alerta_horas']);

        if (!is_numeric($atencao) || !is_numeric($alerta)) {
            throw new InvalidArgumentException('Limites de atenção e alerta devem ser numéricos.');
        }
        if ((float) $atencao <= 0 || (float) $alerta <= (float) $atencao) {
            throw new InvalidArgumentException('O gatilho de Alerta deve ser maior que o gatilho de Atenção.');
        }
        if ($slaAtencao <= 0 || $slaAlerta <= 0) {
            throw new InvalidArgumentException('Os prazos de SLA em horas devem ser maiores que zero.');
        }

        $this->limiteRepo->atualizar($id, $ideal, (float) $atencao, (float) $alerta, $slaAtencao, $slaAlerta);

        // Recalcula o IQA de todas as areas com base nos novos parametros
        foreach ($this->areaRepo->listar() as $area) {
            if ($area->getId() !== null) {
                $this->classificador->recalcularIqaArea($area->getId());
            }
        }

        $this->auditoriaRepo->registrar(
            (int) $gestor['id'],
            (string) $gestor['nome'],
            (string) $gestor['perfil'],
            'LIMITES',
            'ATUALIZAR_LIMITE_SLA',
            [
                'tipo_sensor' => $atual['tipo_sensor'],
                'limite_atencao' => (float) $atencao,
                'limite_alerta' => (float) $alerta,
                'sla_alerta_horas' => $slaAlerta,
            ],
            HttpResponse::clientIp()
        );

        HttpResponse::json([
            'mensagem' => sprintf('Parâmetros de "%s" atualizados e IQAs recalculados.', $atual['indicador']),
            'limite' => $this->limiteRepo->buscarPorId($id),
        ]);
    }
}
