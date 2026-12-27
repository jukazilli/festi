# Festi — PRD candidato v0.3 (R03)

26/12/2026 | Status: proposta para aceite do titular; R03 autorizada para especificação, não para desenvolver/publicar. Base: [R02](../research/rodada-02/README.md). N=0 usuários; dois benchmarks parciais E2; demanda quantitativa ND.

## 1. Objetivo
Permitir que uma pessoa organize uma celebração pequena e saia com uma lista de compras revisável e um orçamento compreensível, sem depender de planilha ou login obrigatório. O mesmo plano retém as compras realizadas quando o número de convidados ou o cardápio muda. O diferencial é uma hipótese de menor retrabalho, não novidade exclusiva (R02).

Público primário: adulto organizando aniversário, festa em casa ou chá. Secundário: organizador informal de confraternização. Excluído: cerimonial corporativo, venda de ingressos, marketplace, ERP de buffet, pagamentos e gestão de fornecedores. Convidado é um ator distinto, apenas no incremento B. Proto-personas E0: anfitrião/a (calcular e comprar com orçamento limitado), familiar que ajuda (receber lista local exportada), convidado (responder sem conta). Não inferir renda, idade exata ou comportamento de pesquisa.

## 2. Release e escopo
| ID | Ferramenta | P0-A (primeiro release candidato) | Próximos |
|---|---|---|---|
| F01/F02 | Calculadora de festa | contexto, cardápio, quantidades editáveis, premissas/fonte, itens personalizados | templates por evento só após revisão |
| F03 | Lista de compras | unidades comerciais, saldo, estoque, encomendas, compras, acompanhamento | colaboração futura |
| F03 | Orçamento (aba no mesmo planejamento) | orçamento-alvo opcional, custos pagos, comprometidos, estimativas, despesas extras e incompletude | não integrar bancos/pagamentos |
| F04 | Revisar planejamento | preview diferenças, aplicar uma vez, preservar histórico de compras e cotações, restaurar premissas | comparação avançada futura |
| F05 | Blog público | conteúdo útil, não vazios; metodologia e exemplos, CTA contextual | monetização pós-aceite |
| F06 | Rotas especializadas | não criar duplicatas de calculadora; decidir após intenção validada | backlog |
| F07a/b | Convidados e RSVP | fora do release A; planejar fronteira | incremento B condicional |
| F07c | Lista de presentes | fora do A/B | expansão C independente |

P0-A1 local anônimo (nenhum DB exigido para cálculo), A2 salvamento em conta Satortenet somente com contrato validado/integração autorizada. Usuário pode calcular, montar lista, acompanhar orçamento, exportar e salvar rascunho no dispositivo sem autenticação. Conta oferece armazenar e retomar em outros dispositivos, não é barreira ao utilitário. Não prometer sincronização enquanto A2 não existir. Não obrigar que pessoas criem evento para uma conta rápida; entrada direta por ferramenta pública. Evento/planejamento é entidade conceitual compartilhada, não múltiplas cópias por módulo.

## 3. Requisitos funcionais
| RF | Histórias | Critério de aceite (Dado/Quando/Então) |
|---|---|---|
| RF01 | F-US01 Contexto | Ao iniciar, tipo de evento, contagem adultos/crianças não negativa, ao menos 1 pessoa no modo por convidado; data/nome/duração opcionais. Ao voltar, preservar entradas; duração é informação se não houver regra validada. |
| RF02 | F-US01 Cardápio | Escolher categorias e itens (salgados, doces, bolo, bebidas não alcoólicas, descartáveis), adicionar personalizado, remover. Sem coeficiente verificado, solicitar previsão por pessoa ou total manual; não somar total manual e per capita. |
| RF03 | F-US01 Cálculo | Mostrar quantidade, unidade, fonte/versão e premissa editável; erro de entrada impede aplicar; margem explícita e aplicada uma vez; itens sem premissa reportam pendência, não zero. |
| RF04 | F-US02 Lista e embalagem | Para necessidade 525 un, 100 já garantidas e pacote 100, mostrar 425 faltantes, 5 pacotes, 75 excedentes; permitir item manual e cotação por embalagem. |
| RF05 | F-US02 Estoque/compra | Registrar estoque prévio por item, compra/encomenda com quantidade e custo, marcar recebida, editar/cancelar com confirmação se afeta valores. Registro único por operação; recebido não conta novamente. |
| RF06 | F-US03 Orçamento | Total conhecido, parte já paga, compromissos não pagos e estimativa de compra; informar custos desconhecidos sem chamar subtotal de total. Orçamento-alvo e extras manuais opcionais, sem duplicação. |
| RF07 | F-US04 Revisão | Alterar 35→28 convidados, item ou margem, gerar diff do plano ativo. Confirmar aplica nova versão; compra/cotação/estoque intactos; item excluído com histórico fica arquivado e custo mantido. Cancelar não altera plano. |
| RF08 | F-US04 Edição | Ajustar quantidade/item manual, embalagem, preço de compra futura, categoria; editar registro incorreto com confirmação quando afeta balanço; exclusão de item sem histórico simples e reversível no período de desfazer. |
| RF09 | F-US05 Exportação | Gerar lista e orçamento conhecidos do snapshot atual, em texto copiável e impressão/salvar PDF do navegador; CSV UTF-8 para planilha candidato de gate. WhatsApp só abre compositor com conteúdo escolhido, não envia automaticamente. |
| RF10 | F-US05 Rascunho | Sessão em memória; salvar explicitamente nesta máquina, listar/retomar, renomear/duplicar plano sem compras por padrão (confirmar o que copia), excluir após confirmação. Se quota/storage falhar, preservar memória e oferecer export. |
| RF11 | F-US05 Conta (A2) | Salvar/retomar remoto só após login Satortenet; importar rascunho por ação, manter local se falhar; conflitos mostram versões e não sobrescrevem silenciosamente. Logout revoga sessão e limpa cache remoto local. |
| RF12 | F05 Editorial | Página pública útil e indexável, metodologia, limitações, links para tarefas. Blog e ferramentas sem conteúdo falso ou anúncios antes de aprovação. |
| RF13 | F-US06/F-US07 **B condicional** | Lista nominal mínima opcional, status de presença e acompanhantes limitados; gerar/editar/revogar link individual opaco, convidado responde sem conta. Alteração de presença sugere novo total, nunca muda orçamento sem aceite. |
| RF14 | F-US08 **C posterior** | Lista de itens presentes com nome, link opcional e quantidade; reserva atômica, cancelamento/expiração, sem transação ou cobrança. Não construir em A/B. |

