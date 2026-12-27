# Festi

Ferramenta web do ecossistema Satortenet para planejar festas e convidados, do cálculo de quantidades à organização de compras e orçamento.

**Domínio planejado:** `festi.satortenet.com` (não publicado).  
**Fase:** R04 protótipo navegável v01 em revisão; sem app de produção, DNS ou banco novo.

## Documentação
- [Protótipo R04 v01 e guia de teste](docs/design/prototypes/festi/v01/README.md)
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
- UI própria, Poppins, baixa carga cognitiva e fluxo multistep onde fizer sentido.
- Conteúdo útil para aquisição orgânica; AdSense apenas nas superfícies elegíveis, após validação.
- Sem ampliar escopo automaticamente: convidados identificados, RSVP, convites, presentes e pagamentos são hipóteses que exigem decisão específica.

A documentação contém propostas e evidências documentais, não aprovação de PRD, protótipo, implementação, infraestrutura ou lançamento. Nenhum dado pessoal ou segredo deve entrar neste repositório público.
