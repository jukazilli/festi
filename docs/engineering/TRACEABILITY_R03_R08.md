# Festi — Matriz de Rastreabilidade (R03 / R08 / R09 / Fatia 6)

**Data:** 27/12/2026  
**Baseline visual congelada:** `docs/design/prototypes/r08/` (`11/11` SHA-256 íntegros).

| Área / Requisito | Implementação principal | Testes / Evidências | Estado |
|---|---|---|---|
| **Calculadora pública sem cadastro** (R03/R08) | `src/domain/planning/`, `src/components/calculator/PartyCalculatorApp.tsx`, `/calculadora-de-festa` | `oracles-r03.test.ts` (10/10), `domain-rules.test.ts` (12/12), E2E R06 (36+12 → 336/336/240) | Concluído |
| **Catálogo pesquisável com fontes** | `src/domain/planning/catalog.ts` (203 entradas com fontes Senado/PBH/infantil) | `domain-rules.test.ts`, E2E busca e adição | Concluído (validar coeficientes com usuários reais) |
| **Compras, encomendas, orçamento e revisão idempotente** | `src/components/workspace/PlannerWorkspaceApp.tsx`, `/planejamento`, `/lista-de-compras-e-orcamento` | `domain-rules.test.ts`, `localDraftStore.test.ts`, E2E compra → recebida → revisão v2 preservando compras → CSV | Concluído |
| **Exportação TXT/CSV/WhatsApp** | `src/domain/planning/export.ts`, `ExportModal.tsx` | `domain-rules.test.ts` (proteção contra formula injection), E2E download CSV | Concluído |
| **Conta central SSO e multi-eventos** (ADR 0005) | `worker/{auth,events,db}.ts`, `db/001`, `/entrar`, `/eventos` | `auth-and-events.test.ts`, `verify-rls` (001), E2E conflito `409` e sessão expirada `401` | Concluído (pendente teste manual real com login humano em staging) |
| **Convites digitais, RSVP sem login e acompanhantes** (ADR 0006) | `worker/invites.ts`, `db/002`, `/convite`, `InviteEditorPanel.tsx`, `GuestListPanel.tsx`, `ThemeIcon.tsx` | `invites-domain.test.ts`, `invites-and-rsvp.test.ts`, `verify-rls` (002), E2E RSVP + recibo `#g=` + bloqueio `unknown` | Concluído |
| **Controle de acesso QR, recepção e histórico** (ADR 0007) | `worker/admission.ts`, `db/003`, `/recepcao`, `ReceptionStaffApp.tsx`, `QrPassCard.tsx` | `admission-domain.test.ts`, `admission.test.ts`, `verify-rls` (003), E2E check-in + estorno + modal `Histórico`, `Permissions-Policy: camera=(self)` | Concluído (Wallet em avaliação separada) |
| **Avaliação técnica Apple/Google Wallet** | `docs/architecture/WALLET_TECHNICAL_EVALUATION.md` | Documentado (Google Wallet primeiro via JWT RS256; Apple após conta de emissor) | Concluído (implementação depende de conta/credenciais do titular) |
| **Lista de presentes sem pagamento** (ADR 0008) | `worker/gifts.ts`, `db/004`, `/presentes`, `GiftListPanel.tsx` | `gifts-domain.test.ts`, `gifts-and-wedding.test.ts`, `verify-rls` (004), E2E reserva + cancelamento `#r=` | Concluído |
| **Planejador de casamento independente** (ADR 0008) | `worker/wedding.ts`, `db/004`, `/casamento`, `WeddingPlannerApp.tsx` | `wedding-domain.test.ts`, `gifts-and-wedding.test.ts`, E2E wizard 3 etapas + checklist + fornecedores | Concluído |
| **Tarefas do anfitrião por evento** (Prompt §4 / Fatia 6) | `src/domain/tasks/`, `worker/tasks.ts`, `db/006`, `HostTasksPanel.tsx`, `EventsApp.tsx` | `tasks-domain.test.ts`, `tasks.test.ts`, `verify-rls` (006, 24/24), E2E seed/criar/concluir/filtrar/remover | Concluído |
| **Participações do convidado (`Criei \| Participei`)** (R09) | `worker/invites.ts`, `db/005`, `PublicInviteApp.tsx`, `EventsApp.tsx` | `invites-and-rsvp.test.ts`, `verify-rls` (005), E2E `Criei \| Participei` + QR modal | Concluído |
| **Assistente unificado de evento + Action Hub** (R09) | `EventWizardFlow.tsx`, `EventsApp.tsx` | E2E wizard com `"Pular esta etapa"` + Action Hub | Funcional (marcado para simplificação visual nas ondas **R10 UI/UX**) |
| **CI automatizado** (Fatia 6) | `.github/workflows/ci.yml` | Valida SHA-256 R08, `pnpm check` e `pnpm test:e2e` | Criado (executa no push/PR no GitHub) |
| **Blog editorial e SEO** | `src/content/blog/`, `src/pages/blog/`, `sitemap.xml.ts`, `robots.txt.ts`, `feed.xml.ts` | E2E SEO/privacidade (`noindex` fora das páginas públicas) | Concluído |

## Pendências explícitas fora de escopo de código nesta entrega
1. **Ondas de revisão UI/UX R10:** ver [R10_UX_UI_BACKLOG.md](../design/R10_UX_UI_BACKLOG.md) — remover sensação de "wizard dentro de wizard", alinhar navegação estilo `tic.` (mantendo header e footer Festi), corrigir barras de rolagem e recorte da prévia de convite.
2. **Teste manual real de callback SSO em staging:** requer login de conta real Satortenet pelo titular em `https://festi-staging.smkahrun01.workers.dev/entrar`.
3. **Apple Wallet / Google Wallet:** requer contas de emissor, certificados/chaves e aprovação de custo do titular.
4. **Pesquisa com usuários reais (`N=0` atual):** validação de campo dos coeficientes sugeridos, usabilidade mobile e leitura QR em Android/iOS com câmera real.
5. **Publicação em produção:** requer autorização expressa do titular para banco Neon de produção, DNS `festi.satortenet.com`, `PRODUCT_REGISTRY.festi.status` no `7venbox` e eventual habilitação de AdSense.
6. **Ingify (fora do Festi):** venda de ingressos e pagamentos pertencem a produto futuro separado.
