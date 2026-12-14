# 🏥 MediCore — Sistema de Gestão Clínica (ERP & Portal do Paciente)

> 📖 **Documentação técnica completa (arquitetura, decisões de engenharia, desafios e uso crítico de IA):** acesse o [**DESCRITIVO.md**](./DESCRITIVO.md)

<p align="center">
  <img src="https://img.shields.io/badge/Angular-22.2-DD0031?style=for-the-badge&logo=angular&logoColor=white" alt="Angular 22.2" />
  <img src="https://img.shields.io/badge/TypeScript-6.0-3178C6?style=for-the-badge&logo=typescript&logoColor=white" alt="TypeScript 6.0" />
  <img src="https://img.shields.io/badge/Node.js-26.13.1-339933?style=for-the-badge&logo=nodedotjs&logoColor=white" alt="Node.js 26.13.1" />
  <img src="https://img.shields.io/badge/Optimus%20UI-2.0.2-0EA5E9?style=for-the-badge&logo=angular&logoColor=white" alt="Optimus UI 2.0.2" />
  <img src="https://img.shields.io/badge/Supabase-PostgreSQL%20%2B%20RLS-3FCF8E?style=for-the-badge&logo=supabase&logoColor=white" alt="Supabase PostgreSQL + RLS" />
  <img src="https://img.shields.io/badge/pdfmake-0.3.16%20(Lazy%20PDF)-E11D48?style=for-the-badge&logo=adobeacrobatreader&logoColor=white" alt="pdfmake 0.3.16" />
  <img src="https://img.shields.io/badge/Vitest-5.0%20(338%20tests)-6E9F18?style=for-the-badge&logo=vitest&logoColor=white" alt="Vitest 5.0" />
  <img src="https://img.shields.io/badge/ESLint-10%20%2B%20angular--eslint%2022-4B32C3?style=for-the-badge&logo=eslint&logoColor=white" alt="ESLint 10" />
</p>

Aplicação web desenvolvida como projeto final de **Especialização / MBA em Angular**, construída com **Angular v22+**, **Signals**, **Signal Forms**, **arquitetura LIFT** e **Supabase** (PostgreSQL, GoTrue Auth, PostgREST, Row Level Security e RPCs transacionais).

O sistema gerencia integralmente o fluxo de uma clínica médica com **controle de acesso por perfil (RBAC)** e **interface segregada em dois shells**: um **ERP administrativo** para a equipe interna (`MainLayout`) e um **Portal minimalista** exclusivo para pacientes (`PatientLayout`).

---

## ✨ Funcionalidades por Perfil

| Perfil | Shell | Principais Recursos |
| :--- | :--- | :--- |
| **Recepcionista** | ERP (`MainLayout`) | Torre de Controle do turno, cadastro/edição/inativação de pacientes, agenda médica por turnos (08h–12h e 13h30–19h), check-in com triagem pelo **Protocolo de Manchester**, controle de atrasos/faltas auditado e resolução de reagendamentos do portal. |
| **Médico** | ERP (`MainLayout`) | Painel clínico priorizado por risco (Manchester), modo consulta da própria agenda, prontuário completo (**Anamnese contínua**, evolução, **Diagnóstico/CID-10** e histórico), **Receituário híbrido** (estoque da clínica + farmácia externa), análise de **reemissões retroativas**, emissão de **Laudos de Diagnóstico e Receituários em PDF** e solicitação de re-estoque. |
| **Gerente de Estoque** | ERP (`MainLayout`) | Catálogo de medicamentos com alertas de reposição, entradas/saídas/ajustes via RPC atômica, aprovação/recebimento de pedidos de compra e **Auditoria Imutável** de movimentações com **filtro por período e exportação de Extrato em PDF**. |
| **Paciente** | Portal (`PatientLayout`) | Visão inicial com próxima consulta e resumo de receitas, visualização da **Ficha de Saúde (Anamnese)** em modo leitura, agendamento online via vitrine de especialistas com disponibilidade segura (LGPD), pedido de reagendamento/cancelamento (com aviso da regra de 2h), download de **Laudos Clínicos em PDF** e acompanhamento de receituários com trava de validade, **emissão de Receita em PDF** e **solicitação de reemissão**. |

---

## 📌 Nota sobre Escopo & Dados Iniciais (Seed)

