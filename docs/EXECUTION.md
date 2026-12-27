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

