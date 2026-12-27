# ADR 0004 — Arquitetura Festi: stack, monólito modular e contratos Satortenet

- **Data:** 2026-12-27
- **Status:** Aceito para implementação local incremental (Fatia 1 pública); infra remota/produção aguardam gate específico.
- **Referências:** [Handoff R08](../engineering/GEMINI_HANDOFF_FESTI_R08.md), [Addendum PRD R08](../product/PRD_R08_ADDENDUM.md), [ADR 0001](0001-satortenet-infra.md), [ADR 0002](0002-planejamento-e-revisoes.md), [ADR 0003](0003-privacidade-e-incrementos.md), `jukazilli/7venbox:docs/architecture/SATORTENET_APP_CONTRACT.md` (v1.0).

## 1. Contexto

O titular aprovou em 27/12/2026 a referência visual e de UX **R08** (`docs/design/prototypes/r08/`, congelada e verificada via `SHA256SUMS`) e autorizou a continuidade profissional em ambiente local com integração planejada ao ecossistema Satortenet (`jukazilli/7venbox`). O repositório `jukazilli/festi` é independente (sem `git submodule`).

No repositório central `7venbox` (HEAD `9343c9d8234530a526c8a8ef65262d50b645f16b`), o identificador `festi` já está registrado em:
- `packages/auth-core/src/products.ts` (`PRODUCT_REGISTRY`, `accessModel: 'free'`, atualmente `status: 'coming_soon'`, `supportsEditorial: true`, `supportsMcp: true`).
- `apps/account/worker/index.ts` (`SSO_ALLOWED_CLIENTS.festi = ['https://festi.satortenet.com']` e catálogo de integrações `tic -> festi` e `recipme -> festi`).
- `packages/db/migrations/012_expand_all_product_constraints.sql` e `015_add_rekfy_product.sql` (constraints `CHECK` centrais aceitam `'festi'`).

## 2. Decisões

