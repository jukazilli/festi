import {
  WEDDING_TASK_GROUPS,
  type WeddingPlanData,
  type WeddingTask,
  type WeddingVendor,
} from './types';

const GROUP_SET = new Set<string>(WEDDING_TASK_GROUPS);

export function validateWeddingPlanInput(raw: Record<string, unknown>):
  | {
      readonly ok: true;
      readonly value: Omit<WeddingPlanData, 'title' | 'eventDate' | 'eventId' | 'version'>;
    }
  | { readonly ok: false; readonly message: string } {
  const ceremonyLocation =
    typeof raw.ceremonyLocation === 'string' ? raw.ceremonyLocation.trim() : '';
  const receptionLocation =
    typeof raw.receptionLocation === 'string' ? raw.receptionLocation.trim() : '';
  if (ceremonyLocation.length > 160 || receptionLocation.length > 160) {
    return { ok: false, message: 'Os locais podem ter até 160 caracteres.' };
  }

  let estimatedGuests: number | null = null;
  if (
    raw.estimatedGuests !== null &&
    raw.estimatedGuests !== undefined &&
    raw.estimatedGuests !== ''
  ) {
    const n = Number(raw.estimatedGuests);
    if (!Number.isInteger(n) || n < 1 || n > 10_000) {
      return { ok: false, message: 'A estimativa de convidados deve ser entre 1 e 10.000.' };
    }
    estimatedGuests = n;
  }

  let budgetCents: number | null = null;
  if (raw.budgetCents !== null && raw.budgetCents !== undefined && raw.budgetCents !== '') {
    const n = Number(raw.budgetCents);
    if (!Number.isInteger(n) || n < 0 || n > 100_000_000_000) {
      return { ok: false, message: 'Orçamento previsto inválido.' };
    }
    budgetCents = n;
  }

  const tasks: WeddingTask[] = [];
  if (Array.isArray(raw.tasks)) {
    if (raw.tasks.length > 200) {
      return { ok: false, message: 'Limite de 200 tarefas atingido.' };
    }
    for (const item of raw.tasks) {
      if (!item || typeof item !== 'object') continue;
      const t = item as Record<string, unknown>;
      const id = typeof t.id === 'string' ? t.id.trim().slice(0, 80) : '';
      const label = typeof t.label === 'string' ? t.label.trim().slice(0, 140) : '';
      const group = String(t.group ?? 'Cronograma');
      if (!id || !label || !GROUP_SET.has(group)) continue;
      tasks.push({
        id,
        group: group as WeddingTask['group'],
        label,
        done: Boolean(t.done),
      });
    }
  }

  const vendors: WeddingVendor[] = [];
  if (Array.isArray(raw.vendors)) {
    if (raw.vendors.length > 100) {
      return { ok: false, message: 'Limite de 100 fornecedores atingido.' };
    }
    for (const item of raw.vendors) {
      if (!item || typeof item !== 'object') continue;
      const v = item as Record<string, unknown>;
      const id = typeof v.id === 'string' ? v.id.trim().slice(0, 80) : '';
      const name = typeof v.name === 'string' ? v.name.trim().slice(0, 100) : '';
      const service = typeof v.service === 'string' ? v.service.trim().slice(0, 80) : '';
      const notes = typeof v.notes === 'string' ? v.notes.trim().slice(0, 240) : '';
      if (!id || !name) continue;
      vendors.push({ id, name, service, notes });
    }
  }

  return {
    ok: true,
    value: {
      ceremonyLocation,
      receptionLocation,
      estimatedGuests,
      budgetCents,
      tasks,
      vendors,
    },
  };
}
