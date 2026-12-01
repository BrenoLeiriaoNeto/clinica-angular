# 🧭 Visão Geral do Projeto

A **Medicore-Clínica (MediCore ERP)** é um sistema de gestão de clínica médica com controle de acesso por perfil (RBAC), contemplando até o momento a autenticação e shell responsivo, o módulo completo de **Estoque de Medicamentos** (com auditoria imutável e pedidos de re-estoque), o **Cadastro de Pacientes** e a **Agenda Médica** (grade de turnos, check-in com triagem rápida pelo Protocolo de Manchester e fluxo de reagendamento/cancelamento). O projeto foi construído para demonstrar o domínio de fundamentos de engenharia de software aplicados ao Angular moderno.

## ⚙️ Configuração do Ambiente

Todo o ambiente foi gerado automáticamente com o comando `ng new <nome-projeto>`, sem nenhuma alteração de versão dos pacotes instalados.

- **Framework:** Angular (v22.2+) com builder `@angular/build:application`
- **Typescript:** Versão 6.0.2
- **NodeJS:** Versão 26.13.1
- **Biblioteca de UI:** Optimus UI (`@openng/optimus-ui` v2) com tema Aura e suporte a Dark/Light mode via seletor `.app-dark`
- **Backend / Persistência:** Supabase (PostgreSQL, GoTrue Auth, PostgREST, RLS e RPCs transacionais)
- **Qualidade e Testes:** Vitest 5 (`@angular/build:unit-test`) com `TestBed` e `HttpTestingController`, além de `angular-eslint` v22 com regras de acessibilidade em templates

## 🏗️ Arquitetura e Organização

Foi adotada uma arquitetura baseada em features com o padrão **LIFT** (Locate, Identify, Flat, Try to be DRY), que é uma abordagem utilizada com frequência em projetos Angular e que facilita a escalabilidade e navegação entre as funcionalidades do sistema.

Segue abaixo uma exemplificação da estrutura do projeto e os seus diretórios:

