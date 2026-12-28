# Festi — Plano de execução

**Atualização 27/12/2026:** G3 referência visual R08 aprovada; G4 preflight e implementação local incremental autorizados. G5/G6 pendentes. Ver [handoff](engineering/GEMINI_HANDOFF_FESTI_R08.md) e [addendum R08](product/PRD_R08_ADDENDUM.md). Tabela e princípios abaixo preservam registro histórico R03; onde divergirem, valem as decisões R08.

| Gate | Entrega | Estado |
|---|---|---|
| 0 | Git independente, fundação, recuperação do portfólio e inventário de infraestrutura | Concluído documentalmente |
| 1 | Discovery específico, benchmark funcional, demanda, públicos, escopo e PRD | R01/R02/R03 entregues; E2 parcial, demanda ND, N=0; PRD e escopo aguardam aceite |
| 2 | Regras, RF/RNF, ADRs, arquitetura e critérios de aceite | R03 candidato documentado; 10/10 aritmética isolada; aceite pendente |
| 3 | Protótipo navegável UI/UX com estados e validação pelo titular | Pendente |
| 4 | Provisionamento staging, implementação incremental, regressão e segurança | Pendente de escopo e autorização |
| 5 | Validação real, autorização de produção, DNS, catálogo e publicação | Pendente |
| 6 | Aquisição e monetização, blog editorial e AdSense conforme políticas vigentes | Pendente |

## Princípios
- Ferramentas públicas sem login; dados locais até escolha explícita de salvar na conta.
- Reutilizar contratos de Satortenet e padrões de UI/UX (Poppins, multisteps, hierarquia clara).
- Reutilizar componentes/código autorizado quando apropriado, não copiar interfaces proprietárias.
- Não criar serviços novos, tabelas ou produção sem identificar os existentes e validar custo/isolamento.
- Pós-PRD: criar migrations versionadas, testes unitários de cálculos, testes de CRUD e autorização, casos extremos, responsividade/a11y e testes de integração. Aplicar critérios de aceite do produto e gate de revisão humana.
- Evitar anúncios em páginas autenticadas, privativas, convites/RSVP compartilhados; não anunciar em telas vazias ou sem valor. Aprovação AdSense não garantida.
- Git: pequenas mudanças verificadas, não sobrescrever trabalhos de outros agentes. Nunca incluir dados pessoais, segredos ou arquivos de ambiente. Repo público.

## Próximo incremento
[R02](research/rodada-02/README.md) concluída no escopo documental e testes públicos parciais. [R03](research/rodada-03/README.md) entregou PRD, RF/RNF, regras, IA/UX e QA candidatos. Aguardar aceite do escopo A1/A2 vs B condicional e autorização para prototipação R04. Validar demanda, usuários e coeficientes antes de engenharia/publicação. Não interpretar criação de repositório como autorização de lançamento.

---

## Registro de execução — Fatia 0 e Fatia 1 local (27/12/2026)

Branch: `feat/festi-slice-1-public-calculator` (a partir de `9ee556e4ae90d358de56f5cdbe99a3ea0293f17e`).  
Sem deploy, sem alteração de DNS, sem banco remoto, sem modificação em `jukazilli/7venbox` e sem alteração na pasta congelada `docs/design/prototypes/r08/`.

### Fatia 0 — Preflight e ADR 0004
- Repositório `jukazilli/festi` clonado e auditado contra `jukazilli/7venbox` (HEAD `9343c9d8234530a526c8a8ef65262d50b645f16b`).
- Integridade dos 11 arquivos de `docs/design/prototypes/r08/` confirmada contra `SHA256SUMS` (11/11 íntegros no conteúdo LF do Git; checkout Windows com `core.autocrlf=true` convertia text files para CRLF).
- Protótipo R08 executado localmente (`127.0.0.1:4173`) e capturado em desktop (`1280×800`) e mobile (`390×844`) como baseline visual.
- Publicado [ADR 0004](adr/0004-arquitetura-festi-stack-e-modulos.md) definindo stack Astro 5 SSG + React 19 islands + TypeScript strict + Cloudflare Worker/Static Assets + monólito modular.