### 2.1 Stack alinhada ao Satortenet (Cloudflare-first)
- **Framework público:** **Astro 5 SSG** (`output: 'static'`, `trailingSlash: 'never'`) gerando HTML semântico indexável no build, com **islands React 19** apenas nas superfícies interativas (`/calculadora-de-festa`, `/planejamento`, `/lista-de-compras-e-orcamento`, `/meus-planejamentos`). Páginas de home e blog não carregam bundle React.
- **Linguagem:** **TypeScript strict** (`strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, `verbatimModuleSyntax`).
- **Tipografia e ícones:** `@fontsource/nunito-sans` (OFL, WOFF2 local, sem dependência de Google Fonts CDN — preservando a identidade visual aprovada R08) e `lucide-react` (MIT) para ícones funcionais.
- **Runtime de borda:** Cloudflare Worker (`worker/index.ts`) + Static Assets (`assets.directory: "./dist"`). `wrangler.jsonc` contém apenas configuração base local/template, **sem** IDs de conta, Hyperdrive ou segredos reais no repositório público.
- **Qualidade:** `pnpm`, `Vitest` (unitários e contratos), `Playwright` + `@axe-core/playwright` (E2E real, downloads, responsividade, WCAG 2.2 AA), `ESLint` (flat config) e `Prettier`.

### 2.2 Arquitetura Monólito Modular
```text
src/
  domain/
    planning/       # Motor puro determinístico (unidades, moeda, catálogo 203, sugestões, ledger, revisões, export)
    # Fatias futuras: events/, invites/, rsvp/, admission/, gifts/, wedding/
  infrastructure/   # Adaptadores locais e futuros remotos (localDraftStore.ts na Fatia 1)
  components/       # Islands React e primitivas reutilizáveis (calculator/, workspace/, saved/, ui/)
  content/blog/     # Artigos editoriais em Markdown (schema validado por Astro Content Collections)
  layouts/          # BaseLayout.astro (identidade R08, header/footer, skip-link, SEO/noindex)
  pages/            # Rotas SSG públicas e privadas (noindex), sitemap.xml, robots.txt, blog/feed.xml
  styles/           # tokens.css (R08) e global.css (hover estritamente restrito a fine pointers)
worker/             # Cloudflare Worker: headers de segurança, noindex/no-store em rotas privadas, /api/v1/health
tests/
  unit/             # Oráculos R03, regras DOMAIN_RULES/R06, persistência local e Worker
  e2e/              # Jornadas completas, downloads reais, responsividade e axe WCAG 2.2 AA
```

### 2.3 Aritmética, unidades e catálogo
- Valores monetários exclusivamente em **centavos inteiros BRL** (sem floats).
- Quantidades normalizadas em unidades base inteiras (`un`, `g`, `mL`). Coeficientes por pessoa usam escala **mili-unidade inteira** (`×1000`) e cálculo com `BigInt` (`ceil((adultos * a + crianças * c) * (10000 + margem_bp) / 10_000_000)`), garantindo arredondamento único para cima e zero drift.
- Distinção rigorosa entre `null` (cotação/valor desconhecido → subtotal parcial explícito) e `0` (custo zero cotado).
- Catálogo preserva as **203 entradas** da referência R06/R08 (`catalog-r06.js`), com fontes registradas (Senado 2013 pp. 191–193, PBH pp. 101–102, referência infantil complementar) e **sem** auto-sugestão para itens `manual`, bebidas alcoólicas ou grupos marcados como `null`.
- Revisões mantêm IDs estáveis, idempotência via `operationId`, concorrência otimista via `baseVersion` e preservação integral do ledger (estoque, aquisições, pagamentos, cotações e extras).

### 2.4 Fronteiras, segurança e privacidade por fatia
- **Fatia 1 (atual, local):** uso 100% público sem login; rascunho local **opt-in** (`festi.plans.v1`) com detecção de conflito multi-aba; zero dados pessoais ou entradas do plano em URL, logs ou analytics; `/planejamento`, `/meus-planejamentos` e `/api/*` respondem `noindex, nofollow`, `private, no-store` e `Referrer-Policy: no-referrer`; zero AdSense.
- **Fatia 2 (conta e eventos):** SSO `OIDC Authorization Code + PKCE S256` via `ACCOUNT_SERVICE` (`account.satortenet.com`), cookie host-only `__Host-satortenet_session`, Neon PostgreSQL via `HYPERDRIVE` com role restrita `NOBYPASSRLS` + `ENABLE/FORCE ROW LEVEL SECURITY`.
- **Fatia 3 (convites e RSVP):** links opacos (`noindex`), token privado de gestão de grupo, prazo inclusivo no fuso do evento, confirmação sem conta, proposta de revisão (sem sobrescrever compras).
- **Fatia 4 (recepção e QR):** toggle opcional (desligado por padrão), token ≥128 bits armazenado por hash server-side, QR sem PII (avaliar `qrcode` + `@zxing/browser`), check-in atômico transacional com auditoria e estorno. Apple/Google Wallet apenas em POC separada após credenciais aprovadas.
- **Fatia 5 (presentes e casamento):** ferramentas desacopladas integráveis ao evento; reserva atômica sem checkout/pagamentos.
- **Fora de escopo permanente no Festi:** venda de ingressos, checkout e processamento de pagamentos (domínio exclusivo do produto futuro **Ingify**).

## 3. Consequências
- **Positivas:** domínio 100% testável sem DOM/rede, fidelidade visual e de fluxo ao R08 congelado, zero acoplamento prematuro com infraestrutura remota ou serviços redundantes, caminho limpo para integração ao `7venbox` via Service Binding.
- **Limitações atuais:** persistência na Fatia 1 é apenas no dispositivo (sem sincronização em nuvem); sugestões do catálogo são estimativas iniciais contextualizadas, não tabela nutricional universal; `N=0` usuários reais externos.
