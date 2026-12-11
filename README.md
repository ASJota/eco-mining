# EcoMining — Monitoramento Ambiental e Reflorestamento 

Plataforma web open-source para **monitoramento ambiental automatizado via telemetria IoT simulada**, **geofencing de focos térmicos**, **automação de ações corretivas com SLA** e **gestão de recuperação florestal com espécies nativas amazônicas** na região minerária de **Parauapebas / Serra dos Carajás (PA)**.

---

## Como Subir o Projeto com um Único Comando

Certifique-se de ter o **Docker** e o **Docker Compose** instalados e execute na raiz do projeto:

```bash
docker compose up -d --build
```

Na primeira execução, o container PostgreSQL aplica automaticamente o schema completo (`database/init.sql`) e a carga inicial de Parauapebas/Carajás (`database/seed.sql`), enquanto o daemon `ecomining_iot_daemon` inicia o envio contínuo de telemetria realista para `POST /api/telemetria`.

### Endereços de Acesso
- **Aplicação Web EcoMining:** http://localhost:8081
- **API REST IoT (Healthcheck):** http://localhost:8081/api/health
- **pgAdmin 4 (Gerenciador PostgreSQL):** http://localhost:5050
- **PostgreSQL (acesso externo opcional):** `localhost:5433` (internamente entre containers: `db:5432`)

---

## Credenciais de Acesso (RBAC — 3 Níveis)

| Perfil | E-mail | Senha | Permissões Principais |
| :--- | :--- | :--- | :--- |
| **Técnico** | `tecnico@ecomining.com.br` | `123456` | Dashboard, Mapa, Central IoT, aceite/evolução de Ações Corretivas (`Pendente` → `Em curso` → `Concluída`) com diário de bordo imutável e registro de talhões/vistorias florestais. |
| **Gestor** | `gestor@ecomining.com.br` | `123456` | Tudo do Técnico + CRUD de Áreas Monitoradas/Polígonos, parametrização de Limites e SLAs, delegação/homologação de Ações Corretivas e Relatórios/Auditoria (CSV/PDF). |
| **Admin** | `admin@ecomining.com.br` | `123456` | Tudo do Gestor + CRUD completo de Usuários/Perfis, provisionamento do Parque de Sensores Virtuais, **Console Simulador de Cenários Ao Vivo** e logs do sistema. |
| Perfil | Usuário | E-mail | Senha | Permissões Principais |
| :--- | :--- | :--- | :--- | :--- |
| **Técnico** | Carlos Silva | `carlos.silva@ecomining.com.br` | `Carlos@2026` | Dashboard, Mapa, Central IoT, aceite/evolução de Ações Corretivas (`Pendente` → `Em curso` → `Concluída`) com diário de bordo imutável e registro de talhões/vistorias florestais. |
| **Técnico** | Juliana Paraense | `juliana.paraense@ecomining.com.br` | `Juliana@26` | Mesmo nível operacional do Técnico para atuação em campo e vistorias florestais. |
| **Gestor** | Marina Andrade | `marina.andrade@ecomining.com.br` | `Marina@2026` | Tudo do Técnico + CRUD de Áreas Monitoradas/Polígonos, parametrização de Limites e SLAs, delegação/homologação de Ações Corretivas e Relatórios/Auditoria (CSV/PDF). |
| **Admin** | Fernanda Sousa | `fernanda.sousa@ecomining.com.br` | `Fernanda@26` | Tudo do Gestor + CRUD completo de Usuários/Perfis, provisionamento do Parque de Sensores Virtuais, **Console Simulador de Cenários Ao Vivo** e logs do sistema. |

> **Credenciais do pgAdmin 4 (`http://localhost:5050`):**
> - **Login:** `admin@ecomining.com.br` | **Senha:** `admin123`
> - **Host interno do banco:** `db` | **Porta:** `5432` | **Banco:** `ecomining` | **Usuário:** `ecomining_user` | **Senha:** `ecomining_secret`

---

## Arquitetura do Projeto

