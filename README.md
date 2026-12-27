# Festi

Ferramenta web do ecossistema Satortenet para planejar festas e convidados, do cálculo de quantidades à organização de compras e orçamento.

**Domínio planejado:** `festi.satortenet.com` (não publicado).  
**Fase:** referência UX/UI R08 aprovada, implementação profissional pela frente; domínio de produção não publicado.

## Continuidade — leia primeiro
- [Prompt para Gemini](GEMINI.md)
- [Handoff técnico R08](docs/engineering/GEMINI_HANDOFF_FESTI_R08.md)
- [Addendum de produto R08](docs/product/PRD_R08_ADDENDUM.md)
- [Protótipo aprovado R08](docs/design/prototypes/APPROVED.md) — HTML e assets executáveis por localhost.

## Documentação histórica
- [Discovery inicial — R01](docs/DISCOVERY.md)
- [Discovery R02 — benchmark, intenção de busca e proposta de P0](docs/research/rodada-02/README.md)
- [PRD candidato, RF/RNF](docs/product/PRD.md)
- [Regras de negócio](docs/product/DOMAIN_RULES.md)
- [Mapa UX e jornadas](docs/design/UX-FLOWS.md)
- [Matriz QA](docs/product/VALIDATION.md)
- [Rodada 03](docs/research/rodada-03/README.md)
- [Plano de execução e gates](docs/EXECUTION.md)
- [Infraestrutura e integração Satortenet](docs/adr/0001-satortenet-infra.md)
- [Método e decisões do agente](AGENTS.md)

## Direção
- Produto independente, não git submodule do hub.
- Ferramentas públicas utilizáveis sem cadastro; conta Satortenet opcional para salvar.
- Cloudflare e Neon, aproveitando o contrato central de identidade.
- UI própria, Nunito Sans, lilás e verde mentolado, baixa carga cognitiva e fluxo multistep onde fizer sentido.
- Conteúdo útil para aquisição orgânica; AdSense apenas nas superfícies elegíveis, após validação.
- Organizador autenticado para gestão; convidado confirma sem conta. QR opcional, casamento e presentes como ferramentas específicas. Ingify é produto futuro independente; sem pagamentos no Festi.

A referência UX R08 aprovada não é implementação de produção. O handoff delimita o desenvolvimento local; liberação pública e infraestrutura remota não estão autorizadas. Nenhum dado pessoal ou segredo deve entrar neste repositório público.

