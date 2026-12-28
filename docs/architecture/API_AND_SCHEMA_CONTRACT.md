# Festi — Contrato de API, Banco de Dados e Integração Satortenet

**Versão:** Fatia 6 (`slice: 6-complete-scope-release-prep`)  
**Data:** 27/12/2026  
**Escopo:** `jukazilli/festi` (produto independente integrado ao `jukazilli/7venbox`).

## 1. Contratos de ecossistema Satortenet

| Integração | Contrato | Estado atual |
|---|---|---|
| Repositório independente | Sem `git submodule` em `7venbox`; Worker próprio em Cloudflare Workers | Ativo (`jukazilli/festi`) |
| Autenticação SSO | OIDC Authorization Code + PKCE S256 via `ACCOUNT_SERVICE` (`satortenet-account`, endpoints internos `/api/v1/internal/sessions/{exchange,verify,revoke}`) | Ativo em staging (`festi-staging`) |
| Allowlist de callback | `SSO_ALLOWED_CLIENTS.festi` em `7venbox/apps/account/worker/index.ts` | `https://festi.satortenet.com` + `https://festi-staging.smkahrun01.workers.dev` |
| Cookies de sessão | Host-only `__Host-satortenet_session` (`HttpOnly; Secure; SameSite=Lax; Path=/`, sem `Domain` compartilhado) | Ativo |
| Catálogo central (`PRODUCT_REGISTRY`) | `packages/auth-core/src/products.ts` (`accessModel: 'free'`, `supportsEditorial: true`, `supportsMcp: true`) | `status: 'coming_soon'` até autorização de produção |
| Dados entre produtos | Somente via `integration_grants` explícito e revogável | Nenhuma integração automática ativa |
| Monetização / AdSense | Proibido em áreas autenticadas, RSVP, `/convite`, `/presentes`, `/recepcao` | Desativado em todo o app até aprovação de produção |

## 2. Segurança global e headers HTTP (`worker/index.ts`)

