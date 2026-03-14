# 💜 CoupleFinance Backend

![NestJS](https://img.shields.io/badge/nestjs-%23E0234E.svg?style=for-the-badge&logo=nestjs&logoColor=white)
![TypeScript](https://img.shields.io/badge/typescript-%23007ACC.svg?style=for-the-badge&logo=typescript&logoColor=white)
![Prisma](https://img.shields.io/badge/Prisma-3982CE?style=for-the-badge&logo=Prisma&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-316192?style=for-the-badge&logo=postgresql&logoColor=white)
![Jest](https://img.shields.io/badge/-jest-%23C21325?style=for-the-badge&logo=jest&logoColor=white)

O **CoupleFinance Backend** é uma API robusta e escalável desenvolvida com **NestJS**, projetada para gerenciar a vida financeira de casais de forma colaborativa. O sistema permite que parceiros acompanhem gastos individuais e compartilhados em tempo real, fornecendo insights inteligentes através de um motor de métricas financeiras proprietário.

---

## 🚀 Problemas que Resolve

*   **Gestão Financeira Descentralizada:** Elimina a necessidade de planilhas manuais ou anotações desconexas.
*   **Transparência vs. Privacidade:** Define claramente o que é gasto do casal (50/50) e o que é individual, mantendo a autonomia financeira sem perder a visão do conjunto.
*   **Ciclos de Faturamento Dinâmicos:** Resolve o problema de casais que não seguem o mês civil (dia 1 ao 30), permitindo configurar o dia de fechamento da "fatura" do lar.
*   **Controle de Orçamento Pró-ativo:** Monitora o *Burn Rate* (velocidade de gasto) para evitar surpresas no fim do ciclo através de alertas de métricas.

---

## 🛠 Tecnologias Utilizadas

### Core Stack
*   **Framework:** [NestJS](https://nestjs.com/) (v11) - Arquitetura modular e escalável.
*   **ORM:** [Prisma](https://www.prisma.io/) (v7) - Acesso ao banco de dados com total type-safety.
*   **Banco de Dados:** [PostgreSQL](https://www.postgresql.org/) - Relacional e robusto.

### Autenticação & Segurança
*   **JWT (JSON Web Tokens):** Proteção de rotas e persistência de sessão.
*   **Google OAuth:** Login social integrado para redução de fricção no onboarding.
*   **Bcrypt:** Hashing de senhas com 10 rounds de salt.
*   **IDOR Protection:** Blindagem multi-tenancy baseada em metadados de token.

### Qualidade & Ferramentas
*   **Testes:** [Jest](https://jestjs.io/) (Unitários e E2E) com abordagem **TDD**.
*   **Documentação:** [Swagger/OpenAPI](https://swagger.io/) - Documentação interativa integrada.
*   **Validação:** [class-validator](https://github.com/typestack/class-validator) para sanitização de inputs.

---

## 🏗 Arquitetura e Decisões de Engenharia

A API foi construída sob os pilares de **Clean Code** e **SOLID**:

*   **Multi-tenancy Rigorosa:** Todos os recursos (Transações, Categorias, Configurações) são isolados por um `householdId`. O sistema garante que um usuário jamais acesse dados de outro lar, mesmo conhecendo os IDs (proteção contra IDOR).
*   **Motor de Ciclo Financeiro:** Implementado no `BillingCycleService`, utiliza lógica matemática para calcular janelas de tempo dinâmicas, tratando anos bissextos e meses curtos (ex: ajuste automático para faturamentos no dia 31).
*   **Motor de Métricas:** O `FinancialMetricsService` centraliza cálculos de precisão decimal e progresso temporal, garantindo que o dashboard reflita a realidade financeira com exatidão.
*   **Driver Adapter Pattern:** Utiliza `@prisma/adapter-pg` para garantir performance e compatibilidade com o ecossistema moderno do PostgreSQL.

---

## 🌟 Funcionalidades Principais

### 🔐 Autenticação e Onboarding
*   Registro e Login tradicional (E-mail/Senha).
*   **Social Login:** Integração nativa com Google.
*   **Invite System:** Criação de lares com `inviteCode` único alfanumérico (`CF-XXXXXX`).
*   **Business Rule:** Limite estrito de no máximo **2 membros por lar**.

### 💸 Gestão de Transações
*   CRUD completo de receitas e despesas.
*   **Shared Logic:** Marcação de gastos como "Casal" (divisão automática) ou "Individual".
*   **Histórico Ordenado:** Listagem cronológica com suporte a filtros por membro.

### 🏷️ Categorias Customizáveis
*   Suporte a categorias globais (default) e categorias personalizadas por lar.
*   Personalização de nome, ícone e cores hexadecimais.

### 📊 Dashboard Analítico
*   **Top 5 Gastos:** Gráficos de agregação para visão rápida de saídas.
*   **Burn Rate Indicator:** Alerta visual se o gasto exceder 50% do limite antes de 50% do tempo do ciclo decorrido.
*   **Heatmap Semanal:** Visualização de volume de gastos por dia da semana.
*   **Evolução Histórica:** Comparativo dos últimos 6 meses de faturamento.

---

## ⚙️ Instalação e Configuração

### Pré-requisitos
*   Node.js v18+
*   PostgreSQL
*   Docker (opcional)

### Passo a Passo

1. **Clone e Instale:**
   ```bash
   git clone <repo-url>
   cd server
   npm install
   ```

2. **Variáveis de Ambiente:**
   Crie um arquivo `.env` baseado no seu ambiente:
   ```env
   DATABASE_URL="postgresql://user:password@localhost:5432/couple_finance"
   JWT_SECRET="sua_chave_secreta"
   GOOGLE_CLIENT_ID="seu_google_client_id"
   PORT=3000
   ```

3. **Banco de Dados:**
   ```bash
   npx prisma migrate dev
   npx prisma db seed
   ```

4. **Execução:**
   ```bash
   npm run start:dev
   ```

---

## 📚 Documentação da API

A documentação completa das rotas, incluindo payloads e respostas, está disponível via Swagger:

🔗 `http://localhost:3000/api/docs`

---

## 🧪 Estratégia de Testes

A API possui uma cobertura rigorosa de testes para garantir a integridade financeira:

*   **Unitários:** Validam isoladamente as regras de negócio de cada serviço.
*   **E2E (End-to-End):** Simulam jornadas completas do usuário (Registro -> Criar Lar -> Convidar Parceiro -> Transações -> Dashboard).
*   **Data Isolation Tests:** Testes específicos que rodam 10 casais simultâneos para validar que não há vazamento de dados entre "tenants".

```bash
# Rodar todos os testes
npm run test

# Rodar testes E2E
npm run test:e2e

# Verificar cobertura
npm run test:cov
```

---

## 🛡️ Segurança e Compliance

*   **Whitelist Validation:** O sistema ignora qualquer campo extra enviado no body da requisição que não esteja no DTO.
*   **Sensitive Data Masking:** Senhas e tokens jamais são retornados em logs ou respostas de erro.
*   **Decimal Precision:** Valores monetários utilizam o tipo `Decimal(10,2)` no banco de dados para evitar erros de arredondamento de ponto flutuante.

---
*Desenvolvido com foco em qualidade técnica e experiência colaborativa.*
