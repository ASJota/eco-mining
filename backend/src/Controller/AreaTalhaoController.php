<?php

declare(strict_types=1);

namespace EcoMining\Controller;

use EcoMining\Config\HttpResponse;
use EcoMining\Domain\Area;
use EcoMining\Domain\Usuario;
use EcoMining\Repository\AreaRepository;
use EcoMining\Repository\AuditoriaRepository;
use EcoMining\Repository\TalhaoRepository;
use EcoMining\Service\AuthService;
use InvalidArgumentException;

final class AreaTalhaoController
{
    public function __construct(
        private AuthService $authService,
        private AreaRepository $areaRepo,
        private TalhaoRepository $talhaoRepo,
        private AuditoriaRepository $auditoriaRepo
    ) {
    }

    public function listarAreas(): never
    {
        $this->authService->exigirAutenticacao();
        $tipo = !empty($_GET['tipo']) ? (string) $_GET['tipo'] : null;
        $busca = !empty($_GET['busca']) ? (string) $_GET['busca'] : null;

        $areas = array_map(static fn (Area $a): array => $a->toArray(), $this->areaRepo->listar($tipo, $busca));
        HttpResponse::json(['areas' => $areas]);
    }

    public function criarArea(): never
    {
        $gestor = $this->authService->exigirPerfis([Usuario::PERFIL_GESTOR, Usuario::PERFIL_ADMIN]);
        $body = HttpResponse::readJsonBody();
        $dados = $this->normalizarPayloadArea($body);

        $id = $this->areaRepo->criar($dados);
        $this->auditoriaRepo->registrar(
            (int) $gestor['id'],
            (string) $gestor['nome'],
            (string) $gestor['perfil'],
            'AREAS',
            'CRIAR_AREA',
            ['area_id' => $id, 'nome' => $dados['nome'], 'tipo' => $dados['tipo']],
            HttpResponse::clientIp()
        );

        HttpResponse::json(['mensagem' => 'Área monitorada cadastrada com sucesso.', 'id' => $id], 201);
    }

    public function atualizarArea(int $id): never
    {
        $gestor = $this->authService->exigirPerfis([Usuario::PERFIL_GESTOR, Usuario::PERFIL_ADMIN]);
        if ($this->areaRepo->buscarPorId($id) === null) {
            HttpResponse::error('Área monitorada não encontrada.', 404);
        }

        $body = HttpResponse::readJsonBody();
        $dados = $this->normalizarPayloadArea($body);
        $this->areaRepo->atualizar($id, $dados);

        $this->auditoriaRepo->registrar(
            (int) $gestor['id'],
            (string) $gestor['nome'],
            (string) $gestor['perfil'],
            'AREAS',
            'ATUALIZAR_AREA',
            ['area_id' => $id, 'nome' => $dados['nome']],
            HttpResponse::clientIp()
        );

        HttpResponse::json(['mensagem' => 'Área monitorada atualizada com sucesso.']);
    }

    public function removerArea(int $id): never
    {
        $gestor = $this->authService->exigirPerfis([Usuario::PERFIL_GESTOR, Usuario::PERFIL_ADMIN]);
        $area = $this->areaRepo->buscarPorId($id);
        if ($area === null) {
            HttpResponse::error('Área monitorada não encontrada.', 404);
        }

        $this->areaRepo->remover($id);
        $this->auditoriaRepo->registrar(
            (int) $gestor['id'],
            (string) $gestor['nome'],
            (string) $gestor['perfil'],
            'AREAS',
            'REMOVER_AREA',
            ['area_id' => $id, 'nome' => $area->getNome()],
            HttpResponse::clientIp()
        );

        HttpResponse::json(['mensagem' => 'Área monitorada removida com sucesso.']);
    }

