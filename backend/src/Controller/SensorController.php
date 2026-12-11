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
        $this->validarPayloadSensor($body);

        if (trim((string) ($body['codigo'] ?? '')) === '') {
            $prefixos = [
                Sensor::TIPO_TURBIDEZ => 'HID',
                Sensor::TIPO_QUALIDADE_AR => 'AIR',
                Sensor::TIPO_RUIDO => 'NOI',
                Sensor::TIPO_FOCO_TERMICO => 'THM',
            ];
            $pref = $prefixos[$body['tipo_sensor']] ?? 'SNS';
            $body['codigo'] = sprintf('SNS-%s-%04d', $pref, random_int(100, 9999));
        }
        $body['status_operacional'] = 'Online';
        $body['bateria_pct'] = 100.0;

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
        $this->validarPayloadSensor($body);

        $sensor = $this->sensorRepo->buscarPorId($id);
        if ($sensor === null) {
            HttpResponse::error('Sensor não encontrado.', 404);
        }

        $body['status_operacional'] = $body['status_operacional'] ?? $sensor->getStatusOperacional();
        $body['bateria_pct'] = $body['bateria_pct'] ?? $sensor->getBateriaPct();

        $this->sensorRepo->atualizar($id, $body);
        $this->auditoriaRepo->registrar(
            (int) $admin['id'],
            (string) $admin['nome'],
            (string) $admin['perfil'],
            'IOT_SENSORES',
            'ATUALIZAR_SENSOR',
            ['sensor_id' => $id, 'status' => $body['status_operacional']],
            HttpResponse::clientIp()
        );

        HttpResponse::json(['mensagem' => 'Sensor virtual atualizado com sucesso.']);
    }

    public function listarManutencoes(int $id): never
    {
        $this->authService->exigirAutenticacao();
        if ($this->sensorRepo->buscarPorId($id) === null) {
            HttpResponse::error('Sensor não encontrado.', 404);
        }

        $logs = $this->auditoriaRepo->listar('IOT_SENSORES', null, 200);
        $timeline = array_values(array_filter(
            $logs,
            static fn (array $log): bool => (int) ($log['detalhes']['sensor_id'] ?? 0) === $id
                && in_array($log['acao'], ['MANUTENCAO_SENSOR', 'REATIVAR_SENSOR'], true)
        ));

        HttpResponse::json(['timeline' => $timeline]);
    }

    public function alterarStatus(int $id): never
    {
        $usuario = $this->authService->exigirAutenticacao();
        $sensor = $this->sensorRepo->buscarPorId($id);
        if ($sensor === null) {
            HttpResponse::error('Sensor não encontrado.', 404);
        }

        $body = HttpResponse::readJsonBody();
        $status = (string) ($body['status_operacional'] ?? '');
        $motivo = trim((string) ($body['motivo'] ?? ''));

        if (!in_array($status, [Sensor::STATUS_ONLINE, Sensor::STATUS_MANUTENCAO], true)) {
            throw new InvalidArgumentException('Status operacional inválido para alteração manual.');
        }
        if ($status === Sensor::STATUS_MANUTENCAO && $motivo === '') {
            throw new InvalidArgumentException('Informe o motivo para colocar o sensor em manutenção.');
        }

        $this->sensorRepo->atualizarStatus($id, $status);
        $this->auditoriaRepo->registrar(
            (int) $usuario['id'],
            (string) $usuario['nome'],
            (string) $usuario['perfil'],
            'IOT_SENSORES',
            $status === Sensor::STATUS_MANUTENCAO ? 'MANUTENCAO_SENSOR' : 'REATIVAR_SENSOR',
            [
                'sensor_id' => $id,
                'status' => $status,
                'motivo' => $motivo !== '' ? $motivo : 'Sensor reativado para operação normal.',
            ],
            HttpResponse::clientIp()
        );

        HttpResponse::json([
            'mensagem' => $status === Sensor::STATUS_MANUTENCAO
                ? 'Sensor colocado em manutenção.'
                : 'Sensor reativado para operação.',
        ]);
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

    private function validarPayloadSensor(array $body): void
    {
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
