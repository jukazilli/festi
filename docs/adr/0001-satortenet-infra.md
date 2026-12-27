# ADR 0001 — Infraestrutura e integração Satortenet

**Status:** direção herdada do ecossistema; configuração Festi pendente. Data: 26/12/2026.

## Contexto
Festi tem repositório independente. O hub principal permanece [7venbox](https://github.com/jukazilli/7venbox). A consulta anterior ao provisionamento encontrou zona Satortenet ativa, Account Manager existente e projeto Neon Satortenet com ambientes staging/teste/produção. Não foi localizado Worker Festi, domínio configurado ou banco Festi dedicado. Um banco por produto é hipótese, não obrigação: primeiro validar isolamento adotado no contrato atual. Não expor IDs de acesso ou credenciais neste repo público.

## Decisão candidata
- GitHub independente, Cloudflare Worker e Static Assets próprios, domínio planejado festi.satortenet.com, staging/preview isolados.
- Stack de implementação a confirmar conforme padrões vigentes do hub (TypeScript strict, componentes e domínio desacoplados, aplicação acessível e testável).
- Neon PostgreSQL para dados persistidos intencionalmente; confirmar schema/role/banco e segregação por ambiente antes das migrações. Sem banco duplicado por padrão. Cálculo público e rascunho local não dependem de servidor.
- Identidade única via [SATORTENET_APP_CONTRACT v1](https://github.com/jukazilli/7venbox/blob/main/docs/architecture/SATORTENET_APP_CONTRACT.md), Service Binding ACCOUNT_SERVICE, fluxo SSO com PKCE S256, cookie host-only, validação server-side e exposição mínima. A identificação cliente festi já consta na allowlist do código central, não comprova a integração implantada. Validar antes de modificar account/hub.
- Não criar contas paralelas ou SSO dedicado; mutações com autorização e CSRF, isolamento de usuário/organizador, dados privados não indexáveis. Convites e RSVP, se aprovados, requerem threat model específico (links opacos, limites de abuso, expiração/revogação, privacidade de convidados, export/exclusão); não publicar informações pessoais em URLs/analytics.
- Custos, quotas, CI, rollback, secrets e monitoramento antes de deploy. Não ativar recursos pagos ou DNS sem decisão de implantação.

## Alternativas
Novo projeto isolado de auth/DB, monorepo completo ou deploy público imediato: não favorecidos pela estratégia de infraestrutura compartilhada. Dados persistidos e escolha física do banco dependem da necessidade do PRD e testes.

## Verificação
Nenhum recurso Cloudflare/Neon/SSO modificado nesta etapa. Antes de provisionar: confirmar ambiente, privilégios, contratos atuais, impacto e autorização. Referência: [ADRs do hub](https://github.com/jukazilli/7venbox/tree/main/docs/adr).
