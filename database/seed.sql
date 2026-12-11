SET client_encoding = 'UTF8';
SET timezone = 'America/Belem';

INSERT INTO usuarios (id, nome, email, senha_hash, perfil, ativo) VALUES
    (1, 'Carlos Silva', 'tecnico@ecomining.com.br', '$2y$12$uMK1GMGfCHJB3YFVbsJ.Pe.kCO85R25pw2.8lvXaC/5ygBC2Uf8iK', 'tecnico', TRUE),
    (2, 'Marina Andrade', 'gestor@ecomining.com.br', '$2y$12$uMK1GMGfCHJB3YFVbsJ.Pe.kCO85R25pw2.8lvXaC/5ygBC2Uf8iK', 'gestor', TRUE),
    (3, 'Fernanda Sousa', 'admin@ecomining.com.br', '$2y$12$uMK1GMGfCHJB3YFVbsJ.Pe.kCO85R25pw2.8lvXaC/5ygBC2Uf8iK', 'admin', TRUE),
    (4, 'Juliana Paraense', 'campo.norte@ecomining.com.br', '$2y$12$uMK1GMGfCHJB3YFVbsJ.Pe.kCO85R25pw2.8lvXaC/5ygBC2Uf8iK', 'tecnico', TRUE);

SELECT setval('usuarios_id_seq', (SELECT MAX(id) FROM usuarios));

INSERT INTO areas_monitoradas (id, nome, tipo, area_total_ha, latitude, longitude, geojson, status, iqa_atual, iqa_categoria) VALUES
    (
        1,
        'Reserva Florestal Igarapé Gelado (APA)',
        'reserva',
        420.00,
        -6.0465000,
        -49.9215000,
        '{"type":"Polygon","coordinates":[[[-49.9330,-6.0385],[-49.9125,-6.0385],[-49.9125,-6.0555],[-49.9330,-6.0555],[-49.9330,-6.0385]]]}'::jsonb,
        'Preservada',
        88.40,
        'Ótimo'
    ),
    (
        2,
        'Cava Desativada Serra Norte N4-Sul',
        'desativada',
        85.00,
        -6.0585000,
        -49.9035000,
        '{"type":"Polygon","coordinates":[[[-49.9092,-6.0538],[-49.8980,-6.0538],[-49.8980,-6.0632],[-49.9092,-6.0632],[-49.9092,-6.0538]]]}'::jsonb,
        'Em recuperação florestal',
        84.20,
        'Bom'
    ),
    (
        3,
        'Pilha de Estéril Oeste PE-02',
        'desativada',
        50.00,
        -6.0710000,
        -49.9130000,
        '{"type":"Polygon","coordinates":[[[-49.9188,-6.0672],[-49.9078,-6.0672],[-49.9078,-6.0748],[-49.9188,-6.0748],[-49.9188,-6.0672]]]}'::jsonb,
        'Em recuperação florestal',
        79.50,
        'Bom'
    ),
    (
        4,
        'Frente de Lavra Serra Norte N5',
        'operacional',
        160.00,
        -6.0545000,
        -49.8855000,
        '{"type":"Polygon","coordinates":[[[-49.8925,-6.0488],[-49.8785,-6.0488],[-49.8785,-6.0605],[-49.8925,-6.0605],[-49.8925,-6.0488]]]}'::jsonb,
        'Operação contínua',
        56.80,
        'Regular'
    ),
    (
        5,
        'Estação Hídrica Rio Parauapebas — Jusante',
        'ponto_coleta',
        4.50,
        -6.0675000,
        -49.8895000,
        '{"type":"Polygon","coordinates":[[[-49.8920,-6.0655],[-49.8870,-6.0655],[-49.8870,-6.0695],[-49.8920,-6.0695],[-49.8920,-6.0655]]]}'::jsonb,
        'Monitoramento ativo',
        48.50,
        'Ruim'
    ),
    (
        6,
        'Borda Urbana Parauapebas — Bairro Cidade Jardim',
        'borda_urbana',
        95.00,
        -6.0640000,
        -49.8725000,
        '{"type":"Polygon","coordinates":[[[-49.8775,-6.0590],[-49.8670,-6.0590],[-49.8670,-6.0695],[-49.8775,-6.0695],[-49.8775,-6.0590]]]}'::jsonb,
        'Zona sensível urbana',
        76.10,
        'Bom'
    );