### Fatia 1 — Superfície pública, domínio puro, compras/orçamento/revisão, rascunhos locais e blog SEO
- **Domínio puro (`src/domain/planning/`):** tipos, moeda BRL em centavos inteiros, conversão de unidades (`un/cento/g/kg/mL/L`), catálogo de **203 entradas** R06/R08 com busca normalizada e fontes (Senado 2013 pp. 191–193, PBH pp. 101–102, referência infantil), motor de sugestões distribuídas (sem auto-sugestão para itens manuais, bebidas alcoólicas e grupos `null`), necessidade em `BigInt` (arredondamento único para cima), ledger de compras/estoque/estorno, revisões idempotentes com concorrência otimista (`baseVersion`), exportação TXT/CSV UTF-8 segura contra formula injection e link WhatsApp.
- **Persistência local opt-in (`src/infrastructure/localDraftStore.ts`):** `festi.plans.v1` com schema versionado, conflito multi-aba (`STORAGE_CONFLICT`), fallback seguro para storage corrompido/indisponível/cheio, duplicação somente de premissas e handoff via `sessionStorage`.
- **Cloudflare Worker base (`worker/index.ts`):** headers de segurança (`CSP`, `X-Frame-Options`, `nosniff`, `HSTS`, `Permissions-Policy`), `noindex/no-store/no-referrer` em `/planejamento`, `/lista-de-compras-e-orcamento`, `/meus-planejamentos` e `/api/*`, e endpoint honesto `GET /api/v1/health`.
- **UI fiel ao R08 (`src/styles/`, `src/layouts/`, `src/components/`, `src/pages/`):** Nunito Sans local (`@fontsource/nunito-sans`), paleta lilás/menta/branco/rosé, ícones Lucide, `:hover` restrito a `@media (hover: hover) and (pointer: fine)`, home sem botões mortos (cards futuros sinalizados honestamente), calculadora wizard 4 etapas reversíveis, planejador (Resumo/Compras/Orçamento/Revisão/Histórico), meus planejamentos, 3 artigos editoriais com fontes, `sitemap.xml`, `robots.txt` e `blog/feed.xml`. Zero AdSense.

### Evidências locais verificadas
- `pnpm check` (`format:check`, `lint`, `typecheck`, `test`, `build`): **passou** (30/30 testes unitários em 4 arquivos, incluindo 10/10 oráculos R03 e cenários R06; 0 erros/warnings em ESLint, `astro check` e `tsc`; build SSG de 10 páginas).
- `pnpm test:e2e` (Playwright): **6/6 testes passaram** cobrindo Home R08, 10 adultos → 160 coxinhas, 36 adultos + 12 crianças → 336/336/240, persistência ao voltar, encomenda → recebida sem duplicar, subtotal conhecido, revisão preservando compras, download real CSV, salvar/duplicar local, SEO/privacidade, responsividade (`360/390/768/1280` sem overflow) e `axe-core` WCAG 2.2 AA (0 violações críticas/sérias).
- Comparação visual desktop/mobile realizada contra screenshots do R08; alinhamento vertical dos campos de formulário da etapa 1 ajustado (`align-content: start`).

### Próximos gates (pendentes)
- **Fatia 2:** SSO central (`account.satortenet.com`, OIDC + PKCE S256 via `ACCOUNT_SERVICE`), Neon PostgreSQL via `HYPERDRIVE` com RLS e ativação de `festi` no catálogo do `7venbox` (requer autorização de infra/staging e env).
- **Fatia 3:** Convites digitais personalizáveis, RSVP público sem login, token privado de gestão de grupo, prazo por fuso do evento e proposta de revisão ao planejamento.
- **Fatia 4:** Controle de acesso opcional por QR único sem PII, check-in atômico server-side, revogação/estorno e POC Wallet separada.
- **Fatia 5:** Lista de presentes (reserva atômica sem cobrança) e planejador de casamento independente.
- **Fatia 6:** Revisão de segurança, performance em campo, validação com usuários reais (`N=0` atual), homologação e autorização de produção/AdSense.

---

## Registro de execução — Fatia 2 local (27/12/2026)

- Fatia 1 consolidada em `main` (`7a358ef`).
- Branch Festi: `feat/festi-slice-2-account-events`.
- Branch `7venbox`: `feat/festi-sso-staging-allowlist` (`2a94fe8` — adicionou origens locais `http://127.0.0.1:4328` e `http://localhost:4328` em `SSO_ALLOWED_CLIENTS.festi`; 131/131 testes do core passaram).
- **Sem** deploy, sem provisionamento remoto, sem banco Neon remoto alterado, sem alteração em `docs/design/prototypes/r08/`.

