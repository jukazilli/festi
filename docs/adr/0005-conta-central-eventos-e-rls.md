# ADR 0005 — Conta central Satortenet (OIDC/PKCE), multi-eventos e Neon PostgreSQL com FORCE RLS

- **Data:** 2026-12-27
- **Status:** Aceito para implementação local (Fatia 2); provisionamento remoto/Hyperdrive/Neon staging aguardam autorização específica.
- **Referências:** [ADR 0001](0001-satortenet-infra.md), [ADR 0004](0004-arquitetura-festi-stack-e-modulos.md), [Handoff R08](../engineering/GEMINI_HANDOFF_FESTI_R08.md), `jukazilli/7venbox:docs/architecture/SATORTENET_APP_CONTRACT.md` (v1.0).

## 1. Contexto

Na Fatia 1, o Festi entregou a calculadora pública, compras, orçamento, revisão, exportação e rascunhos locais opt-in sem backend. Na **Fatia 2**, o organizador passa a contar com autenticação central **gratuita** via `account.satortenet.com` (sem cadastro paralelo, sem paywall) e modelo relacional multi-eventos preparado para Neon PostgreSQL com isolamento estrito por usuário (`FORCE ROW LEVEL SECURITY`).

## 2. Decisões

### 2.1 Identidade central (`SATORTENET_APP_CONTRACT` v1.0)
- Fluxo `OIDC Authorization Code + PKCE S256` contra `account.satortenet.com/entrar?client_id=festi`.
- Worker Festi usa exclusivamente o Service Binding `ACCOUNT_SERVICE` (`https://account.internal/api/v1/internal/sessions/{exchange,verify,revoke}`).
- Cookie transitório OIDC: `__Host-satortenet_festi_oidc` (`HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=600`, sem `Domain=`).
- Cookie de sessão: `__Host-satortenet_session` (`HttpOnly; Secure; SameSite=Lax; Path=/`, sem `Domain=`).
- `sanitizeReturnTo` bloqueia open redirects (`//`, `://`, `\`, `/api/*`).
- Mutações exigem validação CSRF (`Origin === requestUrl.origin` ou `Sec-Fetch-Site === 'same-origin'`).
- Allowlist de desenvolvimento local (`http://127.0.0.1:4328`, `http://localhost:4328`) proposta em branch dedicada no `7venbox` (`feat/festi-sso-staging-allowlist`), preservando `PRODUCT_REGISTRY.festi.status = 'coming_soon'` até liberação de produção.

### 2.2 Modelo de dados e isolamento RLS (`db/001_festi_events_foundation.sql`)
- Role de runtime restrita: `festi_app` (`NOLOGIN NOBYPASSRLS NOSUPERUSER NOCREATEDB NOCREATEROLE`).
- Toda transação autenticada executa `BEGIN` → `SET LOCAL ROLE festi_app` → `SELECT set_config('app.current_user_id', $1, true)` → query → `COMMIT`.
- Tabelas com `ENABLE` + `FORCE ROW LEVEL SECURITY` e `REVOKE ALL FROM PUBLIC`:
  1. `festi_events`: entidade central do evento (`owner_user_id`, `kind`, `title`, `event_type`, `event_date`, `rsvp_deadline <= event_date`, `timezone`, `location`, `estimated_adults`, `estimated_kids`, `access_control_enabled DEFAULT false`, `status`, `version`, `idempotency_key` único parcial por dono).
  2. `festi_event_plans`: planejamento vinculado 1:1 (`event_id` PK FK `ON DELETE CASCADE`, `owner_user_id`, `service_mode`, `adults`, `kids`, `count_source`, `target_budget_cents`, `version`, `plan_snapshot jsonb`).
  3. `festi_event_audit_logs`: trilha append-only (`SELECT, INSERT` apenas para `festi_app`), **sem PII, nomes de convidados ou tokens**.
- Rollback documentado em `db/001_festi_events_foundation.down.sql`.
- CLI de migração `scripts/db-cli.mjs` com `pg_advisory_lock`, checksum SHA-256 e comando `verify-rls` executado em transação `ROLLBACK`.

### 2.3 Contratos de API (`/api/v1/*`)
Todas as rotas respondem `Cache-Control: private, no-store`, `X-Robots-Tag: noindex, nofollow` e `Referrer-Policy: no-referrer`:
- `GET /api/v1/auth/sso/login?returnTo=...`
- `GET /api/v1/auth/sso/callback?code=...&state=...`
- `GET /api/v1/auth/me`
- `POST /api/v1/auth/logout` (CSRF)
- `GET /api/v1/events` (`401` sem sessão)
- `POST /api/v1/events` (CSRF, idempotente via `idempotencyKey`, aceita `initialPlan` opcional para conversão cálculo→evento atômica)
- `GET /api/v1/events/:id` (`404` se não existir ou pertencer a outro usuário)
- `PATCH /api/v1/events/:id` (CSRF, `expectedVersion` obrigatório → `409 Conflict` com estado atual)
- `PUT /api/v1/events/:id/plan` (CSRF, validação server-side completa do snapshot + `expectedVersion` → `409 Conflict` com plano atual)
- `DELETE /api/v1/events/:id` (CSRF, exclusão definitiva com `ON DELETE CASCADE`)

### 2.4 Fronteira para próximas fatias
- **Fatia 3 (convites e RSVP):** adicionará tabelas `festi_invites`, `festi_guest_groups`, `festi_guests` com tokens opacos e funções `SECURITY DEFINER` mínimas para RSVP anônimo sem expor lista nominal ou `owner_user_id`.
- **Fatia 4 (recepção e QR):** utilizará `access_control_enabled` (já modelado com default `false`), tokens ≥128 bits armazenados por hash e check-in transacional atômico.
- **Fatia 5 (presentes e casamento):** entidades desacopladas vinculáveis a `event_id`.
- **Zero pagamentos/ingressos no Festi** (domínio exclusivo do Ingify).

## 3. Consequências
- **Positivas:** zero auth duplicada, isolamento real no PostgreSQL (defesa em profundidade contra IDOR), recuperação limpa de conflito `409` e sessão expirada `401` sem perder o rascunho em memória.
- **Pendência para homologação real:** provisionar banco Neon staging/prod, Hyperdrive binding e deploy de `ACCOUNT_SERVICE` com autorização expressa; só então rodar `pnpm db:migrate` e `pnpm db:verify-rls` contra o banco real.