SELECT setval('areas_monitoradas_id_seq', (SELECT MAX(id) FROM areas_monitoradas));

INSERT INTO limites_config (id, tipo_sensor, indicador, unidade, valor_ideal, limite_atencao, limite_alerta, sla_atencao_horas, sla_alerta_horas) VALUES
    (1, 'turbidez', 'Turbidez Hídrica (Água)', 'NTU', 15.00, 40.00, 100.00, 18, 4),
    (2, 'qualidade_ar', 'Material Particulado / Poeira (PM10)', 'µg/m³', 35.00, 80.00, 150.00, 16, 4),
    (3, 'ruido', 'Pressão Sonora / Ruído Operacional', 'dB', 52.00, 70.00, 85.00, 24, 6),
    (4, 'temperatura_foco', 'Temperatura Superficial / Foco Térmico', '°C', 31.00, 45.00, 60.00, 8, 2);

SELECT setval('limites_config_id_seq', (SELECT MAX(id) FROM limites_config));

INSERT INTO sensores (id, codigo, nome, area_id, tipo_sensor, latitude, longitude, bateria_pct, status_operacional, intervalo_segundos, ultima_leitura_em, ultimo_valor, ultima_classificacao, firmware, ativo) VALUES
    (1, 'SNS-HID-101', 'Sonda Multiparamétrica Rio Parauapebas #01', 5, 'turbidez', -6.0675000, -49.8895000, 91.50, 'Online', 30, NOW() - INTERVAL '2 minutes', 118.40, 'Alerta', 'v2.4.1-carajas', TRUE),
    (2, 'SNS-HID-102', 'Sonda Hidrológica Igarapé Gelado Norte', 1, 'turbidez', -6.0442000, -49.9238000, 96.20, 'Online', 30, NOW() - INTERVAL '1 minute', 18.60, 'Normal', 'v2.4.1-carajas', TRUE),
    (3, 'SNS-AIR-201', 'Estação PM10 Frente de Lavra N5-Leste', 4, 'qualidade_ar', -6.0538000, -49.8841000, 84.00, 'Online', 25, NOW() - INTERVAL '1 minute', 162.80, 'Alerta', 'v2.5.0-air', TRUE),
    (4, 'SNS-AIR-202', 'Monitor Atmosférico Borda Cidade Jardim', 6, 'qualidade_ar', -6.0635000, -49.8742000, 93.40, 'Online', 30, NOW() - INTERVAL '2 minutes', 58.20, 'Normal', 'v2.5.0-air', TRUE),
    (5, 'SNS-NOI-301', 'Decibelímetro Britador Primário N5', 4, 'ruido', -6.0559000, -49.8868000, 78.90, 'Online', 25, NOW() - INTERVAL '1 minute', 78.50, 'Atencao', 'v2.3.8-acust', TRUE),
    (6, 'SNS-NOI-302', 'Barreira Acústica Perímetro Urbano', 6, 'ruido', -6.0652000, -49.8758000, 89.10, 'Online', 30, NOW() - INTERVAL '2 minutes', 56.40, 'Normal', 'v2.3.8-acust', TRUE),
    (7, 'SNS-THM-401', 'Câmera Infravermelha Borda Reserva APA', 1, 'temperatura_foco', -6.0488000, -49.9142000, 88.70, 'Online', 20, NOW() - INTERVAL '1 minute', 66.50, 'Alerta', 'v3.0.2-fire', TRUE),
    (8, 'SNS-THM-402', 'Sensor Térmico Talhão N4-Sul', 2, 'temperatura_foco', -6.0578000, -49.9022000, 95.00, 'Online', 30, NOW() - INTERVAL '2 minutes', 33.40, 'Normal', 'v3.0.2-fire', TRUE),
    (9, 'SNS-THM-403', 'Sentinela Térmico Pilha Estéril PE-02', 3, 'temperatura_foco', -6.0706000, -49.9125000, 90.30, 'Online', 30, NOW() - INTERVAL '2 minutes', 47.80, 'Atencao', 'v3.0.2-fire', TRUE),
    (10, 'SNS-HID-103', 'Piezômetro Drenagem Cava N4 (Sem Sinal)', 2, 'turbidez', -6.0609000, -49.9055000, 4.00, 'Offline', 30, NOW() - INTERVAL '48 minutes', 29.10, 'Normal', 'v2.1.0-legacy', TRUE);