```text
src/
├── database/
│   ├── init.sql                      # Schema idempotente, enums, triggers, índices, RPCs atômicas, RLS e seeds
│   └── queries.ts                    # Projeções PostgREST centralizadas (PEDIDOS, MOVIMENTACOES, PACIENTE_AGENDAMENTOS, AGENDAMENTOS)
│
├── styles/                           # Tokens (_variables), mixins, reset, layout, utilitários e padrões globais (_patterns, _dialogs)
│
└── app/
    ├── core/                         # Singletons globais carregados uma vez no bootstrap
    │   ├── auth/                     # AuthService, authGuard e roleGuard
    │   ├── http/                     # BaseApiService e supabaseInterceptor
    │   ├── layout/                   # Shell responsivo (MainLayout, Sidebar, Topbar, BreadcrumbService, FeaturePlaceholder)
    │   ├── models/                   # Contratos globais (UserProfile, UserRole)
    │   ├── theme/                    # ThemeService (persistência + View Transitions API)
    │   └── time/                     # ClockService (relógio reativo com DestroyRef, visibilitychange e sync())
    │
    ├── shared/                       # Componentes, diretivas e pipes reutilizáveis (sem regra de negócio)
    │   ├── components/               # PageHeader, StatusBadge
    │   ├── directives/               # HasRoleDirective (*appHasRole)
    │   └── pipes/                    # StatusLabelPipe e mapeamento de severidade
    │
    ├── features/                     # Domínios de negócio (Lazy Loading)
    │   ├── auth/
    │   │   └── pages/login/          # Tela de autenticação e acesso rápido por perfil de avaliação
    │   ├── dashboard/
    │   │   ├── components/           # RecepcaoDashboard, MedicoDashboard, DoctorOccupancyCard, TimelineAppointmentCard
    │   │   ├── pages/dashboard/      # DashboardPage (roteador visual por role com @switch)
    │   │   ├── utils/                # Métricas de ocupação, status do expediente e ordenação clínica (dashboard-utils.ts)
    │   │   └── dashboard.routes.ts
    │   ├── estoque/
    │   │   ├── components/           # Diálogos com Signal Forms (MedicamentoFormDialog, MovimentacaoDialog, PedidoFormDialog)
    │   │   ├── models/               # Entidades de domínio e pasta dtos/
    │   │   ├── pages/                # EstoqueListPage, MedicamentoDetailPage, PedidosEstoquePage, AuditoriaEstoquePage
    │   │   ├── services/             # MedicamentosService, PedidosEstoqueService, AuditoriaEstoqueService
    │   │   └── estoque.routes.ts
    │   ├── pacientes/
    │   │   ├── components/           # PacienteFormDialog (Signal Forms)
    │   │   ├── models/               # Paciente, PacienteAgendamentoResumo e dtos/
    │   │   ├── pages/                # PacientesListPage e PacienteDetailPage
    │   │   ├── services/             # PacientesService
    │   │   ├── utils/                # Validadores e formatadores puros (CPF, telefone, data sem desvio UTC, idade)
    │   │   └── pacientes.routes.ts
    │   └── agendamentos/
    │       ├── components/           # AgendaSlotCard (dumb) e diálogos (AgendamentoFormDialog, TriagemCheckinDialog, ReagendarDesmarcarDialog)
    │       ├── models/               # Agendamento, AgendaSlot, TriagemNivel, MedicoResumo e dtos/
    │       ├── pages/                # AgendaPage (Grade de Turnos com ?medicoId=, Fila do Dia & Check-in, Solicitações)
    │       ├── services/             # AgendamentosService
    │       ├── utils/                # Motor puro de regras clínicas, geração de slots e detecção de atrasos (agenda-rules.ts)
    │       └── agendamentos.routes.ts
    │
    ├── app.config.ts                 # Providers globais (Router + InputBinding, HttpClient + Fetch, LOCALE_ID pt-BR, Optimus UI)
    ├── app.routes.ts                 # Rotas raiz com guards e lazy loading (loadComponent / loadChildren)
    └── app.ts                        # Root component (<router-outlet />)
```

## 🧩 Modelagem e Tipagem

O projeto utiliza configuração estrita no `tsconfig.json` (`strict`, `strictTemplates`, `noUncheckedIndexedAccess` e `exactOptionalPropertyTypes`), eliminando o uso de `any` e forçando _type narrowing_ explícito em respostas HTTP e propriedades opcionais.

- **Contratos de Domínio:** União literal para papéis (`UserRole`), estados clínicos (`AgendamentoStatus`, `TriagemNivel`, `AgendaTurno`, `AgendaSlotState`) e estados de estoque (`EstoqueStatus`, `TipoMovimentacao`, `PedidoStatus`) e visões operacionais da dashboard (`ClinicShiftStatus`, `DoctorOccupancySummary`, `TimelineCardMode`) acompanhados de DTOs dedicados por operação em cada feature.
- **Tipagem Derivada e Reúso:** Uso de utilitários do TypeScript como `Omit<BreadcrumbItem, 'isLast'>`, `Exclude<PedidoStatus, 'PENDENTE'>` e `Pick<Agendamento, 'status' | 'data_hora_inicio'>`, garantindo que transições inválidas de estado sejam bloqueadas já em tempo de compilação.
- **Tratamento Explícito de Nulabilidade:** Campos opcionais no banco (`documento`, `data_nascimento`, `telefone`, `classificacao_triagem`, `notas_triagem`, `atualizado_por_id`) são modelados explicitamente como `T | null`, garantindo conversão segura antes de popular formulários e preservando a compatibilidade com projeções auditadas (`atualizado_por`)
- **Extração Segura no `BaseApiService`:** Os métodos `postOne<T>` e `patchOne<T>` tratam o retorno em array do PostgREST (`Prefer: return=representation`), garantindo falha explícita quando nenhum registro é retornado em vez de recorrer a _non-null assertions_ (`!`).

