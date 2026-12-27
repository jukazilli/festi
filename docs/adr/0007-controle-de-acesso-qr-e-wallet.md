# ADR 0007 — Controle de Acesso Opcional (QR sem PII), Check-in Atômico e Wallet

- **Status:** Aceito (Fatia 4)
- **Data:** 2026-12-27
- **Contexto:** Eventos no Festi podem ativar opcionalmente o controle de entrada na recepção. Cada convidado confirmado recebe um QR Code individual sem PII, com validação autoritativa no servidor e prevenção absoluta de entradas duplicadas simultâneas.

## Decisões

1. **Opt-in por evento (`access_control_enabled`, padrão `false`):**
   - Eventos simples não exigem QR. Ao ativar o controle, o servidor emite automaticamente credenciais individuais ativas para todos os convidados `confirmed` que ainda não possuem uma credencial ativa.
   - Ao desativar, o histórico de entradas e auditoria é preservado intacto.
   - Check-in físico registra apenas presença real na porta e **nunca** altera a contagem RSVP nem o cálculo de quantidades do cardápio.

2. **Token opaco de 160 bits separado do link RSVP (zero PII no QR):**
   - Cada credencial usa `generateOpaqueToken(20)` (160 bits de entropia criptográfica), completamente independente do `public_token` do convite e do `event_id`.
   - O QR Code codifica **exclusivamente** esse token opaco (sem nome, e-mail, telefone ou ID de evento).
   - O banco armazena `public_token` (visível apenas ao anfitrião autenticado via RLS ou ao próprio grupo via recibo `#g=`) e `token_digest` (SHA-256 base64url indexado).

3. **Check-in atômico contra leituras simultâneas:**
   - A função PostgreSQL `atomic_festi_checkin` adquire lock de linha (`SELECT ... FOR UPDATE`) sobre a credencial e só executa `UPDATE ... SET checked_in_at = now() WHERE checked_in_at IS NULL`.
   - Leituras simultâneas do mesmo QR retornam exatamente **1** `authorized` e todas as demais `already_used` (HTTP `409`).
   - Estados explícitos de validação: `authorized`, `already_used`, `revoked`, `not_confirmed`, `wrong_event`, `invalid`, `access_disabled`.

4. **Revogação, reemissão e estorno auditável:**
   - Reemitir marca a credencial anterior como `revoked` (invalida o QR antigo imediatamente) e cria uma nova credencial `active` com novo token.
   - Se um convidado confirmado mudar para `declined` ou for removido, a credencial ativa é revogada/removida automaticamente.
   - O estorno de check-in (`undo`) exige motivo textual (`3..200` caracteres) e registra ator (`host` ou `reception`), rótulo e horário na tabela append-only `festi_admission_logs` (`GRANT SELECT, INSERT` apenas para `festi_app`).

5. **Link de recepção de escopo mínimo (sem compartilhar senha):**
   - O anfitrião pode gerar links revogáveis `/recepcao?t=<staffToken>` vinculados a um único evento.
   - O banco guarda apenas `token_digest` (SHA-256) em `festi_reception_tokens`.
   - A equipe de recepção consegue apenas visualizar confirmados, validar entradas e estornar (com motivo) daquele evento — sem acesso a orçamento, edição do evento, convites ou outros eventos.

6. **Scanner web com fallback manual:**
   - Tenta `BarcodeDetector` nativo quando disponível; faz importação dinâmica (`lazy`) de `@zxing/browser` apenas quando o usuário clica em "Abrir câmera" e o navegador não suporta `BarcodeDetector`.
   - Mantém código manual e busca nominal como fallback confiável em qualquer aparelho ou rede.
   - Online-first: nunca promete validação offline (o QR pode ser exibido/salvo em SVG offline, mas a autorização é sempre server-side).

7. **Apple Wallet e Google Wallet:**
   - Avaliados separadamente em [WALLET_TECHNICAL_EVALUATION.md](../architecture/WALLET_TECHNICAL_EVALUATION.md).
   - Nenhuma interface simula botão de carteira antes de contas de emissor, certificados e assinatura server-side serem aprovados e provisionados.
