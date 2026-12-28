import type {
  CreateHostTaskInput,
  HostTask,
  HostTaskStatus,
  HostTaskSummary,
  UpdateHostTaskInput,
} from './types';

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function isValidIsoDate(value: string): boolean {
  if (!ISO_DATE_RE.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  if (!y || !m || !d) return false;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

function isStatus(value: unknown): value is HostTaskStatus {
  return value === 'pending' || value === 'done';
}

export type ValidationResult<T> =
  { readonly ok: true; readonly value: T } | { readonly ok: false; readonly message: string };

export function validateCreateHostTask(
  raw: Record<string, unknown>,
): ValidationResult<CreateHostTaskInput> {
  const title = typeof raw.title === 'string' ? raw.title.trim() : '';
  if (title.length < 1 || title.length > 140) {
    return { ok: false, message: 'Informe um título entre 1 e 140 caracteres.' };
  }

  const categoryRaw = typeof raw.category === 'string' ? raw.category.trim() : 'Geral';
  const category = categoryRaw || 'Geral';
  if (category.length > 40) {
    return { ok: false, message: 'Categoria deve ter no máximo 40 caracteres.' };
  }

  let dueDate: string | null = null;
  if (raw.dueDate !== undefined && raw.dueDate !== null && raw.dueDate !== '') {
    if (typeof raw.dueDate !== 'string' || !isValidIsoDate(raw.dueDate.trim())) {
      return { ok: false, message: 'Data limite inválida (use AAAA-MM-DD).' };
    }
    dueDate = raw.dueDate.trim();
  }

  return { ok: true, value: { title, category, dueDate } };
}

export function validateUpdateHostTask(
  raw: Record<string, unknown>,
): ValidationResult<UpdateHostTaskInput> {
  const patch: {
    title?: string;
    category?: string;
    dueDate?: string | null;
    status?: HostTaskStatus;
  } = {};

  if (raw.title !== undefined) {
    if (typeof raw.title !== 'string') {
      return { ok: false, message: 'Título inválido.' };
    }
    const title = raw.title.trim();
    if (title.length < 1 || title.length > 140) {
      return { ok: false, message: 'Informe um título entre 1 e 140 caracteres.' };
    }
    patch.title = title;
  }

  if (raw.category !== undefined) {
    if (typeof raw.category !== 'string') {
      return { ok: false, message: 'Categoria inválida.' };
    }
    const category = raw.category.trim();
    if (category.length < 1 || category.length > 40) {
      return { ok: false, message: 'Categoria deve ter entre 1 e 40 caracteres.' };
    }
    patch.category = category;
  }

  if (raw.dueDate !== undefined) {
    if (raw.dueDate === null || raw.dueDate === '') {
      patch.dueDate = null;
    } else if (typeof raw.dueDate === 'string' && isValidIsoDate(raw.dueDate.trim())) {
      patch.dueDate = raw.dueDate.trim();
    } else {
      return { ok: false, message: 'Data limite inválida (use AAAA-MM-DD).' };
    }
  }

  if (raw.status !== undefined) {
    if (!isStatus(raw.status)) {
      return { ok: false, message: 'Status inválido (use pending ou done).' };
    }
    patch.status = raw.status;
  }

  if (Object.keys(patch).length === 0) {
    return { ok: false, message: 'Nenhum campo para atualizar.' };
  }

  return { ok: true, value: patch };
}

export function summarizeHostTasks(tasks: readonly HostTask[]): HostTaskSummary {
  let done = 0;
  for (const t of tasks) {
    if (t.status === 'done') done += 1;
  }
  return {
    total: tasks.length,
    pending: tasks.length - done,
    done,
  };
}
