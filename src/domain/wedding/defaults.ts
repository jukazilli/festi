import type { WeddingPlanData, WeddingTask, WeddingTaskGroup } from './types';

const DEFAULT_TASK_LABELS: Readonly<Record<WeddingTaskGroup, readonly string[]>> = {
  Cerimônia: [
    'Definir local da cerimônia',
    'Escolher celebrante',
    'Organizar documentação civil/religiosa',
  ],
  Recepção: ['Escolher local da festa', 'Definir buffet e bebidas', 'Planejar mesas e decoração'],
  Fornecedores: ['Fotografia e vídeo', 'Música e entretenimento', 'Trajes, cabelo e maquiagem'],
  Cronograma: [
    'Definir programação do dia',
    'Confirmar horários com fornecedores',
    'Revisar lista final de convidados',
  ],
};

export function createDefaultWeddingTasks(): readonly WeddingTask[] {
  const list: WeddingTask[] = [];
  for (const [group, labels] of Object.entries(DEFAULT_TASK_LABELS) as [
    WeddingTaskGroup,
    readonly string[],
  ][]) {
    labels.forEach((label, idx) => {
      list.push({
        id: `${group
          .toLowerCase()
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')}-${idx + 1}`,
        group,
        label,
        done: false,
      });
    });
  }
  return list;
}

export function createEmptyWeddingPlan(): WeddingPlanData {
  return {
    title: '',
    eventDate: null,
    ceremonyLocation: '',
    receptionLocation: '',
    estimatedGuests: null,
    budgetCents: null,
    tasks: createDefaultWeddingTasks(),
    vendors: [],
    version: 1,
    eventId: null,
  };
}
