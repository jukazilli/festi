# ADR 0006 — Convites Digitais, RSVP Público sem Login e Privacidade

- **Status:** Aceito (Fatia 3)
- **Data:** 2026-12-27
- **Contexto:** O Festi permite que organizadores criem convites digitais personalizados (5 temas visuais aprovados no protótipo R08), compartilhem por link opaco e recebam confirmações de presença (RSVP) de convidados **sem necessidade de cadastro**, além de gerenciar a lista centralizada e propor revisões ao planejamento.

## Decisões

1. **Token opaco de convite separado do `event_id`:**
   - A tabela `festi_invites` armazena `public_token` (legível **apenas** pelo dono autenticado via RLS, para que ele possa copiar o link novamente) e `token_digest` (SHA-256 base64url indexado, usado para busca anônima via função `SECURITY DEFINER`).
   - O `event_id` nunca é exposto na rota pública `/convite`.
   - O anfitrião pode rotacionar/regenerar o link (`POST /api/v1/events/:id/invite/rotate-token`), invalidando imediatamente o token anterior.

2. **Recibo privado por grupo via fragmento `#g=` (zero lista pública):**
   - Ao confirmar presença sem login, o servidor gera um `manage_token` criptográfico de 32 bytes e armazena **somente** o hash SHA-256 (`manage_token_digest`) em `festi_guest_groups`.
   - O `manage_token` é retornado uma única vez na criação e composto no link `/convite?t=<token>#g=<manageToken>`. Como o fragmento `#g=` não é enviado em requisições HTTP, não vaza em logs de servidor nem em headers `Referer`.
   - Um convidado com recibo válido pode visualizar e editar **apenas** o seu próprio grupo. Nunca existe listagem nominal pública de convidados.

3. **Homônimos permitidos entre grupos distintos:**
   - A identidade no RSVP é escopada por grupo (`group_id`). Duplicidades case-insensitive são bloqueadas apenas **dentro da mesma submissão de grupo**, evitando colisão ou vazamento de informação entre famílias diferentes com nomes iguais.

4. **Prazo inclusivo no fuso do evento e regra de reabertura:**
   - `rsvp_deadline` é avaliado de forma inclusiva até o fim do dia civil local (`23:59:59`) no fuso IANA do evento (`festi_events.timezone`, padrão `America/Sao_Paulo`).
   - `rsvp_deadline` nunca pode ser posterior a `event_date`.
   - Se o organizador tentar reabrir confirmações (`rsvpClosed: false`) enquanto o prazo estiver expirado, a API retorna `422` exigindo estender ou limpar o prazo antes de reabrir.

5. **Isolamento RLS e funções `SECURITY DEFINER` mínimas:**
   - Todas as tabelas (`festi_invites`, `festi_guest_groups`, `festi_guests`) possuem `ENABLE` e `FORCE ROW LEVEL SECURITY` vinculadas a `owner_user_id = current_setting('app.current_user_id', true)::uuid`.
   - A tabela `festi_public_rate_limits` possui RLS habilitado com zero políticas para `festi_app`, sendo acessível apenas por `check_festi_public_rate_limit`.
   - As funções `SECURITY DEFINER` (`resolve_public_invite`, `resolve_rsvp_group`, `submit_public_rsvp`, `check_festi_public_rate_limit`) usam `SET search_path = public, pg_temp`, têm `REVOKE ALL FROM PUBLIC`, `GRANT EXECUTE TO festi_app`, e **nunca** retornam `owner_user_id`, `public_token` ou convidados de outros grupos.
   - Os logs em `festi_event_audit_logs` registram apenas contagens agregadas (`count`, `confirmedCount`), sem nomes ou PII.

6. **Integração RSVP → Planejamento sem sobrescrita silenciosa:**
   - Apenas convidados `status = 'confirmed'` com faixa etária classificada (`adult` ou `kid`) compõem a proposta de atualização do planejamento.
   - `pending` e `declined` nunca entram automaticamente no cálculo.
   - Se existir qualquer convidado confirmado com `age_group = 'unknown'`, a importação automática é **bloqueada** com orientação explícita ao organizador para classificá-lo primeiro.
   - Quando há diferença entre confirmados classificados e o plano atual, o planejador exibe um banner explícito que abre o modal de **Revisão com diff** (`computeRevisionDiff` + `applyRevision`), preservando integralmente compras já registradas, estoque, cotações e extras.

7. **Privacidade HTTP e SEO:**
   - `/convite` e todas as rotas `/api/v1/public/invites/*` retornam `X-Robots-Tag: noindex, nofollow`, `Cache-Control: private, no-store` e `Referrer-Policy: no-referrer`.
   - Limitação de taxa (rate limiting) persistida em PostgreSQL protege leitura e envio público contra abuso.

## Consequências

- O organizador compartilha um único link de fácil uso sem exigir conta dos convidados.
- Nenhum dado pessoal de terceiros é acessível via rota pública ou enumeração.
- O cálculo de festa mantém consistência contábil ao revisar quantidades a partir dos confirmados.
