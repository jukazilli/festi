import { useEffect, useState } from 'react';
import { CheckSquare, Plus, Sparkles, Trash2 } from 'lucide-react';
import { formatEventDatePtBr, type FestiEvent } from '../../domain/events';
import { HOST_TASK_CATEGORIES, type HostTask, type HostTaskSummary } from '../../domain/tasks';
import {
  createEventTask,
  deleteEventTask,
  listEventTasks,
  seedEventTasks,
  updateEventTask,
} from '../../infrastructure/apiClient';

interface HostTasksPanelProps {
  readonly event: FestiEvent;
  readonly onUnauthorized: () => void;
  readonly onToast: (msg: string) => void;
  readonly onSummaryChange?: (summary: HostTaskSummary) => void;
}

type FilterMode = 'all' | 'pending' | 'done';

export function HostTasksPanel({
  event,
  onUnauthorized,
  onToast,
  onSummaryChange,
}: HostTasksPanelProps) {
  const [tasks, setTasks] = useState<readonly HostTask[]>([]);
  const [filter, setFilter] = useState<FilterMode>('all');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const [newTitle, setNewTitle] = useState('');
  const [newCategory, setNewCategory] = useState<string>('Geral');
  const [newDueDate, setNewDueDate] = useState('');

  function applySummary(next: readonly HostTask[]) {
    const done = next.filter((t) => t.status === 'done').length;
    onSummaryChange?.({ total: next.length, pending: next.length - done, done });
  }

  useEffect(() => {
    let active = true;
    setLoading(true);
    listEventTasks(event.id).then((res) => {
      if (!active) return;
      setLoading(false);
      if (!res.ok) {
        if (res.kind === 'unauthorized') {
          onUnauthorized();
          return;
        }
        setError(res.message);
        return;
      }
      setTasks(res.value.tasks);
      onSummaryChange?.(res.value.summary);
    });
    return () => {
      active = false;
    };
  }, [event.id, onSummaryChange, onUnauthorized]);

  async function handleAdd(e: React.SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    const title = newTitle.trim();
    if (!title) {
      setError('Digite o título da tarefa.');
      return;
    }
    setBusy(true);
    setError('');
    const res = await createEventTask(event.id, {
      title,
      category: newCategory,
      dueDate: newDueDate || null,
    });
    setBusy(false);
    if (!res.ok) {
      if (res.kind === 'unauthorized') {
        onUnauthorized();
        return;
      }
      setError(res.message);
      return;
    }
    const next = [...tasks, res.value.task];
    setTasks(next);
    applySummary(next);
    setNewTitle('');
    setNewDueDate('');
    onToast('Tarefa adicionada.');
  }

  async function handleSeed() {
    setBusy(true);
    setError('');
    const res = await seedEventTasks(event.id);
    setBusy(false);
    if (!res.ok) {
      if (res.kind === 'unauthorized') {
        onUnauthorized();
        return;
      }
      setError(res.message);
      return;
    }
    setTasks(res.value.tasks);
    onSummaryChange?.(res.value.summary);
    onToast('Checklist sugerido adicionado!');
  }

  async function handleToggle(task: HostTask) {
    const previous = tasks;
    const nextStatus: HostTask['status'] = task.status === 'done' ? 'pending' : 'done';
    const optimistic = tasks.map((t) => (t.id === task.id ? { ...t, status: nextStatus } : t));
    setTasks(optimistic);
    applySummary(optimistic);
    setError('');
    const res = await updateEventTask(event.id, task.id, { status: nextStatus });
    if (!res.ok) {
      setTasks(previous);
      applySummary(previous);
      if (res.kind === 'unauthorized') {
        onUnauthorized();
        return;
      }
      setError(res.message);
      return;
    }
    const next = previous.map((t) => (t.id === task.id ? res.value.task : t));
    setTasks(next);
    applySummary(next);
  }

  async function handleDelete(taskId: string) {
    setError('');
    const res = await deleteEventTask(event.id, taskId);
    if (!res.ok) {
      if (res.kind === 'unauthorized') {
        onUnauthorized();
        return;
      }
      setError(res.message);
      return;
    }
    const next = tasks.filter((t) => t.id !== taskId);
    setTasks(next);
    applySummary(next);
    onToast('Tarefa removida.');
  }

  const doneCount = tasks.filter((t) => t.status === 'done').length;
  const pendingCount = tasks.length - doneCount;
  const filtered = tasks.filter((t) => (filter === 'all' ? true : t.status === filter));

  return (
    <div className="stack">
      <div className="card stack">
        <div className="row-between">
          <div>
            <h2 style={{ fontSize: '24px', display: 'flex', alignItems: 'center', gap: '8px' }}>
              <CheckSquare size={22} aria-hidden="true" />
              Tarefas do anfitrião
            </h2>
            <p className="small">Organize pendências e prazos de {event.title}.</p>
          </div>
          {tasks.length === 0 && !loading && (
            <button
              type="button"
              className="btn btn--mint btn--sm"
              disabled={busy}
              onClick={handleSeed}
            >
              <Sparkles size={15} aria-hidden="true" />
              Usar checklist sugerido
            </button>
          )}
        </div>

        <div className="kpi-grid kpi-grid--3">
          <div className="kpi-card">
            <small>Total</small>
            <strong>{tasks.length}</strong>
          </div>
          <div className="kpi-card">
            <small>Pendentes</small>
            <strong>{pendingCount}</strong>
          </div>
          <div className="kpi-card kpi-card--mint">
            <small>Concluídas</small>
            <strong>{doneCount}</strong>
          </div>
        </div>

        {error && (
          <div className="alert alert--error" role="alert">
            {error}
          </div>
        )}

        <form onSubmit={handleAdd} className="stack" style={{ gap: '12px' }}>
          <div className="form-grid">
            <div className="field">
              <label htmlFor="task-title">Nova tarefa</label>
              <input
                id="task-title"
                type="text"
                maxLength={140}
                placeholder="Ex.: Confirmar entrega do bolo"
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="task-category">Categoria</label>
              <select
                id="task-category"
                value={newCategory}
                onChange={(e) => setNewCategory(e.target.value)}
              >
                {HOST_TASK_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="form-grid">
            <div className="field">
              <label htmlFor="task-due">Prazo (opcional)</label>
              <input
                id="task-due"
                type="date"
                value={newDueDate}
                onChange={(e) => setNewDueDate(e.target.value)}
              />
            </div>
            <div className="field" style={{ justifyContent: 'end' }}>
              <button type="submit" className="btn" disabled={busy}>
                <Plus size={16} aria-hidden="true" />
                Adicionar tarefa
              </button>
            </div>
          </div>
        </form>
      </div>

      <div className="card stack">
        <div className="r9-view-tabs" role="tablist" aria-label="Filtrar tarefas">
          <button
            type="button"
            role="tab"
            aria-selected={filter === 'all'}
            className={`r9-view-tab ${filter === 'all' ? 'r9-view-tab--active' : ''}`}
            onClick={() => setFilter('all')}
          >
            Todas ({tasks.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={filter === 'pending'}
            className={`r9-view-tab ${filter === 'pending' ? 'r9-view-tab--active' : ''}`}
            onClick={() => setFilter('pending')}
          >
            Pendentes ({pendingCount})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={filter === 'done'}
            className={`r9-view-tab ${filter === 'done' ? 'r9-view-tab--active' : ''}`}
            onClick={() => setFilter('done')}
          >
            Concluídas ({doneCount})
          </button>
        </div>

        {loading ? (
          <p className="small">Carregando tarefas...</p>
        ) : filtered.length === 0 ? (
          <p className="small">
            {tasks.length === 0
              ? 'Nenhuma tarefa ainda. Adicione uma tarefa acima ou use o checklist sugerido.'
              : 'Nenhuma tarefa neste filtro.'}
          </p>
        ) : (
          <div className="stack" style={{ gap: '8px' }}>
            {filtered.map((task) => (
              <div key={task.id} className="r7-entry" style={{ alignItems: 'center', gap: '12px' }}>
                <label className="mod-check" style={{ flex: 1, margin: 0 }}>
                  <input
                    type="checkbox"
                    checked={task.status === 'done'}
                    onChange={() => handleToggle(task)}
                  />
                  <span>
                    <strong
                      style={{
                        textDecoration: task.status === 'done' ? 'line-through' : 'none',
                        opacity: task.status === 'done' ? 0.65 : 1,
                      }}
                    >
                      {task.title}
                    </strong>
                    <small style={{ display: 'block' }}>
                      {task.category}
                      {task.dueDate ? ` · até ${formatEventDatePtBr(task.dueDate)}` : ''}
                    </small>
                  </span>
                </label>
                <button
                  type="button"
                  className="btn btn--outline btn--sm btn--icon"
                  aria-label={`Remover tarefa ${task.title}`}
                  onClick={() => handleDelete(task.id)}
                >
                  <Trash2 size={14} aria-hidden="true" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