    public function painelReflorestamento(): never
    {
        $this->authService->exigirAutenticacao();
        $areaId = !empty($_GET['area_id']) ? (int) $_GET['area_id'] : null;

        $todasAreas = array_map(static fn (Area $a): array => $a->toArray(), $this->areaRepo->listar());
        $areasRecuperacao = array_values(array_filter(
            $todasAreas,
            static fn (array $a): bool => in_array($a['tipo'], ['desativada', 'reserva'], true)
        ));

        HttpResponse::json([
            'areas_todas' => $todasAreas,
            'areas_recuperacao' => $areasRecuperacao,
            'talhoes' => $this->talhaoRepo->listar($areaId),
            'vistorias' => $this->talhaoRepo->listarVistorias(null, 40),
        ]);
    }

    public function criarTalhao(): never
    {
        $user = $this->authService->exigirAutenticacao();
        $body = HttpResponse::readJsonBody();

        $areaId = (int) ($body['area_id'] ?? 0);
        $nome = trim((string) ($body['nome_talhao'] ?? ''));
        $plantadaHa = $body['area_plantada_ha'] ?? null;
        $especies = trim((string) ($body['especies_nativas'] ?? ''));
        $qtdMudas = (int) ($body['qtd_mudas'] ?? 0);
        $dataPlantio = trim((string) ($body['data_plantio'] ?? date('Y-m-d')));

        if ($areaId <= 0 || $nome === '' || !is_numeric($plantadaHa) || (float) $plantadaHa <= 0 || $especies === '') {
            throw new InvalidArgumentException('Preencha área, nome do talhão, área plantada (ha) e espécies nativas.');
        }

        $area = $this->areaRepo->buscarPorId($areaId);
        if ($area === null) {
            HttpResponse::error('Área monitorada não encontrada.', 404);
        }

        $id = $this->talhaoRepo->criar([
            'area_id' => $areaId,
            'nome_talhao' => $nome,
            'area_plantada_ha' => (float) $plantadaHa,
            'especies_nativas' => $especies,
            'qtd_mudas' => max(0, $qtdMudas),
            'taxa_sobrevivencia_pct' => isset($body['taxa_sobrevivencia_pct']) ? (float) $body['taxa_sobrevivencia_pct'] : 93.0,
            'data_plantio' => $dataPlantio,
            'status_manejo' => trim((string) ($body['status_manejo'] ?? 'Em desenvolvimento')),
            'geojson' => $this->serializarGeojson($body['geojson'] ?? null),
        ]);

        $areaAtualizada = $this->areaRepo->buscarPorId($areaId);
        $pct = $areaAtualizada ? $areaAtualizada->calcularPercentualReflorestado() : 0.0;

        $this->auditoriaRepo->registrar(
            (int) $user['id'],
            (string) $user['nome'],
            (string) $user['perfil'],
            'REFLORESTAMENTO',
            'CRIAR_TALHAO',
            ['talhao_id' => $id, 'area' => $area->getNome(), 'percentual_area' => $pct],
            HttpResponse::clientIp()
        );

        HttpResponse::json([
            'mensagem' => sprintf('Talhão cadastrado! A área "%s" atingiu %.2f%% de cobertura reflorestada.', $area->getNome(), $pct),
            'id' => $id,
            'area' => $areaAtualizada?->toArray(),
        ], 201);
    }

    public function removerTalhao(int $id): never
    {
        $gestor = $this->authService->exigirPerfis([Usuario::PERFIL_GESTOR, Usuario::PERFIL_ADMIN]);
        if (!$this->talhaoRepo->remover($id)) {
            HttpResponse::error('Talhão não encontrado.', 404);
        }

        $this->auditoriaRepo->registrar(
            (int) $gestor['id'],
            (string) $gestor['nome'],
            (string) $gestor['perfil'],
            'REFLORESTAMENTO',
            'REMOVER_TALHAO',
            ['talhao_id' => $id],
            HttpResponse::clientIp()
        );

        HttpResponse::json(['mensagem' => 'Talhão removido com sucesso.']);
    }