### Entregas
- [ADR 0005](adr/0005-conta-central-eventos-e-rls.md): contratos SSO OIDC/PKCE, schema RLS, API `/api/v1/events*` e fronteira Fatias 3–5.
- **Banco e CLI:** `db/001_festi_events_foundation.sql` (`festi_events`, `festi_event_plans`, `festi_event_audit_logs`, `ENABLE/FORCE RLS`, role restrita `festi_app`), rollback `.down.sql`, `.env.example` e `scripts/db-cli.mjs` (`status`, `migrate`, `verify-rls`).
- **Domínio de eventos (`src/domain/events/`):** tipos, validação compartilhada (cliente + servidor, incluindo `validatePlanPayload` e `rsvpDeadline <= eventDate`) e timeline R08 de 5 passos.
- **Worker (`worker/{db,auth,events,index}.ts`):** SSO `OIDC Authorization Code + PKCE S256` via `ACCOUNT_SERVICE`, cookies host-only `__Host-`, anti open-redirect, CSRF same-origin, API CRUD idempotente de eventos, conversão cálculo → evento, concorrência otimista (`409 Conflict`), auditoria append-only sem PII e `wrangler.jsonc` atualizado.
- **UI R08 (`/entrar`, `/eventos`, vínculo em Calculadora e Planejador):** card `r8-account-card`, painel `r8-event-card` com timeline responsiva (badges honestos `Previsto · Fatia 3/4`), importação explícita `?importDraft=1`, salvamento remoto `"Salvar na conta"` com recuperação de conflito `409` e sessão expirada `401` preservando o rascunho em memória.

### Evidências locais verificadas
- `pnpm check`: **passou** (`format:check`, `lint`, `astro check` 45 arquivos, `tsc`, Vitest 6/6 arquivos & 38/38 testes, build SSG de 12 páginas).
- `pnpm test:e2e`: **7/7 testes passaram** incluindo fluxo completo `/entrar -> /eventos -> importar da calculadora -> salvar -> 409 Conflict -> 401 sessão expirada` (harness explícito de rota apenas no teste E2E), responsividade `360/390/768/1280` e `axe-core` WCAG 2.2 AA (0 violações críticas/sérias).
- `docs/design/prototypes/r08/`: 11/11 hashes SHA-256 intactos.
- Inspeção visual desktop/mobile realizada em `/entrar` e `/eventos`; corrigidos sobreposição da linha da timeline em 390px e largura dos badges no painel lateral desktop.

---

## Registro de execução — Staging Cloudflare/Neon + Fatia 3 (27/12/2026)

- Branch base staging: `feat/festi-slice-2-account-events` (`881a059`).
- Branch Fatia 3: `feat/festi-slice-3-invites-rsvp`.
- **Sem** alteração em `festi.satortenet.com` DNS, sem deploy de produção, sem alteração em `.env.production`, sem alteração em `docs/design/prototypes/r08/` e sem AdSense.

### Infraestrutura Staging (Parte A)
- **Neon Staging:** `ep-silent-heart-b6wqicyv.c-2.sa-east-1.aws.neon.tech/neondb` (`.env`, gitignored) migrado até `002_festi_invites_rsvp.sql`; role `festi_app` (`bypassrls=false`).
- **Cloudflare Hyperdrive:** `festi-neon-staging` (`220d92ed5b8e4de493d4e62bb4a50133`, `--caching-disabled=true`, `--sslmode=require`).
- **Cloudflare Worker Staging:** `festi-staging` (`https://festi-staging.smkahrun01.workers.dev`), vinculado a `HYPERDRIVE` e `ACCOUNT_SERVICE` (`satortenet-account`), com `X-Robots-Tag: noindex, nofollow` global fora de produção.
- **Pendência no `7venbox` (isolada por segurança):** o repositório local `c:\projetos\7venbox` possuía alterações concorrentes não commitadas em 18 arquivos (incluindo `apps/account/worker/index.ts`). Ele foi mantido intacto. Para concluir o callback SSO ponta a ponta em staging, adicionar `'https://festi-staging.smkahrun01.workers.dev'` em `SSO_ALLOWED_CLIENTS.festi` em `7venbox/apps/account/worker/index.ts` no próximo deploy coordenado do `satortenet-account`.

