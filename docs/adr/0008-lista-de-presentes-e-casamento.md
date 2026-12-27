# ADR 0008 — Lista de Presentes Integrável e Planejador de Casamento Independente

- **Status:** Aceito (Fatia 5)
- **Data:** 2026-12-27
- **Contexto:** O Festi oferece duas ferramentas complementares aprovadas no protótipo R08: **Lista de presentes** (integrável a qualquer evento, sem vendas nem processamento de pagamentos) e **Planejador de casamentos** (`/casamento`, independente da calculadora convencional de festas).

## Decisões

1. **Lista de presentes sem checkout / pagamentos (Ingify é outro produto):**
   - Cada evento pode manter uma lista de desejos opcional em `festi_gift_lists` + `festi_gift_items`.
   - Links de loja são estritamente validados para `http:` ou `https:` (bloqueia `javascript:`, `data:`, etc.).
   - Nenhum valor é cobrado, nenhum cartão/PIX é processado e nenhum comprovante de pagamento é gerenciado no Festi.

2. **Reserva atômica da última unidade e privacidade de quem reservou:**
   - A função PostgreSQL `reserve_public_gift_item` usa lock de linha (`SELECT ... FOR UPDATE`) e rejeita qualquer reserva em que `reserved_qty + p_qty > desired_qty` (`insufficient_qty` → HTTP `409`).
   - A visão pública `/presentes?t=<token>` retorna apenas o nome do item, link opcional, quantidade desejada e disponível — **nunca** exibe o nome de quem reservou nem `owner_user_id`.
   - Ao reservar sem login, o convidado recebe um `cancel_token` opaco retornado **uma única vez** (salvo como SHA-256 `cancel_token_digest` no banco) em fragmento `#r=<cancelToken>` para poder liberar a própria reserva sem ver reservas de terceiros.
   - O anfitrião vê as reservas do próprio evento (RLS) e pode liberar manualmente qualquer reserva quando necessário.

3. **Planejador de casamentos independente (`/casamento`):**
   - Rota pública dedicada (indexável em produção, `noindex` em staging), separada da calculadora rápida de festas para não adicionar complexidade desnecessária a aniversários e churrascos.
   - Segue fielmente o R08: assistente de 3 etapas (`Como será o casamento?`, `Onde será a celebração?`, `Revise seu planejamento`) + painel com 3 KPIs, checklist em 4 grupos (`Cerimônia`, `Recepção`, `Fornecedores`, `Cronograma`) com inclusão de tarefas personalizadas e lista informativa de fornecedores (sem marketplace).
   - Funciona imediatamente com rascunho local opt-in (`festi.wedding.v1`) e pode ser sincronizado na conta Satortenet como evento `kind = 'wedding'` (`festi_wedding_plans`), conectando-se em 1 clique a Convite digital, Convidados, Lista de presentes e Recepção QR.
   - Concorrência otimista (`version`) protege salvamentos simultâneos na nuvem (`409 Conflict`).
