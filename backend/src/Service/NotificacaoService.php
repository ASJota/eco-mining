<?php

declare(strict_types=1);

namespace EcoMining\Service;

use EcoMining\Domain\Sensor;
use EcoMining\Repository\NotificacaoRepository;

/**
 * Servico Central de Notificacoes Internas (Sino Web) e Simulacao de Disparo Externo
 * (E-mail, WhatsApp e Webhook) para Alertas Criticos e Delegacoes de SLA.
 */
final class NotificacaoService
{
    public function __construct(private NotificacaoRepository $notificacaoRepo)
    {
    }

    /**
     * Registra notificacao interna no sino e, caso seja nivel 'Alerta' (critico),
     * simula o disparo externo multicanal (E-mail, WhatsApp e Webhook).
     */
    public function processarDisparoIncidente(
        int $alertaId,
        int $acaoId,
        string $nivel,
        Sensor $sensor,
        float $valor,
        string $unidade,
        ?int $responsavelId,
        string $responsavelNome,
        int $slaHoras,
        ?float $distanciaBordaM = null
    ): void {
        // 1. Notificacao interna para o sino global (tecnico designado + gestao)
        $this->notificacaoRepo->registrar([
            'alerta_id' => $alertaId,
            'acao_id' => $acaoId,
            'usuario_destino_id' => $responsavelId,
            'perfil_destino' => 'tecnico',
            'tipo_registro' => 'interna',
            'canal' => 'SINO_WEB',
            'destinatario' => $responsavelNome,
            'titulo' => sprintf('%s: %s (%.2f %s)', $nivel, $sensor->getCodigo(), $valor, $unidade),
            'payload_resumo' => sprintf(
                'Ação Corretiva #%d aberta automaticamente para %s (SLA: %dh).',
                $acaoId,
                $responsavelNome,
                $slaHoras
            ),
            'status_envio' => 'Entregue',
            'lida' => false,
        ]);

        // 2. Simulacao de Disparo Externo obrigatoria para nivel 'Alerta' (critico)
        if ($nivel !== 'Alerta') {
            return;
        }

        $payloadEstruturado = json_encode([
            'evento' => 'ECO_ALERTA_CRITICO',
            'alerta_id' => $alertaId,
            'acao_id' => $acaoId,
            'sensor' => $sensor->getCodigo(),
            'tipo' => $sensor->getTipoSensor(),
            'valor' => round($valor, 2),
            'unidade' => $unidade,
            'distancia_borda_urbana_m' => $distanciaBordaM,
            'sla_horas' => $slaHoras,
            'timestamp' => date('c'),
        ], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES) ?: '{}';

        // Canal 1: E-mail Gerencial
        $this->notificacaoRepo->registrar([
            'alerta_id' => $alertaId,
            'acao_id' => $acaoId,
            'perfil_destino' => 'gestor',
            'tipo_registro' => 'externa',
            'canal' => 'EMAIL',
            'destinatario' => 'gestor@ecomining.com.br',
            'titulo' => sprintf('[EcoMining Crítico] %s atingiu %.2f %s', $sensor->getCodigo(), $valor, $unidade),
            'payload_resumo' => $payloadEstruturado,
            'status_envio' => 'Simulado/Enviado',
            'lida' => true,
        ]);

        // Canal 2: WhatsApp Brigada / Plantao de Campo
        $destinoWhats = $sensor->getTipoSensor() === 'temperatura_foco'
            ? '+55-94-99199-0193 (Brigada Florestal Carajás)'
            : '+55-94-99100-2040 (Plantão Ambiental Campo)';

        $msgWhats = sprintf(
            'ALERTA CRÍTICO #%d: Sensor %s (%s) mediu %.2f %s. Ação #%d atribuída a %s (SLA %dh).',
            $alertaId,
            $sensor->getCodigo(),
            $sensor->getNome(),
            $valor,
            $unidade,
            $acaoId,
            $responsavelNome,
            $slaHoras
        );

        $this->notificacaoRepo->registrar([
            'alerta_id' => $alertaId,
            'acao_id' => $acaoId,
            'perfil_destino' => 'tecnico',
            'tipo_registro' => 'externa',
            'canal' => 'WHATSAPP',
            'destinatario' => $destinoWhats,
            'titulo' => 'Disparo WhatsApp Emergência Ambiental',
            'payload_resumo' => $msgWhats,
            'status_envio' => 'Simulado/Enviado',
            'lida' => true,
        ]);

        // Canal 3: Webhook Integracao Externa
        $this->notificacaoRepo->registrar([
            'alerta_id' => $alertaId,
            'acao_id' => $acaoId,
            'perfil_destino' => 'admin',
            'tipo_registro' => 'externa',
            'canal' => 'WEBHOOK',
            'destinatario' => 'https://hooks.ecomining.carajas.local/v1/incidentes',
            'titulo' => 'Webhook Automação Operacional',
            'payload_resumo' => $payloadEstruturado,
            'status_envio' => 'Simulado/Enviado',
            'lida' => true,
        ]);
    }

    public function notificarDelegacaoAcao(
        int $alertaId,
        int $acaoId,
        ?int $responsavelId,
        string $responsavelNome,
        string $prioridade,
        string $gestorNome
    ): void {
        $this->notificacaoRepo->registrar([
            'alerta_id' => $alertaId,
            'acao_id' => $acaoId,
            'usuario_destino_id' => $responsavelId,
            'perfil_destino' => 'tecnico',
            'tipo_registro' => 'interna',
            'canal' => 'SINO_WEB',
            'destinatario' => $responsavelNome,
            'titulo' => sprintf('Ação Corretiva #%d atribuída a você', $acaoId),
            'payload_resumo' => sprintf(
                'Delegada por %s com prioridade %s. Verifique o checklist e o prazo SLA.',
                $gestorNome,
                $prioridade
            ),
            'status_envio' => 'Entregue',
            'lida' => false,
        ]);
    }
}
