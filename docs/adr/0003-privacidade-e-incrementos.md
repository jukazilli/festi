# ADR 0003 — Acesso público primeiro, RSVP opcional e privacidade

Status: proposta R03, não aprova B/C nem provisionamento.  
Decisão: A1 cálculo/lista/orçamento anônimos, memória e rascunho local escolhido; A2 conta Satortenet opcional para persistência. B convidado sem login por token individual opaco; organizador autentica antes de publicar link; confirmação não altera plano sem decisão. C presentes é experimento separado, não pagamentos. Identidade e autorização central conforme ADR 0001; separar dados por owner/evento com integridade e verificar em todas mutações. Sem dados pessoais em URLs, logs ou analytics; privacidade/no-store/noindex nas rotas privadas, rate-limit e revogação, minimização e retenção aprovadas antes de B, melhor interesse de menores. Não colocar Ads em workspace, convite, RSVP ou login. 
# Alternativas
Login obrigatório, cadastro paralelo, convite público indexável, respostas inseridas diretamente no orçamento e pagamentos/presentes no MVP. Rejeitadas para A.
# Consequências
Não afirmar integração pronta pela allowlist. Validar SSO, ambiente, controles, custos e threat model antes de infra. Testes de isolamento/concorrência e exclusão. Ver [PRD](../product/PRD.md).
