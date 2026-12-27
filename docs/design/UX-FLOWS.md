# Festi — arquitetura de informação e jornadas R03

Candidato conceitual, não HTML ou design aprovado. Reaproveitar [Wizard Standard](https://github.com/jukazilli/7venbox/blob/main/docs/design/WIZARD_STANDARD.md), [UX/UI](https://github.com/jukazilli/7venbox/blob/main/docs/design/UX_UI_STANDARD.md) e Poppins. Identidade Festi própria; paleta editorial a propor e validar depois. Máx. 2–3 decisões mentais por superfície, uma ação primária, labels persistentes, inputs com unidade e feedback contextual.

## IA proposta
| Rota / superfície | Tarefa | Acesso |
|---|---|---|
| / | Hero simples e ferramentas. CTA Planejar festa; links para calculadora, compras/orçamento, blog | Pública |
| /calculadora-de-festa | Entrada direta; wizard de planejamento (mesmo motor, sem cadastro) | Pública, documento indexável; passos são estado local |
| /lista-de-compras-e-orcamento | Entrada direta de lista manual ou continuar cálculo existente, não obrigar wizard para itens conhecidos | Pública, sem dados pessoais em URL |
| /planejamento | Workspace do plano ativo, abas Resumo / Compras / Orçamento. Permite editar contexto, aplicar revisão, exportar, salvar | Local/conta conforme autorização; noindex para tela de plano |
| /meus-planejamentos | Rascunhos locais e, A2, lista remota após login opcional | Não indexável |
| /blog e artigos | Guias úteis e fontes/revisão | Pública |
| /lista-de-convidados e /convite/... | B condicional; não anunciar como disponível no A | Privado/link noindex |
| /lista-de-presentes | C posterior; não criar rota vazia | Decisão futura |

Em desktop usar layout editorial com acesso direto às ferramentas e tela focada de execução; em mobile CTA alcançável e cards simples, listas sem scroll horizontal. Sem dashboard vazio de módulos futuros ou marketing dentro do wizard. Se primeiro acesso já sabe quantidades, lista manual tem menor atrito.

## Wizard F01/F02 (fluxo W)
| ID | Pergunta / ação | Entrada / validação | Destino |
|---|---|---|---|
| W1 | Como será sua festa? | Tipo; nome/data opcionais; adultos/crianças; duração quando útil; não exigir conta | W2 |
| W2 | O que você vai servir? | Categorias/itens, selecionar/desmarcar e adicionar; nome/medida de item personalizável | W3 |
| W3 | Quanto planeja por pessoa? | Premissas por item: modo por pessoa/total, unidade, reserva opcional, fonte e limite; sem valor inventado, pendência explícita | W4 |
| W4 | Confira suas quantidades | Lista de resultados, ajustar em contexto, premissas expansíveis, destacar pendências; ação Gerar lista de compras | Workspace Resumo/Compras |

Wizard ocupa viewport com marca, Voltar, Sair e progresso nomeado. Voltar conserva valores; mudança de W1 invalida resultados derivados, não apaga W2/W3. Alteração de categoria preserva escolhas ocultas até confirmar; não mostrar resultado velho como atual. Erros junto aos campos e foco, sem limpar dados. Sair com editado não salvo → continuar, salvar neste dispositivo ou descartar com confirmação; com salvo retorna à home. Em tela pequena rodapé alcançável e conteúdo rola sem scroll aninhado. Texto apenas tarefa, erro/status ou informação necessária.

## Workspace e estados
- **Resumo** (S1): nome/data, contagem considerada, itens pendentes/cobertos, pago/estimado conhecido, orçamento e ação Revisar planejamento. Card compacto de compras leva à aba, não duplicar lista; se incompleto, mostrar número de pendências, não inventar total.
- **Compras** (S2): filtro Tudo/Falta/Garantido, agrupamento por categoria, card por item com necessidade, já garantido, faltante e embalagens; ação Registrar compra permite inserir quantidade, estado encomendada/recebida, valor conhecido ou em branco e pago. "Editar item" abre formulário dedicado com unidade, embalagem, cotação, estoque prévio e origem. Filtros não recalculam. Item manual "+ Adicionar item"; "Arquivar" se tem histórico. Lista sem itens oferece ação única de criar/continuar.
- **Detalhe do item** (S3): histórico de aquisições, alterar/cancelar com confirmação quando tem impacto; receber pedido muda o mesmo registro. Sem campos para editar resultados calculados. Edição inline simples se inequívoca, formulários separados para operações de compra e cotação. 
- **Orçamento** (S4): orçamento-alvo (opcional), resumo "Já pago", "Compromissos", "Estimativa de compras", "Subtotal conhecido" se incompleto; despesas extras com CRUD, histórico de item arquivado, indicadores sem cores isoladas; lista de cotações ausentes com atalho ao item, sem recontar dinheiro. Orçamento excedido é informação, não bloqueio.
- **Revisar** (S5): editar contexto/cardápio/premissas por passos ou ajuste rápido; prévia agrupada Mudanças/Novos/Arquivados e diferença de quantidade/custo conhecido; itens manuais preservados. Ações Aplicar revisão / Voltar; se conflito, mostrar versão mais recente e retomar edição. Histórico de revisão permite restaurar premissas; não restaurar compra antiga. 
- **Exportar** (S6): escolher Lista ou Resumo de orçamento e Copiar/Imprimir; preview apenas dados necessários, texto claro e subtotal incompleto. Se WhatsApp, abrir compositor; não enviar nem expor compra individual sem seleção.
- **Salvar** (S7): Salvar neste dispositivo; mostrar "Salvo neste dispositivo", aviso dispositivo compartilhado e limpar/retomar. A2 opção Salvar na sua conta Satortenet com SSO; sucesso só após gravação real. Falha mantém rascunho e permite export. 
- **Meus planejamentos** (S8): abrir, renomear, duplicar premissas e excluir (confirmação); estado vazio Criar planejamento; conflito local/remoto sem cópia silenciosa; logout mantém apenas drafts locais escolhidos, não metadados privados de conta.
- **Blog** (E1): separado da tarefa. Artigos e links realmente úteis; sem Ads no wizard, privado ou estados vazios.

## Estados de ida e volta
| Superfície | Feliz | Recuperação |
|---|---|---|
| Wizard | avançar/voltar/revisar | inválido, pendente de premissa, saída não salva |
| Lista | editar, registrar, receber, arquivar | unidade incompatível, cancelamento/estorno parcial, histórico preservado |
| Orçamento | cotar, extras, acompanhar | preço vazio/zero distintos, meta excedida, item arquivado |
| Revisão | aplicar, restaurar | versão concorrente, item removido com compra, cancelar |
| Salvar/conta | recuperar, exportar | quota/escrita falha, expirou sessão, rede offline |
| B/RSVP futuro | confirmar/alterar presença | link revogado, expirado, duplicata, limite, não resposta, atualização sugerida |

Não expor nomes de convidados em rotas públicas. B pode ser desenhado como novo módulo do workspace após decisão explícita; convidado vê tela focada sem nav complexa, noindex e sem ads. Não criar telas/CTAs mortos no A.