SELECT setval('sensores_id_seq', (SELECT MAX(id) FROM sensores));

INSERT INTO leituras_telemetria (sensor_id, area_id, tipo_sensor, valor, unidade, bateria_pct, latitude, longitude, classificacao, distancia_borda_m, origem, metadados, lido_em) VALUES

    (1, 5, 'turbidez', 28.40, 'NTU', 93.0, -6.0675000, -49.8895000, 'Normal', 1920.50, 'seed', '{"clima":"Estavel"}'::jsonb, NOW() - INTERVAL '6 hours'),
    (1, 5, 'turbidez', 46.80, 'NTU', 92.6, -6.0675000, -49.8895000, 'Atencao', 1920.50, 'seed', '{"clima":"Chuva moderada"}'::jsonb, NOW() - INTERVAL '4 hours'),
    (1, 5, 'turbidez', 82.10, 'NTU', 92.1, -6.0675000, -49.8895000, 'Atencao', 1920.50, 'seed', '{"clima":"Chuva intensa"}'::jsonb, NOW() - INTERVAL '2 hours'),
    (1, 5, 'turbidez', 118.40, 'NTU', 91.5, -6.0675000, -49.8895000, 'Alerta', 1920.50, 'seed', '{"clima":"Escoamento superficial"}'::jsonb, NOW() - INTERVAL '2 minutes'),
    (2, 1, 'turbidez', 16.20, 'NTU', 96.5, -6.0442000, -49.9238000, 'Normal', 6090.00, 'seed', '{"clima":"Estavel"}'::jsonb, NOW() - INTERVAL '3 hours'),
    (2, 1, 'turbidez', 18.60, 'NTU', 96.2, -6.0442000, -49.9238000, 'Normal', 6090.00, 'seed', '{"clima":"Estavel"}'::jsonb, NOW() - INTERVAL '1 minute'),

    (3, 4, 'qualidade_ar', 68.50, 'µg/m³', 85.4, -6.0538000, -49.8841000, 'Normal', 1715.20, 'seed', '{"vento_kmh":12}'::jsonb, NOW() - INTERVAL '5 hours'),
    (3, 4, 'qualidade_ar', 96.40, 'µg/m³', 84.9, -6.0538000, -49.8841000, 'Atencao', 1715.20, 'seed', '{"vento_kmh":19}'::jsonb, NOW() - INTERVAL '3 hours'),
    (3, 4, 'qualidade_ar', 134.00, 'µg/m³', 84.4, -6.0538000, -49.8841000, 'Atencao', 1715.20, 'seed', '{"vento_kmh":24}'::jsonb, NOW() - INTERVAL '1 hour'),
    (3, 4, 'qualidade_ar', 162.80, 'µg/m³', 84.0, -6.0538000, -49.8841000, 'Alerta', 1715.20, 'seed', '{"vento_kmh":28}'::jsonb, NOW() - INTERVAL '1 minute'),
    (4, 6, 'qualidade_ar', 52.10, 'µg/m³', 93.8, -6.0635000, -49.8742000, 'Normal', 185.00, 'seed', '{"vento_kmh":10}'::jsonb, NOW() - INTERVAL '2 hours'),
    (4, 6, 'qualidade_ar', 58.20, 'µg/m³', 93.4, -6.0635000, -49.8742000, 'Normal', 185.00, 'seed', '{"vento_kmh":11}'::jsonb, NOW() - INTERVAL '2 minutes'),

    (5, 4, 'ruido', 64.20, 'dB', 79.8, -6.0559000, -49.8868000, 'Normal', 1820.00, 'seed', '{"turno":"Manha"}'::jsonb, NOW() - INTERVAL '5 hours'),
    (5, 4, 'ruido', 74.80, 'dB', 79.3, -6.0559000, -49.8868000, 'Atencao', 1820.00, 'seed', '{"turno":"Tarde"}'::jsonb, NOW() - INTERVAL '2 hours'),
    (5, 4, 'ruido', 78.50, 'dB', 78.9, -6.0559000, -49.8868000, 'Atencao', 1820.00, 'seed', '{"turno":"Operacao britador"}'::jsonb, NOW() - INTERVAL '1 minute'),
    (6, 6, 'ruido', 54.00, 'dB', 89.4, -6.0652000, -49.8758000, 'Normal', 380.00, 'seed', '{"turno":"Tarde"}'::jsonb, NOW() - INTERVAL '2 hours'),
    (6, 6, 'ruido', 56.40, 'dB', 89.1, -6.0652000, -49.8758000, 'Normal', 380.00, 'seed', '{"turno":"Tarde"}'::jsonb, NOW() - INTERVAL '2 minutes'),

    (7, 1, 'temperatura_foco', 34.20, '°C', 89.6, -6.0488000, -49.9142000, 'Normal', 4910.40, 'seed', '{"umidade_pct":62}'::jsonb, NOW() - INTERVAL '4 hours'),
    (7, 1, 'temperatura_foco', 49.50, '°C', 89.1, -6.0488000, -49.9142000, 'Atencao', 4910.40, 'seed', '{"umidade_pct":38}'::jsonb, NOW() - INTERVAL '90 minutes'),
    (7, 1, 'temperatura_foco', 66.50, '°C', 88.7, -6.0488000, -49.9142000, 'Alerta', 4910.40, 'seed', '{"umidade_pct":27,"anomalia":"Foco termico borda leste APA"}'::jsonb, NOW() - INTERVAL '1 minute'),
    (8, 2, 'temperatura_foco', 33.40, '°C', 95.0, -6.0578000, -49.9022000, 'Normal', 3355.00, 'seed', '{"umidade_pct":65}'::jsonb, NOW() - INTERVAL '2 minutes'),
    (9, 3, 'temperatura_foco', 47.80, '°C', 90.3, -6.0706000, -49.9125000, 'Atencao', 4485.00, 'seed', '{"umidade_pct":41}'::jsonb, NOW() - INTERVAL '2 minutes');

