# Avaliação Técnica — Apple Wallet e Google Wallet (Festi)

- **Data:** 2026-12-27
- **Escopo:** Integração opcional de cartões individuais de acesso do Festi (Fatia 4+) em **Apple Wallet (`.pkpass`)** e **Google Wallet (`EventTicketObject` / `GenericObject`)**.
- **Decisão atual:** **NÃO** exibir botões falsos nem simular geração de carteira. Enquanto não houver contas de emissor aprovadas e assinatura server-side configurada, o Festi entrega o **cartão individual salvável em SVG** (exibível offline, com validação autoritativa online no servidor).

---

## 1. Comparativo Técnico

| Critério | Apple Wallet (PassKit `.pkpass`) | Google Wallet API (`EventTicket` / `Generic`) |
| --- | --- | --- |
| Formato de entrega | Pacote ZIP assinado (`.pkpass`) com `pass.json`, imagens, `manifest.json` e assinatura PKCS#7 (`signature`) | URL assinada via **JWT RS256** (`https://pay.google.com/gp/v/save/<jwt>`) |
| Conta de emissor | **Apple Developer Program** (US$ 99/ano) + Pass Type ID (`pass.com.satortenet.festi`) | **Google Pay & Wallet Console** (sem anuidade fixa; exige aprovação de perfil comercial/emissor) |
| Credenciais server-side | Certificado Pass Type ID (.p12 / PEM) + chave privada + Apple WWDR G4 cert | Service Account GCP (JSON / chave privada RS256) com permissão Wallet Issuer |
| Atualização / Revogação | Exige endpoint **Apple PassKit Web Service** + push via **APNs** para atualizar/invalidar passes já adicionados | Atualização direta via REST API (`PATCH` no objeto) — alteração de estado/código propagada pelo Google |
| Compatibilidade com Cloudflare Workers | Assinatura PKCS#7/CMS pura em JS (`pkijs` / `webcrypto`) exige POC rigorosa de tamanho/CPU/Node compat; alternativa segura: helper/microserviço isolado | Assinatura JWT RS256 funciona nativamente via **Web Crypto API** (`crypto.subtle`) no Cloudflare Workers |
| Dados no QR | Mesmo token opaco de 160 bits (zero PII no barcode) | Mesmo token opaco de 160 bits (zero PII no barcode) |
| Custo / Gate | Exige aprovação do proprietário para Apple Developer Program (US$ 99/ano) | Exige aprovação do proprietário para projeto GCP/Wallet Issuer |

## 2. Pré-requisitos de Segurança (Quando Aprovado)

1. **Assinatura exclusivamente no servidor:** chaves privadas e certificados ficam em `wrangler secret` (nunca no repositório, nunca no cliente).
2. **Zero PII no barcode:** o `barcode.message` contém exclusivamente o token opaco da credencial (`festi_access_credentials.public_token`).
3. **Revogação consistente:** ao reemitir ou revogar uma credencial no Festi, o status do passe Wallet também deve ser atualizado para `voided`/`expired`/`inactive` (via APNs na Apple e REST `PATCH` no Google), lembrando sempre que a **validação autoritativa permanece no check-in server-side**.
4. **Rastreabilidade:** registrar em `festi_admission_logs` a emissão/atualização de Wallet apenas com metadados não pessoais.

## 3. Recomendação de Sequência (POC Futura)

1. **Google Wallet primeiro:** menor custo inicial e assinatura JWT RS256 nativa em Cloudflare Workers.
2. **Apple Wallet em seguida:** após contratação/aprovação do Apple Developer Program e validação de assinatura PKCS#7 (ou serviço mínimo dedicado).
3. Somente após testes reais em **iOS (Safari)** e **Android (Chrome)** habilitar os botões oficiais *"Adicionar à Carteira"* (respeitando diretrizes de marca da Apple e do Google).