> [!NOTE]
> Como o objetivo principal deste projeto foi **aprofundar o domínio do Angular moderno (v22+)** — explorando Signals, Signal Forms, arquitetura LIFT, RBAC com dual shell, integração com Supabase (RLS e RPCs), relatórios PDF sob demanda, acessibilidade e testes automatizados —, optou-se conscientemente por **não construir um módulo administrativo de CRUD de funcionários** (que exigiria cadastros específicos e redundantes para Recepcionista, Médicos e Gerente de Estoque).
>
> Em vez disso, a equipe interna e uma massa realista de dados são provisionadas diretamente via **seed inicial em [`src/database/init.sql`](./src/database/init.sql)**, permitindo testar e avaliar todos os fluxos do sistema imediatamente. Para contemplar um **CRUD completo e aderente ao domínio real da clínica**, manteve-se o gerenciamento integral de **Pacientes** sob responsabilidade da **Recepcionista** (além do catálogo de medicamentos no módulo de Estoque).

---

## 🧰 Destaques Técnicos & Arquitetura

- **Angular v22+ Moderno:** 100% Standalone Components, controle de fluxo nativo (`@if`, `@for`, `@switch`), `@Service()`, `inject()`, `input()`, `output()`, `model()`, `computed()`, `linkedSignal()`, `effect((onCleanup) => ...)` e lazy loading por feature com `canMatch`.
- **Signal Forms (`@angular/forms/signals`):** utilizado nos formulários de domínio com validação baseada em schema e atributos ARIA (`aria-invalid`, `aria-describedby`, `role="alert"`).
- **Relógio Reativo (`ClockService`):** atualização periódica e via `visibilitychange` para indicadores de turno, atrasos, idade do paciente e validade de receituários.
- **Segurança & Integridade no Banco:** políticas granulares de **RLS** no Supabase, funções **RPC transacionais** com `FOR UPDATE`, triggers SQL de validação e script completo de criação + **reset/seed dinâmico em dias úteis** ([`src/database/init.sql`](./src/database/init.sql)).
- **Relatórios Vetoriais em PDF (`pdfmake` Lazy):** motor de relatórios (`PdfReportService`) carregado sob demanda via `import()` dinâmico sem impactar o bundle inicial, com identidade hospitalar em A4 retrato, QR Code de autenticidade e carimbo médico em SVG para **Receituário Médico**, **Laudo de Diagnóstico Clínico** e **Extrato de Movimentações de Estoque por Período**.
- **Paginação Reutilizável & Tooltips:** componente standalone `<app-table-paginator>` (5, 10 ou 20 linhas, navegação com reticências dinâmicas e reset automático via `linkedSignal`) integrado às **9 tabelas do sistema**, além de **tooltips padronizados (`pTooltip`)** em todos os botões somente-ícone.
- **Acessibilidade & Tema:** suporte a Dark/Light Mode com persistência e View Transitions API, controle global de **escala tipográfica (`A- / 100% / A+` — 90% a 125%)** via `FontScaleService` (`--app-font-scale` + `localStorage`) presente no `Login`, `Topbar` e `PatientLayout`, anúncios em `aria-live="polite"`, foco gerenciado em drawers/diálogos e conformidade WCAG AA.
- **Qualidade Automatizada:** 69 arquivos de teste (**338 testes unitários e de integração** com Vitest + `HttpTestingController`) e ESLint com regras de acessibilidade de templates.

---

## 📋 Pré-requisitos

Antes de começar, certifique-se de ter instalado na máquina:

- **Git** (para clonar o repositório)
- **Node.js `v26.13.1`** *(versão exigida pelo Angular CLI 22.2.7 — o projeto inclui um arquivo [`.nvmrc`](./.nvmrc) para facilitar a troca automática)*
- **npm `v11+`** *(instalado automaticamente junto com o Node.js)*

> 💡 **Sobre o Backend (Supabase):** a aplicação já vem configurada em [`src/environments/environment.ts`](./src/environments/environment.ts) apontando para a instância do Supabase na nuvem com os dados de demonstração pré-carregados. **Não é necessário instalar banco de dados local** para avaliar a aplicação. Caso deseje replicar ou **resetar a base de demonstração** em uma instância própria, basta executar [`src/database/init.sql`](./src/database/init.sql) no SQL Editor do Supabase *(atenção: a Seção 6 limpa e recria integralmente os dados de teste em dias úteis dinâmicos)*.

---

## 🚀 Como Baixar e Executar o Projeto

Escolha abaixo o passo a passo correspondente ao seu sistema operacional:

<details open>
<summary><h3>🪟 Windows (PowerShell / Terminal)</h3></summary>

