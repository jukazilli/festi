# Festi R04 — protótipo navegável v01

**Gate:** prototipação autorizada pelo titular, aguardando validação da experiência. Este arquivo é referência de UI/UX, não implementação de produção. Não usa Neon, Cloudflare do hub, SSO, anúncios ou dados reais.

Abra `festi-prototype-v01.html` em navegador moderno. A foto editorial foi gerada para esta prévia e está incorporada no arquivo; Poppins é carregada via Google Fonts quando disponível. Paleta proposta: violeta #5B3BB4, lavanda #F0EBFB, pêssego #FFE2D2 e carvão #222133. Usar somente dados fictícios.

## Jornada validável
- Home editorial, três entradas: calculadora wizard, compras manuais e orçamento direto; guia simples e exemplo fictício.
- Wizard com Evento, Cardápio, Quantidades e Revisão; premissas manuais por pessoa/total, reserva opcional; nenhuma porção oficial presumida. Etapas mantêm valores válidos ao voltar.
- Workspace: Resumo, Compras (filtros, item manual, edição, histórico, arquivar/reativar), Orçamento (cotação nula/zero, meta e despesas).
- Compra encomendada/recebida, alteração do mesmo registro, cancelamento com reembolso efetivamente confirmado; revisão de convidados com prévia de diferenças e conservação das compras. Restaurar última premissa sem restaurar pagamentos.
- Salvar explicitamente no dispositivo, reabrir, duplicar sem ledger, remover cópia local; exportar texto e imprimir. Acessível sem login.

## Ensaio principal
Home > Explorar exemplo fictício: 50 convidados / 525 salgados necessários / 100 recebidos por R$65 / 5 pacotes cotados a R$70 / total R$415. Resumo > Revisar planejamento > 40 adultos > manter cardápio e premissas > prévia 420 necessários / 320 faltantes / 4 pacotes / total R$345. Histórico mantém a compra original. São números fictícios para exercitar o cálculo, não estimativas de consumo.

## QA
`qa.cjs` com Playwright, executar `node qa.cjs` a partir de ambiente com Playwright e Chromium instalado. Opcional `FESTI_CHROMIUM_MODULE` aponta a módulo Chromium compatível. Testes usam interceptação local do documento, não ambiente publicado. `qa-results.json` registra resultados reais. Oito cenários de browser; inspeção visual 1280 e 390, overflow 360/390/768/1280, sem erro JS observado. Não é QA de produção, não testa usuários reais.

## Limites / próximo gate
- Não é implementação definitiva do PRD: ausência de presets validados, persistência remota, SSO, concorrência multiusuário/atomicidade/idempotência servidor, limites agregados/overflow em entradas extremas, conversões completas e auditoria persistente. Formulários e histórico são demonstrativos. O rascunho não salvo é temporário; voltar à home permite continuar o plano aberto, mas trocar de plano pode substituir a memória. Guardas completas de saída, validação de edição inválida e restauração de foco/modal, testes de leitor de tela, contraste formal, iOS/Safari e fluxos de falha/recuperação completos ficam para engenharia/revisão. Guia editorial é exemplo; blog e SEO de produção não implementados. Os módulos convidados/convites/presentes ficam fora de A1.
- Não usar como orientação de consumo, contabilidade, controle real de pagamentos nem em produção.
- Solicitar aprovação do titular sobre identidade visual, hierarquia, wizard e estados antes de provisionar ou implementar. Revisar A2/B/C separadamente.
