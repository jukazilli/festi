import { createId } from '../domain/planning/factory';
import type { PartyPlan, Result } from '../domain/planning/types';

export const LOCAL_PLANS_STORAGE_KEY = 'festi.plans.v1';
export const HANDOFF_SESSION_STORAGE_KEY = 'festi.handoff.plan.v1';
export const LOCAL_PLANS_SCHEMA_VERSION = 1;

export interface StoredPlanRecord {
  readonly id: string;
  readonly schemaVersion: number;
  readonly savedAt: string;
  readonly storageRevision: number;
  readonly plan: PartyPlan;
}

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

function getDefaultLocalStorage(): StorageLike | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null;
  }
}

function getDefaultSessionStorage(): StorageLike | null {
  try {
    return typeof window !== 'undefined' ? window.sessionStorage : null;
  } catch {
    return null;
  }
}

function isValidStoredRecord(raw: unknown): raw is StoredPlanRecord {
  if (!raw || typeof raw !== 'object') return false;
  const r = raw as Record<string, unknown>;
  if (typeof r.id !== 'string' || typeof r.savedAt !== 'string') return false;
  if (r.schemaVersion !== LOCAL_PLANS_SCHEMA_VERSION) return false;
  if (typeof r.storageRevision !== 'number' || !Number.isInteger(r.storageRevision)) return false;
  if (!r.plan || typeof r.plan !== 'object') return false;
  const p = r.plan as Record<string, unknown>;
  return typeof p.id === 'string' && Array.isArray(p.items) && typeof p.version === 'number';
}

export function listSavedPlans(
  storage: StorageLike | null = getDefaultLocalStorage(),
): Result<readonly StoredPlanRecord[]> {
  if (!storage) {
    return {
      ok: false,
      code: 'STORAGE_UNAVAILABLE',
      message:
        'Armazenamento local indisponível neste navegador. Use exportar para guardar seu plano.',
    };
  }
  let raw: string | null = null;
  try {
    raw = storage.getItem(LOCAL_PLANS_STORAGE_KEY);
  } catch {
    return {
      ok: false,
      code: 'STORAGE_READ_ERROR',
      message: 'Não foi possível ler os rascunhos deste dispositivo.',
    };
  }
  if (!raw) {
    return { ok: true, value: [] };
  }
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      return {
        ok: false,
        code: 'STORAGE_CORRUPTED',
        message:
          'Os dados salvos localmente estão corrompidos. Seu plano em memória foi preservado.',
      };
    }
    const valid = parsed.filter(isValidStoredRecord);
    return {
      ok: true,
      value: [...valid].sort((a, b) => b.savedAt.localeCompare(a.savedAt)),
    };
  } catch {
    return {
      ok: false,
      code: 'STORAGE_CORRUPTED',
      message:
        'Não foi possível interpretar os dados salvos localmente. Exporte seu plano antes de limpar.',
    };
  }
}

export function savePlanLocally(
  plan: PartyPlan,
  options?: {
    readonly expectedStorageRevision?: number | null;
    readonly nowIso?: string;
    readonly storage?: StorageLike | null;
  },
): Result<StoredPlanRecord> {
  const storage = options?.storage === undefined ? getDefaultLocalStorage() : options.storage;
  if (!storage) {
    return {
      ok: false,
      code: 'STORAGE_UNAVAILABLE',
      message: 'Armazenamento local indisponível. Seu plano segue em memória; use Exportar.',
    };
  }

  const listResult = listSavedPlans(storage);
  if (!listResult.ok) {
    return listResult;
  }

  const existing = listResult.value.find((r) => r.id === plan.id);
  const expectedRev = options?.expectedStorageRevision;
  if (
    existing &&
    expectedRev !== undefined &&
    expectedRev !== null &&
    existing.storageRevision !== expectedRev
  ) {
    return {
      ok: false,
      code: 'STORAGE_CONFLICT',
      message:
        'Este plano foi salvo em outra aba com uma versão mais recente. Recarregue antes de sobrescrever.',
    };
  }

  const nowIso = options?.nowIso ?? new Date().toISOString();
  const nextRecord: StoredPlanRecord = {
    id: plan.id,
    schemaVersion: LOCAL_PLANS_SCHEMA_VERSION,
    savedAt: nowIso,
    storageRevision: (existing?.storageRevision ?? 0) + 1,
    plan,
  };

  const nextList = [nextRecord, ...listResult.value.filter((r) => r.id !== plan.id)];
  try {
    storage.setItem(LOCAL_PLANS_STORAGE_KEY, JSON.stringify(nextList));
  } catch {
    return {
      ok: false,
      code: 'STORAGE_QUOTA_EXCEEDED',
      message:
        'Não há espaço suficiente no navegador para salvar. Seu plano em memória foi mantido; use Exportar.',
    };
  }

  return { ok: true, value: nextRecord };
}