```text
ecomining/
├── backend/
│   └── src/
│       ├── Config/          # Conexão PDO PostgreSQL, Env, Autoloader PSR-4, FrontController e Daemon CLI
│       ├── Domain/          # Entidades OO (Usuario, Area, Sensor, Leitura, Alerta, AcaoCorretiva, Talhao)
│       ├── Repository/      # Persistência SQL segura com Prepared Statements (PostgreSQL + JSONB)
│       ├── Service/         # Regras de negócio (TelemetriaIngestor, ClassificadorRisco, SimuladorAmbiental, GeoCalculo, AuthService)
│       └── Controller/      # Controladores RESTful protegidos por RBAC
├── database/
│   ├── init.sql             # DDL completo PostgreSQL (tabelas, FKs, índices e trigger de timeline imutável)
│   ├── seed.sql             # Carga inicial (3 perfis RBAC, áreas de Carajás/Parauapebas, 10 sensores e séries históricas)
│   └── migration_v2.sql     # Migração incremental v2 (notificacoes_log, acao_checklist_itens e acao_evidencias)
├── frontend/
│   ├── assets/
│   │   ├── css/             # Sistema de design CSS3 modular, responsivo e otimizado para impressão/PDF
│   │   └── js/              # Módulos ES6 puros (fetch REST, auto-sync em tempo real, Leaflet.js e Chart.js)
│   └── pages/               # 9 telas HTML5 organizadas por módulo operacional
├── .gitignore
├── docker-compose.yml       # Orquestração (app PHP 8.2/Apache + db PostgreSQL 16 + daemon IoT + pgAdmin 4)
├── Dockerfile               # Imagem PHP 8.2-apache com pdo_pgsql, rewrite e isolamento do código-fonte
└── README.md
```

---

## Destaques Técnicos da Evolução IoT

1. **Barramento REST de Telemetria (`POST /api/telemetria`):**
   Ingestão individual ou em lote de sensores virtuais (`turbidez`, `qualidade_ar`, `ruido`, `temperatura_foco`). Exemplo de teste externo via `curl`:
   ```bash
   curl -X POST http://localhost:8081/api/telemetria \
     -H "Content-Type: application/json" \
     -H "X-IoT-Token: ecomining-iot-carajas-token" \
     -d '{"codigo":"SNS-HID-101","valor":142.8,"bateria_pct":89.5}'
   ```
2. **Automação Completa de Incidentes & IQA:**
   - Classifica automaticamente cada leitura (`Normal`, `Atencao`, `Alerta`).
   - Em desvios, abre automaticamente o **Alerta** e a **Ação Corretiva** com prazo **SLA** calculado, registrando o evento inicial na **Timeline Imutável** (protegida por trigger no PostgreSQL contra edições retroativas).
   - Recalcula o **Índice de Qualidade Ambiental (IQA 0–100)** da área monitorada.
   - Executa o **Watchdog IoT** para sinalizar sensores `Offline` (falta de comunicação ou bateria crítica).
3. **Geofencing & Distância Geodésica (Haversine):**
   Calcula em metros a distância entre focos térmicos/queimadas e zonas sensíveis como a **Borda Urbana de Parauapebas (Cidade Jardim)** e a **Reserva Florestal Igarapé Gelado (APA)**.
4. **Console Simulador de Cenários (Admin):**
   Permite injetar anomalias ao vivo com 1 clique durante apresentações (pico de turbidez no rio, foco de calor na borda urbana, detonação na Lavra N5, falha Watchdog ou normalização completa do parque).
5. **Comparativo de Desempenho entre Áreas & MTTR (`GET /api/dashboard/comparativo`):**
   - **Gestor/Admin:** Compara múltiplas áreas lado a lado (evolução do IQA, alertas por severidade, % reflorestado e **MTTR** da equipe).
   - **Técnico:** Visualiza apenas indicadores operacionais isolados da área selecionada.
6. **Central de Notificações & Disparo Externo Simulado (`NotificacaoService`):**
   Sino global no cabeçalho com alertas em tempo real (*toasts*) e simulação automática de envios externos (*E-mail*, *WhatsApp* e *Webhook*) auditáveis em alertas críticos.
7. **Checklist Digital Dinâmico & Evidências Fotográficas:**
   Trava a transição de Ações Corretivas para `Concluída` até que 100% do checklist específico da ocorrência esteja preenchido e ao menos 1 foto (`jpg/png/webp`) seja anexada no volume persistente `backend/uploads/evidencias/`.
8. **Modo Replay de Crise 24h (`GET /api/telemetria/replay`):**
   Barra temporal interativa (*Play/Pause*, `1x/2x` e *slider*) sobre o mapa Leaflet.js animando hora a hora a evolução dos sensores e a aproximação de focos térmicos.

---

## Comandos Úteis

```bash
# Ver logs em tempo real do servidor e do simulador IoT
docker compose logs -f app iot_simulator

# Parar os containers mantendo os dados persistidos
docker compose down

# Aplicar migration_v2.sql manualmente caso o volume PostgreSQL ja exista de uma execucao anterior
docker exec -i ecomining_db psql -U ecomining_user -d ecomining < database/migration_v2.sql

# Reiniciar o banco do zero reaplicando init.sql + seed.sql + migration_v2.sql
docker compose down -v
docker compose up -d --build
```
