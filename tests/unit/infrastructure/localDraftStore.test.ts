import { describe, expect, it } from 'vitest';
import { createEmptyPlan } from '../../../src/domain/planning';
import {
  consumePendingParticipationClaim,
  consumeSessionHandoff,
  savePendingParticipationClaim,
  writeSessionHandoff,
  type StorageLike,
} from '../../../src/infrastructure/localDraftStore';

function createMemoryStorage(): StorageLike {
  const map = new Map<string, string>();
  return {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => {
      map.set(k, v);
    },
    removeItem: (k) => {
      map.delete(k);
    },
  };
}

describe('localDraftStore (handoff efêmero e reivindicação de convite)', () => {
  it('transfere plano via sessionStorage e remove após consumo', () => {
    const session = createMemoryStorage();
    const plan = createEmptyPlan({ id: 'handoff-1', title: 'Rápida', adults: 10 });
    expect(writeSessionHandoff(plan, session)).toBe(true);
    expect(consumeSessionHandoff(session)?.id).toBe('handoff-1');
    expect(consumeSessionHandoff(session)).toBeNull();
  });

  it('salva e consome reivindicação pendente de participação', () => {
    const local = createMemoryStorage();
    expect(
      savePendingParticipationClaim({ inviteToken: 'inv-1', manageToken: 'mng-1' }, local),
    ).toBe(true);
    expect(consumePendingParticipationClaim(local)).toEqual({
      inviteToken: 'inv-1',
      manageToken: 'mng-1',
    });
    expect(consumePendingParticipationClaim(local)).toBeNull();
  });
});