1. **Instale o Node.js `v26.13.1`** (recomendado via [nvm-windows](https://github.com/coreybutler/nvm-windows/releases) ou instalador oficial em [nodejs.org](https://nodejs.org/)):
   ```powershell
   nvm install 26.13.1
   nvm use 26.13.1
   node -v
   # Saída esperada: v26.13.1
   ```

2. **Clone o repositório e acesse a pasta do projeto:**
   ```powershell
   git clone https://github.com/BrenoLeiriaoNeto/clinica-angular.git
   cd clinica-angular
   ```

3. **Instale as dependências:**
   ```powershell
   npm install
   ```

4. **Inicie o servidor de desenvolvimento:**
   ```powershell
   npm start
   ```

5. **Acesse no navegador:** abra `http://localhost:4200/`

</details>

<details>
<summary><h3>🐧 Linux (Ubuntu, Fedora, Arch, etc.)</h3></summary>

1. **Instale e ative o Node.js `v26.13.1` via NVM** (caso ainda não tenha o NVM, instale seguindo [nvm-sh/nvm](https://github.com/nvm-sh/nvm)):
   ```bash
   nvm install 26.13.1
   nvm use 26.13.1
   node -v
   # Saída esperada: v26.13.1
   ```

2. **Clone o repositório e acesse a pasta do projeto:**
   ```bash
   git clone https://github.com/BrenoLeiriaoNeto/clinica-angular.git
   cd clinica-angular
   ```

3. **Ative a versão do `.nvmrc` e instale as dependências:**
   ```bash
   nvm use
   npm install
   ```

4. **Inicie o servidor de desenvolvimento:**
   ```bash
   npm start
   ```

5. **Acesse no navegador:** abra `http://localhost:4200/`

</details>

<details>
<summary><h3>🍎 macOS (Zsh / Terminal)</h3></summary>

1. **Instale e ative o Node.js `v26.13.1` via NVM** (ou Homebrew + NVM):
   ```zsh
   nvm install 26.13.1
   nvm use 26.13.1
   node -v
   # Saída esperada: v26.13.1
   ```

2. **Clone o repositório e acesse a pasta do projeto:**
   ```zsh
   git clone https://github.com/BrenoLeiriaoNeto/clinica-angular.git
   cd clinica-angular
   ```

3. **Ative a versão do `.nvmrc` e instale as dependências:**
   ```zsh
   nvm use
   npm install
   ```

4. **Inicie o servidor de desenvolvimento:**
   ```zsh
   npm start
   ```

5. **Acesse no navegador:** abra `http://localhost:4200/`

</details>

---

## 🔐 Contas de Demonstração (Avaliação)

Na própria tela de **Login** (`http://localhost:4200/login`), existem **botões de acesso rápido** que preenchem automaticamente o e-mail e a senha de cada perfil. Se preferir digitar manualmente, utilize as credenciais abaixo:

| Perfil | Nome | E-mail | Senha | Rota Inicial |
| :--- | :--- | :--- | :--- | :--- |
| **Recepcionista** | Camila Andrade | `recepcao@medicore.com` | `Clinica@2026` | `/dashboard` |
| **Médico** | Dr. Henrique Vasconcelos | `medico@medicore.com` | `Clinica@2026` | `/dashboard` |
| **Ger. de Estoque** | Roberto Nogueira | `estoque@medicore.com` | `Clinica@2026` | `/estoque` |
| **Paciente** | Lucas Mendes | `paciente@medicore.com` | `Clinica@2026` | `/meu-portal` |

---

## 🛠️ Comandos Úteis (`npm` & Angular CLI)

> Todos os comandos abaixo devem ser executados na raiz do projeto com **Node.js `v26.13.1`** ativo.

| Comando (`npm`) | Equivalente (`ng`) | Descrição |
| :--- | :--- | :--- |
| `npm start` | `npx ng serve` | Sobe o servidor de desenvolvimento com hot reload em `http://localhost:4200/`. |
| `npm run build` | `npx ng build` | Gera o build otimizado de produção em `dist/infnet-angular-entrega/`. |
| `npm run watch` | `npx ng build --watch --configuration development` | Compila em modo desenvolvimento observando alterações nos arquivos. |
| `npm test` | `npx ng test` | Executa a suíte de testes unitários e de integração (Vitest) em modo interativo. |
| `npx ng test --watch=false` | — | Executa todos os **338 testes** uma única vez (ideal para CI/avaliação rápida). |
| `npm run lint` | `npx ng lint` | Executa o ESLint + `angular-eslint` em todos os arquivos `.ts` e `.html`. |
| `npx ngc -p tsconfig.app.json --noEmit` | — | Valida a compilação estrita do TypeScript e dos templates Angular sem emitir arquivos. |

---

## 📚 Documentação Complementar

- [**DESCRITIVO.md**](./DESCRITIVO.md) — Arquitetura detalhada, fluxos de negócio, registro de desafios superados e uso crítico de IA.
- [**src/database/init.sql**](./src/database/init.sql) — Script SQL completo (tabelas, índices, triggers, RPCs atômicas, RLS e reset/seed dinâmico de demonstração).
