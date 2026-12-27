# ADR 0002 — Planejamento único, cálculo local, compras independentes e revisão

Status: candidato R03, aguardando aceite.  
Contexto: alteração de número de convidados ou cardápio não pode eliminar histórico financeiro ou criar itens duplicados. Cálculo público não precisa de login/DB.

Decisão: domínio puro e determinístico, normalização de unidades, snapshot versionado de premissas, ledger de aquisições/extra separado, identidade estável por item, prévia de diferenças, aplicação idempotente com versão otimista, arquivamento quando há histórico. Rascunho local explícito, exportação do mesmo snapshot. Conta A2 somente por contrato Satortenet/autorização. Proposta de stack alinhada ao hub: Astro static-first + TypeScript strict e islands React para wizard/workspace, Cloudflare Workers/Static Assets e Neon apenas persistência autenticada quando aprovada; avaliar versões e templates atuais na engenharia, sem dependências instaladas agora.

Alternativas: recalcular toda lista substituindo objetos (perde compras), duplicar eventos por revisão (conflitos), armazenar tudo na nuvem por padrão (atrito/privacidade), criar backend só para cálculo (custo desnecessário). Não preferidas.

Consequências: identificar ID e unidade, tratar custo nulo vs zero e comprometido vs pago, conflitos de edição, cancelamento/estorno, itens arquivados e recuperação, testar oráculos. Ver [regras](../product/DOMAIN_RULES.md), [PRD](../product/PRD.md), [QA](../product/VALIDATION.md).
