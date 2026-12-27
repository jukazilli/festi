import type { EventTimelineStep, FestiEvent } from './types';

/**
 * Monta os 5 passos da linha do tempo do evento (fiel à referência R08).
 * Convite digital e lista de convidados ficam sinalizados honestamente como Fatia 3.
 */
export function buildEventTimeline(event: FestiEvent): readonly EventTimelineStep[] {
  const plannerUrl = `/planejamento?eventId=${encodeURIComponent(event.id)}`;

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
      description: 'Defina mensagem, estilo e prazo de confirmação',
      status: 'planned_slice',
      actionLabel: null,
      actionHref: null,
      badge: 'Previsto · Fatia 3',
    },
    {
      key: 'guests',
      title: 'Consolidar convidados',
      description: 'Acompanhe confirmações e acompanhantes sem login',
      status: 'planned_slice',
      actionLabel: null,
      actionHref: null,
      badge: 'Previsto · Fatia 3',
    },
    {
      key: 'menu',
      title: 'Planejar cardápio',
      description: event.hasPlan
        ? `Cardápio salvo na conta (plano v${event.planVersion ?? 1})`
        : 'Use a previsão do evento para montar o cardápio e quantidades',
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
