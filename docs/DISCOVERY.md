# Festi — Discovery R01 | 26/12/2026

Status: fundação e benchmark documental inicial (E1, N=0 entrevistas). Não é PRD aprovado, estudo de demanda quantitativa, teste hands-on ou garantia de receita.

## Origem
Festi, anteriormente P3 no [Portfólio Satortenet](https://github.com/jukazilli/7venbox/blob/main/docs/product/PORTFOLIO.md), nasceu para responder quanto comprar, o que falta e quanto gastará para realizar uma festa. O repositório independente foi criado pelo responsável. As referências F01–F07 são preservadas. Adotar [metodologia de discovery](https://github.com/jukazilli/7venbox/blob/main/docs/product/DISCOVERY_METHOD.md) e [padrão wizard](https://github.com/jukazilli/7venbox/blob/main/docs/design/WIZARD_STANDARD.md).

## Público e tarefas (hipóteses)
- Primário: pessoa que organiza celebração doméstica (aniversário, confraternização, chá); precisa preparar compras dentro do orçamento.
- Secundário: organizador autônomo de pequenos eventos que compartilha cálculo/checklist com cliente. Não assumir que precisa CRM, gestão comercial ou operação de buffet.
- Fora do núcleo imediato: cerimonial com múltiplos eventos e equipes, venda de ingressos, marketplaces, recebimento de pagamentos, reservas de fornecedores, gestão empresarial.
- Convidado: público distinto do organizador, investigado se RSVP for aprovado.
- N=0 usuários entrevistados; segmentos e prioridades a testar, não personas representativas.

| Dor | JTBD | Evidência documental | Hipótese de solução | Prioridade candidata |
|---|---|---|---|---|
| Comprar errado | Quando tenho número de pessoas e cardápio, quero estimar quantidades para preparar a festa sem excessos evitáveis. | E1: GetFesta e GastroSaber oferecem estimativas | F01/F02, premissas visíveis/editáveis | Núcleo |
| Comprar embalagens e controlar estoque | Quando tenho quantidades necessárias e itens já comprados, quero saber quantos pacotes faltam. | E1: GastroSaber tem conversão/estoque | F03, quantidade comercial e saldo | Núcleo |
| Estourar orçamento | Quando recebo preços ou já paguei algo, quero ver o que falta gastar e quais itens ainda não têm preço. | E1: projeto de evento GastroSaber | F03/F04, custos conhecidos e faltantes, revisão | Núcleo |
| Mudança de convidados | Quando uma estimativa muda, quero recalcular sem perder cotação/itens comprados. | E1: soluções cobrem cálculo e RSVP; conexão entre eles ainda não testada | F04, revisão do mesmo planejamento; preservar registros | Núcleo; conexão RSVP experimental |
| Esquecer tarefas | Quando organizo a festa em etapas, quero enxergar pendências. | E1: guias/checklists existentes | Checklist leve ligado à lista; não virar gestor genérico | Candidato |
| Presenças incertas | Quando envio convites, quero saber quantos responderam e quem ainda falta. | E1: Organize a Festa, iCasei, iFesta | Lista identificada, RSVP sem cadastro do convidado, link privado | Discovery adicional |
| Presentes repetidos | Quando compartilho lista, quero que saibam o que falta sem duplicar presentes. | E1: Organize a Festa/iFesta oferecem listas; não prova necessidade de reserva | Lista informativa/confirmação, sem transações | Discovery adicional |

## Benchmark documental (consulta 26/12/2026)
| Solução / fonte | O que informa oferecer | Implicação |
|---|---|---|
| [GetFesta](https://www.getfesta.com.br/clientes) | Estimativa por perfil, cardápio e duração, sem conta, depois pedidos a fornecedores | Calculadora e jornadas curtas não são novidade |
| [GastroSaber – quantidades](https://www.gastrosaber.com.br/ferramentas/quantidade-eventos) e [projeto](https://gastrosaber.com.br/ferramentas/projeto-evento) | Porções fornecidas pelo usuário, lista/custos, rascunho local, sem conta | Concorrente relevante para jornada de quantidade → orçamento; não presumir lacuna |
| [Organize a Festa](https://www.organizeafesta.com.br/) | Convidados, grupos/acompanhantes, links RSVP sem conta do convidado, presentes | Comparar regras de presença e compartilhamento; não copiar interface |
| [iCasei – ajuda RSVP](https://suporte.icasei.com.br/hc/pt-br/articles/7622523498637-Como-funciona-a-confirma%C3%A7%C3%A3o-de-presen%C3%A7a-do-iCasei-RSVP-passivo-telef%C3%B4nico-e-RSVP-online) | Confirmação pelo site do casal e modalidades de RSVP | Concorrência consolidada em casamento; evitar competir em tudo |
| [iFesta](https://www.ifesta.com.br/how-it-works) | Convite, WhatsApp, confirmação, presentes opcionais | Investigar aniversário e compartilhamento; sem pagamentos no núcleo inicial |
| [Moments – checklist de aniversário](https://themoments.com.br/guias/checklist-festa-de-aniversario) | Organização gradual de data, orçamento, convidados, compras e tarefas | Pauta editorial e tarefas a testar; não prova prevalência estatística |

Fonte: páginas públicas dos próprios produtos, sem teste de interface, sem auditoria de base de cálculo, sem volume de busca verificado. Copy comercial não equivale a evidência independente de eficácia. Preços, avaliações e tráfego não foram validados. Nenhuma receita prevista.

## Mapa inicial F01–F07 (candidato)
- F01/F02: calculadora de festa, cardápio e quantidade por item, com premissas explícitas. Sem assumir porções oficiais ou recomendar álcool.
- F03: lista de compras + orçamento: necessidade, estoque/comprado, unidades comerciais, preço, pagamento, valor restante e itens sem cotação; export local.
- F04: alterar cenário sem apagar compras e preços. Não duplicar itens por recalcular; IDs estáveis, unidades coerentes. Resultado estima, não garante consumo.
- F05: blog com conteúdo útil e CTA contextual; estrutura SEO após definição de tarefa, sem prometer tráfego.
- F06: páginas específicas somente se a intenção e operação forem distintas; não criar páginas duplicadas.
- F07: convidados/convites/RSVP/presentes; não aprovado para P0, investigar separadamente.

### Caso de referência matemático do portfólio
525 unidades de necessidade fictícia, 100 já compradas, pacotes de 100 → faltam 425, comprar 5 pacotes = 500, excedente 75. Se pacote custa 70, gasto restante R$350; mais R$65 pagos dá R$415 conhecido. Com necessidade revisada para 420 → faltam 320, comprar 4 pacotes, R$280 restantes. Valores fictícios de teste, não orientação de consumo nem preços reais.

## Próxima rodada de discovery
1. Mapear eventos e tarefas (aniversários, casamento, chá e confraternizações). Levantar termos de busca por intenção, volume e tendência se fontes disponíveis; registrar mercado/período, ND se indisponível.
2. Exercitar concorrentes em um cenário comum: 40 convidados fictícios, ajuste para 35, estoque e orçamento parcialmente preenchidos, export e recuperação do planejamento. Testar entrada pública, qualidade/clareza, número de passos, correção e persistência. Separar comparação funcional de percepção de valor.
3. Investigar RSVP/convite e listas de presentes como alternativas de entrada e retenção. Comparar atrito, privacidade, custos e capacidade de uso anônimo. Não coletar nomes ou dados reais de convidados.
4. Validar hipóteses com 5 organizadores voluntários, exploratório: tarefa, alternativa usada, dificuldade, conclusão/erros e preferência sem indução. N=0 até execução; não inventar entrevistas.
5. Entregar PRD candidato, histórias/aceites, critérios de segurança, diferenciação e priorização. Pedir decisão explícita de P0 antes de prototipar.

## Métricas propostas
Conclusão do planejamento, tempo até lista útil, erros de unidade/valores, revisão sem perda de dados, entendimento do total conhecido vs completo; 4/5 participantes concluem tarefa em teste exploratório como alvo, não resultado. Posterior: retenção de planos com consentimento, aquisição orgânica real e custos. Não adicionar metas fictícias de tráfego ou AdSense.

## Atualização R02 (26/12/2026)
Consultar [Rodada 02](research/rodada-02/README.md): benchmark documental ampliado, dois testes públicos E2 parciais, intenção de busca (volume ND), proposta P0-A / P0-B condicional e listas de presentes posterior. N=0. Aguardando decisão do responsável; não autoriza PRD final, protótipo ou infraestrutura.

## Atualização R03 (26/12/2026)
[PRD candidato](product/PRD.md), [regras](product/DOMAIN_RULES.md), [UX](design/UX-FLOWS.md), [QA](product/VALIDATION.md), [registro R03](research/rodada-03/README.md). 10 checks aritméticos isolados; N=0, volumes ND, dados de consumo não validados. Aguardando aceite do escopo e autorização de protótipo.
