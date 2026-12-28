# Festi — Backlog de Ondas UI/UX (R10)

**Data:** 27/12/2026  
**Origem:** Revisão direta do titular em staging após conclusão funcional das Fatias 1–6 e R09.  
**Princípio:** Funcionalidade e contratos já concluídos; as ondas abaixo tratam exclusivamente da simplificação visual, ergonomia de navegação e eliminação de fricção/scrollbugs.

## Diagnóstico registrado pelo titular (referências anexadas)

1. **Wizard dentro de wizard (exemplo: etapa de Convite dentro do `EventWizardFlow`):**
   - Aparecem dois rodapés e múltiplos botões concorrentes ao mesmo tempo (`Voltar etapa`, `Pular convite`, `Editar informações` **e** logo abaixo `Voltar`, `Continuar para presentes e QR`).
   - Dificulta entender qual botão avança o fluxo principal vs. qual altera apenas o módulo interno.
2. **Referência de clareza desejada (padrão `tic.` — planejador de escalas):**
   - Stepper horizontal limpo em uma única linha no topo (`1 Evento` → `2 Cardápio` → `3 Compras` → `4 Convite` → `5 Presentes e QR`), **mantendo o header e o footer do Festi**.
   - Barra de navegação única e previsível (**somente `Voltar` e `Continuar`**; *"Pular"* discreto quando opcional), sem empilhar rodapés de componentes filhos dentro do rodapé do assistente pai.
   - Fundo claro, área de trabalho ampla sem aninhar card dentro de card dentro de card.
3. **Recorte de texto e exibição incorreta de barra de rolagem:**
   - Na prévia do convite dentro do editor (`InvitePreviewCard`), textos/botões aparecem parcialmente cortados à direita (ex.: `"Até 6 pessoa(s) por confirmação, informand..."` e `"Prévia do formulário de confirmação"` encostando na borda).
   - Revisar `overflow-x` / `overflow-y` e barras de rolagem internas/externas em desktop e mobile (incluindo modais, listas e `EventWizardFlow`).
4. **Excesso de botões simultâneos na tela:**
   - Reduzir ações primárias/secundárias concorrentes em cada etapa (máximo 1 ação primária clara por tela; ações secundárias raras como `Regenerar link` ou `Encerrar` recolhidas em menu contextual ou seção explícita fora do fluxo principal).

## Ondas propostas para execução após o fechamento funcional

### Onda R10.1 — Arquitetura de navegação estilo `tic.` (Header + Stepper + Rodapé único)
- Manter header e footer globais do Festi.
- Extrair o shell único do wizard: **stepper em faixa limpa logo abaixo do header** + **rodapé único de etapa** (`Voltar` à esquerda, `Pular esta etapa` opcional discreto e `Continuar` primário à direita).
- Quando `PartyCalculatorApp`, `PlannerWorkspaceApp` ou `InviteEditorPanel` rodarem **dentro** do assistente (`embedded`), ocultar seus próprios cabeçalhos/rodapés/steppers internos — eliminando 100% do efeito "wizard dentro de wizard".
- Remover cards aninhados redundantes (1 nível de superfície sobre o fundo).

### Onda R10.2 — Correção de barras de rolagem, recortes e responsividade fina
- Corrigir recorte horizontal na prévia do convite (`InvitePreviewCard` dentro do grid do editor — `min-width: 0`, `overflow-wrap: anywhere`, largura fluida).
- Auditar e eliminar `overflow: auto/scroll` desnecessários que criam barras de rolagem duplas ou visíveis de forma errada no desktop (`1280/1440px`) e mobile (`360/390px`).
- Garantir `overflow-x: clip` apenas onde necessário sem quebrar `position: sticky` nem acessibilidade de zoom 200%.

### Onda R10.3 — Redução de ruído visual e densidade de botões
- Auditar `EventsApp`, `InviteEditorPanel`, `PlannerWorkspaceApp`, `ReceptionStaffApp`, `GiftListPanel`, `HostTasksPanel` e `WeddingPlannerApp`:
  - 1 ação primária por tela/seção.
  - Ações secundárias/destrutivas (`Regenerar link`, `Encerrar confirmações`, `Excluir`) agrupadas em menu ou seção de configurações fora do caminho crítico.
  - Padronizar espaçamentos, estados vazios e microcopy curta em pt-BR.

### Onda R10.4 — Verificação visual final com o titular
- Captura comparativa antes/depois (1280px, 1440px, 768px, 390px) e aprovação visual do titular antes de avançar para homologação com usuários reais e produção.
