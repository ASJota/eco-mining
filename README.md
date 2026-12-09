# EcoMining — Monitoramento Ambiental e Reflorestamento na Mineração

Aplicação web completa para monitoramento ambiental, controle de focos de queimada, gestão de ações corretivas e cálculo de reflorestamento em áreas minerárias na região de **Parauapebas - PA / Carajás**.

## Stack Tecnológica
- **Backend:** PHP 8+ (API REST JSON com PDO e prepared statements)
- **Banco de Dados:** MySQL / MariaDB (compatível com XAMPP / phpMyAdmin)
- **Frontend:** HTML5, Tailwind CSS (CDN), JavaScript (`fetch` API), Leaflet.js + Leaflet.draw, Chart.js

## Estrutura de Pastas
- `config/database.php` — Conexão PDO MySQL/MariaDB, sessões e helpers compartilhados.
- `database/init.sql` — Criação do banco `ecomining`, tabelas e dados iniciais de demonstração.
- `api/auth.php` — Login/logout com sessão PHP e `password_verify` (`tecnico` e `gestor`).
- `api/dashboard.php` — KPIs, dados geoespaciais do mapa, últimos registros e limites.
- `api/areas.php` — CRUD de áreas monitoradas (`operacional`, `desativada`, `reserva`, `ponto_coleta`).
- `api/reflorestamento.php` — Cadastro de talhões e cálculo automático de percentual reflorestado `(SUM(area_plantada_ha) / area_total_ha) * 100`.
- `api/medicoes.php` — Registro e filtragem de medições e focos de queimada com classificação automática (`Normal`, `Atencao`, `Alerta`).
- `api/limites.php` — Limites configuráveis e endpoint de simulação histórica sem alteração dos registros gravados.
- `api/acoes.php` — Listagem de alertas ativos e gestão de ações corretivas (`Pendente`, `Em curso`, `Concluida`).
- `api/exportar.php` — Exportação e importação em massa via CSV.
- `public/login.html`, `public/index.html`, `public/css/style.css`, `public/js/app.js` — Interface web completa.

## Contas de Demonstração (Senha: `123456`)
- **Técnico:** `tecnico@ecomining.com.br`
- **Gestor:** `gestor@ecomining.com.br`

## Como Executar
1. Importe `database/init.sql` no MySQL/MariaDB (via phpMyAdmin ou `mysql`).
2. Configure `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASS` se diferentes do padrão XAMPP (`127.0.0.1:3306`, banco `ecomining`, usuário `root`, senha vazia).
3. Inicie o servidor PHP na raiz do projeto:
   ```bash
   php -S localhost:8000
   ```
4. Acesse `http://localhost:8000/public/login.html`.
