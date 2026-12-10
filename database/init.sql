-- ============================================================================
-- EcoMining IoT — Monitoramento Ambiental, Geofencing e Reflorestamento
-- Banco de Dados: PostgreSQL 16+
-- DDL Completo (Tabelas, Constraints, Chaves Estrangeiras, Indices e Triggers)
-- ============================================================================

SET client_encoding = 'UTF8';
SET timezone = 'America/Belem';

DROP TABLE IF EXISTS auditoria_logs CASCADE;
DROP TABLE IF EXISTS vistorias_reflorestamento CASCADE;
DROP TABLE IF EXISTS talhoes_reflorestamento CASCADE;
DROP TABLE IF EXISTS acao_timeline CASCADE;
DROP TABLE IF EXISTS acoes_corretivas CASCADE;
DROP TABLE IF EXISTS alertas CASCADE;
DROP TABLE IF EXISTS leituras_telemetria CASCADE;
DROP TABLE IF EXISTS sensores CASCADE;
DROP TABLE IF EXISTS limites_config CASCADE;
DROP TABLE IF EXISTS areas_monitoradas CASCADE;
DROP TABLE IF EXISTS usuarios CASCADE;

-- 1. Usuarios com Controle de Acesso Baseado em Perfis (RBAC - 3 Niveis)
CREATE TABLE usuarios (
    id SERIAL PRIMARY KEY,
    nome VARCHAR(120) NOT NULL,
    email VARCHAR(150) NOT NULL UNIQUE,
    senha_hash VARCHAR(255) NOT NULL,
    perfil VARCHAR(20) NOT NULL DEFAULT 'tecnico'
        CHECK (perfil IN ('tecnico', 'gestor', 'admin')),
    ativo BOOLEAN NOT NULL DEFAULT TRUE,
    ultimo_login TIMESTAMPTZ NULL,
    criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_usuarios_perfil ON usuarios(perfil);

-- 2. Areas Monitoradas (Lavras, Areas Desativadas, Reservas, Estacoes e Borda Urbana)
CREATE TABLE areas_monitoradas (
    id SERIAL PRIMARY KEY,
    nome VARCHAR(140) NOT NULL,
    tipo VARCHAR(30) NOT NULL
        CHECK (tipo IN ('operacional', 'desativada', 'reserva', 'ponto_coleta', 'borda_urbana')),
    area_total_ha NUMERIC(10,2) NOT NULL DEFAULT 0.00 CHECK (area_total_ha >= 0),
    latitude NUMERIC(10,7) NOT NULL CHECK (latitude BETWEEN -90 AND 90),
    longitude NUMERIC(10,7) NOT NULL CHECK (longitude BETWEEN -180 AND 180),
    geojson JSONB NULL,
    status VARCHAR(40) NOT NULL DEFAULT 'Ativa',
    iqa_atual NUMERIC(5,2) NOT NULL DEFAULT 100.00 CHECK (iqa_atual BETWEEN 0 AND 100),
    iqa_categoria VARCHAR(20) NOT NULL DEFAULT 'Ótimo',
    criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_areas_tipo ON areas_monitoradas(tipo);

-- 3. Parametrizacao de Limites Ambientais e Prazos SLA por Tipo de Sensor
CREATE TABLE limites_config (
    id SERIAL PRIMARY KEY,
    tipo_sensor VARCHAR(40) NOT NULL UNIQUE
        CHECK (tipo_sensor IN ('turbidez', 'qualidade_ar', 'ruido', 'temperatura_foco')),
    indicador VARCHAR(80) NOT NULL,
    unidade VARCHAR(20) NOT NULL,
    valor_ideal NUMERIC(10,2) NOT NULL DEFAULT 0.00,
    limite_atencao NUMERIC(10,2) NOT NULL CHECK (limite_atencao > 0),
    limite_alerta NUMERIC(10,2) NOT NULL,
    sla_atencao_horas INT NOT NULL DEFAULT 24 CHECK (sla_atencao_horas > 0),
    sla_alerta_horas INT NOT NULL DEFAULT 4 CHECK (sla_alerta_horas > 0),
    atualizado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT chk_limites_ordem CHECK (limite_alerta > limite_atencao)
);

-- 4. Parque de Sensores Virtuais IoT em Campo
CREATE TABLE sensores (
    id SERIAL PRIMARY KEY,
    codigo VARCHAR(40) NOT NULL UNIQUE,
    nome VARCHAR(120) NOT NULL,
    area_id INT NOT NULL REFERENCES areas_monitoradas(id) ON DELETE CASCADE,
    tipo_sensor VARCHAR(40) NOT NULL REFERENCES limites_config(tipo_sensor) ON UPDATE CASCADE,
    latitude NUMERIC(10,7) NOT NULL CHECK (latitude BETWEEN -90 AND 90),
    longitude NUMERIC(10,7) NOT NULL CHECK (longitude BETWEEN -180 AND 180),
    bateria_pct NUMERIC(5,2) NOT NULL DEFAULT 100.00 CHECK (bateria_pct BETWEEN 0 AND 100),
    status_operacional VARCHAR(20) NOT NULL DEFAULT 'Online'
        CHECK (status_operacional IN ('Online', 'Offline', 'Manutencao')),
    intervalo_segundos INT NOT NULL DEFAULT 30 CHECK (intervalo_segundos >= 5),
    ultima_leitura_em TIMESTAMPTZ NULL,
    ultimo_valor NUMERIC(10,2) NULL,
    ultima_classificacao VARCHAR(20) NOT NULL DEFAULT 'Normal'
        CHECK (ultima_classificacao IN ('Normal', 'Atencao', 'Alerta')),
    firmware VARCHAR(30) NOT NULL DEFAULT 'v2.4.1-carajas',
    ativo BOOLEAN NOT NULL DEFAULT TRUE,
    criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_sensores_area ON sensores(area_id);
CREATE INDEX idx_sensores_status ON sensores(status_operacional);
CREATE INDEX idx_sensores_tipo ON sensores(tipo_sensor);

-- 5. Fluxo Continuo de Leituras de Telemetria IoT
CREATE TABLE leituras_telemetria (
    id BIGSERIAL PRIMARY KEY,
    sensor_id INT NOT NULL REFERENCES sensores(id) ON DELETE CASCADE,
    area_id INT NOT NULL REFERENCES areas_monitoradas(id) ON DELETE CASCADE,
    tipo_sensor VARCHAR(40) NOT NULL,
    valor NUMERIC(10,2) NOT NULL,
    unidade VARCHAR(20) NOT NULL,
    bateria_pct NUMERIC(5,2) NOT NULL DEFAULT 100.00,
    latitude NUMERIC(10,7) NOT NULL,
    longitude NUMERIC(10,7) NOT NULL,
    classificacao VARCHAR(20) NOT NULL
        CHECK (classificacao IN ('Normal', 'Atencao', 'Alerta')),
    distancia_borda_m NUMERIC(10,2) NULL,
    origem VARCHAR(30) NOT NULL DEFAULT 'telemetria_auto'
        CHECK (origem IN ('telemetria_auto', 'simulador_cenario', 'api_externa', 'seed')),
    metadados JSONB NULL,
    lido_em TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_leituras_sensor_data ON leituras_telemetria(sensor_id, lido_em DESC);
CREATE INDEX idx_leituras_area_data ON leituras_telemetria(area_id, lido_em DESC);
CREATE INDEX idx_leituras_tipo_data ON leituras_telemetria(tipo_sensor, lido_em DESC);
CREATE INDEX idx_leituras_classificacao ON leituras_telemetria(classificacao, lido_em DESC);

-- 6. Alertas Gerados Automaticamente (Telemetria ou Watchdog)
CREATE TABLE alertas (
    id SERIAL PRIMARY KEY,
    leitura_id BIGINT NULL REFERENCES leituras_telemetria(id) ON DELETE SET NULL,
    sensor_id INT NULL REFERENCES sensores(id) ON DELETE SET NULL,
    area_id INT NOT NULL REFERENCES areas_monitoradas(id) ON DELETE CASCADE,
    nivel VARCHAR(20) NOT NULL CHECK (nivel IN ('Atencao', 'Alerta', 'Watchdog')),
    titulo VARCHAR(180) NOT NULL,
    mensagem TEXT NOT NULL,
    valor_detectado NUMERIC(10,2) NULL,
    limite_referencia NUMERIC(10,2) NULL,
    unidade VARCHAR(20) NULL,
    distancia_borda_m NUMERIC(10,2) NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'Ativo'
        CHECK (status IN ('Ativo', 'Em tratativa', 'Resolvido')),
    gerado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    resolvido_em TIMESTAMPTZ NULL
);

CREATE INDEX idx_alertas_status_data ON alertas(status, gerado_em DESC);
CREATE INDEX idx_alertas_area ON alertas(area_id);

-- 7. Acoes Corretivas com Controle de SLA e Validacao Gerencial
CREATE TABLE acoes_corretivas (
    id SERIAL PRIMARY KEY,
    alerta_id INT NOT NULL REFERENCES alertas(id) ON DELETE CASCADE,
    area_id INT NOT NULL REFERENCES areas_monitoradas(id) ON DELETE CASCADE,
    responsavel_id INT NULL REFERENCES usuarios(id) ON DELETE SET NULL,
    responsavel_nome VARCHAR(120) NOT NULL,
    titulo VARCHAR(180) NOT NULL,
    descricao TEXT NOT NULL,
    prioridade VARCHAR(20) NOT NULL DEFAULT 'Alta'
        CHECK (prioridade IN ('Baixa', 'Media', 'Alta', 'Critica')),
    status VARCHAR(20) NOT NULL DEFAULT 'Pendente'
        CHECK (status IN ('Pendente', 'Em curso', 'Concluida')),
    prazo_sla TIMESTAMPTZ NOT NULL,
    validado_gestor BOOLEAN NOT NULL DEFAULT FALSE,
    validado_por VARCHAR(120) NULL,
    criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    atualizado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    concluido_em TIMESTAMPTZ NULL
);

CREATE INDEX idx_acoes_status_sla ON acoes_corretivas(status, prazo_sla ASC);
CREATE INDEX idx_acoes_area ON acoes_corretivas(area_id);

-- 8. Timeline Imutavel do Incidente e Diario de Bordo
CREATE TABLE acao_timeline (
    id SERIAL PRIMARY KEY,
    acao_id INT NOT NULL REFERENCES acoes_corretivas(id) ON DELETE CASCADE,
    usuario_id INT NULL REFERENCES usuarios(id) ON DELETE SET NULL,
    autor_nome VARCHAR(120) NOT NULL,
    autor_perfil VARCHAR(30) NOT NULL,
    tipo_evento VARCHAR(40) NOT NULL,
    status_anterior VARCHAR(20) NULL,
    status_novo VARCHAR(20) NULL,
    comentario TEXT NOT NULL,
    registrado_em TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_timeline_acao ON acao_timeline(acao_id, registrado_em ASC);

-- Trigger de Imutabilidade: impede UPDATE em registros da timeline de incidentes
CREATE OR REPLACE FUNCTION fn_impedir_edicao_timeline()
RETURNS TRIGGER AS $$
BEGIN
    RAISE EXCEPTION 'A timeline de incidentes do EcoMining e imutavel e nao permite alteracoes retroativas.';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_timeline_imutavel
BEFORE UPDATE ON acao_timeline
FOR EACH ROW EXECUTE FUNCTION fn_impedir_edicao_timeline();

-- 9. Talhoes de Reflorestamento e Recuperacao de Areas Mineradas
CREATE TABLE talhoes_reflorestamento (
    id SERIAL PRIMARY KEY,
    area_id INT NOT NULL REFERENCES areas_monitoradas(id) ON DELETE CASCADE,
    nome_talhao VARCHAR(120) NOT NULL,
    area_plantada_ha NUMERIC(10,2) NOT NULL CHECK (area_plantada_ha > 0),
    especies_nativas TEXT NOT NULL,
    qtd_mudas INT NOT NULL DEFAULT 0 CHECK (qtd_mudas >= 0),
    taxa_sobrevivencia_pct NUMERIC(5,2) NOT NULL DEFAULT 92.00 CHECK (taxa_sobrevivencia_pct BETWEEN 0 AND 100),
    data_plantio DATE NOT NULL,
    status_manejo VARCHAR(40) NOT NULL DEFAULT 'Em desenvolvimento',
    geojson JSONB NULL,
    criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_talhoes_area ON talhoes_reflorestamento(area_id);

-- 10. Vistorias Tecnicas de Campo em Talhoes de Reflorestamento
CREATE TABLE vistorias_reflorestamento (
    id SERIAL PRIMARY KEY,
    talhao_id INT NOT NULL REFERENCES talhoes_reflorestamento(id) ON DELETE CASCADE,
    usuario_id INT NULL REFERENCES usuarios(id) ON DELETE SET NULL,
    tecnico_nome VARCHAR(120) NOT NULL,
    taxa_sobrevivencia_pct NUMERIC(5,2) NOT NULL CHECK (taxa_sobrevivencia_pct BETWEEN 0 AND 100),
    altura_media_cm NUMERIC(8,2) NOT NULL DEFAULT 0 CHECK (altura_media_cm >= 0),
    observacoes TEXT NOT NULL,
    data_vistoria TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_vistorias_talhao ON vistorias_reflorestamento(talhao_id, data_vistoria DESC);

-- 11. Trilha de Auditoria e Logs Operacionais do Sistema
CREATE TABLE auditoria_logs (
    id BIGSERIAL PRIMARY KEY,
    usuario_id INT NULL REFERENCES usuarios(id) ON DELETE SET NULL,
    usuario_nome VARCHAR(120) NOT NULL,
    usuario_perfil VARCHAR(30) NOT NULL,
    modulo VARCHAR(50) NOT NULL,
    acao VARCHAR(80) NOT NULL,
    detalhes JSONB NULL,
    ip_origem VARCHAR(45) NULL,
    criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_auditoria_modulo_data ON auditoria_logs(modulo, criado_em DESC);
CREATE INDEX idx_auditoria_criado_em ON auditoria_logs(criado_em DESC);
