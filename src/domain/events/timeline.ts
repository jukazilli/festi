import type { EventTimelineStep, FestiEvent } from './types';

/**
 * Monta os 5 passos da linha do tempo do evento (fiel à referência R08).
 * Agora inclui convite digital e lista de convidados da Fatia 3.
 */
export function buildEventTimeline(
  event: FestiEvent,
  context: { readonly hasInvite?: boolean; readonly confirmedCount?: number } = {},
): readonly EventTimelineStep[] {
  const plannerUrl = `/planejamento?eventId=${encodeURIComponent(event.id)}`;
  const hasInvite = Boolean(context.hasInvite);
  const confirmedCount = context.confirmedCount ?? 0;

  return [
    {
      key: 'event',
      title: 'Criar evento',
      description: 'Dados gerais cadastrados',
      status: 'done',
      actionLabel: 'Editar',
      actionHref: null,
      badge: null,
    },
    {
      key: 'invite',
      title: 'Compartilhar convite',
      description: hasInvite
        ? 'Link ativo com tema personalizado e prazo de confirmação'
        : 'Defina mensagem, tema R08 e prazo de confirmação',
      status: hasInvite ? 'done' : 'current',
      actionLabel: hasInvite ? 'Ver convite' : 'Criar convite',
      actionHref: null,
      badge: null,
    },
    {
      key: 'guests',
      title: 'Consolidar convidados',
      description:
        confirmedCount > 0
          ? `${confirmedCount} confirmado(s) na lista centralizada`
          : 'Acompanhe confirmações e acompanhantes sem login',
      status: confirmedCount > 0 ? 'done' : hasInvite ? 'current' : 'upcoming',
      actionLabel: confirmedCount > 0 ? 'Gerenciar' : 'Abrir lista',
      actionHref: null,
      badge: null,
    },
    {
      key: 'menu',
      title: 'Planejar cardápio',
      description: event.hasPlan
        ? `Cardápio salvo na conta (plano v${event.planVersion ?? 1})`
        : 'Use a previsão ou confirmados para montar o cardápio e quantidades',
      status: event.hasPlan ? 'done' : 'current',
      actionLabel: event.hasPlan ? 'Abrir cardápio' : 'Planejar',
      actionHref: plannerUrl,
      badge: null,
    },
    {
      key: 'shopping',
      title: 'Compras e orçamento',
      description: event.hasPlan
        ? 'Acompanhe embalagens, encomendas e pagamentos'
        : 'Disponível após salvar o cardápio no evento',
      status: event.hasPlan ? 'current' : 'upcoming',
      actionLabel: event.hasPlan ? 'Abrir compras' : null,
      actionHref: event.hasPlan ? `${plannerUrl}&tab=shopping` : null,
      badge: null,
    },
  ];
}

export function formatEventDatePtBr(iso: string | null): string {
  if (!iso) return 'A definir';
  const [y, m, d] = iso.split('-');
  if (!y || !m || !d) return iso;
  return `${d}/${m}/${y}`;
}