## ✅ Validações e Gerenciamento de Erros

As validações seguem a estratégia de defesa em profundidade, replicando regras críticas nas três camadas (UI, serviços e banco de dados):

- **Integridade no Servidor (PostgreSQL):**
  - _Estoque:_ Triggers impedem alteração indevida de `perfis.role`, alteração direta de saldo em `medicamentos` e recebimento de pedidos fora do fluxo transacional. As RPCs (`registrar_movimentacao_estoque` e `receber_pedido_estoque`) executam com (`FOR UPDATE`), validam `ativo = TRUE` e gravam trilha imutável (append-only) em `estoque_movimentacoes`.
  - _Pacientes:_ A RPC `cadastrar_paciente` (`SECURITY DEFINER`) valida papel `RECEPCIONISTA`, e-mail único, nome, data de nascimento e senha, criando atomicamente `auth.users`, `auth.identities` e `public.perfis` sempre com `role = 'PACIENTE'`. A policy `perfis_update_restrito` restringe edições da recepção apenas a perfis de pacientes (ou ao próprio perfil), e a trigger em `public.perfis` rejeita datas de nascimento futuras ou anteriores a 1900.
  - _Agendamentos a Auditoria de Alterações:_ Índice único parcial (`uq_agendamentos_medico_horario_ativo`) impede double-booking do mesmo médico no mesmo horário. A trigger `fn_validar_regras_agendamento` (no fuso `America/Sao_Paulo`) bloqueia fins de semana, horários fora dos turnos (`08:00–12:00` e `13:30–19:00`) e marcações com menos de 2 horas de antecedência; aplica automaticamente `FALTA_COBRADA` e `cobrar_taxa_cancelamento = TRUE` em desmarcações tardias (< 2h); e restringe alterações diretas feitas pelo perfil `PACIENTE` apenas a solicitações de reagendamento ou desmarcação e carimba automaticamente `NEW.atualizado_por_id := auth.uid()` no servidor, tornando o autor de cancelamentos, reagendamentos e registros de falta à prova de falsificação pelo cliente.
- **Segurança de Sessão, RBAC e HTTP:** O `AuthService` consulta a tabela `public.perfis` como fonte autoritativa de papel no login, valida o JSON restaurado do `sessionStorage` e agenda a expiração reativa da sessão por temporizador vinculado ao `DestroyRef`. O `supabaseInterceptor` valida a origem exata (`new URL().origin`) antes de anexar o JWT e trata respostas `401` de forma idempotente. O RBAC está alinhado entre menu lateral `Sidebar`, guardas de rota (`roleGuard`), diretiva estrutural (`*appHasRole`) e políticas RLS no PostgreSQL.
- **Validação em Tempo de Execução e Formulários:** Serviços validam regras de domínio antes de disparar requisições (quantidades inteiras, CPF pelo algoritmo módulo 11, telefone com DDD, data local sem desvio UTC, conflitos de agenda e janela mínima de 2h). Todos os 7 diálogos de Estoque, Pacientes e Agendamentos operam com **Signal Forms** (`@angular/forms/signals`) e cancelamento automático de streams via `takeUntilDestroyed(this.destroyRef)`.

## ⚙️ Outras Decisões Técnicas