### Fatia 3 — Convites Digitais R08, RSVP Público sem Login, Lista de Convidados e Revisão
- [ADR 0006](adr/0006-convites-rsvp-e-privacidade.md): token opaco separado do `event_id`, recibo privado por grupo em `#g=<manageToken>` (hash SHA-256 no banco), zero lista nominal pública, homônimos permitidos entre grupos distintos, prazo inclusivo no fuso IANA do evento, rate limit em PostgreSQL e proposta de revisão sem sobrescrita silenciosa.
- **Banco (`db/002_festi_invites_rsvp.sql` + `.down.sql`):** tabelas `festi_invites`, `festi_guest_groups`, `festi_guests` (`ENABLE/FORCE ROW LEVEL SECURITY`) e `festi_public_rate_limits` (sem acesso direto por `festi_app`), funções `SECURITY DEFINER` mínimas (`check_festi_public_rate_limit`, `resolve_public_invite`, `resolve_rsvp_group`, `submit_public_rsvp`), auditoria append-only sem PII atualizada.
- **Verificação RLS em staging (`pnpm db:verify-rls`):** **12/12 PASS** (rolled back cleanly).
- **Domínio puro (`src/domain/invites/`):** validação de convites (5 temas R08, prazo `<= eventDate`, regra de reabertura), RSVP de grupo (limite e dedupe local ao grupo), resumo de contagens, `isDeadlineExpired` por timezone e `evaluateRsvpSync` (bloqueia importação automática se houver `confirmedUnknown > 0`).
- **Worker (`worker/{db,invites,index}.ts`):** `withAnonymousTransaction`, rotas autenticadas do host (`/invite`, `/invite/rotate-token`, `/guests`, `/guests/:guestId`) com CSRF e RLS, rotas públicas rate-limited (`/api/v1/public/invites/:token` e `/rsvp` com `X-Festi-Group-Token`), `/convite` adicionado a `PRIVATE_PATHS` (`noindex, nofollow`, `private, no-store`, `Referrer-Policy: no-referrer`), `/api/v1/health` atualizado para `slice: '3-invites-rsvp'`.
- **UI R08 (`src/components/invites/`, `src/pages/convite.astro`, `EventsApp.tsx`, `PlannerWorkspaceApp.tsx`):** 5 temas visuais (`party`, `romance`, `nature`, `night`, `photo`), wizard de 3 etapas com prévia ao vivo, página pública `/convite` sem login com link de recibo `#g=...`, abas `Visão geral | Convite digital | Convidados` no painel do evento, KPIs ao vivo e banner/aviso de sincronização no planejador abrindo o modal de Revisão com diff (preservando compras, estoque, cotações e extras; `countSource: 'confirmed'` quando em sincronia).

### Evidências verificadas
- `pnpm check`: **passou** (`format:check`, `lint` 0 erros, `astro check` 56 arquivos 0 erros/warnings/hints, `tsc` app & worker, Vitest 8/8 arquivos & 45/45 testes, build SSG de 13 páginas).
- `pnpm test:e2e`: **9/9 testes passaram** (Fatia 1, Fatia 2, Fatia 3 completa, responsividade `360/390/768/1280` sem overflow, `axe-core` WCAG 2.2 AA com 0 violações críticas/sérias em todas as rotas incluindo `/convite`, aba de convite e aba de convidados).
- Inspeção visual desktop/mobile realizada em editor de convites (temas), lista de convidados, banner de revisão no planejador e `/convite`; corrigidos recorte do `<select>` de alimentação no modal de revisão e quebra de linha dos chips no mobile `/convite`.
- Staging Worker (`festi-staging`) validado ao vivo em `/api/v1/health` (`db: "connected"`, `festiAppRole: true`, `ssoBound: true`) e `/convite` (`noindex, nofollow`).


---

## Registro de execução — SSO staging + Fatias 4 e 5 (27/12/2026)

- `7venbox` (`main`, `bdee1af`): `https://festi-staging.smkahrun01.workers.dev` adicionado a `SSO_ALLOWED_CLIENTS.festi`; `satortenet-account` publicado (versão `83cf8185-b669-42e4-a1f3-f2617adfa210`). `/entrar?client_id=festi&redirect_uri=<staging>` responde `200` sem erro de cliente/redirect. `PRODUCT_REGISTRY.festi` não foi alterado.
- Branches Festi: `feat/festi-slice-4-access-control` (Fatia 4) e `feat/festi-slice-5-gifts-wedding` (Fatia 5, empilhada).
- Banco **staging** migrado até `004`; produção (`.env.production`) intocada. `pnpm db:verify-rls`: **20/20 PASS**.

