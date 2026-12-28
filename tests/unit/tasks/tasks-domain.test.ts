import { describe, expect, it } from 'vitest';
import {
  getStarterTasksForEventType,
  summarizeHostTasks,
  validateCreateHostTask,
  validateUpdateHostTask,
  type HostTask,
} from '../../../src/domain/tasks';

describe('Domínio de tarefas do anfitrião (Fatia 6)', () => {
  it('valida criação com trim, categoria padrão e data ISO válida', () => {
    const ok = validateCreateHostTask({
      title: '  Comprar gelo  ',
      category: '',
      dueDate: '2027-04-10',
    });
    expect(ok).toEqual({
      ok: true,
      value: { title: 'Comprar gelo', category: 'Geral', dueDate: '2027-04-10' },
    });

    expect(validateCreateHostTask({ title: '   ' }).ok).toBe(false);
    expect(validateCreateHostTask({ title: 'A'.repeat(141) }).ok).toBe(false);
    expect(validateCreateHostTask({ title: 'Bolo', dueDate: '2027-02-30' }).ok).toBe(false);
    expect(validateCreateHostTask({ title: 'Bolo', dueDate: '10/04/2027' }).ok).toBe(false);
  });

  it('valida atualização parcial e rejeita patch vazio ou status inválido', () => {
    expect(validateUpdateHostTask({}).ok).toBe(false);
    expect(validateUpdateHostTask({ status: 'archived' }).ok).toBe(false);
    expect(validateUpdateHostTask({ status: 'done', dueDate: null })).toEqual({
      ok: true,
      value: { status: 'done', dueDate: null },
    });
  });

  it('calcula resumo e fornece templates distintos por tipo de evento', () => {
    const tasks: HostTask[] = [
      {
        id: '1',
        eventId: 'e1',
        title: 'T1',
        category: 'Geral',
        dueDate: null,
        status: 'pending',
        position: 0,
        createdAt: '',
        updatedAt: '',
      },
      {
        id: '2',
        eventId: 'e1',
        title: 'T2',
        category: 'Geral',
        dueDate: null,
        status: 'done',
        position: 1,
        createdAt: '',
        updatedAt: '',
      },
    ];
    expect(summarizeHostTasks(tasks)).toEqual({ total: 2, pending: 1, done: 1 });
    expect(getStarterTasksForEventType('Churrasco').length).toBeGreaterThanOrEqual(6);
    expect(
      getStarterTasksForEventType('Churrasco').some((t) =>
        t.title.toLowerCase().includes('carvão'),
      ),
    ).toBe(true);
    expect(getStarterTasksForEventType('TipoDesconhecido').length).toBeGreaterThan(0);
  });
});
