# Festi — Plano de execução

| Gate | Entrega | Estado |
|---|---|---|
| 0 | Git independente, fundação, recuperação do portfólio e inventário de infraestrutura | Concluído documentalmente |
| 1 | Discovery específico, benchmark funcional, demanda, públicos, escopo e PRD | R01 documental, resto pendente |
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
Executar discovery R02, fechar o problema central e submeter ao responsável uma proposta de P0 e diferenciais. Não interpretar criação de repositório como autorização de lançamento.