### Fatia 4 — Controle de acesso opcional (QR sem PII)
- [ADR 0007](adr/0007-controle-de-acesso-qr-e-wallet.md) e [avaliação Wallet](architecture/WALLET_TECHNICAL_EVALUATION.md): Google Wallet primeiro (JWT RS256 via Web Crypto); Apple Wallet após conta de emissor e POC de assinatura PKCS#7. Nenhum botão de carteira falso; entrega atual = cartão SVG.
- `db/003`: credenciais 160 bits (hash SHA-256), logs append-only, links de recepção revogáveis, `atomic_festi_checkin` (`FOR UPDATE`, uma única entrada efetiva), estorno com motivo/ator.
- Worker `worker/admission.ts` + integração RSVP (`ownPasses`), UI `AdmissionPanel`, `QrPassCard`, `/recepcao` (equipe com escopo de 1 evento), scanner `BarcodeDetector`/`@zxing/browser` com carga sob demanda e fallback manual.

### Fatia 5 — Presentes e Casamento
- [ADR 0008](adr/0008-lista-de-presentes-e-casamento.md). `db/004`: reserva atômica da última unidade, visão pública sem nomes de quem reservou, cancelamento por token privado `#r=`, `festi_wedding_plans` com versão otimista.
- Worker `gifts.ts`/`wedding.ts`; UI `GiftListPanel`, `/presentes`, `/casamento` (wizard 3 etapas, checklist em 4 grupos, fornecedores informativos, rascunho local `festi.wedding.v1` ou conta). Home com os 6 cards ativos; `sitemap` inclui `/casamento`; `robots` bloqueia `/convite`, `/recepcao`, `/presentes`. Sem checkout/pagamento (Ingify é outro produto).

### Evidências
- `pnpm check` passou; Vitest e Playwright **13/13** (axe WCAG 2.2 AA sem violações críticas/sérias, sem overflow em 360/390/768/1280).
- `festi-staging` (versão `271747f4-aad0-4d26-b67d-ad1ad5a2c852`): health `slice: 5-gifts-wedding`, `db: connected`; `/convite`, `/recepcao`, `/presentes` com `noindex, no-store`.
- `r08/SHA256SUMS`: 11/11 íntegros.

### Pendências honestas
- Callback SSO completo em staging ainda precisa de login real de um usuário (teste manual do titular).
- Pass Wallet exige contas de emissor/credenciais (decisão e custo do titular).
- Lista de presentes e `/casamento` ainda sem aba de wizard no mobile revisada visualmente em 390px.

---

## Registro de execução — Evolução UX R09 e Participações (27/12/2026)

- Branch: `feat/festi-r09-ux-evolution` (a partir de `aea8de2`).
- Documento de referência: [R09_UX_EVOLUTION.md](design/R09_UX_EVOLUTION.md).
- Banco **staging** migrado até `005_festi_participations.sql` (`pnpm db:verify-rls`: **22/22 PASS**). Produção (`.env.production`), DNS `festi.satortenet.com` e `docs/design/prototypes/r08/` intocados.