INSERT INTO alertas (id, leitura_id, sensor_id, area_id, nivel, titulo, mensagem, valor_detectado, limite_referencia, unidade, distancia_borda_m, status, gerado_em) VALUES
    (
        1,
        4,
        1,
        5,
        'Alerta',
        'Pico Crítico de Turbidez — Rio Parauapebas',
        'Sensor SNS-HID-101 registrou 118.40 NTU (limite crítico: 100.00 NTU) na Estação Hídrica Rio Parauapebas.',
        118.40,
        100.00,
        'NTU',
        1920.50,
        'Em tratativa',
        NOW() - INTERVAL '35 minutes'
    ),
    (
        2,
        10,
        3,
        4,
        'Alerta',
        'Excesso de Material Particulado PM10 — Lavra N5',
        'Sensor SNS-AIR-201 detectou 162.80 µg/m³ na Frente de Lavra Serra Norte N5 (limite: 150.00 µg/m³).',
        162.80,
        150.00,
        'µg/m³',
        1715.20,
        'Ativo',
        NOW() - INTERVAL '18 minutes'
    ),
    (
        3,
        20,
        7,
        1,
        'Alerta',
        'Foco Térmico Detectado — Reserva Igarapé Gelado',
        'Câmera SNS-THM-401 identificou foco de calor de 66.50 °C na borda leste da Reserva APA (a 4.910 m da borda urbana).',
        66.50,
        60.00,
        '°C',
        4910.40,
        'Ativo',
        NOW() - INTERVAL '12 minutes'
    ),
    (
        4,
        NULL,
        10,
        2,
        'Watchdog',
        'Watchdog IoT: Sensor Offline (SNS-HID-103)',
        'Piezômetro Drenagem Cava N4 está sem comunicação há mais de 45 minutos e bateria crítica (4%).',
        4.00,
        15.00,
        '%',
        3680.00,
        'Ativo',
        NOW() - INTERVAL '25 minutes'
    );

