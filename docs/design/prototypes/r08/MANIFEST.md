# Festi R08 — referência UX/UI aprovada e congelada
**27/12/2026.** O proprietário aprovou a identidade visual e experiência do protótipo R08. Esta aprovação é de referência de produto/UX, não certificação de software, segurança, escala, acessibilidade integral, mercado ou autorização de lançamento.

## Executar a referência exata
Da raiz do repositório Festi:
```sh
python3 -m http.server 4173 --bind 127.0.0.1 --directory docs/design/prototypes/r08
```
Abra http://127.0.0.1:4173/index.html. Todos os CSS, JS e a fotografia original estão versionados junto do HTML, sem build e sem dependência de backend. A fonte Nunito Sans é solicitada via Google Fonts; sem rede, o navegador usa fallback. Câmera depende de ambiente seguro e compatibilidade. Não utilizar arquivo HTML isolado sem seus assets. Use o hash SHA256SUMS para validar integridade. No Windows, use Python equivalente ou servidor estático localhost. O site privado que originou a aprovação foi https://festi-prototipo-r04.juliano-zilli.chatgpt.site; esse link mutável não é a fonte de verdade.

## Proveniência e status
Exportação byte a byte do diretório dist da versão R08 na origem Sites (commit 5576a44df9d56b537f005c0d976c87211fe33955). Não houve alteração no HTML, estilos, JS ou foto aprovados durante o handoff. Não importar esse HTML/JS como produção. Ele usa dados fictícios, localStorage, login simulado, regras de cálculo de referência e QR local, não backend real. Publicado como prévia privada; não usar dados pessoais reais. Artefatos originais e histórico: HISTORY.md.

## Cobertura observada / limites
R06: jornada evento, confirmação adulto/criança e prazo, catálogo e cálculo rápido, lista de compras; exemplos de 48 confirmados (36 adultos, 12 crianças); 160 salgados para 10 adultos no cenário sem refeição principal, como sugestão não universal; teste de fluxo local.
R07: QR decodificado por libzbar; check-in local único, duplicidade bloqueada; inválido/outro evento/não confirmado/desativado em teste unitário; sem teste de câmera física, sincronização, corrida real ou Wallet.
R08: home, painel e temas de convite visualmente conferidos em desktop; não houve regressão completa, teste com dispositivos móveis físicos, auditoria WCAG integral ou usuários reais (N=0). Sem inferir lançamento aprovado. Sugestões de porção precisam de validação contextual e rastreável antes da produção.
