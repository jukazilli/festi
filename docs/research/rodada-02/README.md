# Festi — Discovery R02: produto, concorrência, aquisição e proposta de P0

26/12/2026 | R02 autorizada pelo responsável após R01. **Resultado para decisão, não autorização de código/infra.** Pesquisa documental E1 e dois testes de UI E2 em páginas públicas, com dados fictícios; N=0 entrevistas. Sem volume mensal, CPC, KD, tráfego ou receita medidos.

## 1. Tese de produto e público
O organizador tem uma sequência de decisões dependentes: quantas pessoas serão atendidas → quanto preparar/comprar → quanto ainda custa → o que falta fazer. Convite e confirmação podem atualizar a primeira decisão; não são por si só diferencial. Não assumir que todo evento exige RSVP, lista nominal ou presentes. Público inicial recomendado: adulto organizando aniversário/festa em casa, chá ou confraternização pequena; secundário: organizador informal de evento familiar. Casamento civil sinaliza mercado correlato, mas festas de casamento, cerimonial e presentes têm tarefas e competição próprias. Não construir CRM, marketplace, cobrança, ingresso, gestão de fornecedores ou editor complexo.

**Dado contextual:** IBGE Registro Civil 2025: 966.788 casamentos civis no Brasil (2024: 948.925; variação aproximada +1,88%). Isso mede registros civis, não número de recepções, buscas, clientes potenciais da Festi ou faturamento. Não extrapolar para aniversários nem somar populações. Fonte: [IBGE 2025](https://www.ibge.gov.br/estatisticas/sociais/populacao/9110-estatisticas-do-registro-civil.html?lang=pt-BR), [IBGE 2024](https://www.ibge.gov.br/estatisticas/sociais/populacao/9110-estatisticas-do-registro-civil).

## 2. Benchmark documental
| Produto | Entrada / experiência anunciada | Implicação para Festi | Evidência |
|---|---|---|---|
| GetFesta | cálculo por quantidade, perfil, cardápio, duração; encaminha a fornecedor | cálculo inicial sem login é commodity | E1 [fonte](https://www.getfesta.com.br/clientes) |
| SimCálculo | porções editáveis, reserva, valores opcionais, subtotal parcial; copiar | critério de transparência e revisão de cotação é baseline, não novidade | E2 parcial [fonte](https://simcalculo.com/calculadora-de-festa/) |
| Magia Pop | quantidades arredondadas em unidades de compra, lista WhatsApp | arredondamento comercial e compartilhamento já existem | E1 [fonte](https://magiapop.com/calculadora-festa) |
| GastroSaber | cálculo, projeto de evento e rascunho local, custos e lucro | jornada interligada e recuperação já existem; referência técnica | E1 [fonte](https://gastrosaber.com.br/ferramentas/projeto-evento) |
| Estrela da Festa | lista local, estado por pessoa, convite e calculadora | lista sem cadastro e ponte para cálculo já existem | E2 parcial [fonte](https://estreladafesta.com.br/lista-de-convidados) |
| Event Party | convites, RSVP, presentes, checklist/gastos, cálculo | concorrente integrado mais próximo, não afirmar que Festi é inédita | E1 [fonte](https://site.eventparty.app/) |
| Organize a Festa | RSVP individual, acompanhantes, presentes, grátis até 50 convidados anunciado | regras de capacidade, respostas e convidado sem login são baseline | E1 [fonte](https://www.organizeafesta.com.br/) |
| iFesta / Dona | convite personalizável, WhatsApp, respostas, presentes | aquisição via rede já explorada | E1 [iFesta](https://www.ifesta.com.br/how-it-works), [Dona](https://dona.events/convite) |
| iCasei | confirmação em site do casal e modalidades de RSVP | casamento tem especialização concorrente; não atacar tudo | E1 [fonte](https://suporte.icasei.com.br/hc/pt-br/articles/7622523498637-Como-funciona-a-confirma%C3%A7%C3%A3o-de-presen%C3%A7a-do-iCasei-RSVP-passivo-telef%C3%B4nico-e-RSVP-online) |
| Presentaí / MyWish / Prumo | listas de várias lojas e reserva pelo convidado; Prumo informa expiração | presente sem duplicação já existe; não é diferencial nem P0 automático | E1 [Presentaí](https://presentai.com.br/), [MyWish](https://mywish.com.br/), [Prumo](https://precoprumo.com.br/lista) |
| Mosaico Planilhas | planilha paga com consumo, compra, estoque e orçamento | alternativa de baixo custo / desktop; comparar com uma tarefa real | E1 [fonte](https://mosaicoplanilhas.com.br/p/aniversario-e-festas-em-casa/) |

Não são rankings de tráfego ou qualidade; funcionalidades anunciadas não foram todas executadas. Não copiar marca, UI, textos, arte ou fórmulas proprietárias. Não tratar autodeclaração de contagem de listas como métrica auditada.

## 3. Testes de UI (E2 limitado)
Ambiente Chrome em navegador remoto, 26/12/2026. Nenhuma conta criada, nenhum link público gerado, nenhum convite real enviado, nenhum dado real. Valores são fixtures para inspecionar lógica; não recomendações de consumo.

### T-R02-01 — SimCálculo, revisão de quantidade/preço
1. Entrada pública com 30 adultos, 10 crianças, 4 horas, reserva 10%, proporção infantil 70%, modelo salgados sem refeição. Preço fictício por salgado R$0,70, demais em branco.
2. Cálculo exibiu 40 convidados; 652 unidades de salgados e subtotal cotado R$456,40; 204 docinhos, 2,45 kg de bolo, 24,42 L refrigerante/suco, 8,14 L água. Conferência: 652 × 0,70 = 456,40.
3. Alterar adultos para 25, mantendo 10 crianças; recalcular. Exibiu 35 convidados, 564 salgados e subtotal R$394,80; preservou preço. Conferência: 564 × 0,70 = 394,80.
4. Resultado: PASS nos dois estados e na preservação de preço durante edição. Interface expôs botão Copiar lista, não acionado. Não observamos controle de estoque/comprados nessa página; não significa ausência em todo o produto. Duração é informada, página declara que não multiplica coeficientes automaticamente. Não validar parâmetros alimentares apenas por copiar concorrente; revisar fontes e adequação no PRD.
5. Não testados: recarregar, export compartilhado, zero/vazio/limites, mobile, acessibilidade, persistência de estoque ou pagamento.

### T-R02-02 — Estrela da Festa, lista local
1. Página pública vazia: nome, idade adulta/criança, grupo, status inicial Talvez. Botões adicionar/copiar/imprimir.
2. Inserir Convidado teste A (fictício adulto), adicionar. Contagem: 1 na lista, 1 talvez, 0 confirmados.
3. Alterar status para Sim. Contagem: 1 confirmado adulto, 0 talvez.
4. Recarregar: registro e status preservados; página declara armazenamento apenas no navegador nesta ferramenta. PASS para inclusão, edição e retomada observada. Não inspecionamos rede/storage internamente. Interface oferece link para calcular comida, texto orienta levar contagens; integração automática não testada.
5. Não testados: acompanhantes, exclusão, compartilhamento real, RSVP remoto, login, impressão, mobile/a11y. Nenhum evento publicado.

## 4. Intenção de busca / oportunidade
Amostra qualitativa de resultados web em pt-BR; não é SERP Google despersonalizada de ranking fixo. Volume mensal, CPC, concorrência publicitária e KD **ND** para todos; Google Trends não foi medido nesta rodada. Não deduzir demanda quantitativa pelo número de concorrentes. [Planejador de palavras-chave](https://support.google.com/google-ads/answer/3022575?hl=pt-BR) mede médias e variantes, não somar duplicatas; [Trends](https://support.google.com/trends/answer/4365533?hl=pt-BR) índice relativo 0–100, não volume absoluto.

| Cluster/tarefa | Termos candidatos (não volume) | Página/ação | Prioridade proposta |
|---|---|---|---|
| Quantidade | calculadora de festa; quantidade de salgados por pessoa; quantos doces por pessoa; quantidade de bolo por pessoa; quantidade de refrigerante para festa; comida para 50 pessoas | /calculadora-de-festa + guias com exemplos reproduzíveis | Alta: aderência ao núcleo, competição observada |
| Compra e custo | lista de compras festa; orçamento festa aniversário; quanto custa uma festa para 50 pessoas; calculadora de orçamento de festa | /lista-de-compras-e-orcamento + guias de orçamento | Alta: continuidade e utilidade |
| Convidados | lista de convidados online; lista de convidados para imprimir; confirmação de presença online; RSVP aniversário | /lista-de-convidados, local primeiro; compartilhamento posterior | Alta como hipótese de reentrada, privacidade |
| Convite | convite digital grátis; convite aniversário WhatsApp; convite com confirmação de presença; convite chá de bebê | /convite-digital se módulo validado | Média/alta como hipótese de multiplicação, concorrência forte |
| Presentes | lista de presentes online; lista chá de casa nova; lista chá de bebê; lista de presentes casamento | /lista-de-presentes se validada | Média, produto independente da compra da festa |
| Organização | checklist festa aniversário; checklist casamento; como organizar festa em casa; planejamento de festa infantil | blog + ação contextual | Alta editorial, não criar checklist de tudo no MVP |

Próxima medição: Brasil, português, redes Google Search, período últimos 12 meses e se disponível série mensal; capturar termos/variantes, faixa média, CPC e concorrência publicitária separadamente. Trends grupos comparáveis com âncora e janela idêntica (5 anos e 12 meses), comparar sazonalidade sem convertê-la em volume. Sem campanha, gasto ou alteração de conta. Se acesso indisponível, export solicitado ao titular e ND mantido. Não criar páginas finas por quantidade de pessoas: um motor e guias úteis originais. Evento privado/convite não indexável.

## 5. Proposta para decisão: P0 em duas fatias, sem inflar escopo
**Promessa candidata: planeje sua festa e saiba o que falta comprar, quanto falta gastar e quantas pessoas considerar.**

### P0-A (núcleo anônimo, baixo risco, primeira fatia)
- F01/F02: assistente curto contexto (tipo, adultos/crianças, duração) → selecionar cardápio/itens → revisar premissas → resultado.
- F03/F04: lista editável integrada ao mesmo evento, unidades/embalagens, estoque/comprados, cotações opcionais, gasto já pago, restante, orçamento-alvo, checklist. Recalcular em revisão e mostrar diferenças; nunca refazer/desduplicar registros por nome aproximado. Possibilidade de adicionar/remover item personalizado. Não confundir estoque com compra paga, quantidade com unidade comercial, preço vazio com 0. Exportar texto e impressão/PDF local; CSV conforme aceite. Rascunho local explícito e conta opcional somente quando SSO seguro implementado.
- F05: blog público com guias úteis e transparentes; exemplo de calculadora, explicação dos limites e fonte, CTA contextual. Não ativar anúncio ainda.

### P0-B (proposta condicional, potencial de compartilhamento)
- F07a lista nominal mínima opcional: grupos, adultos/crianças (contagens, não data de nascimento), limite de acompanhantes, status pendente/confirmado/recusado, adicionar/editar/remover; opção local manual. Transferir contagem ao plano por confirmação explícita.
- F07b convite por link e RSVP sem cadastro do convidado, organizador autenticado para persistir e compartilhar. Edição/revogação do convite; token opaco imprevisível, noindex/no-store, rate limit/antiabuso, isolamento de evento, resposta idempotente, não vazar lista ou local/endereço para público não autorizado. Não pedir telefone, idade exata, foto ou dado de crianças no núcleo. Nunca atualizar silenciosamente compras/financeiro: mostrar nova contagem e delta, aceitar ou manter.
- Adiar editor de convites complexo, envio automático, mensagens em massa, check-in QR, mapas de mesas, agenda/fornecedores e cobrança.
- F07c presentes: experimento posterior de listas por ocasião, link de loja, status disponível/reservado/recebido, reserva atômica, expiração e cancelamento; sem pagamentos, dinheiro, intermediação ou logística. Decisão separada antes de construir. Presentes não devem alterar orçamento da festa.

A ordem recomendada é validar A e prototipar A+B somente se titular aprovar hipótese de crescimento. Não prometer que integração é nova (Event Party cobre vários módulos); testar se revisão auditável e o mesmo plano reduzem esforço/erros comparativamente.

## 6. Regras e critérios candidatos de aceitação
| História | Dado/Quando/Então |
|---|---|
| F-US01 Quantidade | Dado 40 convidados fictícios e coeficientes fornecidos, calcular e mostrar premissa/unidade; se zero, vazio ou negativo, validar/explicar sem inventar padrão. |
| F-US02 Compra comercial | Dado necessidade de 525 un e 100 compradas, embalagem 100, resultam 425 faltantes, 5 embalagens e excedente 75. Recalcular necessidade 420: 320 faltantes, 4 embalagens, excedente 80; manter itens comprados/valor. |
| F-US03 Orçamento | Dado preço comercial R$70 e compra anterior R$65, restante R$350, conhecido R$415. Se necessidade cai para 420, R$280 restante e R$345 conhecido. Item sem cotação gera subtotal conhecido/incompleto, não soma como zero; preço explicitamente zero é válido. |
| F-US04 Revisão | Dado nova contagem 35 ante 40, mostrar itens iguais/adicionados/removidos, nova necessidade e impacto sem alterar compras passadas; preservar IDs, cotações e quantidades manuais; permitir manter/restaurar revisão. |
| F-US05 Export/rascunho | Sem login, gerar lista atual, exportar/imprimir sem divulgar entradas a terceiros sem ação; recuperar rascunho escolhido, limpar mediante confirmação; se storage falhar, alertar e permitir export. |
| F-US06 Presença (cond.) | Resposta repetida no mesmo token atualiza o registro, não duplica; acompanhante acima do limite não é aceito; revogação impede acesso; apenas organizador vê lista. |
| F-US07 Transferência (cond.) | A confirmação 40→35 exibe diferença antes de aplicar. Aceitar só muda premissas derivadas, sem sobrescrever compras/preços/itens manuais. |
| F-US08 Presentes (posterior) | Duas reservas concorrentes do último item: apenas uma vence; cancelamento/expiração libera corretamente, dados mínimos e nome opcional, sem cobrança. |

Testes posteriores: fixture de unidades mL/L, g/kg, unidade/cento/pacote; inteiros para unidades/cêntimos, arredondamento comercial para cima, margem não aplicada duas vezes, comprado > necessidade, preço zero vs ausente, revisão e restauração idempotente; nenhum valor de consumo recomendado sem fonte confiável e revisão editorial. Fontes e parâmetros por tipo/duração ainda pendentes. Não assumir duração/perfil por tabela sem base.

## 7. Aquisição, monetização e privacidade
- Busca: páginas públicas com ferramentas de valor real e artigos originais, não templates vazios. Link de convite (se implementado) via ação do organizador → destinatário responde sem login → CTA discreto e opcional para criar outra festa, sem perturbar RSVP; hipótese de aquisição, não garantia de viralidade.
- Não colocar anúncio no convite, RSVP, painel privado, wizard com alto risco de clique acidental, login ou estados vazios. Política Google veda inventário de baixo valor, telas em construção e anúncios que atrapalhem ações; [políticas](https://support.google.com/adsense/answer/10502938?hl=pt-br) e [inventário](https://support.google.com/publisherpolicies/answer/11112688?hl=pt-br). Elegibilidade e aprovação pendentes.
- Receita de display = pageviews monetizáveis × page RPM/1000. Sensibilidade estritamente fictícia, não previsão: 10 mil pageviews elegíveis/mês com RPM hipotético R$5/10/20 => R$50/100/200 brutos; 100 mil => R$500/1.000/2.000 brutos. RPM, fill, tráfego, impostos e custos reais desconhecidos. Não contar visualizações de convites privados como inventário.
- Privacidade: princípio de minimização, contratar/desenhar tratamento conforme LGPD; [Lei 13.709](https://planalto.gov.br/ccivil_03/_ato2015-2018/2018/lei/l13709compilado.htm), art. 6º e 14. Consentimento/base legal, retenção, exclusão e direitos precisam revisão de privacidade antes de F07b; melhor interesse de menores, evitar fotos/nome de criança no MVP. Não é parecer jurídico. Não registrar contatos/nomes/links privados em analytics.

## 8. Validação e próximo gate
N=0 voluntários; nenhuma inferência de satisfação ou ganho de tempo. Recrutar 5 adultos que organizaram ou vão organizar evento, preferir pequenas celebrações e sem coleta de dados de convidados. Testar cenário 40→35, compras parciais e orçamento sem instrução corretiva; medir conclusão, tempo, erros de unidade, cotações perdidas, compreensão de subtotal, preferência e razão. Comparar com SimCálculo + lista manual/planilha e Event Party quando possível (sem publicação real). Meta candidata ≥4/5 concluem e 100% casos críticos de cálculo/privacidade; amostra exploratória não representativa. Decidir A vs A+B após análise do titular, fechar PRD/requisitos e ADRs, comprovar coeficientes, confirmar volumes. Sem protótipo, implantação, domínio, banco ou gastos nesta R02.