SELECT setval('alertas_id_seq', (SELECT MAX(id) FROM alertas));

INSERT INTO acoes_corretivas (id, alerta_id, area_id, responsavel_id, responsavel_nome, titulo, descricao, prioridade, status, prazo_sla, validado_gestor, criado_em, atualizado_em) VALUES
    (
        1,
        1,
        5,
        1,
        'Carlos Silva',
        'Contenção de Sedimentos — Bacia Sul Rio Parauapebas',
        'Inspeção imediata da bacia de decantação, reforço de manta geotêxtil e coleta de contraprova de turbidez a jusante.',
        'Critica',
        'Em curso',
        NOW() + INTERVAL '3 hours 25 minutes',
        FALSE,
        NOW() - INTERVAL '35 minutes',
        NOW() - INTERVAL '15 minutes'
    ),
    (
        2,
        2,
        4,
        4,
        'Juliana Paraense',
        'Umectação Intensiva de Vias — Frente de Lavra N5',
        'Acionar frota de caminhões-pipa nas rampas Leste e reduzir velocidade de tráfego pesado até estabilização do PM10 abaixo de 80 µg/m³.',
        'Critica',
        'Pendente',
        NOW() + INTERVAL '3 hours 42 minutes',
        FALSE,
        NOW() - INTERVAL '18 minutes',
        NOW() - INTERVAL '18 minutes'
    ),
    (
        3,
        3,
        1,
        1,
        'Carlos Silva',
        'Deslocamento de Brigada Florestal — Borda APA Igarapé Gelado',
        'Verificar foco térmico georreferenciado em (-6.0488, -49.9142), abrir aceiro preventivo e monitorar direção do vento.',
        'Critica',
        'Pendente',
        NOW() + INTERVAL '1 hour 48 minutes',
        FALSE,
        NOW() - INTERVAL '12 minutes',
        NOW() - INTERVAL '12 minutes'
    ),
    (
        4,
        4,
        2,
        4,
        'Juliana Paraense',
        'Manutenção de Campo — Substituição Painel/Bateria SNS-HID-103',
        'Vistoriar módulo LoRaWAN e bateria solar do sensor SNS-HID-103 na Cava Desativada N4-Sul.',
        'Alta',
        'Pendente',
        NOW() + INTERVAL '8 hours',
        FALSE,
        NOW() - INTERVAL '25 minutes',
        NOW() - INTERVAL '25 minutes'
    );

SELECT setval('acoes_corretivas_id_seq', (SELECT MAX(id) FROM acoes_corretivas));

INSERT INTO acao_timeline (acao_id, usuario_id, autor_nome, autor_perfil, tipo_evento, status_anterior, status_novo, comentario, registrado_em) VALUES
    (1, NULL, 'Motor IoT EcoMining', 'sistema', 'ABERTURA_AUTOMATICA', NULL, 'Pendente', 'Ação corretiva aberta automaticamente após leitura de 118.40 NTU no sensor SNS-HID-101 (SLA: 4h).', NOW() - INTERVAL '35 minutes'),
    (1, 2, 'Marina Andrade', 'gestor', 'DELEGACAO_GESTOR', 'Pendente', 'Pendente', 'Prioridade confirmada como Crítica. Delegado ao técnico Carlos Silva para inspeção imediata na drenagem.', NOW() - INTERVAL '28 minutes'),
    (1, 1, 'Carlos Silva', 'tecnico', 'ACEITE_TECNICO', 'Pendente', 'Em curso', 'Equipe em deslocamento para a Estação Hídrica Rio Parauapebas com kit multiparâmetro portátil e barreiras de silte.', NOW() - INTERVAL '15 minutes'),
    (2, NULL, 'Motor IoT EcoMining', 'sistema', 'ABERTURA_AUTOMATICA', NULL, 'Pendente', 'Ação corretiva aberta automaticamente por desvio de PM10 (162.80 µg/m³) na Lavra N5 (SLA: 4h).', NOW() - INTERVAL '18 minutes'),
    (3, NULL, 'Motor IoT EcoMining', 'sistema', 'ABERTURA_AUTOMATICA', NULL, 'Pendente', 'Alerta térmico de 66.50 °C detectado próximo à Reserva Igarapé Gelado. SLA emergencial de 2h acionado.', NOW() - INTERVAL '12 minutes'),
    (4, NULL, 'Watchdog IoT', 'sistema', 'ABERTURA_AUTOMATICA', NULL, 'Pendente', 'Sensor SNS-HID-103 marcado como Offline pelo Watchdog (sem telemetria há 48 min, bateria 4%).', NOW() - INTERVAL '25 minutes');

