# Changelog — Festi

Todas as entregas notáveis do produto Festi (`jukazilli/festi`) são registradas aqui.

## [0.7.1] — Onda R10.5: Navegação no topo, fim do "Pular", etapas separadas e sugestões automáticas (27/12/2026)
- `Voltar` e `Continuar` movidos para a barra superior do `WizardShell` (zero barra de rodapé).
- Botão `"Pular esta etapa"` removido; etapas vazias/opcionais avançam naturalmente com `Continuar`.
- `EventWizardFlow` expandido para **7 etapas distintas**: `O evento` → `Cardápio` → `Personalizados` → `Quantidades` → `Compras` → `Convite` → `Extras`.
- Sugestões contextuais aplicadas/redistribuídas automaticamente ao adicionar/remover itens (preservando edições manuais); botão `"Reaplicar sugestões"` removido.
- Criado `src/components/ui/CollapsibleSection.tsx` (chevron Lucide animado) substituindo `<details>`/`<summary>` nativos em `Ajustes de cálculo` e `Configurações do link`.

## [0.7.0] — Ondas R10 UI/UX: WizardShell único estilo `tic.`, barras de rolagem e prévia sem recorte (27/12/2026)
- **WizardShell único (`src/components/ui/WizardShell.tsx`):** stepper horizontal numerado em linha limpa logo abaixo do header e rodapé único (`Voltar` | `Pular esta etapa` opcional | `Continuar`), mantendo header e footer do Festi e rolando automaticamente para o topo ao trocar de etapa.
- **Fim do "wizard dentro de wizard":** `EventWizardFlow`, `PartyCalculatorApp` (embutido e standalone), `PlannerWorkspaceApp` (embutido), `InviteEditorPanel` (embutido em tela única 2 colunas) e wizard de `/casamento` unificados sem steppers ou rodapés duplicados.
- **Barras de rolagem e prévia de convite:** `overflow-x: clip` + `scrollbar-gutter: stable` em `html`, chips de categoria sem barra horizontal (`.cat-chips` `flex-wrap: wrap`), scrollbars finas, chevron SVG restaurado em `.r8-guest-controls select` e `cardOverflow: 0` em `InvitePreviewCard`.
- **Redução de botões:** ações secundárias do link de convite (`Encerrar/Reabrir` e `Regenerar link`) recolhidas em `<details className="r10-disclosure">Configurações do link</details>`; Etapa 5 com cards planos `.r10-option-card`.

## [0.6.0] — Fatia 6: Tarefas do anfitrião, correções reais e preparação de release (27/12/2026)
- **Tarefas do anfitrião por evento:** migration `006_festi_host_tasks.sql` (RLS estrito), domínio puro (`src/domain/tasks/`), API `/api/v1/events/:id/tasks*` (CRUD + checklist sugerido opt-in por tipo de evento), UI `HostTasksPanel` e card no Action Hub (`?tab=tasks`).
- **Correção real da câmera QR em produção:** `Permissions-Policy: camera=(self)` exclusivamente em `/recepcao` (mantendo `camera=()` nas demais rotas).
- **Histórico de recepção e erros explícitos:** modal `Histórico` em `/recepcao?eventId=<id>` exibindo logs de emissão/entrada/estorno com rótulos em pt-BR; falhas de API agora sempre exibem erro visível (sem falhas silenciosas).
- **Correção de link no Planejador de Casamentos:** botão `Recepção QR` agora abre `/recepcao?eventId=<id>` diretamente; adicionados atalhos para `Cardápio e compras` e `Tarefas do evento`.
- **Engenharia e release prep:** workflow CI (`.github/workflows/ci.yml`), contrato API/DB/Satortenet (`docs/architecture/API_AND_SCHEMA_CONTRACT.md`), matriz de rastreabilidade (`docs/engineering/TRACEABILITY_R03_R08.md`), runbook QA/backup/rollback/LGPD (`docs/engineering/QA_AND_RELEASE_RUNBOOK.md`) e backlog estruturado das ondas UI/UX R10 (`docs/design/R10_UX_UI_BACKLOG.md`).

## [0.5.0] — Evolução UX R09 e Participações (27/12/2026)
- Assistente guiado unificado de 5 etapas (`EventWizardFlow`) com `"Pular esta etapa"`.
- Painel de evento limpo (Action Hub) sem abas aninhadas e recepção dedicada lançada via `Iniciar recepção`.
- Ícones reais `lucide-react` (`ThemeIcon`) substituindo emojis crus e CSS global uniforme para `input`, `select` e `textarea`.
- Migration `005_festi_participations.sql`, CTA pós-RSVP para salvar convite na conta e separação `Meus eventos: Criei | Participei`.
- Remoção de `AdmissionPanel.tsx` sem uso.

## [0.4.0] — Fatia 5: Lista de presentes e Planejador de casamento (27/12/2026)
- Migration `004_festi_gifts_and_wedding.sql` (reserva atômica da última unidade sem nomes públicos e sem pagamentos).
- Worker `gifts.ts` e `wedding.ts`, páginas `/presentes` e `/casamento`, todos os 6 cards da Home ativos.

## [0.3.0] — Fatia 4: Controle de acesso opcional por QR e recepção (27/12/2026)
- Migration `003_festi_access_control.sql` (credenciais 160 bits sem PII, check-in atômico `FOR UPDATE`, logs append-only e links de equipe revogáveis).
- Worker `admission.ts`, `QrPassCard` (`qrcode`), scanner sob demanda (`BarcodeDetector` / `@zxing/browser`) e avaliação técnica Wallet (`WALLET_TECHNICAL_EVALUATION.md`).

## [0.2.0] — Fatia 3: Convites digitais, RSVP público e revisão (27/12/2026)
- Migration `002_festi_invites_rsvp.sql` (RLS + funções `SECURITY DEFINER` + rate limit em PostgreSQL).
- Worker `invites.ts`, `/convite` sem login com recibo `#g=`, lista de convidados e proposta de revisão preservando compras.

## [0.1.0] — Fatias 0, 1 e 2: Fundação, Calculadora pública, Conta SSO e Eventos (27/12/2026)
- ADR 0004 e ADR 0005, catálogo de 203 itens com fontes, motor aritmético R03/R06, compras/orçamento/revisão/exportação, blog editorial SEO.
- SSO OIDC + PKCE S256 via `ACCOUNT_SERVICE` (`satortenet-account`), migration `001_festi_events_foundation.sql` com RLS e staging em Cloudflare Workers + Hyperdrive + Neon.