    public function registrarVistoria(): never
    {
        $user = $this->authService->exigirAutenticacao();
        $body = HttpResponse::readJsonBody();

        $talhaoId = (int) ($body['talhao_id'] ?? 0);
        $areaId = (int) ($body['area_id'] ?? 0);
        $taxa = $body['taxa_sobrevivencia_pct'] ?? null;
        $altura = $body['altura_media_cm'] ?? 0;
        $areaPlantadaHa = isset($body['area_plantada_ha']) && is_numeric($body['area_plantada_ha'])
            ? max(0.0, (float) $body['area_plantada_ha'])
            : null;
        $obs = trim((string) ($body['observacoes'] ?? ''));

        if ($talhaoId <= 0 && $areaId > 0) {
            $area = $this->areaRepo->buscarPorId($areaId);
            if ($area === null) {
                HttpResponse::error('Área monitorada não encontrada.', 404);
            }
            $talhaoId = $this->talhaoRepo->buscarOuCriarPadraoPorArea($areaId, $area->getNome(), $areaPlantadaHa ?? 1.0);
        }

        if ($talhaoId <= 0 || !is_numeric($taxa) || (float) $taxa < 0 || (float) $taxa > 100 || $obs === '') {
            throw new InvalidArgumentException('Informe a área, a taxa de sobrevivência (0-100%) e as observações técnicas da vistoria.');
        }

        $id = $this->talhaoRepo->registrarVistoria(
            $talhaoId,
            (int) $user['id'],
            (string) $user['nome'],
            (float) $taxa,
            is_numeric($altura) ? max(0.0, (float) $altura) : 0.0,
            $obs,
            $areaPlantadaHa
        );

        $this->auditoriaRepo->registrar(
            (int) $user['id'],
            (string) $user['nome'],
            (string) $user['perfil'],
            'REFLORESTAMENTO',
            'REGISTRAR_VISTORIA',
            ['vistoria_id' => $id, 'talhao_id' => $talhaoId, 'sobrevivencia_pct' => (float) $taxa],
            HttpResponse::clientIp()
        );

        HttpResponse::json([
            'mensagem' => 'Vistoria técnica de reflorestamento registrada com sucesso.',
            'id' => $id,
        ], 201);
    }

    private function normalizarPayloadArea(array $body): array
    {
        $nome = trim((string) ($body['nome'] ?? ''));
        $tipo = trim((string) ($body['tipo'] ?? ''));
        $areaHa = $body['area_total_ha'] ?? 0;
        $lat = $body['latitude'] ?? null;
        $lon = $body['longitude'] ?? null;

        if ($nome === '' || !in_array($tipo, Area::TIPOS_VALIDOS, true)) {
            throw new InvalidArgumentException('Informe nome válido e tipo da área monitorada.');
        }
        if (!is_numeric($areaHa) || (float) $areaHa < 0) {
            throw new InvalidArgumentException('Área total (ha) deve ser um número não negativo.');
        }
        if (!is_numeric($lat) || !is_numeric($lon)) {
            throw new InvalidArgumentException('Latitude e longitude são obrigatórias.');
        }

        return [
            'nome' => $nome,
            'tipo' => $tipo,
            'area_total_ha' => (float) $areaHa,
            'latitude' => (float) $lat,
            'longitude' => (float) $lon,
            'status' => trim((string) ($body['status'] ?? 'Ativa')) ?: 'Ativa',
            'geojson' => $this->serializarGeojson($body['geojson'] ?? null),
        ];
    }

    private function serializarGeojson(mixed $geojson): ?string
    {
        if ($geojson === null || $geojson === '') {
            return null;
        }
        if (is_array($geojson)) {
            $geom = (($geojson['type'] ?? '') === 'Feature' && isset($geojson['geometry']))
                ? $geojson['geometry']
                : $geojson;
            return json_encode($geom, JSON_UNESCAPED_SLASHES);
        }
        if (is_string($geojson)) {
            $decoded = json_decode($geojson, true);
            if (!is_array($decoded)) {
                throw new InvalidArgumentException('Polígono GeoJSON inválido.');
            }
            $geom = (($decoded['type'] ?? '') === 'Feature' && isset($decoded['geometry']))
                ? $decoded['geometry']
                : $decoded;
            return json_encode($geom, JSON_UNESCAPED_SLASHES);
        }
        return null;
    }
}