INSERT INTO talhoes_reflorestamento (id, area_id, nome_talhao, area_plantada_ha, especies_nativas, qtd_mudas, taxa_sobrevivencia_pct, data_plantio, status_manejo, geojson) VALUES
    (
        1,
        2,
        'Talhão N4-A (Encosta Norte)',
        31.50,
        'Castanheira-do-pará (Bertholletia excelsa), Ipê-amarelo, Paricá, Jatobá',
        34650,
        94.20,
        '2025-11-18',
        'Cobertura consolidada',
        '{"type":"Polygon","coordinates":[[[-49.9085,-6.0545],[-49.9015,-6.0545],[-49.9015,-6.0585],[-49.9085,-6.0585],[-49.9085,-6.0545]]]}'::jsonb
    ),
    (
        2,
        2,
        'Talhão N4-B (Borda Leste)',
        21.00,
        'Açaí-do-pará, Ingazeira, Sumaúma, Cumaru-ferro',
        23100,
        91.50,
        '2026-02-10',
        'Em desenvolvimento',
        '{"type":"Polygon","coordinates":[[[-49.9012,-6.0550],[-49.8984,-6.0550],[-49.8984,-6.0622],[-49.9012,-6.0622],[-49.9012,-6.0550]]]}'::jsonb
    ),
    (
        3,
        3,
        'Talhão PE02-Sul (Bioengenharia)',
        33.50,
        'Mogno-brasileiro, Andiroba, Copaíba, Embaúba',
        36850,
        89.80,
        '2026-04-22',
        'Monitoramento de mudas',
        '{"type":"Polygon","coordinates":[[[-49.9180,-6.0680],[-49.9095,-6.0680],[-49.9095,-6.0738],[-49.9180,-6.0738],[-49.9180,-6.0680]]]}'::jsonb
    );

SELECT setval('talhoes_reflorestamento_id_seq', (SELECT MAX(id) FROM talhoes_reflorestamento));

INSERT INTO vistorias_reflorestamento (talhao_id, usuario_id, tecnico_nome, taxa_sobrevivencia_pct, altura_media_cm, observacoes, data_vistoria) VALUES
    (1, 1, 'Carlos Silva', 94.20, 148.50, 'Excelente fechamento de dossel inicial do Paricá; mudas de Castanheira sem ataque de formigas cortadeiras.', NOW() - INTERVAL '5 days'),
    (2, 4, 'Juliana Paraense', 91.50, 92.00, 'Realizado coroamento e adubação orgânica de cobertura em 120 berços da borda leste.', NOW() - INTERVAL '2 days'),
    (3, 1, 'Carlos Silva', 89.80, 68.40, 'Hidrossemeadura estabilizando talude da pilha PE-02; recomendado replantio pontual de 85 mudas de Andiroba.', NOW() - INTERVAL '1 day');

