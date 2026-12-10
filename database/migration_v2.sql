-- ============================================================================
-- EcoMining IoT — Migracao Incremental v2 (Sem alterar tabelas existentes)
-- Modulos:
--   1. Central de Notificacoes & Simulacao de Disparo Externo (notificacoes_log)
--   2. Checklist Digital Dinamico por Incidente (acao_checklist_itens)
--   3. Upload de Evidencia Fotografica de Campo (acao_evidencias)
--   4. Amostragem de 24h para demonstracao imediata do Replay de Crise
-- ============================================================================

SET client_encoding = 'UTF8';
SET timezone = 'America/Belem';

-- 1. Central de Notificacoes Internas & Log de Disparo Externo Simulado
CREATE TABLE IF NOT EXISTS notificacoes_log (
    id BIGSERIAL PRIMARY KEY,
    alerta_id INT NULL REFERENCES alertas(id) ON DELETE CASCADE,
    acao_id INT NULL REFERENCES acoes_corretivas(id) ON DELETE CASCADE,
    usuario_destino_id INT NULL REFERENCES usuarios(id) ON DELETE SET NULL,
    perfil_destino VARCHAR(20) NULL,
    tipo_registro VARCHAR(20) NOT NULL DEFAULT 'interna'
        CHECK (tipo_registro IN ('interna', 'externa')),
    canal VARCHAR(30) NOT NULL
        CHECK (canal IN ('SINO_WEB', 'EMAIL', 'WHATSAPP', 'WEBHOOK')),
    destinatario VARCHAR(160) NOT NULL,
    titulo VARCHAR(180) NOT NULL,
    payload_resumo TEXT NOT NULL,
    status_envio VARCHAR(30) NOT NULL DEFAULT 'Simulado/Enviado',
    lida BOOLEAN NOT NULL DEFAULT FALSE,
    criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_notif_tipo_data ON notificacoes_log(tipo_registro, criado_em DESC);
CREATE INDEX IF NOT EXISTS idx_notif_alerta ON notificacoes_log(alerta_id, criado_em ASC);
CREATE INDEX IF NOT EXISTS idx_notif_lida ON notificacoes_log(lida, criado_em DESC);

-- 2. Checklist Digital Dinamico Vinculado as Acoes Corretivas
CREATE TABLE IF NOT EXISTS acao_checklist_itens (
    id SERIAL PRIMARY KEY,
    acao_id INT NOT NULL REFERENCES acoes_corretivas(id) ON DELETE CASCADE,
    codigo_item VARCHAR(50) NOT NULL,
    descricao VARCHAR(200) NOT NULL,
    obrigatorio BOOLEAN NOT NULL DEFAULT TRUE,
    concluido BOOLEAN NOT NULL DEFAULT FALSE,
    concluido_por VARCHAR(120) NULL,
    concluido_em TIMESTAMPTZ NULL,
    UNIQUE (acao_id, codigo_item)
);

CREATE INDEX IF NOT EXISTS idx_checklist_acao ON acao_checklist_itens(acao_id, id ASC);

-- 3. Evidencias Fotograficas de Campo
CREATE TABLE IF NOT EXISTS acao_evidencias (
    id SERIAL PRIMARY KEY,
    acao_id INT NOT NULL REFERENCES acoes_corretivas(id) ON DELETE CASCADE,
    usuario_id INT NULL REFERENCES usuarios(id) ON DELETE SET NULL,
    enviado_por VARCHAR(120) NOT NULL,
    nome_original VARCHAR(180) NOT NULL,
    arquivo_hash VARCHAR(120) NOT NULL UNIQUE,
    mime_type VARCHAR(40) NOT NULL,
    tamanho_bytes INT NOT NULL CHECK (tamanho_bytes > 0),
    caminho_url VARCHAR(255) NOT NULL,
    observacao VARCHAR(240) NULL,
    criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_evidencias_acao ON acao_evidencias(acao_id, criado_em ASC);

-- ============================================================================
-- Dados Iniciais Incrementais (Compatíveis com seed.sql)
-- ============================================================================

-- Checklists dinamicos para as 4 acoes corretivas iniciais do seed.sql
INSERT INTO acao_checklist_itens (acao_id, codigo_item, descricao, obrigatorio, concluido, concluido_por, concluido_em) VALUES
    -- Acao 1: Turbidez Hidrica (Em curso)
    (1, 'TURB_01', 'Inspeção física da bacia de contenção e barreiras de silte', TRUE, TRUE, 'Carlos Silva', NOW() - INTERVAL '14 minutes'),
    (1, 'TURB_02', 'Reforço de manta geotêxtil no canal de drenagem pluvial', TRUE, FALSE, NULL, NULL),
    (1, 'TURB_03', 'Coleta de contraprova de água a jusante (< 40 NTU)', TRUE, FALSE, NULL, NULL),
    -- Acao 2: Poeira / PM10 (Pendente)
    (2, 'AR_01', 'Aspersão / umectação intensiva de via operacional acionada', TRUE, FALSE, NULL, NULL),
    (2, 'AR_02', 'Inspeção visual dos aspersores de britagem realizada', TRUE, FALSE, NULL, NULL),
    (2, 'AR_03', 'Redução temporária de velocidade de caminhões fora-de-estrada', TRUE, FALSE, NULL, NULL),
    -- Acao 3: Foco Termico / Queimada (Pendente)
    (3, 'FOCO_01', 'Brigada florestal mobilizada e posicionada no local', TRUE, FALSE, NULL, NULL),
    (3, 'FOCO_02', 'Aceiro preventivo aberto e perímetro térmico contido', TRUE, FALSE, NULL, NULL),
    (3, 'FOCO_03', 'Rescaldo e aferição termográfica abaixo de 40 °C confirmados', TRUE, FALSE, NULL, NULL),
    -- Acao 4: Watchdog Sensor Offline (Pendente)
    (4, 'WDG_01', 'Inspeção do painel solar e tensão do banco LiFePO4', TRUE, FALSE, NULL, NULL),
    (4, 'WDG_02', 'Teste de conectividade rádio LoRaWAN e reenvio de heartbeat', TRUE, FALSE, NULL, NULL)
ON CONFLICT (acao_id, codigo_item) DO NOTHING;

-- Notificacoes internas (Sino) e Simulacoes de Disparo Externo para os alertas iniciais
INSERT INTO notificacoes_log (alerta_id, acao_id, usuario_destino_id, perfil_destino, tipo_registro, canal, destinatario, titulo, payload_resumo, status_envio, lida, criado_em) VALUES
    (1, 1, 1, 'tecnico', 'interna', 'SINO_WEB', 'Carlos Silva (Técnico)', 'Alerta Crítico: Turbidez 118.40 NTU', 'Ação #1 atribuída na Estação Hídrica Rio Parauapebas (SLA: 4h).', 'Entregue', FALSE, NOW() - INTERVAL '35 minutes'),
    (1, 1, NULL, 'gestor', 'externa', 'EMAIL', 'gestor@ecomining.com.br', '[EcoMining Crítico] Turbidez Rio Parauapebas', '{"sensor":"SNS-HID-101","valor":118.4,"unidade":"NTU","sla_h":4}', 'Simulado/Enviado', TRUE, NOW() - INTERVAL '35 minutes'),
    (1, 1, NULL, 'tecnico', 'externa', 'WHATSAPP', '+55-94-99100-2040 (Plantão Hídrico)', 'Disparo WhatsApp Plantão', 'ALERTA: SNS-HID-101 atingiu 118.4 NTU no Rio Parauapebas. Verificar bacia sul.', 'Simulado/Enviado', TRUE, NOW() - INTERVAL '35 minutes'),
    (2, 2, 4, 'tecnico', 'interna', 'SINO_WEB', 'Juliana Paraense (Técnico)', 'Alerta Crítico: PM10 162.80 µg/m³', 'Ação #2 aberta automaticamente na Frente de Lavra N5 (SLA: 4h).', 'Entregue', FALSE, NOW() - INTERVAL '18 minutes'),
    (2, 2, NULL, 'gestor', 'externa', 'WEBHOOK', 'https://hooks.ecomining.local/brigada-ar', 'Webhook Automação Aspersores N5', '{"evento":"ALERTA_PM10","sensor":"SNS-AIR-201","valor":162.8,"acao_id":2}', 'Simulado/Enviado', TRUE, NOW() - INTERVAL '18 minutes'),
    (3, 3, 1, 'tecnico', 'interna', 'SINO_WEB', 'Equipe de Campo & Gestão', 'Foco Térmico 66.50 °C — Reserva APA', 'Câmera SNS-THM-401 detectou calor a 4.910 m da borda urbana. SLA emergencial 2h.', 'Entregue', FALSE, NOW() - INTERVAL '12 minutes'),
    (3, 3, NULL, 'gestor', 'externa', 'WHATSAPP', '+55-94-99199-0193 (Brigada Florestal Carajás)', 'Acionamento Brigada Queimada', 'EMERGÊNCIA TÉRMICA: 66.5°C em (-6.0488, -49.9142) - Borda Reserva Igarapé Gelado.', 'Simulado/Enviado', TRUE, NOW() - INTERVAL '12 minutes'),
    (3, 3, NULL, 'admin', 'externa', 'WEBHOOK', 'https://hooks.defesacivil.pa.gov.br/simulado', 'Webhook Defesa Civil / Brigada', '{"alerta_id":3,"temp_c":66.5,"dist_borda_urbana_m":4910.4}', 'Simulado/Enviado', TRUE, NOW() - INTERVAL '12 minutes');

-- Amostragem complementar nas ultimas 24h para enriquecer o Replay de Crise hora a hora
INSERT INTO leituras_telemetria (sensor_id, area_id, tipo_sensor, valor, unidade, bateria_pct, latitude, longitude, classificacao, distancia_borda_m, origem, metadados, lido_em) VALUES
    (7, 1, 'temperatura_foco', 31.50, '°C', 94.0, -6.0510000, -49.9185000, 'Normal', 5380.00, 'seed', '{"replay":"t-22h"}'::jsonb, NOW() - INTERVAL '22 hours'),
    (7, 1, 'temperatura_foco', 35.80, '°C', 93.2, -6.0504000, -49.9170000, 'Normal', 5210.00, 'seed', '{"replay":"t-18h"}'::jsonb, NOW() - INTERVAL '18 hours'),
    (7, 1, 'temperatura_foco', 46.90, '°C', 92.0, -6.0498000, -49.9158000, 'Atencao', 5080.00, 'seed', '{"replay":"t-14h"}'::jsonb, NOW() - INTERVAL '14 hours'),
    (7, 1, 'temperatura_foco', 54.20, '°C', 90.8, -6.0493000, -49.9150000, 'Atencao', 4995.00, 'seed', '{"replay":"t-10h"}'::jsonb, NOW() - INTERVAL '10 hours'),
    (1, 5, 'turbidez', 22.10, 'NTU', 95.0, -6.0675000, -49.8895000, 'Normal', 1920.50, 'seed', '{"replay":"t-20h"}'::jsonb, NOW() - INTERVAL '20 hours'),
    (1, 5, 'turbidez', 34.50, 'NTU', 94.1, -6.0675000, -49.8895000, 'Normal', 1920.50, 'seed', '{"replay":"t-12h"}'::jsonb, NOW() - INTERVAL '12 hours'),
    (3, 4, 'qualidade_ar', 54.00, 'µg/m³', 88.0, -6.0538000, -49.8841000, 'Normal', 1715.20, 'seed', '{"replay":"t-16h"}'::jsonb, NOW() - INTERVAL '16 hours'),
    (3, 4, 'qualidade_ar', 84.50, 'µg/m³', 86.5, -6.0538000, -49.8841000, 'Atencao', 1715.20, 'seed', '{"replay":"t-8h"}'::jsonb, NOW() - INTERVAL '8 hours');

-- Registro de uma acao historica ja concluida para metricas reais de MTTR por area
INSERT INTO alertas (leitura_id, sensor_id, area_id, nivel, titulo, mensagem, valor_detectado, limite_referencia, unidade, distancia_borda_m, status, gerado_em, resolvido_em)
VALUES (15, 5, 4, 'Atencao', 'Ruído Acima de 70 dB — Britador N5', 'Pressão sonora atingiu 78.50 dB durante turno vespertino.', 78.50, 70.00, 'dB', 1820.00, 'Resolvido', NOW() - INTERVAL '5 hours', NOW() - INTERVAL '3 hours 15 minutes');

INSERT INTO acoes_corretivas (alerta_id, area_id, responsavel_id, responsavel_nome, titulo, descricao, prioridade, status, prazo_sla, validado_gestor, validado_por, criado_em, atualizado_em, concluido_em)
VALUES (
    (SELECT MAX(id) FROM alertas),
    4,
    1,
    'Carlos Silva',
    'Ajuste de Amortecedores Acústicos — Britador Primário N5',
    'Lubrificação e vedação acústica lateral do britador concluídas dentro do SLA.',
    'Media',
    'Concluida',
    NOW() + INTERVAL '19 hours',
    TRUE,
    'Marina Andrade',
    NOW() - INTERVAL '5 hours',
    NOW() - INTERVAL '3 hours 15 minutes',
    NOW() - INTERVAL '3 hours 15 minutes'
);
