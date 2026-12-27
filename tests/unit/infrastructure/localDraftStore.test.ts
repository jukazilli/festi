import { describe, expect, it } from 'vitest';
import { createEmptyPlan, createPlanItem } from '../../../src/domain/planning';
import {
  LOCAL_PLANS_STORAGE_KEY,
  consumeSessionHandoff,
  deleteSavedPlan,
  duplicatePlanPremisesOnly,
  listSavedPlans,
  renameSavedPlan,
  savePlanLocally,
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

describe('localDraftStore (QA06 / QA08)', () => {
  it('salva, lista, detecta conflito multi-aba, renomeia e exclui', () => {
    const storage = createMemoryStorage();
    const plan = createEmptyPlan({ id: 'plan-1', title: 'Aniversário', adults: 20 });

    const first = savePlanLocally(plan, { storage, nowIso: '2026-12-27T10:00:00Z' });
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    expect(first.value.storageRevision).toBe(1);

    // Outra aba salva v2
    const second = savePlanLocally(
      { ...plan, adults: 25 },
      { storage, expectedStorageRevision: 1, nowIso: '2026-12-27T10:05:00Z' },
    );
    expect(second.ok).toBe(true);

    // Primeira aba tenta sobrescrever esperando v1 -> conflito
    const stale = savePlanLocally(
      { ...plan, adults: 30 },
      { storage, expectedStorageRevision: 1, nowIso: '2026-12-27T10:06:00Z' },
    );
    expect(stale.ok).toBe(false);
    if (!stale.ok) expect(stale.code).toBe('STORAGE_CONFLICT');

    const renamed = renameSavedPlan('plan-1', 'Festa da Ana', { storage });
    expect(renamed.ok).toBe(true);
    const listed = listSavedPlans(storage);
    expect(listed.ok).toBe(true);
    if (listed.ok) expect(listed.value[0]?.plan.title).toBe('Festa da Ana');

    expect(deleteSavedPlan('plan-1', storage).ok).toBe(true);
    const afterDelete = listSavedPlans(storage);
    expect(afterDelete.ok && afterDelete.value.length).toBe(0);
  });

  it('recupera de storage corrompido ou indisponível sem exceção', () => {
    expect(listSavedPlans(null).ok).toBe(false);
    const broken = createMemoryStorage();
    broken.setItem(LOCAL_PLANS_STORAGE_KEY, '{invalido');
    const result = listSavedPlans(broken);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.code).toBe('STORAGE_CORRUPTED');
  });

  it('duplica apenas premissas sem copiar compras, estoque ou extras', () => {
    const source = {
      ...createEmptyPlan({ id: 'src', title: 'Festa', adults: 30 }),
      extras: [{ id: 'e1', name: 'Decoração', totalCents: 10000, paidCents: 5000 }],
      items: [
        {
          ...createPlanItem({ id: 'i1', name: 'Coxinha', category: 'Salgados fritos', unit: 'un' }),
          stockBase: 50,
          acquisitions: [
            {
              id: 'a1',
              qtyBase: 100,
              totalCents: 7000,
              paidCents: 7000,
              status: 'received' as const,
              date: null,
              version: 1,
              history: [],
            },
          ],
        },
        {
          ...createPlanItem({ id: 'i2', name: 'Antigo', category: 'Doces', unit: 'un' }),
          archived: true,
        },
      ],
    };

    const copy = duplicatePlanPremisesOnly(source);
    expect(copy.id).not.toBe(source.id);
    expect(copy.version).toBe(1);
    expect(copy.extras).toEqual([]);
    expect(copy.items.length).toBe(1);
    expect(copy.items[0]?.id).not.toBe('i1');
    expect(copy.items[0]?.stockBase).toBe(0);
    expect(copy.items[0]?.acquisitions).toEqual([]);
  });

  it('transfere plano via sessionStorage e remove após consumo', () => {
    const session = createMemoryStorage();
    const plan = createEmptyPlan({ id: 'handoff-1', title: 'Rápida', adults: 10 });
    expect(writeSessionHandoff(plan, session)).toBe(true);
    expect(consumeSessionHandoff(session)?.id).toBe('handoff-1');
    expect(consumeSessionHandoff(session)).toBeNull();
  });
});