- **Autenticação e Autorização:** Em ambientes corporativos de produção, o fluxo Resource Owner Password Credentials (`grant_type=password`) foi descontinuado pela especificação OAuth 2.1 em favor do Authorization Code Flow com PKCE + OIDC, mitigando a exposição direta de credenciais à aplicação cliente. Neste projeto, optei deliberadamente pela autenticação direta via Supabase Auth (`grant_type=password`) combinada com JWT em `sessionStorage`, expiração validada no cliente e políticas de Row Level Security (RLS) no PostgreSQL, garantindo reprodutibilidade imediata e validação determinística das quatro roles sem dependência de provedores OIDC externos.
- **Padrões Modernos do Angular v22+:** Adoção integral de componentes standalone, `OnPush` como padrão nativo, estado reativo com Signals (`signal`, `computed`, `input`, `output`, `model`, `viewChild`), injeção funcional (`inject()`), decorator `@Service()` para singletons, controle de fluxo nativo (`@if`, `@for`), `withComponentInputBinding()` para receber parâmetros de rota direto via `input()` (como na `MedicamentoDetailPage`, `PacienteDetailpage` e `?medicoId=` na `AgendaPage`), padronização global com `LOCALE_ID: 'pt-BR` (`registerLocaleData`) e padrão `defer()` + contador `_activeLoads` nos serviços para controle seguro de concorrência.
- **Dashboard Operacional (Torre de Controle vs. Painel Clínico):** A rota `/dashboard` utiliza a `DashboardPage` como roteador visual via `@switch`, entregando duas visões sob medida sem inflar o bundle com bibliotecas de gráficos. A Recepção recebe uma torre de controle do turno (status ao vivo do expediente, atalhos de 1 clique para diálogos de cadastro/agendamento, cards de ocupação por médico com barra acessível em CSS puro e navegação filtrada `?medicoId=`, linha do tempo priorizada por Manchester e painel de chamadas/solicitações). O Médico reaproveita o mesmo motor de métricas e o componente `TimelineAppointmentCard` em modo clínico, destacando o paciente em atendimento ou o próximo pronto na sala de espera.
- **Tempo Reativo (`ClockService`) e Controle Manual de Atrasos/Faltas:** Em vez de criar um status `ATRASADO` no banco dependente de cron jobs ou cancelar consultas automaticamente (o que geraria cobranças indevidas de `FALTA_COBRADA` sem validação humana), o atraso é calculado de forma pura (`OVERDUE_TOLERANCE_MINUTES = 15`) exclusivamente para agendamentos em status `AGENDADO` (evitando penalizar pacientes que já realizaram check-in como `CONFIRMADO`). O `ClockService` centraliza o tempo reativo (atualização a cada 30s + sincronização no evento `visibilitychange`), acendendo automaticamente a pill de atraso e o botão de destaque **Registrar Falta** (que pré-preenche o motivo padrão no `ReagendarDesmarcarDialog`), mantendo o histórico auditado do responsável visível no slot da agenda e na ficha do paciente.
- **Grade de Agenda Standalone + Triagem Estruturada:** Em vez de adotar bibliotecas pesadas de calendário genérico (FullCalendar/Schedule-X), construi um motor puro de slots fixos de 30 minutos (`agenda-rules.ts`) combinado com o `p-datepicker` do Optimus UI (`dateFormat="dd/mm/yyyy"` e fins de semana bloqueados). A triagem rápida de check-in utiliza colunas dedicadas (`classificacao_triagem` e `notas_triagem`) modeladas pelo Protocolo de Manchester, permitindo ordenação automática da fila do dia por prioridade clínica e reúso direto na futura tela de consulta médica.
- **Design System, Dark Mode e Transições Suaves:** Interface padronizada com Optimus UI (tema Aura) integrada a tokens CSS semânticos (`--app-*`) e `color-scheme: light/dark`. A troca de tema utiliza a View Transitions API (`document.startViewTransition`) no `ThemeService` com animação de revelação radial acelerada por GPU originada no ponto de clique/foco do botão, fallback CSS controlado e desativação automática via `prefers-reduced-motion: reduce`.
- **Acessibilidade (WCAG AA):** Contraste calibrado ($\ge 4.5:1$) nos dois temas para mensagens de erro, contadores e pills de triagem, atributos `aria-invalid`, `aria-describedby`, `role="alert"`, `aria-live="polite"`, `role="tablist"` / `role="tabpanel"` completos, `<fieldset>` + `<input type="radio">` nativo na seleção de triagem, _skip link_ no layout principal, `[inert]` no conteúdo de fundo ao abrir o drawer mobile e restauração de foco por teclado.
- **Qualidade e Testes:** Suíte automatizada em Vitest cobrindo validadores puro (`agenda-rules`, `paciente-validators`, `dashboard-utils`), `ClockService` (timers e limpeza do `DestroyRef`), serviços HTTP (`HttpTestingController`), fluxos de integração das páginas de Estoque, Pacientes e Agendamentos (incluindo filtros, KPIs, transições PATCH/RPC e restrições de RBAC no DOM), tema, breadcrumbs, pipes, diretivas e shell responsivo.

