export type HostTaskStatus = 'pending' | 'done';

export const HOST_TASK_CATEGORIES = [
  'Local e data',
  'Cardápio e compras',
  'Convites',
  'Decoração',
  'Dia da festa',
  'Geral',
] as const;

export type HostTaskCategory = (typeof HOST_TASK_CATEGORIES)[number];

export interface HostTask {
  readonly id: string;
  readonly eventId: string;
  readonly title: string;
  readonly category: string;
  readonly dueDate: string | null;
  readonly status: HostTaskStatus;
  readonly position: number;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface HostTaskSummary {
  readonly total: number;
  readonly pending: number;
  readonly done: number;
}

export interface CreateHostTaskInput {
  readonly title: string;
  readonly category: string;
  readonly dueDate: string | null;
}

export interface UpdateHostTaskInput {
  readonly title?: string;
  readonly category?: string;
  readonly dueDate?: string | null;
  readonly status?: HostTaskStatus;
}
