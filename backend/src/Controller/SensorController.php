<?php

declare(strict_types=1);

namespace EcoMining\Controller;

use EcoMining\Config\HttpResponse;
use EcoMining\Domain\Sensor;
use EcoMining\Domain\Usuario;
use EcoMining\Repository\AreaRepository;
use EcoMining\Repository\AuditoriaRepository;
use EcoMining\Repository\SensorRepository;
use EcoMining\Service\AuthService;
use EcoMining\Service\GeoCalculo;
use EcoMining\Service\TelemetriaIngestor;
use InvalidArgumentException;

final class SensorController
{
    public function __construct(
        private AuthService $authService,
        private SensorRepository $sensorRepo,
        private AreaRepository $areaRepo,
        private TelemetriaIngestor $ingestor,
        private GeoCalculo $geoCalculo,
        private AuditoriaRepository $auditoriaRepo
    ) {
    }

    public function listar(): never
    {
        $this->authService->exigirAutenticacao();

        $areaId = !empty($_GET['area_id']) ? (int) $_GET['area_id'] : null;
        $tipo = !empty($_GET['tipo_sensor']) ? (string) $_GET['tipo_sensor'] : null;
        $status = !empty($_GET['status']) ? (string) $_GET['status'] : null;

        $areas = $this->areaRepo->listar();
        $sensores = array_map(function (Sensor $s) use ($areas): array {
            $item = $s->toArray();
            $item['distancia_borda_urbana_m'] = $this->geoCalculo->menorDistanciaZonaSensivelMetros(
                $s->getLatitude(),
                $s->getLongitude(),
                $areas,
                'borda_urbana'
            );
            return $item;
        }, $this->sensorRepo->listar($areaId, $tipo, $status));

        HttpResponse::json(['sensores' => $sensores]);
    }

    public function executarWatchdog(): never
    {
        $this->authService->exigirAutenticacao();
        $eventos = $this->ingestor->executarWatchdog();

        HttpResponse::json([
            'mensagem' => count($eventos) > 0
                ? sprintf('Watchdog detectou %d sensor(es) offline e abriu tratativas.', count($eventos))
                : 'Watchdog concluído: todos os sensores monitorados estão dentro da janela de comunicação.',
            'eventos' => $eventos,
        ]);
    }

    public function criar(): never
    {
        $admin = $this->authService->exigirPerfis([Usuario::PERFIL_ADMIN]);
        $body = HttpResponse::readJsonBody();
        $this->validarPayloadSensor($body, true);

        $id = $this->sensorRepo->criar($body);
        $this->auditoriaRepo->registrar(
            (int) $admin['id'],
            (string) $admin['nome'],
            (string) $admin['perfil'],
            'IOT_SENSORES',
            'CRIAR_SENSOR',
            ['sensor_id' => $id, 'codigo' => strtoupper((string) $body['codigo'])],
            HttpResponse::clientIp()
        );

        HttpResponse::json(['mensagem' => 'Sensor virtual cadastrado com sucesso.', 'id' => $id], 201);
    }

    public function atualizar(int $id): never
    {
        $admin = $this->authService->exigirPerfis([Usuario::PERFIL_ADMIN]);
        $body = HttpResponse::readJsonBody();
        $this->validarPayloadSensor($body, false);

        if ($this->sensorRepo->buscarPorId($id) === null) {
            HttpResponse::error('Sensor não encontrado.', 404);
        }

        $this->sensorRepo->atualizar($id, $body);
        $this->auditoriaRepo->registrar(
            (int) $admin['id'],
            (string) $admin['nome'],
            (string) $admin['perfil'],
            'IOT_SENSORES',
            'ATUALIZAR_SENSOR',
            ['sensor_id' => $id, 'status' => $body['status_operacional'] ?? 'Online'],
            HttpResponse::clientIp()
        );

        HttpResponse::json(['mensagem' => 'Sensor virtual atualizado com sucesso.']);
    }

    public function remover(int $id): never
    {
        $admin = $this->authService->exigirPerfis([Usuario::PERFIL_ADMIN]);
        $sensor = $this->sensorRepo->buscarPorId($id);
        if ($sensor === null) {
            HttpResponse::error('Sensor não encontrado.', 404);
        }

        $this->sensorRepo->remover($id);
        $this->auditoriaRepo->registrar(
            (int) $admin['id'],
            (string) $admin['nome'],
            (string) $admin['perfil'],
            'IOT_SENSORES',
            'REMOVER_SENSOR',
            ['sensor_id' => $id, 'codigo' => $sensor->getCodigo()],
            HttpResponse::clientIp()
        );

        HttpResponse::json(['mensagem' => 'Sensor removido do parque IoT.']);
    }

    private function validarPayloadSensor(array $body, bool $exigirCodigo): void
    {
        if ($exigirCodigo && trim((string) ($body['codigo'] ?? '')) === '') {
            throw new InvalidArgumentException('O código identificador do sensor é obrigatório (ex: SNS-HID-105).');
        }
        if (trim((string) ($body['nome'] ?? '')) === '') {
            throw new InvalidArgumentException('O nome do sensor é obrigatório.');
        }
        if (empty($body['area_id']) || !is_numeric($body['area_id'])) {
            throw new InvalidArgumentException('Selecione uma área monitorada válida.');
        }
        if (!in_array($body['tipo_sensor'] ?? '', Sensor::TIPOS_VALIDOS, true)) {
            throw new InvalidArgumentException('Tipo de sensor inválido.');
        }
        if (!isset($body['latitude'], $body['longitude']) || !is_numeric($body['latitude']) || !is_numeric($body['longitude'])) {
            throw new InvalidArgumentException('Coordenadas geográficas (latitude e longitude) são obrigatórias.');
        }
        if (isset($body['status_operacional']) && !in_array($body['status_operacional'], Sensor::STATUS_VALIDOS, true)) {
            throw new InvalidArgumentException('Status operacional inválido.');
        }
    }
}