INSERT INTO auditoria_logs (usuario_id, usuario_nome, usuario_perfil, modulo, acao, detalhes, ip_origem, criado_em) VALUES
    (3, 'Rafael Monteiro', 'admin', 'SISTEMA', 'INICIALIZACAO_PARQUE_IOT', '{"sensores_ativos":10,"regiao":"Parauapebas/Carajás"}'::jsonb, '127.0.0.1', NOW() - INTERVAL '2 hours'),
    (2, 'Marina Andrade', 'gestor', 'LIMITES', 'CALIBRACAO_SLA_AMBIENTAL', '{"turbidez_alerta":100,"sla_foco_termico_h":2}'::jsonb, '172.18.0.1', NOW() - INTERVAL '1 hour'),
    (1, 'Carlos Silva', 'tecnico', 'ACOES_CORRETIVAS', 'ACEITE_INCIDENTE', '{"acao_id":1,"status_novo":"Em curso"}'::jsonb, '172.18.0.1', NOW() - INTERVAL '15 minutes');

INSERT INTO acao_checklist_itens (acao_id, codigo_item, descricao, obrigatorio, concluido, concluido_por, concluido_em) VALUES
    (1, 'TURB_01', 'Inspeção física da bacia de contenção e barreiras de silte', TRUE, TRUE, 'Carlos Silva', NOW() - INTERVAL '14 minutes'),
    (1, 'TURB_02', 'Reforço de manta geotêxtil no canal de drenagem pluvial', TRUE, FALSE, NULL, NULL),
    (1, 'TURB_03', 'Coleta de contraprova de água a jusante (< 40 NTU)', TRUE, FALSE, NULL, NULL),
    (2, 'AR_01', 'Aspersão / umectação intensiva de via operacional acionada', TRUE, FALSE, NULL, NULL),
    (2, 'AR_02', 'Inspeção visual dos aspersores de britagem realizada', TRUE, FALSE, NULL, NULL),
    (2, 'AR_03', 'Redução temporária de velocidade de caminhões fora-de-estrada', TRUE, FALSE, NULL, NULL),
    (3, 'FOCO_01', 'Brigada florestal mobilizada e posicionada no local', TRUE, FALSE, NULL, NULL),
    (3, 'FOCO_02', 'Aceiro preventivo aberto e perímetro térmico contido', TRUE, FALSE, NULL, NULL),
    (3, 'FOCO_03', 'Rescaldo e aferição termográfica abaixo de 40 °C confirmados', TRUE, FALSE, NULL, NULL),
    (4, 'WDG_01', 'Inspeção do painel solar e tensão do banco LiFePO4', TRUE, FALSE, NULL, NULL),
    (4, 'WDG_02', 'Teste de conectividade rádio LoRaWAN e reenvio de heartbeat', TRUE, FALSE, NULL, NULL)
ON CONFLICT (acao_id, codigo_item) DO NOTHING;