RF13/RF14 são contratos de fronteira apenas, não requisitos de implementação A. Critérios complementares em [regras](DOMAIN_RULES.md), [fluxos](../design/UX-FLOWS.md) e [QA](VALIDATION.md).

## 4. Não funcionais (metas propostas; não medidos)
| RNF | Requisito / aceitação futura |
|---|---|
| RNF01 Usabilidade | Tarefa direta sem login, wizard imersivo só para criar planejamento, persistência ao voltar; teste exploratório ≥4/5 completam tarefa em 5 pessoas, N=0 agora. |
| RNF02 Acessibilidade | WCAG 2.2 AA como alvo, teclado, foco, leitor de tela, contraste, labels e mensagens contextualizadas, touch e zoom. Não alegar conformidade sem auditoria. |
| RNF03 Responsividade | 360/390 px, tablet 768 px e desktop ≥1280 px sem overflow horizontal; tabelas viram listas/cards quando necessário; ação principal alcançável. |
| RNF04 Performance | Cálculo local determinístico; reação alvo <100ms para até 100 linhas em aparelho-alvo medido (proposta). No web público metas p75 LCP ≤2,5s, INP ≤200ms, CLS ≤0,1 após publicação; verificar lab/campo separadamente; não inventar medições. |
| RNF05 Segurança/privacidade | Sem dados pessoais no URL, telemetry ou Git; sem JS de anúncios em área privada; auth server-side, autorização por evento, CSRF/Origin, cookie host-only, no-store/noindex; rascunho local consentido e limpeza. |
| RNF06 Integridade | Aritmética inteira/decimal exata com escala, validação nas fronteiras, revisões idempotentes e atomicidade; persistir snapshot versionado; não misturar preço estimado e real. |
| RNF07 Resiliência | Offline para processamento já carregado e rascunho local quando disponível, não prometer install/PWA nem offline do primeiro carregamento; falhas de storage/rede/exclusão recuperáveis; nenhuma perda silenciosa. |
| RNF08 Engenharia | TS strict, domínio puro, UI/estado/infra desacoplados, testes unit/integrados/E2E reais, versionamento de fonte e migrações, deploy staging + rollback, segredos fora do repo. |
| RNF09 Custos/observabilidade | Cloudflare/Neon compartilhados, custo incremental a verificar, monitorar quota, erro e latência sem dados do evento. Sem ativação paga/DNS/produção sem aceite. |
| RNF10 SEO/editorial | H1/HTML público indexável, canonicals/sitemap apenas rotas reais, conteúdo útil revisado, páginas workspace/convidados noindex/no-store, consentimento/políticas antes de anúncios. |

## 5. Métricas e decisões
- Sucesso qualitativo: uma tarefa completa sem planilha paralela, quantidade/custo correto, revisão sem perda, compreensão do subtotal. Teste de 5 pessoas não prova demanda; comparar alternativas (R02).
- Volume/CPC/KD/Trends ND; medir antes de decidir páginas editoriais e comercial. Nenhuma projeção de receita garantida.
- Decisões pendentes: aceite A1/A2 e ordem do B, templates e fontes de coeficientes, migração/DB físico, paleta/tokens específicos, export CSV, limites de retenção, validação de acessibilidade e mercado. Nenhuma alteração em outros produtos.
- Aceite requerido para desenvolver protótipo A em R04; se titular quiser B junto, explicitar mudança e descrever fluxos adicionais. Aceite PRD não é deploy.

Referências: [Discovery](../DISCOVERY.md), [metodologia](https://github.com/jukazilli/7venbox/blob/main/docs/product/DISCOVERY_METHOD.md), [Wizard](https://github.com/jukazilli/7venbox/blob/main/docs/design/WIZARD_STANDARD.md), [Contrato SSO](https://github.com/jukazilli/7venbox/blob/main/docs/architecture/SATORTENET_APP_CONTRACT.md).
