import { describe, expect, it } from 'vitest';
import {
  createDefaultWeddingTasks,
  createEmptyWeddingPlan,
  validateWeddingPlanInput,
} from '../../../src/domain/wedding';

describe('Domínio de Planejador de Casamentos (Fatia 5)', () => {
  it('cria checklist padrão nos 4 grupos aprovados do R08', () => {
    const tasks = createDefaultWeddingTasks();
    expect(tasks.length).toBe(12);
    const groups = new Set(tasks.map((t) => t.group));
    expect(groups.has('Cerimônia')).toBe(true);
    expect(groups.has('Recepção')).toBe(true);
    expect(groups.has('Fornecedores')).toBe(true);
    expect(groups.has('Cronograma')).toBe(true);
  });

  it('valida campos de casamento', () => {
    const empty = createEmptyWeddingPlan();
    expect(empty.vendors).toHaveLength(0);
    expect(validateWeddingPlanInput({ estimatedGuests: 120, budgetCents: 5000000 }).ok).toBe(true);
    expect(validateWeddingPlanInput({ estimatedGuests: 0 }).ok).toBe(false);
    expect(validateWeddingPlanInput({ budgetCents: -10 }).ok).toBe(false);
  });
});
