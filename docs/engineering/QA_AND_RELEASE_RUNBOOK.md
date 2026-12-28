# Festi — Matriz de QA e Runbook de Release / Operação

**Data:** 27/12/2026  
**Ambiente ativo:** Staging (`https://festi-staging.smkahrun01.workers.dev`) — produção ainda **não autorizada**.

## 1. Matriz de QA local e CI

| Categoria | Comando / Ferramenta | Critério |
|---|---|---|
| Formatação e lint | `pnpm format:check && pnpm lint` | `0` erros |
| Tipos (Astro + App + Worker) | `pnpm typecheck` | `0` erros / `0` warnings |
| Unitários e segurança Worker | `pnpm test` (Vitest) | 100% passando (domínio puro, oráculos R03, IDOR, CSRF, `409`, `401`) |
| Build SSG | `pnpm build` | 16 páginas geradas sem erro |
| E2E e acessibilidade | `pnpm test:e2e` (Playwright + `axe-core`) | 100% passando, `0` violações WCAG 2.2 AA `serious`/`critical`, `<= 1px` overflow em `360/390/768/1280` |
| Isolamento PostgreSQL RLS | `pnpm db:verify-rls` (staging) | `24/24 PASS` com rollback limpo |
| Integridade baseline R08 | `sha256sum -c docs/design/prototypes/r08/SHA256SUMS` | `11/11 OK` |
| Regra mobile `:hover` | Auditoria em `src/styles/global.css` | `0` seletores `:hover` fora de `@media (hover: hover) and (pointer: fine)` |

## 2. Observabilidade e logs saneados

- Todos os Workers registram erros via `console.error(JSON.stringify({ event, path, code }))`.
- **Proibido logar:** e-mails, nomes de convidados, senhas, cookies, `public_token`, `manageToken`, `cancelToken`, `staffToken` ou URLs completas de conexão Neon.
- Health check: `GET /api/v1/health` retorna status real de banco (`connected`/`unconfigured`), role restrita (`festiAppRole`) e binding SSO (`ssoBound`).

## 3. Banco de dados, backup e rollback

### Ordem de migrations (`db/`)
1. `001_festi_events_foundation.sql`
2. `002_festi_invites_rsvp.sql`
3. `003_festi_access_control.sql`
4. `004_festi_gifts_and_wedding.sql`
5. `005_festi_participations.sql`
6. `006_festi_host_tasks.sql`

### Procedimento de backup antes de migrar produção
1. Criar branch/snapshot de restore point no console **Neon** antes de aplicar novas migrations.
2. Rodar `pnpm db:status:prod` para conferir exatamente quais migrations estão pendentes.
3. Aplicar somente após aprovação expressa: `pnpm db:migrate:prod`.
4. Confirmar isolamento: `pnpm db:verify-rls:prod` (executa em transação e realiza `ROLLBACK` ao final).

### Rollback
- **Código Worker:** `wrangler rollback` (instantâneo; **não** reverte dados do Neon).
- **Schema:** cada migration possui arquivo `.down.sql` correspondente (`db/006_festi_host_tasks.down.sql` até `001`). **Atenção:** scripts `.down.sql` são destrutivos para as tabelas removidas; só executar após backup/branch confirmada no Neon.

## 4. Quotas e dependências externas

| Serviço | Risco / Limite | Mitigação |
|---|---|---|
| Cloudflare Workers | CPU/subrequests em picos de RSVP | Assets estáticos servidos via `ASSETS`; rate limit em DB |
| Cloudflare Hyperdrive | Conexões simultâneas | `caching-disabled=true`, `sslmode=require`, queries curtas |
| Neon PostgreSQL | Storage/compute em escala | Índices por `event_id`/`owner_user_id`; transações atômicas rápidas |
| Câmera no navegador (`/recepcao`) | Permissões iOS/Android | `Permissions-Policy: camera=(self)` restrito a `/recepcao`; fallback manual por código/busca |
| `satortenet-account` | Dependência de login SSO | Calculadora, `/convite` (RSVP) e `/presentes` funcionam 100% sem login |

## 5. Checklist de revisão LGPD pré-lançamento (não é certificação jurídica)

- [ ] Confirmar política de privacidade e termos publicados no domínio final (retenção, exclusão de conta e exclusão de evento).
- [ ] Revisar minimização de dados (nome + faixa adulto/criança no RSVP; zero nascimento/telefone/e-mail obrigatório).
- [ ] Confirmar que `festi_event_audit_logs` e `festi_admission_logs` não contêm PII nem tokens brutos.
- [ ] Validar exclusão completa (`DELETE /api/v1/events/:id` cascateia convidados, convites, QRs, presentes, tarefas e casamento).
- [ ] Garantir ausência de analytics/AdSense em `/convite`, `/presentes`, `/recepcao`, `/eventos`, `/entrar` e `/planejamento`.

## 6. Checklist de cutover para produção (aguarda autorização do titular)

1. Concluir ondas de UI/UX **R10** ([R10_UX_UI_BACKLOG.md](../design/R10_UX_UI_BACKLOG.md)) e validar manualmente em Android/iOS reais (incluindo câmera QR e login SSO ponta a ponta).
2. Provisionar/confirmar Hyperdrive de produção (`festi-neon-prod`) e `.env.production` (nunca commitado).
3. Aplicar migrations `001`–`006` em produção e validar `pnpm db:verify-rls:prod` (`24/24 PASS`).
4. Publicar Worker com `ENV_NAME="production"` e custom domain `festi.satortenet.com`.
5. Ativar `festi` em `PRODUCT_REGISTRY` (`showInHub: true`, `showInAccount: true`, `status: 'live'`) no `jukazilli/7venbox`.
6. Submeter `sitemap.xml` no Search Console apenas após validar `X-Robots-Tag` ausente nas páginas públicas e presente em todas as rotas privadas.