INSERT INTO notificacoes_log (alerta_id, acao_id, usuario_destino_id, perfil_destino, tipo_registro, canal, destinatario, titulo, payload_resumo, status_envio, lida, criado_em) VALUES
    (1, 1, 1, 'tecnico', 'interna', 'SINO_WEB', 'Carlos Silva (Técnico)', 'Alerta Crítico: Turbidez 118.40 NTU', 'Ação #1 atribuída na Estação Hídrica Rio Parauapebas (SLA: 4h).', 'Entregue', FALSE, NOW() - INTERVAL '35 minutes'),
    (1, 1, NULL, 'gestor', 'externa', 'EMAIL', 'gestor@ecomining.com.br', '[EcoMining Crítico] Turbidez Rio Parauapebas', '{"sensor":"SNS-HID-101","valor":118.4,"unidade":"NTU","sla_h":4}', 'Simulado/Enviado', TRUE, NOW() - INTERVAL '35 minutes'),
    (1, 1, NULL, 'tecnico', 'externa', 'WHATSAPP', '+55-94-99100-2040 (Plantão Hídrico)', 'Disparo WhatsApp Plantão', 'ALERTA: SNS-HID-101 atingiu 118.4 NTU no Rio Parauapebas. Verificar bacia sul.', 'Simulado/Enviado', TRUE, NOW() - INTERVAL '35 minutes'),
    (2, 2, 4, 'tecnico', 'interna', 'SINO_WEB', 'Juliana Paraense (Técnico)', 'Alerta Crítico: PM10 162.80 µg/m³', 'Ação #2 aberta automaticamente na Frente de Lavra N5 (SLA: 4h).', 'Entregue', FALSE, NOW() - INTERVAL '18 minutes'),
    (2, 2, NULL, 'gestor', 'externa', 'WEBHOOK', 'https://hooks.ecomining.local/brigada-ar', 'Webhook Automação Aspersores N5', '{"evento":"ALERTA_PM10","sensor":"SNS-AIR-201","valor":162.8,"acao_id":2}', 'Simulado/Enviado', TRUE, NOW() - INTERVAL '18 minutes'),
    (3, 3, 1, 'tecnico', 'interna', 'SINO_WEB', 'Equipe de Campo & Gestão', 'Foco Térmico 66.50 °C — Reserva APA', 'Câmera SNS-THM-401 detectou calor a 4.910 m da borda urbana. SLA emergencial 2h.', 'Entregue', FALSE, NOW() - INTERVAL '12 minutes'),
    (3, 3, NULL, 'gestor', 'externa', 'WHATSAPP', '+55-94-99199-0193 (Brigada Florestal Carajás)', 'Acionamento Brigada Queimada', 'EMERGÊNCIA TÉRMICA: 66.5°C em (-6.0488, -49.9142) - Borda Reserva Igarapé Gelado.', 'Simulado/Enviado', TRUE, NOW() - INTERVAL '12 minutes'),
    (3, 3, NULL, 'admin', 'externa', 'WEBHOOK', 'https://hooks.defesacivil.pa.gov.br/simulado', 'Webhook Defesa Civil / Brigada', '{"alerta_id":3,"temp_c":66.5,"dist_borda_urbana_m":4910.4}', 'Simulado/Enviado', TRUE, NOW() - INTERVAL '12 minutes');

INSERT INTO leituras_telemetria (sensor_id, area_id, tipo_sensor, valor, unidade, bateria_pct, latitude, longitude, classificacao, distancia_borda_m, origem, metadados, lido_em) VALUES
    (7, 1, 'temperatura_foco', 31.50, '°C', 94.0, -6.0510000, -49.9185000, 'Normal', 5380.00, 'seed', '{"replay":"t-22h"}'::jsonb, NOW() - INTERVAL '22 hours'),
    (7, 1, 'temperatura_foco', 35.80, '°C', 93.2, -6.0504000, -49.9170000, 'Normal', 5210.00, 'seed', '{"replay":"t-18h"}'::jsonb, NOW() - INTERVAL '18 hours'),
    (7, 1, 'temperatura_foco', 46.90, '°C', 92.0, -6.0498000, -49.9158000, 'Atencao', 5080.00, 'seed', '{"replay":"t-14h"}'::jsonb, NOW() - INTERVAL '14 hours'),
    (7, 1, 'temperatura_foco', 54.20, '°C', 90.8, -6.0493000, -49.9150000, 'Atencao', 4995.00, 'seed', '{"replay":"t-10h"}'::jsonb, NOW() - INTERVAL '10 hours'),
    (1, 5, 'turbidez', 22.10, 'NTU', 95.0, -6.0675000, -49.8895000, 'Normal', 1920.50, 'seed', '{"replay":"t-20h"}'::jsonb, NOW() - INTERVAL '20 hours'),
    (1, 5, 'turbidez', 34.50, 'NTU', 94.1, -6.0675000, -49.8895000, 'Normal', 1920.50, 'seed', '{"replay":"t-12h"}'::jsonb, NOW() - INTERVAL '12 hours'),
    (3, 4, 'qualidade_ar', 54.00, 'µg/m³', 88.0, -6.0538000, -49.8841000, 'Normal', 1715.20, 'seed', '{"replay":"t-16h"}'::jsonb, NOW() - INTERVAL '16 hours'),
    (3, 4, 'qualidade_ar', 84.50, 'µg/m³', 86.5, -6.0538000, -49.8841000, 'Atencao', 1715.20, 'seed', '{"replay":"t-8h"}'::jsonb, NOW() - INTERVAL '8 hours');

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
