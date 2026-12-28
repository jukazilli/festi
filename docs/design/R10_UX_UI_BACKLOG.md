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

## Ondas propostas e status de execução

### Onda R10.1 — Arquitetura de navegação estilo `tic.` (Header + Stepper + Rodapé único) — **Concluída (27/12/2026)**
- Header e footer globais do Festi preservados.
- Criado `src/components/ui/WizardShell.tsx` com stepper horizontal numerado em linha limpa logo abaixo do header e **um único rodapé** (`Voltar` à esquerda, `Pular esta etapa` opcional discreto e `Continuar` primário à direita), além de `window.scrollTo({ top: 0, behavior: 'instant' })` ao trocar de etapa.
- `PartyCalculatorApp` (modo embutido com abas `Escolher itens | Ajustar quantidades`), `PlannerWorkspaceApp` (embutido sem cabeçalho/rodapé duplicados) e `InviteEditorPanel` (embutido em tela única 2 colunas, registrado via `onRegisterSave`) eliminam 100% do efeito "wizard dentro de wizard".
- `EventWizardFlow`, `/calculadora-de-festa` e wizard de `/casamento` padronizados em `WizardShell`.

### Onda R10.2 — Correção de barras de rolagem, recortes e responsividade fina — **Concluída (27/12/2026)**
- Movido `overflow-x: clip` de `body` para `html` com `scrollbar-gutter: stable` (fim da barra dupla e do salto lateral entre etapas curtas/longas).
- `.cat-chips` ajustado para `flex-wrap: wrap` (fim da barra horizontal sob chips de categoria no desktop).
- `scrollbar-width: thin` em `.catalog-list`, `.r7-entry-list`, `.modal-panel` e `.export-pre`; chevron SVG de `.r8-guest-controls select` restaurado (`background-color`).
- Corrigido recorte na prévia do convite (`min-width: 0; max-width: 100%` + `.invite-preview-cta` com quebra de linha; `cardOverflow: 0` em `1280px` e `390px`).

### Onda R10.3 — Redução de ruído visual e densidade de botões — **Concluída (27/12/2026)**
- `InviteEditorPanel` (modo standalone): ações secundárias (`Receber confirmações / Encerrar` e `Regenerar link`) recolhidas em `<details className="r10-disclosure">Configurações do link</details>`.
- `EventWizardFlow` Etapa 5: cards selecionáveis planos `.r10-option-grid` / `.r10-option-card` inspirados no `tic.`.
- 1 ação primária clara por etapa; rodapé único com `Voltar` / `Pular esta etapa` / `Continuar`.

### Onda R10.4 — Verificação visual e automatizada — **Concluída em staging (27/12/2026)**
- Novo teste E2E R10 garantindo `1` `.r10-wizard-footer`, `0` `.wizard-foot` e `0` `.mod-progress` nas 5 etapas do assistente, `cardOverflow <= 1` na prévia de convite e `0` violações `axe-core` WCAG 2.2 AA (`16/16` E2E PASS).
- 9 capturas desktop (`1280px`) e mobile (`390px`) inspecionadas visualmente (incluindo confirmação pós-fix de `scrollTo(0)` nas Etapas 4 e 5).
- Aguarda aprovação visual final do titular em staging antes de eventual merge para `main` e autorização de produção.

### Onda R10.5 — Navegação no topo, fim do "Pular", etapas separadas e `CollapsibleSection` — **Concluída em staging (27/12/2026)**
- **`Voltar` e `Continuar` movidos para o topo:** renderizados em `.r10-top-nav-actions` dentro de `.r10-stepper-bar` (zero barra de rodapé duplicada no wizard).
- **Remoção total de `"Pular esta etapa"`:** etapas opcionais avançam naturalmente clicando em `Continuar`; validações só travam quando há erro real de dados.
- **Fluxo de 7 etapas claras em `EventWizardFlow`:** `O evento` → `Cardápio` → `Personalizados` → `Quantidades` → `Compras` → `Convite` → `Extras` (removendo o seletor de 2 abas e o modal de item personalizado de dentro do assistente).
- **Sugestões automáticas em tempo real:** `toggleCatalogItem` e `removeSelectedItem` redistribuem sugestões contextuais via `applyContextualSuggestions(rawNext, false)` automaticamente (preservando edições manuais); botão **`Reaplicar sugestões`** removido e substituído por faixa informativa limpa `.r10-info-strip`.
- **Componente `CollapsibleSection.tsx`:** substituiu todos os `<details>`/`<summary>` nativos dentro dos componentes React (`Ajustes de cálculo` e `Configurações do link`) por `<button aria-expanded>` estilizado com `ChevronDown` Lucide girando 180°.
