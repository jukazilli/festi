export type WeddingTaskGroup = 'Cerimônia' | 'Recepção' | 'Fornecedores' | 'Cronograma';

export interface WeddingTask {
  readonly id: string;
  readonly group: WeddingTaskGroup;
  readonly label: string;
  readonly done: boolean;
}

export interface WeddingVendor {
  readonly id: string;
  readonly name: string;
  readonly service: string;
  readonly notes: string;
}

export interface WeddingPlanData {
  readonly title: string;
  readonly eventDate: string | null;
  readonly ceremonyLocation: string;
  readonly receptionLocation: string;
  readonly estimatedGuests: number | null;
  readonly budgetCents: number | null;
  readonly tasks: readonly WeddingTask[];
  readonly vendors: readonly WeddingVendor[];
  readonly version: number;
  readonly eventId: string | null;
}

export const WEDDING_TASK_GROUPS: readonly WeddingTaskGroup[] = [
  'Cerimônia',
  'Recepção',
  'Fornecedores',
  'Cronograma',
];