## 🚧 Barreiras Encontradas e Soluções Adotadas

Ao longo do desenvolvimento com Angular v22+ e bibliotecas de UI recentes, surgiram barreiras técnicas concretas que exigiram diagnóstico e caminhos alternativos pragmáticos:

1. **Incompatibilidade da diretiva `pTextarea` (Optimus UI) com Signal Forms (`@angular/forms/signals`)**
   - **Barreira:** Ao subir os testes de integração das páginas que montam `MovimentacaoDialog` e `PedidoFormDialog`, o componente quebrava na inicialização com `TypeError: Cannot read properties of undefined (reading 'subscribe')` em `Textarea.onInit`. A diretiva `pTextarea` do `@openng/optimus-ui` ainda espera um controle clássico do `@angular/forms` com `valueChanges` (RxJS), inexistente na diretiva `[formField]` do Signal Forms.
   - **Solução / Caminho alternativo:** Remoção da diretiva `pTextarea` nos diálogos com Signal Forms, substituindo-a por `<textarea>` nativo estilizado via classe `.dialog-form__textarea` com os tokens `--app-*` (mesmo padrão adotado nos elementos `<select>`). Isso preservou a aparência, o suporte a foco/acessibilidade e 100% da reatividade dos Signal Forms sem precisar recuar para `ReactiveFormsModule`. Pelo mesmo diagnóstico, manteve-se `ReactiveFormsModule` na tela de Login para não quebrar a integração com o componente `<p-password>`, e o `p-datepicker` inline da agenda foi integrado exclusivamente via evento `(onSelect)` sem `[formField]`.
2. **Contaminação em cascata do `TestBed` no Vitest em falhas de testes HTTP**
   - **Barreira:** Quando a falha acima interrompia um teste de página antes do `.flush()` no `HttpTestingController`, o `httpMock.verify()` no `afterEach` lançava exceção e impedia o teardown limpo do `TestBed`, fazendo testes saudáveis que rodavam na mesma worker (`topbar.spec.ts` e `auditoria-estoque.service.spec.ts`) falharem falsamente com `Cannot configure the test module when the test module has already been instantiated`.
   - **Solução:** Em vez de alterar testes que não tinham defeito, rastreou-se a pilha até a exceção primária no `Textarea.onInit.` Resolvida a causa raiz, todos os testes voltaram a passar de forma isolada e determinística.
3. **Desconexão de tokens de cor no Dark Mode e contraste insuficiente em mensagens de erro**
   - **Barreira:** As páginas iniciais do módulo de estoque não reagiam ao modo escuro porque `src/styles/_variables.scss` ainda referenciava variáveis `--p-*` com fallbacks claros fixos, enquanto o `styles.scss` alternava `--app-*` em `:root.app-dark.` Além disso, mensagens de erro em `estoque-dialog.scss` utilizavam `#ef4444` fixo (contraste ~3.76:1 sobre fundo branco, abaixo do mínimo WCAG AA de 4.5:1).
   - **Solução:** Unificação da fonte de verdade de cores em `_variables.scss` apontando para os tokens `--app-*`, criação de variáveis semânticas de tabela, status e triagem (`--app-table-*`, `--app-status-*`, `--app-triage-*`) com valores calibrados para Light e Dark mode e inclusão de `color-scheme` no `:root` para estilizar controles nativos do navegador.
