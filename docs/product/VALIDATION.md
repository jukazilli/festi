# Festi — Matriz de validação R03

Status: apenas 10 conferências aritméticas isoladas executadas por script sobre dados fictícios (registro JSON ao lado). Não é motor do app, teste de interface, suíte automatizada de produção, validação nutricional ou mercado. Os benchmarks E2 de R02 são externos. N=0 usuários.

## Oráculos de cálculo
O JSON [r03-calculation-checks.json](../research/rodada-03/calculation-checks.json) registra os resultados esperados e observados. Campos em ordem: falta, embalagens, sobra estimada, projeção restante completa (centavos ou null), total completo (centavos ou null). Quando null, ainda mostrar somas parciais conhecidas separadas no produto. Testes não cobrem aritmética decimal, revisão/persistência, concorrência, pagamentos ou validação de fronteiras. 
| Caso | Esperado |
|---|---|
| 525, garantido 100, embalagem 100, cotação 70 e pago 65 | 425 faltantes, 5 embalagens, excedente 75, R$350 restante, R$415 total |
| Revisão 420 mantendo compra anterior | 320, 4, excedente 80, R$280 restante, R$345 total |
| Estoque 50 + encomenda 100 para 200, parcela paga R$20 de R$40, pacote R$50 | 50, 1, 50, R$70 restante, R$90 total |
| Cobertura 100 para necessidade 80, sem cotação | falta/compra 0, sobra 20, R$0 adicional |
| Cotação ausente com falta | total completo desconhecido; indicar item não cotado |
| Cotação explicitamente 0 | custo adicional 0 de item cotado |
| Excesso 150 para 80 | falta/compra 0, sobra 70, pago mantido |
| 5500 mL, 1000 garantidos, embalagem 2000 mL | 4500, 3, sobra 1500; preço/pago preservados |
| Ordem garantida sem preço | total completo desconhecido |
| Compra integralmente paga e coberta | falta 0, restante 0, total pago mantido |

## Testes de aceite pendentes (IDs)
| ID | RF/RNF | Cenário / resultado |
|---|---|---|
| QA01 | 01–03, 06 | entradas vazias/negativas/decimais de pessoa, NaN/Infinity e limites; rejeitar, foco; grupo sem coeficiente pendência; zero explícito válido |
| QA02 | 02–04, 06 | kg/g, L/mL, cento/un, pacote zero/negativo, incompatível; precisão sem float de dinheiro; margem uma vez; total manual sem multiplicação |
| QA03 | 04–06 | fixtures R03 (todos); preço nulo sinaliza subtotal, preço zero cotado; soma conhecida parcial com itens sem preço; orçamento incompleto sem afirmação de folga |
| QA04 | 05/06 | encomenda→recebida sem duplicar, estoque prévio separado, cancelamento e estorno efetivo, gasto arquivado preservado; editar nova cotação não muda compra antiga |
| QA05 | 07/08 | revisão 40→35, diffs e IDs estáveis, item manual preservado, arquivar comprado; cancelar sem mudança, restaurar premissas usando ledger atual; repetição operation_id idempotente |
| QA06 | 07/10/11 | duas abas/versão obsoleta, conflito e recuperação, não sobrescrever; duplicar sem ledger; delete local ≠ remoto |
| QA07 | 09 | texto/print e CSV se aprovado com snapshot correto, unidade/acentos, subtotal, segurança de fórmula CSV para texto controlado pelo usuário; não disparar mensagem |
| QA08 | 10/11, 07 | fechar/salvar/recarregar/retomar; storage indisponível/quota/corrompido, memória/export; sessão expirada/rede, rascunho não perdido; auth opcional |
| QA09 | RNF01–03 | navegação do wizard por teclado/toque, 360/390/768/1280, zoom 200%, foco, leitor de tela, contraste, redução de movimento; não perder campos ao navegar |
| QA10 | RNF04 | medição local de latência 100 itens e carga inicial pública; LCP/INP/CLS medidos lab e posteriormente campo |
| QA11 | RNF05/06/08 | A2 auth do hub, acesso cruzado evento/owner, CSRF, token privado, no-store, logout, retry/migração/rollback; segredos ausentes |
| QA12 | 12, RNF10 | SEO HTML/canonical/sitemap público, privacidade noindex, conteúdo fonte, nenhum anúncio em privado |
| QA13 | RF13 (B condicional) | token inválido/revogado/expirado, replay e corrida, acompanhante negativo/acima do limite, contagem proposta sem alteração silenciosa e não vazar convidados |
| QA14 | RF14 (C posterior) | duas reservas último item simultâneas, cancelamento, expiração, isolamento e nenhuma transação |

QA13/14 somente no release respectivo. Todos os casos críticos do escopo devem passar antes de release; não usar percentual de testes como substituto de segurança.

## Ensaio exploratório com usuários
5 organizadores voluntários adultos (N=0 até execução), cenário de 40 pessoas, 35 após revisão, quatro itens fictícios e uma cotação em branco; observar tarefa sem instrução de UI. Medir conclusão, tempo, erro de unidade/preço, reconhecimento de subtotal, manutenção de compras e capacidade de retomar. Comparar com SimCálculo + lista manual ou concorrente integrado. Meta candidata ≥4/5 concluem sem correção, todos os casos críticos aritméticos passam; declarar resultado/limites. Validar demanda com Keyword Planner/Trends conforme R02, sem campanha. Dados pessoais de convidados fora dos testes. 