export function getSavedPlanById(
  planId: string,
  storage: StorageLike | null = getDefaultLocalStorage(),
): Result<StoredPlanRecord | null> {
  const listResult = listSavedPlans(storage);
  if (!listResult.ok) return listResult;
  return { ok: true, value: listResult.value.find((r) => r.id === planId) ?? null };
}

export function deleteSavedPlan(
  planId: string,
  storage: StorageLike | null = getDefaultLocalStorage(),
): Result<void> {
  if (!storage) {
    return { ok: false, code: 'STORAGE_UNAVAILABLE', message: 'Armazenamento local indisponível.' };
  }
  const listResult = listSavedPlans(storage);
  if (!listResult.ok) return listResult;
  const nextList = listResult.value.filter((r) => r.id !== planId);
  try {
    storage.setItem(LOCAL_PLANS_STORAGE_KEY, JSON.stringify(nextList));
    return { ok: true, value: undefined };
  } catch {
    return {
      ok: false,
      code: 'STORAGE_WRITE_ERROR',
      message: 'Não foi possível excluir o rascunho.',
    };
  }
}

export function renameSavedPlan(
  planId: string,
  nextTitle: string,
  options?: { readonly nowIso?: string; readonly storage?: StorageLike | null },
): Result<StoredPlanRecord> {
  const trimmed = nextTitle.trim();
  if (!trimmed) {
    return { ok: false, code: 'INVALID_TITLE', message: 'Informe um nome para o planejamento.' };
  }
  const found = getSavedPlanById(planId, options?.storage);
  if (!found.ok) return found;
  if (!found.value) {
    return { ok: false, code: 'NOT_FOUND', message: 'Planejamento salvo não encontrado.' };
  }
  return savePlanLocally(
    { ...found.value.plan, title: trimmed.slice(0, 90) },
    {
      expectedStorageRevision: found.value.storageRevision,
      ...(options?.nowIso !== undefined ? { nowIso: options.nowIso } : {}),
      ...(options?.storage !== undefined ? { storage: options.storage } : {}),
    },
  );
}

/**
 * Duplica somente premissas e itens ativos (sem compras, pagamentos, estoque ou despesas extras).
 */
export function duplicatePlanPremisesOnly(source: PartyPlan): PartyPlan {
  const baseTitle = source.title.trim() || 'Minha festa';
  return {
    ...source,
    id: createId(),
    title: `${baseTitle} (cópia)`.slice(0, 90),
    version: 1,
    appliedOperationIds: [],
    extras: [],
    revisions: [],
    items: source.items
      .filter((item) => !item.archived)
      .map((item) => ({
        ...item,
        id: createId(),
        stockBase: 0,
        acquisitions: [],
      })),
  };
}

export function writeSessionHandoff(
  plan: PartyPlan,
  storage: StorageLike | null = getDefaultSessionStorage(),
): boolean {
  if (!storage) return false;
  try {
    storage.setItem(HANDOFF_SESSION_STORAGE_KEY, JSON.stringify(plan));
    return true;
  } catch {
    return false;
  }
}

export function consumeSessionHandoff(
  storage: StorageLike | null = getDefaultSessionStorage(),
): PartyPlan | null {
  if (!storage) return null;
  try {
    const raw = storage.getItem(HANDOFF_SESSION_STORAGE_KEY);
    if (!raw) return null;
    storage.removeItem(HANDOFF_SESSION_STORAGE_KEY);
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    const p = parsed as Record<string, unknown>;
    if (typeof p.id !== 'string' || !Array.isArray(p.items)) return null;
    return parsed as PartyPlan;
  } catch {
    return null;
  }
}

const PENDING_CLAIM_KEY = 'festi.pending_claim.v1';

export interface PendingParticipationClaim {
  readonly inviteToken: string;
  readonly manageToken: string;
}

export function savePendingParticipationClaim(
  claim: PendingParticipationClaim,
  storage: StorageLike | null = getDefaultLocalStorage(),
): boolean {
  if (!storage) return false;
  try {
    storage.setItem(PENDING_CLAIM_KEY, JSON.stringify(claim));
    return true;
  } catch {
    return false;
  }
}

export function consumePendingParticipationClaim(
  storage: StorageLike | null = getDefaultLocalStorage(),
): PendingParticipationClaim | null {
  if (!storage) return null;
  try {
    const raw = storage.getItem(PENDING_CLAIM_KEY);
    if (!raw) return null;
    storage.removeItem(PENDING_CLAIM_KEY);
    const parsed = JSON.parse(raw) as Partial<PendingParticipationClaim>;
    if (
      !parsed ||
      typeof parsed.inviteToken !== 'string' ||
      typeof parsed.manageToken !== 'string'
    ) {
      return null;
    }
    return { inviteToken: parsed.inviteToken, manageToken: parsed.manageToken };
  } catch {
    return null;
  }
}