4. **Troca abrupta de tema ("Flashbang" visual entre Light e Dark mode)**
   - **Barreira:** Alternar a classe `.app-dark` no `<html>` trocava toda a paleta em um único frame, causando desconforto visual. Aplicar `transition: all` globalmente via seletor `*` foi descartado por degradar performance, interferir em micro-interações de hover e não interpolar o `linear-gradient` da topbar. Posteriormente, testes de usabilidade mostraram que a duração inicial de `0.45s` com curva muito acelerada ainda parecia brusca.
   - **Solução:** Implementação da View Transitions API no `ThemeService`, capturando a coordenada do botão acionado (mouse ou centro do elemento via teclado) para animar um `clip-path: circle(...)` suave em GPU calibrado em `0.75s` (`cubic-bezier(0.4, 0, 0.2, 1)`), com um fallback CSS leve (`600ms`) e execução síncrona no `jsdom` (preservando os testes unitários).
5. **Divergências sutis de RBAC, foco mobile e requisições redundantes**
   - **Barreira:** Uma revisão técnica completa apontou que `/pedidos-estoque` aparecia na sidebar para `MEDICO` mas tinha rota restrita a `GERENTE_ESTOQUE`; a restauração de foco do menu mobile em `Topbar` continha typos no seletor CSS (`.button` e `_menu-btn`); a barra de busca das 3 telas de estoque não importava a diretiva `InputText`; e a `MedicamentoDetailPage` disparava consulta de auditoria mesmo para perfis bloqueados por RLS, além de duplicar o reload da auditoria após movimentações.
   - **Solução:** Alinhamento do `roleGuard` em `app.routes.ts`, correção do seletor de foco no `Topbar`, adição de `InputText` aos imports das páginas, centralização das queries em `src/database/queries.ts` e refatoração da `MedicamentoDetailPage` com `input()` de rota + checagem de permissão (`canViewAuditoria` / `canViewPedidos`) antes de disparar requisições.
6. **Cadastro de novos pacientes pela Recepção diante da FK `public.perfis.id -> auth.users(id)`**
   - **Barreira:** Um POST `/rest/v1/perfis` direto falha por violação de chave estrangeira, enquanto acionar `/auth/v1/signup` no cliente esbarraria em limites de envio de e-mail do tier gratuito do Supabase e no risco de substituir a sessão autenticada da recepcionista.
   - **Solução / Caminho alternativo:** Criação da RPC atômica `cadastrar_paciente` (`SECURITY DEFINER`), que valida a role `RECEPCIONISTA` e insere `auth.users` (já confirmado com hash `bcrypt` via `pgcrypto`), `auth.identities` e `public.perfis` numa única transação, forçando `role = 'PACIENTE'`. O e-mail fica somente leitura em modo de edição para preservar consistência entre `perfis` e `auth.users`.
7. **Integração visual do tema Aura (escala Zinc) com a paleta Slate/Navy da clínica**
   - **Barreira:** Ao introduzir `p-datepicker` inline na Agenda e expandir o uso de `p-dialog`, os componentes do Optimus UI renderizavam no Dark Mode em cinza neutro (`#18181b`), destoando do azul-ardósia (`#090d16` / `#111827`) do restante do sistema.
   - **Solução:** Sobrescrita limpa dos design tokens nativos do Aura (`--p-datepicker-*`, `--p-dialog-*`, `--p-content-*`, `--p-form-field-*`) em `src/styles.scss` utilizando especificidade de seletor (`:root .p-datepicker` e `html:root.app-dark`), sem recorrer a `::ng-deep` ou `!important`.