### Entregas principais
- **Assistente guiado unificado (`EventWizardFlow.tsx`):** 5 etapas (`O evento` → `Cardápio` → `Compras e orçamento` → `Convite digital` → `Presentes e entrada`) reaproveitando calculadora e planejador em modo embutido, com botão explícito **"Pular esta etapa"** nas etapas opcionais (2–5), mantendo `/calculadora-de-festa`, `/lista-de-compras-e-orcamento` e `/planejamento` funcionais como ferramentas avulsas.
- **Painel de evento limpo (`EventsApp.tsx`):** Action Hub com 1 tarefa mental por card e zero abas aninhadas; cada módulo abre uma tela focada com `← Voltar ao painel`; `Excluir evento` movido para dentro de `Editar dados`.
- **Recepção dedicada (`ReceptionStaffApp.tsx`):** lançada diretamente pelo botão **`Iniciar recepção`** em `Meus eventos` ou no painel do evento (`/recepcao?eventId=<id>` modo anfitrião e `/recepcao?t=<staffToken>` modo equipe), com modais focados para `Convites QR`, `Link da equipe` e `Estornar`. Removido `AdmissionPanel.tsx` sem uso.
- **Ícones reais e CSS uniforme de formulários:** substituídos emojis crus de temas de convite por ícones `lucide-react` (`ThemeIcon.tsx`); padronizados `input`, `select` (chevron SVG próprio, `appearance: none`) e `textarea` em `src/styles/global.css`. Auditoria de toque móvel confirmou `0` regras `:hover` fora de `@media (hover: hover) and (pointer: fine)`.
- **Conversão de convidado para conta e `Meus eventos: Criei | Participei`:** após RSVP público sem login em `/convite`, card de CTA **"Guarde este convite em Meus eventos"** / vínculo automático (`participant_user_id` via `POST /api/v1/participations/claim` com bloqueio `409` contra apropriação indevida) e `GET /api/v1/participations`, separando `Meus eventos` nas abas **`Criei`** e **`Participei`** com acesso ao QR pass.

### Evidências verificadas
- `pnpm check`: **passou** (Prettier, ESLint 0 erros, `astro check` 83 arquivos 0 erros/warnings/hints, `tsc` app & worker, Vitest **13/13 arquivos & 57/57 testes**, Astro build **16 páginas**).
- `pnpm test:e2e`: **14/14 testes Playwright + `axe-core` WCAG 2.2 AA PASS** (incluindo `role="progressbar"` em `.r7-progress` de `ReceptionStaffApp.tsx`).
- Revisão visual em **13 screenshots** desktop (`1280px`) e mobile (`390px`) com **`diff=0` overflow horizontal** em todas as telas (`/eventos` `Criei`/`Participei`, Action Hub, Wizard Etapa 1, Convite/Temas, `/recepcao?eventId=...`, `/convite` pós-RSVP, `/presentes` e `/casamento` em 390px); ajustado alinhamento horizontal do ícone `<Camera />` no placeholder da recepção (`justifyItems: 'center'`).
- Deploy staging (`festi-staging`, versão `5354bc35-00c4-4007-83b3-60267b511b74`) validado ao vivo:
  - `GET /api/v1/health` → `200`, `slice: "r09-ux-participations"`, `db: "connected"`, `festiAppRole: true`, `ssoBound: true`, `persistence: "neon-rls"`.
  - `GET /api/v1/participations` → `401`.
  - `/recepcao`, `/convite`, `/presentes`, `/eventos` → `200`, `X-Robots-Tag: noindex, nofollow`, `Cache-Control: private, no-store`.
  - `/casamento` → `200`, `X-Robots-Tag: noindex, nofollow`.
- `docs/design/prototypes/r08/SHA256SUMS`: **11/11 íntegros** (`0` diff em `r08/`).

---

## Registro de execução — Fatia 6: Tarefas do anfitrião, correções reais e release prep (27/12/2026)

- Branch: `feat/festi-slice-6-tasks-and-release-prep` (a partir de `feat/festi-r09-ux-evolution` / `9323ce8`).
- Escopo funcional completo entregue antes das ondas de refino visual **R10 UI/UX** ([R10_UX_UI_BACKLOG.md](design/R10_UX_UI_BACKLOG.md)).
- Produção (`.env.production`), DNS `festi.satortenet.com`, `PRODUCT_REGISTRY.festi` e `docs/design/prototypes/r08/` permanecem intocados.

### Entregas principais
- **Tarefas do anfitrião por evento:** `db/006_festi_host_tasks.sql` + `.down.sql` (aplicada em staging Neon; `pnpm db:verify-rls` **24/24 PASS**), domínio puro (`src/domain/tasks/`), Worker `worker/tasks.ts` (`/api/v1/events/:id/tasks*`, seed opt-in único com `409`), `HostTasksPanel.tsx` e card `Tarefas do anfitrião` no Action Hub (`?tab=tasks`).
- **Correções funcionais e de segurança:**
  - `Permissions-Policy: camera=(self)` exclusivamente em `/recepcao` (`camera=()` mantido nas demais rotas) para desbloquear leitura de QR em navegadores reais.
  - Modal **`Histórico`** em `/recepcao?eventId=<id>` (modo anfitrião) exibindo `hostOverview.logs` com rótulos pt-BR, além de exibição explícita de erros em `undo`, `reissue`, `revoke` e gestão de links de equipe.
  - Link quebrado `Recepção QR` em `WeddingPlannerApp.tsx` corrigido para `/recepcao?eventId=<id>` e atalhos para `Cardápio e compras` e `Tarefas do evento` adicionados.
