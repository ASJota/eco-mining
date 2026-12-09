
CREATE DATABASE IF NOT EXISTS ecomining
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE ecomining;

SET FOREIGN_KEY_CHECKS = 0;
DROP TABLE IF EXISTS acoes_corretivas;
DROP TABLE IF EXISTS medicoes_ocorrencias;
DROP TABLE IF EXISTS talhoes_reflorestamento;
DROP TABLE IF EXISTS limites_config;
DROP TABLE IF EXISTS areas_monitoradas;
DROP TABLE IF EXISTS usuarios;
SET FOREIGN_KEY_CHECKS = 1;


-- 1. Usuarios do sistema (Tecnico e Gestor)
CREATE TABLE usuarios (
    id INT AUTO_INCREMENT PRIMARY KEY,
    nome VARCHAR(100) NOT NULL,
    email VARCHAR(120) NOT NULL UNIQUE,
    senha_hash VARCHAR(255) NOT NULL,
    perfil ENUM('tecnico', 'gestor') NOT NULL DEFAULT 'tecnico'
) ENGINE=InnoDB;

-- 2. Areas monitoradas (operacional, desativada, reserva, ponto de coleta)
CREATE TABLE areas_monitoradas (
    id INT AUTO_INCREMENT PRIMARY KEY,
    nome VARCHAR(120) NOT NULL,
    tipo ENUM('operacional', 'desativada', 'reserva', 'ponto_coleta') NOT NULL,
    area_total_ha DECIMAL(10,2) NOT NULL DEFAULT 0.00,
    latitude DECIMAL(10,7) NOT NULL,
    longitude DECIMAL(10,7) NOT NULL,
    geojson TEXT NULL,
    status VARCHAR(30) NOT NULL DEFAULT 'Ativa'
) ENGINE=InnoDB;

