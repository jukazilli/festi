import type { PartyPlan } from '../domain/planning/types';

export const HANDOFF_SESSION_STORAGE_KEY = 'festi.handoff.plan.v1';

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

/**
 * Transferência efêmera em memória de sessão (Calculadora -> Evento / Planejamento).
 * Não persiste rascunhos de planejamento após o fechamento da aba.
 */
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
