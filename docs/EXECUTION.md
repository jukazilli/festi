# Festi — Plano de execução

| Gate | Entrega | Estado |
|---|---|---|
| 0 | Git independente, fundação, recuperação do portfólio e inventário de infraestrutura | Concluído documentalmente |
| 1 | Discovery específico, benchmark funcional, demanda, públicos, escopo e PRD | R01/R02 entregues; benchmark E2 parcial, volume e validação N=0; decisão P0 pendente |
| 2 | Regras, RF/RNF, ADRs, arquitetura e critérios de aceite | Pendente |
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
[R02](research/rodada-02/README.md) concluída no escopo documental e testes públicos parciais. Submeter P0-A + P0-B condicional ao responsável, medir demanda e validar tarefas antes de fechar PRD/RF/RNF. Não interpretar criação de repositório como autorização de lançamento.