8. **Risco de estouro de budget de SCSS (`anyComponentStyle`) e acessibilidade em controles customizados**
   - **Barreira:** Com o crescimento para três módulos completos, estilos estruturais duplicados (`.kpi-card`, `.data-table`, `.dialog-form`, `.triage-pill`) elevaram `agenda.scss` para `7.56 kB`, aproximando-se do limite de erro de `8 kB` configurado no `angular.json`. Na mesma varredura, identificou-se falta de navegação por setas no seletor de triagem (`<button role="radio">`), `role="tablist"` sem `aria-controls`/`role="tabpanel"` em `ReagendarDesmarcarDialog` e redução de contraste causada por `opacity: 0.62` em slots bloqueados.
   - **Solução:** Extração de `src/styles/_patterns.scss` e `src/styles/_dialogs.scss` (reduzindo `agenda.scss` para menos de `3 kB` e eliminando folhas duplicadas), substituição do seletor Manchester por `<fieldset>` + `<legend>` + `<input type="radio">` nativos, fechamento completo dos vínculos ARIA de abas e substituição da opacidade em slots bloqueados por borda tracejada com contraste preservado.
9. **Loop infinito reativo ao sincronizar `<p-datepicker>` com SignalForms via `effect()`**
   - **Barreira:** Como `<input type="date">` nativo exibia `MM/DD/YYYY` em navegadores configurados em `en-US`, substituiu-se o campo nos diálogos de agendamento pelo `<p-datepicker dateFormat="dd/mm/yy">`. Ao chamar `picker.writeValue(parseLocalDateKey(dateKey))` diretamente dentro de um `effect()`, o componente interno do Optimus UI (também baseado em Signals) lia e escrevia seus próprios signals com a nova instância de `Date`, remarcando o `effect()` como sujo em loop infinito e travando a aba do navegador (no Angular v22+, escritas em signals dentro de `effect()` não lançam mais `NG0600`).
   - **Solução:** Isolamento das chamadas de `writeValue()` e `reset()` dentro de `untracked()`, introdução de guardas de sincronização (`lastSyncedPicker` e `lastSyncedDateKey`) derivando `selectedDateKey` via `computed()`, remoção do array literal `[disabledDays]="[0, 6]"` inline do template e atualização dos testes para disparar `(onSelect)` via `DebugElement`.
10. **Tempo congelado em `computed()` e sincronização com Fake Timers no Vitest**
    - **Barreira:** Avaliar `new Date()` diretamente dentro de `computed()` (`filaDoDia`, `novosNoMes`, pill de atraso, banner de expediente e `willChargeFee`) impedia a interface de reagir à passagem do tempo sem recarregar a página. Ao centralizar o relógio no `ClockService`, 3 specs existentes que ativavam `vi.useFakeTimers()` / `vi.setSystemTime()` somente dentro do `it(...)` (após `TestBed.inject()` no `beforeEach`) passaram a ler a data real capturada na instanciação do serviço.
    - **Solução:** Implementação do `ClockService` (`@Service()`) com atualização periódica de 30s, sincronização automática via `visibilitychange` (contornando throttling de abas em segundo plano), limpeza via `DestroyRef` e método explícito `sync()`, invocado logo após `vi.setSystemTime()` nos testes determinísticos.

## 🤖️ Uso de IA

Ferramentas de IA foram utilizadas como apoio em arquitetura, refatoração e varredura estática de segurança, acessibilidade e conformidade com Angular v22+. Todas as sugestões passaram por triagem técnica crítica antes de serem incorporadas:

