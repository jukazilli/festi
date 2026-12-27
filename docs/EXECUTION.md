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