- **Documentação e CI:** `.github/workflows/ci.yml`, [API_AND_SCHEMA_CONTRACT.md](architecture/API_AND_SCHEMA_CONTRACT.md), [TRACEABILITY_R03_R08.md](engineering/TRACEABILITY_R03_R08.md), [QA_AND_RELEASE_RUNBOOK.md](engineering/QA_AND_RELEASE_RUNBOOK.md), [R10_UX_UI_BACKLOG.md](design/R10_UX_UI_BACKLOG.md) e [CHANGELOG.md](../CHANGELOG.md).

### Evidências verificadas (Fatia 6)
- `pnpm check`: **passou** (Prettier, ESLint 0 erros, `astro check` 90 arquivos 0 erros/warnings/hints, `tsc` app & worker, Vitest **15/15 arquivos & 63/63 testes**, build SSG **16 páginas**).
- `pnpm test:e2e`: **15/15 testes Playwright + `axe-core` WCAG 2.2 AA PASS** (incluindo `Tarefas do anfitrião` com atualização otimista e rollback + modal `Histórico` em `/recepcao?eventId=...`).
- `pnpm db:verify-rls` (Neon staging): **24/24 PASS** (rollback limpo).
- `docs/design/prototypes/r08/SHA256SUMS`: **11/11 OK** (`0` diff em `r08/`).
- Auditoria `:hover` em `src/styles/global.css`: `0` seletores fora de `@media (hover: hover) and (pointer: fine)`.
- Staging Worker (`festi-staging`, versão `1aeb4290-abf6-416c-9751-cc6f09e21efe`) validado ao vivo:
  - `GET /api/v1/health` → `200`, `slice: "6-complete-scope-release-prep"`, `db: "connected"`, `festiAppRole: true`, `ssoBound: true`, `persistence: "neon-rls"`.
  - `GET /api/v1/events/11111111-1111-4111-8111-111111111111/tasks` → `401`.
  - `GET /recepcao` → `200`, `Permissions-Policy: camera=(self), microphone=(), geolocation=()`, `X-Robots-Tag: noindex, nofollow`, `Cache-Control: private, no-store`.
  - `GET /` → `200`, `Permissions-Policy: camera=(), microphone=(), geolocation=()`, `X-Robots-Tag: noindex, nofollow`.

### Próxima fase
- **Ondas R10 UI/UX** (alinhamento ao fluxo limpo estilo `tic.` mantendo header/footer Festi, eliminação de wizard dentro de wizard, correção de barras de rolagem/recorte da prévia de convite e redução de botões simultâneos).
- Validação manual pelo titular do login SSO real em staging, decisão sobre credenciais Wallet e autorização posterior de produção.

---

## Registro de execução — Ondas R10 UI/UX (27/12/2026)

- Branch: `feat/festi-r10-ux-ui-cleanup` (a partir de `feat/festi-slice-6-tasks-and-release-prep` / `59e7340`).
- Referência: [R10_UX_UI_BACKLOG.md](design/R10_UX_UI_BACKLOG.md).

### Entregas principais
- **Shell único estilo `tic.` ([WizardShell.tsx](../src/components/ui/WizardShell.tsx)):** stepper horizontal numerado em faixa limpa logo abaixo do header do Festi e **um único rodapé** (`Voltar` | `Pular esta etapa` opcional | `Continuar`), mantendo header e footer globais e rolando automaticamente ao topo (`window.scrollTo({ top: 0, behavior: 'instant' })`) ao avançar/voltar de etapa.
- **Fim do "wizard dentro de wizard":** `EventWizardFlow`, `PartyCalculatorApp` (embutido com abas `Escolher itens | Ajustar quantidades`, standalone com `WizardShell`), `PlannerWorkspaceApp` (embutido sem cabeçalho/rodapé duplicados), `InviteEditorPanel` (embutido em tela única 2 colunas com `onRegisterSave`) e wizard de `/casamento` unificados.
- **Correções de rolagem, recorte e ruído visual:** `overflow-x: clip` + `scrollbar-gutter: stable` em `html`, `.cat-chips` com `flex-wrap: wrap` (sem barra horizontal sob categorias), `scrollbar-width: thin` em listas/modais, chevron SVG restaurado em `.r8-guest-controls select`, `cardOverflow: 0` em `InvitePreviewCard`, ações secundárias de link em `<details className="r10-disclosure">Configurações do link</details>` e cards planos `.r10-option-card` na Etapa 5.

