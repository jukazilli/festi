# Festi — Evolução de UX R09 (sobre baseline visual R08)

- **Data:** 27/12/2026
- **Base visual preservada:** protótipo congelado [`docs/design/prototypes/r08/`](prototypes/r08/) (`11/11 SHA256SUMS` intactos, paleta lilás/menta/branco/rosé, Nunito Sans).
- **Motivação:** revisão prática pelo titular identificou sobrecarga cognitiva no painel do evento (muitos botões e abas aninhadas), ferramentas desconectadas do fluxo guiado, ícones com emojis literais em convites, campos de formulário sem estilo consistente, recepção presa dentro do painel administrativo e ausência de área para convidados guardarem seus convites após o RSVP.

## Mudanças estruturais R09

| Problema identificado | Decisão R09 |
| --- | --- |
| Muitas ferramentas soltas e botões perdidos | Navegação enxuta (`Meus eventos`, `Calculadora`, `Casamento`, `Blog`, CTA `Planejar festa`). Calculadora rápida e Lista de compras continuam utilizáveis de forma independente, mas também operam como etapas nativas do assistente guiado do evento. |
| Sem fluxo guiado de ponta a ponta | Novo **Assistente guiado de 5 etapas** (`EventWizardFlow`) em `/eventos?novo=1`: 1. O evento → 2. Cardápio e quantidades → 3. Compras e orçamento → 4. Convite digital → 5. Presentes e entrada (QR). Todas as etapas opcionais (2–5) possuem botão explícito **`Pular esta etapa`**. |
| Painel do evento sujo com painéis aninhados | Dashboard limpo com **1–2 tarefas mentais por tela**: 3 KPIs + grade **Action Hub** (um card por ação com ícone Lucide). Cada módulo (Convite, Convidados, Presentes) abre em tela focada com `← Voltar ao painel`. Ações destrutivas (`Excluir evento`) ficam dentro de `Editar dados`. |
| Recepção misturada com configuração | Nova tela dedicada `/recepcao?eventId=<id>` (modo organizador) e `/recepcao?t=<staffToken>` (equipe sem senha), acionada diretamente pelo botão **`Iniciar recepção`** em `Meus eventos` e no dashboard do evento. Modais focados para `Convites QR`, `Link da equipe` e ativar/desativar controle. |
| Convidado sem lugar para voltar e baixar o QR | Pós-RSVP sem login preservado em `/convite`, agora com CTA claro **`Crie sua conta gratuita e baixe seu convite`**. Vinculação segura da resposta (`participant_user_id` via `claim_rsvp_participation`). |
| Sem separação entre eventos próprios e convites aceitos | **`Meus eventos`** dividido em duas visões limpas: **`Criei`** e **`Participei`**. |
| Emojis como ícones e inputs sem estilo uniforme | Todos os emojis de temas substituídos por ícones reais `lucide-react` (`PartyPopper`, `Heart`, `Leaf`, `Sparkles`, `Camera`). Sistema global único de CSS para `input`, `select` (com chevron SVG customizado) e `textarea`, mantendo `:hover` restrito a `@media (hover: hover) and (pointer: fine)`. |

## Segurança e privacidade mantidas
- `participant_user_id` é vinculado apenas quando o usuário autenticado apresenta o `inviteToken` **e** o `manageToken` privado do grupo (hash SHA-256). Um grupo já reivindicado não pode ser sequestrado por outro usuário (`409 already_claimed`).
- `list_user_participations(user_id)` retorna apenas os membros e passes ativos do próprio grupo do usuário autenticado — nunca expõe outros convidados nem `owner_user_id`.
- A recepção em `/recepcao?eventId=<id>` exige sessão válida do dono do evento e respeita `FORCE ROW LEVEL SECURITY`.