- Todas as respostas: `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `X-Permitted-Cross-Domain-Policies: none`, `Strict-Transport-Security`, `Content-Security-Policy` (`default-src 'self'`).
- `Permissions-Policy`:
  - Global: `camera=(), microphone=(), geolocation=()`.
  - Exclusivamente `/recepcao` e `/recepcao/*`: `camera=(self), microphone=(), geolocation=()`.
- Rotas privadas (`/planejamento`, `/lista-de-compras-e-orcamento`, `/meus-planejamentos`, `/eventos`, `/entrar`, `/convite`, `/recepcao`, `/presentes`, `/api/*`):
  - `Cache-Control: private, no-store`
  - `X-Robots-Tag: noindex, nofollow`
  - `Referrer-Policy: no-referrer`
- Ambientes não produtivos (`ENV_NAME !== 'production'`): `X-Robots-Tag: noindex, nofollow` também nas rotas públicas.
- Mutações autenticadas: validação CSRF same-origin (`assertSameOrigin`).
- Mutações públicas (RSVP, reserva de presentes, recepção): rate limit em PostgreSQL via `check_festi_public_rate_limit` (`SECURITY DEFINER`).

## 3. Inventário de endpoints (`/api/v1/*`)

### Saúde e Autenticação
| Método | Rota | Auth | Resposta / Notas |
|---|---|---|---|
| `GET/HEAD` | `/api/v1/health` | Pública | `{ ok, product, slice, env, db, festiAppRole, ssoBound, persistence }` |
| `GET` | `/api/v1/auth/sso/login` | Pública | Inicia fluxo OIDC + PKCE S256 com cookie transitório `__Host-` |
| `GET` | `/api/v1/auth/sso/callback` | Pública (state) | Valida `state`, troca código via `ACCOUNT_SERVICE`, emite cookie `__Host-` |
| `GET` | `/api/v1/auth/me` | Sessão opcional | `{ authenticated, ssoConfigured, user }` |
| `POST` | `/api/v1/auth/logout` | CSRF | Revoga sessão no `ACCOUNT_SERVICE` e limpa cookie |

### Eventos e Planejamento (anfitrião, RLS por `owner_user_id`)
| Método | Rota | Notas |
|---|---|---|
| `GET` | `/api/v1/events` | Lista eventos do usuário autenticado |
| `POST` | `/api/v1/events` | Cria evento (idempotente via `idempotencyKey`, opcional `initialPlan`) |
| `GET` | `/api/v1/events/:id` | Retorna `{ event, plan, planVersion, countSource }` |
| `PATCH` | `/api/v1/events/:id` | Atualiza metadados com concorrência otimista (`expectedVersion`, `409`) |
| `DELETE` | `/api/v1/events/:id` | Exclui evento e cascateia dependências |
| `PUT` | `/api/v1/events/:id/plan` | Salva plano (`expectedVersion`, `409 Conflict` preservando versão atual) |

### Tarefas do Anfitrião (Fatia 6, RLS por `owner_user_id`)
| Método | Rota | Notas |
|---|---|---|
| `GET` | `/api/v1/events/:id/tasks` | `{ tasks, summary: { total, pending, done } }` |
| `POST` | `/api/v1/events/:id/tasks` | Cria tarefa (`title` 1–140, `category` 1–40, `dueDate` ISO opcional) |
| `POST` | `/api/v1/events/:id/tasks/seed` | Popula checklist sugerido por `event_type` (retorna `409` se já houver tarefas) |
| `PATCH` | `/api/v1/events/:id/tasks/:taskId` | Atualiza `title`, `category`, `dueDate` ou `status` (`pending`/`done`) |
| `DELETE` | `/api/v1/events/:id/tasks/:taskId` | Remove tarefa |

### Convites, RSVP e Participações (Fatia 3 + R09)
| Método | Rota | Auth | Notas |
|---|---|---|---|
| `GET/PUT` | `/api/v1/events/:id/invite` | Host | Lê ou cria/atualiza convite (`theme`, `maxGuestsPerGroup`, `rsvpDeadline <= eventDate`) |
| `POST` | `/api/v1/events/:id/invite/rotate-token` | Host | Rotaciona token público e invalida link anterior |
| `GET/POST` | `/api/v1/events/:id/guests` | Host | Lista convidados + resumo ou adiciona manualmente |
| `PATCH/DELETE` | `/api/v1/events/:id/guests/:guestId` | Host | Edita faixa/status ou remove convidado |
| `GET` | `/api/v1/public/invites/:token` | Pública (RL) | Metadados sem PII de terceiros; `X-Festi-Group-Token` opcional retorna próprio grupo e passes |
| `POST` | `/api/v1/public/invites/:token/rsvp` | Pública (RL) | Cria ou edita próprio grupo (`manageToken` retornado apenas na criação) |
| `GET` | `/api/v1/participations` | Sessão | Lista eventos em que o usuário vinculou participação (`Criei \| Participei`) |
| `POST` | `/api/v1/participations/claim` | Sessão | Vincula grupo RSVP via posse de `inviteToken + manageToken` (`409` se já vinculado a outro usuário) |

### Controle de Acesso QR e Recepção (Fatia 4)
| Método | Rota | Auth | Notas |
|---|---|---|---|
| `GET` | `/api/v1/events/:id/admission/overview` | Host | Métricas, convidados confirmados, passes QR, links de equipe e últimos 30 logs |
| `POST` | `/api/v1/events/:id/admission/toggle` | Host | Habilita/desabilita controle de acesso e emite QRs pendentes |
| `POST` | `/api/v1/events/:id/admission/checkin` | Host | Check-in atômico (`FOR UPDATE`) por token ou `guestId` |
| `POST` | `/api/v1/events/:id/admission/undo` | Host | Estorno auditado com motivo obrigatório |
| `POST` | `/api/v1/events/:id/admission/credentials/:guestId/{reissue,revoke}` | Host | Reemite ou revoga QR individual |
| `POST` | `/api/v1/events/:id/admission/reception-links` | Host | Cria link opaco de equipe com escopo de 1 evento |
| `DELETE` | `/api/v1/events/:id/admission/reception-links/:linkId` | Host | Revoga link de equipe |
| `GET` | `/api/v1/reception/session` | `X-Festi-Reception-Token` (RL) | Sessão de recepção escopada a 1 evento |
| `POST` | `/api/v1/reception/{checkin,undo}` | `X-Festi-Reception-Token` (RL) | Check-in atômico ou estorno pela equipe |

### Lista de Presentes e Casamento (Fatia 5)
| Método | Rota | Auth | Notas |
|---|---|---|---|
| `GET/PUT` | `/api/v1/events/:id/gifts` | Host | Lê ou cria/atualiza lista de presentes |
| `POST` | `/api/v1/events/:id/gifts/rotate-token` | Host | Rotaciona token público da lista |
| `POST` | `/api/v1/events/:id/gifts/items` | Host | Adiciona presente (rejeita URLs não HTTP/HTTPS com `422`) |
| `DELETE` | `/api/v1/events/:id/gifts/items/:itemId` | Host | Remove item |
| `POST` | `/api/v1/events/:id/gifts/reservations/:resId/release` | Host | Libera reserva ativa |
| `GET` | `/api/v1/public/gifts/:token` | Pública (RL) | Lista pública sem nomes de quem reservou |
| `POST` | `/api/v1/public/gifts/:token/reserve` | Pública (RL) | Reserva atômica (bloqueia disputa da última unidade com `409`) |
| `POST` | `/api/v1/public/gifts/:token/cancel` | Pública (RL) | Cancela via `X-Festi-Gift-Cancel-Token` |
| `GET/PUT` | `/api/v1/events/:id/wedding` | Host | Planejador de casamento independente com versão otimista (`409`) |

## 4. Schema Neon PostgreSQL e Matriz RLS (`001`–`006`)

Todas as tabelas de domínio aplicam `ENABLE ROW LEVEL SECURITY` e `FORCE ROW LEVEL SECURITY` para a role restrita `festi_app` (`bypassrls=false`).

| Migration | Tabelas / Funções | Isolamento |
|---|---|---|
| `001` | `festi_events`, `festi_event_plans`, `festi_event_audit_logs` | `owner_user_id = current_setting('app.current_user_id')`; audit append-only |
| `002` | `festi_invites`, `festi_guest_groups`, `festi_guests`, `festi_public_rate_limits` | RLS por `owner_user_id`; acesso público apenas via funções `SECURITY DEFINER` com digest SHA-256 |
| `003` | `festi_access_credentials`, `festi_admission_logs`, `festi_reception_tokens`, `atomic_festi_checkin` | RLS por `owner_user_id`; logs append-only; uma única entrada efetiva via `FOR UPDATE` |
| `004` | `festi_gift_lists`, `festi_gift_items`, `festi_gift_reservations`, `festi_wedding_plans` | RLS por `owner_user_id`; reserva atômica sem expor reservantes |
| `005` | `festi_guest_groups.participant_user_id`, `claim_rsvp_participation`, `list_user_participations` | Bloqueio `already_claimed` (`409`); listagem restrita ao próprio grupo |
| `006` | `festi_event_tasks` | RLS por `owner_user_id` (`SELECT/INSERT/UPDATE/DELETE`) |

Verificação automatizada: `pnpm db:verify-rls` (**24/24 PASS** em Neon staging com rollback limpo).