1. **Atomicidade no Estoque (Risco de Integridade):** A primeira implementação orquestrava atualização de saldo (`PATCH`) e inserção de auditoria (`POST`) em duas chamadas HTTP sequenciais no cliente. A revisão apontou risco de corrupção em falhas intermediárias ou concorrência, motivando a migração para RPCs transacionais no PostgreSQL com `FOR UPDATE` e triggers bloqueando bypass via REST.
2. **Escalada de Privilégio em RLS e `AuthService` (Risco de Segurança):** A versão inicial lia `role` de `user_metadata` no JWT — metadado editável pelo usuário no Supabase Auth. O risco foi mitigado alterando `current_app_role()` para consultar `public.perfis` com `SECURITY DEFINER`, bloqueando alteração da coluna `role` via trigger e removendo o fallback de papel no cliente.
3. **Validação de Expiração em `computed()` (Bug de Reatividade):** Utilizar `Date.now()` dentro de um `computed()` não reavalia o estado conforme o tempo passa. O problema foi corrigido substituindo a checagem por um temporizador controlado via `DestroyRef` que invalida a sessão no momento exato da expiração.
4. **Coesão de Serviços (Manutenibilidade):** A concentração de medicamentos, pedidos e auditoria em um único `EstoqueService` aumentava o acoplamento e dificultava os testes. O módulo foi refatorado em três serviços de responsabilidade única, alinhando-se ao padrão LIFT.
5. **Acessibilidade Mobile e Consistência Visual (UX/WCAG AA):** Uma primeira versão do shell utilizava botões nativos fora do padrão Optimus UI e apenas deslocava o drawer mobile fora da tela (mantendo links focáveis via teclado). Os componentes foram padronizados com `Button`, `Tag`, `Avatar` e `Card` do Optimus UI, adicionando `visibility: hidden`, `[inert]` no conteúdo de fundo e restauração de foco.
6. **Auditoria Estática da Sprint de Estoque (Anti-Over-Engineering):** Uma varredura automatizada levantou tanto bugs reais quanto refatorações opcionais. Os defeitos objetivos (RBAC da rota de pedidos, proteção de `ativo = TRUE` no PostgreSQL, seletor de foco do topbar, contraste WCAG AA e requests duplicadas) foram corrigidos imediatamente; por outro lado, sugestões com alto risco de regressão e baixo retorno — como forçar Signal Forms no `<p-password>` da tela de login ou sobrescrever o cache global de medicamentos com buscas pontuais por ID — foram descartadas para preservar estabilidade e simplicidade arquitetural.
7. **Auditoria Estática das Sprints de Pacientes e Agendamentos:** Uma segunda rodada de inspeção detectou 5 defeitos concretos antes de virarem bug em demonstração: typo `IF NOT EXIST` em `init.sql`, preenchimento incorreto do horário sugerido com `toLocalDateKey` em vez de `toLocalTimeKey` em `ReagendarDesmarcarDialog`, divergência de timer (`320ms` vs. `600ms`) em `theme.service.spec.ts`, erro HTTP silenciado em `PacientesService.loadPacientes()` e risco de `null` no reset de campos opcionais em `PacienteFormDialog`. Na triagem de segurança RLS, optou-se por travar apenas o perfil `PACIENTE` na trigger de atualização de agendamentos — descartando o bloqueio total do `MEDICO` sugerido inicialmente, pois o médico precisará transicionar o status para `EM_ATENDIMENTO` e `CONCLUIDO` na tela de consulta clínica.
8. **Auditoria Estática da Sprint de Dashboard, Tempo Reativo e Atrasos:** Uma terceira varredura identificou um link silenciosamente inerte por falta do import `RouterLink` em `RecepcaoDashboard`, uma guarda duplicada de `current_user` na trigger de `init.sql`, pontos remanescentes de `new Date()` estático em `computed()`, ausência de `aria-invalid`/`aria-describedby` nos novos `<p-datepicker>` e a proximidade do limite de `4 kB` em `recepcao-dashboard.scss`. Todos os ajustes foram aplicados — além da decisão pragmática de adotar auditoria enxuta (`atualizado_por_id` via `auth.uid()` na trigger) em vez de uma tabela extra de histórico, mantendo o cronograma saudável para as próximas entregas clínicas.
