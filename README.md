# EcoMining

**EcoMining** é um sistema web de monitoramento ambiental e gestão de reflorestamento para áreas mineradas em Parauapebas/Carajás (PA), desenvolvido em **PHP 8.2**, **PostgreSQL 16**, **Docker Compose** e interface responsiva em **HTML5, CSS3 e JavaScript**.

## Principais funcionalidades

- Controle de acesso .
- Dashboard operacional com mapa interativo, visão KPI consolidada, gráfico de evolução, tabela de ocorrências e exportação em PDF e Excel.
- Gestão de reflorestamento com delimitação de áreas diretamente no mapa, cálculo automático de cobertura reflorestada e registro de vistorias de campo.
- Central de sensores IoT com monitoramento em tempo real, posicionamento no mapa, configuração de parâmetros de SLA e simulador de cenários críticos.
- Alertas e ações corretivas em quadro Kanban (`Pendente`, `Em curso`, `Concluída`) com timeline, checklist obrigatório e upload de evidências fotográficas.
- Auditoria com filtros, paginação e exportação multi-abas em Excel.
- Gestão completa de usuários e perfis.

## Estrutura

```text
ecomining/
├── backend/
│   ├── src/
│   │   ├── Config/         # Conexão 
│   │   ├── Domain/         # Entidades OO
│   │   ├── Repository/     # PostgreSQL com Prepared Statements
│   │   ├── Service/        # Regras de negócio 
│   │   └── Controller/     # Controladores da API 
│   └── uploads/evidencias/ # Armazenamento de evidências fotográficas
├── database/
│   ├── init.sql            # Criação das tabelas, chaves estrangeiras, índices e triggers
│   └── seed.sql            # Dados iniciais 
├── frontend/
│   ├── assets/
│   │   ├── css/            # Estilização responsiva 
│   │   └── js/             # Módulos JS 
│   └── pages/              # Telas HTML5
├── .env.example            # Modelo de variáveis de ambiente 
├── Dockerfile              # Imagem 
└── docker-compose.yml      # PostgreSQL 16 
```

## Como rodar

### Requisitos

- Docker Desktop (ou Docker Compose)
- Porta `8081` livre para a aplicação
- Porta `5433` livre para o PostgreSQL local

### Configuração e execução

Copie o arquivo de variáveis de ambiente (caso ainda não exista `.env`):

```bash
cp .env.example .env
```

Suba tudo com:

```bash
docker compose up -d --build
```

Depois de subir:

- **Sistema (Frontend + Backend):** http://localhost:8081
- **API Healthcheck:** http://localhost:8081/api/health
- **pgAdmin 4:** http://localhost:5050
- **PostgreSQL:** `localhost:5433` (banco `ecomining`, usuário `ecomining_user`)

### Credenciais padrão

- **Admin:** `fernanda@ecomining.com.br` / `123456`
- **Técnico:** `Aryel@ecomining.com.br` / `trembala`

### Comandos úteis

Para parar a aplicação:

```bash
docker compose down
```

Para recriar o banco local do zero:

```bash
docker compose down -v
docker compose up -d --build
```