-- 3. Talhoes de reflorestamento dentro de areas desativadas / em recuperacao
CREATE TABLE talhoes_reflorestamento (
    id INT AUTO_INCREMENT PRIMARY KEY,
    area_id INT NOT NULL,
    nome_talhao VARCHAR(100) NOT NULL,
    area_plantada_ha DECIMAL(10,2) NOT NULL,
    especies_flora TEXT NOT NULL,
    qtd_mudas INT NOT NULL DEFAULT 0,
    data_plantio DATE NOT NULL,
    geojson TEXT NULL,
    CONSTRAINT fk_talhao_area FOREIGN KEY (area_id)
        REFERENCES areas_monitoradas(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- 4. Limites ambientais configuraveis
CREATE TABLE limites_config (
    id INT AUTO_INCREMENT PRIMARY KEY,
    indicador VARCHAR(50) NOT NULL UNIQUE,
    unidade VARCHAR(20) NOT NULL,
    limite_atencao DECIMAL(10,2) NOT NULL,
    limite_alerta DECIMAL(10,2) NOT NULL
) ENGINE=InnoDB;

-- 5. Medicoes ambientais e focos de queimada
CREATE TABLE medicoes_ocorrencias (
    id INT AUTO_INCREMENT PRIMARY KEY,
    area_id INT NOT NULL,
    indicador VARCHAR(50) NOT NULL,
    valor DECIMAL(10,2) NOT NULL,
    unidade VARCHAR(20) NOT NULL,
    latitude DECIMAL(10,7) NOT NULL,
    longitude DECIMAL(10,7) NOT NULL,
    classificacao ENUM('Normal', 'Atencao', 'Alerta') NOT NULL DEFAULT 'Normal',
    responsavel VARCHAR(80) NOT NULL,
    data_registro DATETIME NOT NULL,
    CONSTRAINT fk_medicao_area FOREIGN KEY (area_id)
        REFERENCES areas_monitoradas(id) ON DELETE CASCADE,
    INDEX idx_medicoes_indicador_data (indicador, data_registro),
    INDEX idx_medicoes_classificacao (classificacao)
) ENGINE=InnoDB;

-- 6. Acoes corretivas vinculadas a medicoes/ocorrencias
CREATE TABLE acoes_corretivas (
    id INT AUTO_INCREMENT PRIMARY KEY,
    medicao_id INT NOT NULL,
    responsavel VARCHAR(80) NOT NULL,
    descricao TEXT NOT NULL,
    prazo DATE NOT NULL,
    status ENUM('Pendente', 'Em curso', 'Concluida') NOT NULL DEFAULT 'Pendente',
    CONSTRAINT fk_acao_medicao FOREIGN KEY (medicao_id)
        REFERENCES medicoes_ocorrencias(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- ============================================================================
-- Dados de demonstracao — Parauapebas / Carajas (PA)
-- Senha padrao para ambos os usuarios: 123456
-- ============================================================================

INSERT INTO usuarios (nome, email, senha_hash, perfil) VALUES
    ('Carlos Silva', 'tecnico@ecomining.com.br', '$2y$12$uMK1GMGfCHJB3YFVbsJ.Pe.kCO85R25pw2.8lvXaC/5ygBC2Uf8iK', 'tecnico'),
    ('Marina Andrade', 'gestor@ecomining.com.br', '$2y$12$uMK1GMGfCHJB3YFVbsJ.Pe.kCO85R25pw2.8lvXaC/5ygBC2Uf8iK', 'gestor');

INSERT INTO areas_monitoradas (id, nome, tipo, area_total_ha, latitude, longitude, geojson, status) VALUES
    (
        1,
        'Reserva Florestal Igarape Gelado',
        'reserva',
        420.00,
        -6.0465000,
        -49.9215000,
        '{"type":"Polygon","coordinates":[[[-49.9320,-6.0390],[-49.9130,-6.0390],[-49.9130,-6.0550],[-49.9320,-6.0550],[-49.9320,-6.0390]]]}',
        'Preservada'
    ),
    (
        2,
        'Cava Desativada N4-Sul',
        'desativada',
        85.00,
        -6.0585000,
        -49.9035000,
        '{"type":"Polygon","coordinates":[[[-49.9090,-6.0540],[-49.8980,-6.0540],[-49.8980,-6.0630],[-49.9090,-6.0630],[-49.9090,-6.0540]]]}',
        'Em recuperacao'
    ),
    (
        3,
        'Pilha de Esteril Oeste PE-02',
        'desativada',
        50.00,
        -6.0710000,
        -49.9130000,
        '{"type":"Polygon","coordinates":[[[-49.9185,-6.0675],[-49.9080,-6.0675],[-49.9080,-6.0745],[-49.9185,-6.0745],[-49.9185,-6.0675]]]}',
        'Em recuperacao'
    ),
    (
        4,
        'Frente de Lavra Serra Norte N5',
        'operacional',
        160.00,
        -6.0545000,
        -49.8855000,
        '{"type":"Polygon","coordinates":[[[-49.8920,-6.0490],[-49.8790,-6.0490],[-49.8790,-6.0600],[-49.8920,-6.0600],[-49.8920,-6.0490]]]}',
        'Em operacao'
    ),
    (
        5,
        'Estacao Hidrica Rio Parauapebas',
        'ponto_coleta',
        1.00,
        -6.0675000,
        -49.8895000,
        NULL,
        'Monitoramento ativo'
    ),
    (
        6,
        'Estacao Atmosferica Vila Carajas',
        'ponto_coleta',
        1.00,
        -6.0480000,
        -49.8960000,
        NULL,
        'Monitoramento ativo'
    );

INSERT INTO talhoes_reflorestamento (area_id, nome_talhao, area_plantada_ha, especies_flora, qtd_mudas, data_plantio, geojson) VALUES
    (
        2,
        'Talhao N4-A (Encosta Norte)',
        28.50,
        'Castanheira-do-para, Ipe-amarelo, Parica, Jatoba',
        31350,
        '2025-11-18',
        '{"type":"Polygon","coordinates":[[[-49.9085,-6.0545],[-49.9015,-6.0545],[-49.9015,-6.0585],[-49.9085,-6.0585],[-49.9085,-6.0545]]]}'
    ),
    (
        2,
        'Talhao N4-B (Borda Leste)',
        19.00,
        'Acai-do-para, Ingazeira, Sumauma, Cumaru',
        20900,
        '2026-02-10',
        '{"type":"Polygon","coordinates":[[[-49.9012,-6.0550],[-49.8984,-6.0550],[-49.8984,-6.0622],[-49.9012,-6.0622],[-49.9012,-6.0550]]]}'
    ),
    (
        3,
        'Talhao PE02-Sul',
        31.00,
        'Mogno-brasileiro, Andiroba, Copaiba, Embauba',
        34100,
        '2026-04-22',
        '{"type":"Polygon","coordinates":[[[-49.9180,-6.0680],[-49.9095,-6.0680],[-49.9095,-6.0738],[-49.9180,-6.0738],[-49.9180,-6.0680]]]}'
    );

INSERT INTO limites_config (indicador, unidade, limite_atencao, limite_alerta) VALUES
    ('Turbidez', 'NTU', 40.00, 100.00),
    ('Poeira', 'µg/m³', 80.00, 150.00),
    ('Ruído', 'dB', 70.00, 85.00),
    ('Raio de Queimada', 'm', 300.00, 500.00);

INSERT INTO medicoes_ocorrencias (id, area_id, indicador, valor, unidade, latitude, longitude, classificacao, responsavel, data_registro) VALUES
    (1, 5, 'Turbidez', 26.40, 'NTU', -6.0675000, -49.8895000, 'Normal', 'Carlos Silva', '2026-11-28 08:30:00'),
    (2, 5, 'Turbidez', 58.20, 'NTU', -6.0675000, -49.8895000, 'Atencao', 'Carlos Silva', '2026-12-01 09:15:00'),
    (3, 5, 'Turbidez', 114.80, 'NTU', -6.0675000, -49.8895000, 'Alerta', 'Carlos Silva', '2026-12-04 14:20:00'),
    (4, 5, 'Turbidez', 74.50, 'NTU', -6.0675000, -49.8895000, 'Atencao', 'Carlos Silva', '2026-12-07 10:05:00'),
    (5, 6, 'Poeira', 64.00, 'µg/m³', -6.0480000, -49.8960000, 'Normal', 'Carlos Silva', '2026-11-29 11:00:00'),
    (6, 6, 'Poeira', 118.50, 'µg/m³', -6.0480000, -49.8960000, 'Atencao', 'Carlos Silva', '2026-12-02 15:40:00'),
    (7, 4, 'Poeira', 168.30, 'µg/m³', -6.0545000, -49.8855000, 'Alerta', 'Carlos Silva', '2026-12-06 16:10:00'),
    (8, 4, 'Ruído', 68.00, 'dB', -6.0532000, -49.8842000, 'Normal', 'Carlos Silva', '2026-12-03 10:30:00'),
    (9, 4, 'Ruído', 79.40, 'dB', -6.0558000, -49.8869000, 'Atencao', 'Carlos Silva', '2026-12-05 13:50:00'),
    (10, 4, 'Ruído', 89.20, 'dB', -6.0540000, -49.8880000, 'Alerta', 'Carlos Silva', '2026-12-08 09:40:00'),
    (11, 1, 'Raio de Queimada', 560.00, 'm', -6.0450000, -49.9180000, 'Alerta', 'Carlos Silva', '2026-12-07 17:25:00'),
    (12, 3, 'Raio de Queimada', 340.00, 'm', -6.0702000, -49.9145000, 'Atencao', 'Carlos Silva', '2026-12-08 11:15:00');

INSERT INTO acoes_corretivas (medicao_id, responsavel, descricao, prazo, status) VALUES
    (3, 'Marina Andrade', 'Inspecao de bacia de contencao e reforco de geotextil na drenagem sul.', '2026-12-10', 'Em curso'),
    (7, 'Carlos Silva', 'Acionamento de caminhoes-pipa para umectacao intensiva da via de acesso N5.', '2026-12-09', 'Concluida'),
    (11, 'Marina Andrade', 'Mobilizacao de brigada florestal e abertura de aceiro preventivo na borda leste da reserva.', '2026-12-09', 'Pendente');
