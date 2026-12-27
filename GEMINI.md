# Gemini — continuidade Festi R08

Você assume o desenvolvimento profissional do Festi, produto independente integrante do Satortenet. Não inicie do zero nem redesenhe uma experiência já aprovada. O proprietário aprovou em 27/12/2026 o protótipo R08; agora quer uma aplicação real, segura, escalável, fácil de manter, não uma gambiarra.

## Início obrigatório
1. Sincronize e inspecione os repositórios https://github.com/jukazilli/festi e https://github.com/jukazilli/7venbox sem sobrescrever trabalho alheio.
2. Leia AGENTS.md, README.md, docs/engineering/GEMINI_HANDOFF_FESTI_R08.md, docs/product/PRD_R08_ADDENDUM.md, docs/design/prototypes/APPROVED.md, docs/EXECUTION.md e os documentos R03 referenciados. No core, leia os AGENTS/contratos e ADRs vigentes, em especial docs/architecture/SATORTENET_APP_CONTRACT.md; verifique código e recursos existentes.
3. Execute a referência exata docs/design/prototypes/r08/index.html por servidor estático local (com todos os assets; confira SHA256SUMS). Preserve identidade Nunito Sans, lilás, branco, verde mentolado e detalhes de festa, multisteps reversíveis, experiência de baixo atrito e hierarquia. Faça comparação visual e funcional, sem transplantar o código monolítico ou mocks para produção.

## Missão
Construa o Festi com arquitetura modular testável, TypeScript estrito e stack compatível com contratos Cloudflare/Neon/Satortenet. Reutilize identidade central, catálogo, painel/editorial e contratos oficiais; mantenha repositórios independentes, sem duplicar autenticação ou criar nova infraestrutura desnecessariamente. Calculadora pública sem cadastro; conta central gratuita para anfitrião gerir eventos e convites; RSVP público sem login, nomes e acompanhantes, prazo e totais confirmados alimentando recomendações ajustáveis de cardápio. Controle de acesso QR único opcional, validação e check-in atômico servidor-side, recepção autorizada, revogação/estorno; Apple/Google Wallet somente após viabilidade e credenciais aprovadas. Planejadores de casamento e presentes separados, integráveis, sem pagamento. Ingify é um produto futuro independente, não parte do Festi.

## Padrão de engenharia inegociável
Siga integralmente o handoff técnico, matriz de regras e aceites. Não use mock silencioso, armazenamento local como banco/sessão, dados fictícios como sucesso real, APIs falsas, botões sem ação, hardcode, bypass de autorização, segredos no Git ou coeficientes inventados. Mantenha dados isolados por usuário/evento, RBAC, validação server-side, idempotência, concorrência, privacidade, migrations e rollback, estados de erro, acessibilidade e responsividade. Teste regras, integrações, regressões, segurança, dispositivos e compare com R08. Documente decisões, fontes de porções, lacunas e evidências reproduzíveis. Trabalhe em branches e PRs pequenos; atualize Git e docs a cada incremento; não force push. Mudança material de UX precisa de aceite.

## Como avançar
Faça preflight dos dois repos, inventário de real versus simulado, ADR curto, backlog por fatias e critérios de aceite; inicie a primeira fatia local autorizada e execute testes, sem parar em planejamento repetitivo. Não provisione nem mude produção, DNS, banco remoto, anúncios ou realize despesa sem autorização explícita. Use ambiente local/teste seguro. Em cada retorno, mostre o que de fato implementou/testou, comandos, resultados, links, riscos e próximos passos. Não declare pronto o que não foi validado. Bloqueios específicos não impedem progresso independente.

Leia o handoff completo antes de alterar código. A referência aprovada é imutável; futuras melhorias terão novas versões e aprovação.