### Evidências verificadas (R10)
- `pnpm check`: **passou** (Prettier, ESLint 0 erros, `astro check` 91 arquivos 0 erros/warnings/hints, `tsc` app & worker, Vitest **15/15 arquivos & 63/63 testes**, build SSG **16 páginas**).
- `pnpm test:e2e`: **16/16 testes Playwright + `axe-core` WCAG 2.2 AA PASS** (novo teste R10 confirmando `1` `.r10-wizard-footer`, `0` `.wizard-foot`, `0` `.mod-progress` nas 5 etapas do assistente e `cardOverflow <= 1` na prévia de convite em `1280px` e `390px`).
- Revisão visual em **9 capturas** desktop (`1280px`) e mobile (`390px`), com re-captura pós-fix de `scrollTo(0)` nas Etapas 4 e 5.
- Auditoria `:hover`: `0` seletores fora de `@media (hover: hover) and (pointer: fine)`.
- `docs/design/prototypes/r08/SHA256SUMS`: **11/11 OK** (`0` diff em `r08/`).
- Staging Worker (`festi-staging`, versão `400bc29f-eb72-4c16-b29a-1be18bd22b7c`) publicado e validado ao vivo.

### Refino R10.5 — Navegação no topo, fim do "Pular", 7 etapas e `CollapsibleSection` (27/12/2026)
- **`Voltar` / `Continuar` no topo** dentro de `.r10-stepper-bar` (zero rodapé no wizard); botão `"Pular esta etapa"` removido.
- **7 etapas distintas em `EventWizardFlow`:** `O evento` → `Cardápio` → `Personalizados` → `Quantidades` → `Compras` → `Convite` → `Extras`.
- **Sugestões automáticas em tempo real** ao adicionar/remover itens (preservando edições manuais); botão `"Reaplicar sugestões"` removido em favor de faixa informativa `.r10-info-strip`.
- **Novo [CollapsibleSection.tsx](../src/components/ui/CollapsibleSection.tsx):** substituiu todos os `<details>`/`<summary>` nativos dentro de componentes React (`Ajustes de cálculo` e `Configurações do link`) por chevron Lucide animado.
- **Verificações:** `pnpm check` (92 arquivos, Vitest **15/15 arquivos · 63/63 testes**, build 16 páginas), `pnpm test:e2e` (**16/16 Playwright + `axe-core` WCAG 2.2 AA**), 5 capturas desktop/mobile (`details: 0`, `footers: 0`), `:hover` audit (`0` fora de `@media`), `r08/SHA256SUMS` (`11/11 OK`).
- Staging Worker (`festi-staging`, versão `0023197e-f50b-4fc5-8d80-ad4549993415`) publicado e validado ao vivo.

### Refino R10.6 — Tela de Convite digital standalone no `WizardShell` (28/12/2026)
- `EventsApp` monta `InviteEditorPanel` em largura total (sem `.app-shell` externo).
- `InviteEditorPanel` standalone migrado para `WizardShell` (`Informações` · `Tema visual` · `Compartilhar` | `Voltar ao painel` · `Ver convidados`), removendo card externo, `.mod-progress`, `.wizard-foot` inferior e botão duplicado.
- Em `Compartilhar`: `Copiar link`, `Enviar por WhatsApp`, `Visualizar convite` e `CollapsibleSection` *Configurações do link* com 2 linhas simétricas (`Receber confirmações` | `Encerrar/Reabrir` e `Substituir link` | `Regenerar link`).
- Verificado: `pnpm check` (92 arquivos, 63/63 Vitest, 16 páginas), `pnpm test:e2e` (**16/16 PASS** + `axe-core` WCAG 2.2 AA), 3 screenshots desktop/mobile (`cardOverflow: 0`), `:hover` audit (`0`), `r08/SHA256SUMS` (`11/11 OK`). Staging Worker versão `0ac92f24-71d6-446d-a35e-9bc0fc9211ac`.
