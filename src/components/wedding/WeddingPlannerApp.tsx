import { useEffect, useState } from 'react';
import { Trash2 } from 'lucide-react';
import { formatEventDatePtBr } from '../../domain/events';
import { centsToInput, createId, formatBrl, parseBrlCents } from '../../domain/planning';
import {
  WEDDING_TASK_GROUPS,
  createEmptyWeddingPlan,
  type WeddingPlanData,
  type WeddingTaskGroup,
} from '../../domain/wedding';
import {
  createRemoteEvent,
  fetchAuthMe,
  getHostWedding,
  listRemoteEvents,
  saveHostWedding,
} from '../../infrastructure/apiClient';
import { AccountGateView } from '../auth/AccountGateView';
import { WizardShell } from '../ui/WizardShell';

export function WeddingPlannerApp() {
  const [data, setData] = useState<WeddingPlanData>(() => createEmptyWeddingPlan());
  const [budgetInput, setBudgetInput] = useState('');
  const [step, setStep] = useState<0 | 1 | 2>(0);
  const [mode, setMode] = useState<'wizard' | 'dashboard'>('wizard');
  const [hydrated, setHydrated] = useState(false);
  const [authenticated, setAuthenticated] = useState(false);
  const [error, setError] = useState('');
  const [toast, setToast] = useState('');
  const [saving, setSaving] = useState(false);

  const [newVendorName, setNewVendorName] = useState('');
  const [newVendorService, setNewVendorService] = useState('');
  const [newTaskLabel, setNewTaskLabel] = useState('');
  const [newTaskGroup, setNewTaskGroup] = useState<WeddingTaskGroup>('Cronograma');

  function showToast(msg: string) {
    setToast(msg);
    window.setTimeout(() => setToast((c) => (c === msg ? '' : c)), 3200);
  }

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const eventId = params.get('eventId');

    let active = true;
    fetchAuthMe().then(async (authRes) => {
      if (!active) return;
      if (!authRes.ok || !authRes.value.authenticated) {
        setAuthenticated(false);
        setHydrated(true);
        return;
      }
      setAuthenticated(true);

      let targetEventId = eventId;
      if (!targetEventId) {
        const eventsRes = await listRemoteEvents();
        if (!active) return;
        if (eventsRes.ok) {
          const existingWedding = eventsRes.value.events.find((ev) => ev.kind === 'wedding');
          if (existingWedding) {
            targetEventId = existingWedding.id;
          }
        }
      }

      if (targetEventId) {
        const wedRes = await getHostWedding(targetEventId);
        if (!active) return;
        if (wedRes.ok) {
          if (wedRes.value.wedding) {
            setData({ ...wedRes.value.wedding, eventId: targetEventId });
            setBudgetInput(centsToInput(wedRes.value.wedding.budgetCents));
            setMode('dashboard');
          } else {
            setData({
              ...createEmptyWeddingPlan(),
              eventId: targetEventId,
              title: wedRes.value.eventDefaults.title,
              eventDate: wedRes.value.eventDefaults.eventDate,
            });
          }
        }
      }
      setHydrated(true);
    });
    return () => {
      active = false;
    };
  }, []);

  function updateData(next: WeddingPlanData) {
    setData(next);
  }

  async function handleSaveCloud() {
    setSaving(true);
    setError('');
    let eventId = data.eventId;
    if (!eventId) {
      const evtRes = await createRemoteEvent({
        kind: 'wedding',
        title: data.title.trim() || 'Nosso casamento',
        eventType: 'Casamento',
        eventDate: data.eventDate,
        rsvpDeadline: null,
        location: data.receptionLocation || data.ceremonyLocation,
        estimatedAdults: data.estimatedGuests ?? 0,
        estimatedKids: 0,
        idempotencyKey: createId(),
      });
      if (!evtRes.ok) {
        setSaving(false);
        setError(evtRes.message);
        return;
      }
      eventId = evtRes.value.event.id;
    }

    const res = await saveHostWedding(eventId, {
      ceremonyLocation: data.ceremonyLocation,
      receptionLocation: data.receptionLocation,
      estimatedGuests: data.estimatedGuests,
      budgetCents: data.budgetCents,
      tasks: data.tasks,
      vendors: data.vendors,
      expectedVersion: data.eventId ? data.version : null,
    });
    setSaving(false);
    if (!res.ok) {
      setError(res.message);
      return;
    }
    const updated: WeddingPlanData = { ...data, eventId, version: res.value.version };
    setData(updated);
    window.history.replaceState(null, '', `/casamento?eventId=${encodeURIComponent(eventId)}`);
    showToast(`Casamento salvo na conta (v${res.value.version}).`);
  }

  function handleNextStep() {
    setError('');
    if (step === 0) {
      if (!data.title.trim()) {
        setError('Informe o nome do casal ou evento.');
        return;
      }
      const parsedBudget = parseBrlCents(budgetInput);
      if (!parsedBudget.ok) {
        setError(parsedBudget.message);
        return;
      }
      updateData({ ...data, budgetCents: parsedBudget.value });
      setStep(1);
      return;
    }
    if (step === 1) {
      setStep(2);
      return;
    }
    updateData(data);
    setMode('dashboard');
  }

  function handleToggleTask(id: string) {
    const next = {
      ...data,
      tasks: data.tasks.map((t) => (t.id === id ? { ...t, done: !t.done } : t)),
    };
    updateData(next);
  }

  function handleAddTask(e: React.SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    const label = newTaskLabel.trim();
    if (!label) return;
    const next = {
      ...data,
      tasks: [...data.tasks, { id: createId(), group: newTaskGroup, label, done: false }],
    };
    updateData(next);
    setNewTaskLabel('');
  }

  function handleAddVendor(e: React.SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    const name = newVendorName.trim();
    if (!name) return;
    const next = {
      ...data,
      vendors: [
        ...data.vendors,
        { id: createId(), name, service: newVendorService.trim(), notes: '' },
      ],
    };
    updateData(next);
    setNewVendorName('');
    setNewVendorService('');
  }

  function handleRemoveVendor(id: string) {
    updateData({ ...data, vendors: data.vendors.filter((v) => v.id !== id) });
  }

  if (!hydrated) {
    return (
      <section className="app-shell app-shell--narrow">
        <div className="card">Carregando planejador de casamentos...</div>
      </section>
    );
  }

  if (!authenticated) {
    return <AccountGateView standalone={false} returnTo="/casamento" />;
  }

  if (mode === 'wizard') {
    const stepLabels = ['O casamento', 'Locais', 'Revisão'] as const;
    const titles = ['Como será o casamento?', 'Onde será a celebração?', 'Revise seu planejamento'];
    return (
      <WizardShell
        ariaLabel="Planejador de casamentos"
        steps={stepLabels}
        currentStep={step}
        narrow
        canJumpToStep={(idx) => idx <= step}
        onStepClick={(idx) => {
          if (idx <= step) {
            setError('');
            setStep(idx as 0 | 1 | 2);
          }
        }}
        backAction={
          step > 0 ? (
            <button
              type="button"
              className="btn btn--outline btn--sm"
              onClick={() => setStep((c) => (c > 0 ? ((c - 1) as 0 | 1 | 2) : 0))}
            >
              Voltar
            </button>
          ) : (
            <a className="btn btn--outline btn--sm" href="/">
              Início
            </a>
          )
        }
        primaryAction={
          <button type="button" className="btn btn--sm" onClick={handleNextStep}>
            {step === 2 ? 'Abrir painel do casamento' : 'Continuar'}
          </button>
        }
      >
        <div className="r10-wizard-heading">
          <h1>{titles[step]}</h1>
          <p>
            Separado da calculadora simples: checklist, fornecedores e orçamento em um só lugar.
          </p>
        </div>

        {error && (
          <div className="alert alert--error" role="alert" style={{ marginBottom: '18px' }}>
            {error}
          </div>
        )}

        {step === 0 && (
          <div className="stack">
            <div className="field">
              <label htmlFor="wed-title">Nome do casal ou evento</label>
              <input
                id="wed-title"
                type="text"
                maxLength={90}
                value={data.title}
                onChange={(e) => setData({ ...data, title: e.target.value })}
                placeholder="Ana e Gabriel"
              />
            </div>
            <div className="form-grid">
              <div className="field">
                <label htmlFor="wed-date">Data (opcional)</label>
                <input
                  id="wed-date"
                  type="date"
                  value={data.eventDate ?? ''}
                  onChange={(e) => setData({ ...data, eventDate: e.target.value || null })}
                />
              </div>
              <div className="field">
                <label htmlFor="wed-guests">Estimativa de convidados</label>
                <input
                  id="wed-guests"
                  type="number"
                  min={1}
                  max={10000}
                  value={data.estimatedGuests ?? ''}
                  onChange={(e) =>
                    setData({
                      ...data,
                      estimatedGuests: e.target.value ? Number(e.target.value) : null,
                    })
                  }
                />
              </div>
            </div>
            <div className="field">
              <label htmlFor="wed-budget">Orçamento previsto (R$)</label>
              <input
                id="wed-budget"
                type="text"
                inputMode="decimal"
                value={budgetInput}
                onChange={(e) => setBudgetInput(e.target.value)}
                placeholder="Ex: 35000,00"
              />
            </div>
          </div>
        )}

        {step === 1 && (
          <div className="stack">
            <div className="field">
              <label htmlFor="wed-ceremony">Local da cerimônia</label>
              <input
                id="wed-ceremony"
                type="text"
                maxLength={160}
                value={data.ceremonyLocation}
                onChange={(e) => setData({ ...data, ceremonyLocation: e.target.value })}
              />
            </div>
            <div className="field">
              <label htmlFor="wed-reception">Local da recepção</label>
              <input
                id="wed-reception"
                type="text"
                maxLength={160}
                value={data.receptionLocation}
                onChange={(e) => setData({ ...data, receptionLocation: e.target.value })}
              />
            </div>
            <small>Você pode preencher ou alterar os locais depois.</small>
          </div>
        )}

        {step === 2 && (
          <div className="card" style={{ background: '#faf8fd', boxShadow: 'none' }}>
            <h2 style={{ fontSize: '22px', marginBottom: '10px' }}>{data.title}</h2>
            <div className="guide-preview__row">
              <span>Data</span>
              <strong>{formatEventDatePtBr(data.eventDate)}</strong>
            </div>
            <div className="guide-preview__row">
              <span>Convidados previstos</span>
              <strong>{data.estimatedGuests ?? 'A definir'}</strong>
            </div>
            <div className="guide-preview__row">
              <span>Orçamento previsto</span>
              <strong>
                {data.budgetCents !== null ? formatBrl(data.budgetCents) : 'A definir'}
              </strong>
            </div>
            <div className="guide-preview__row">
              <span>Cerimônia</span>
              <strong>{data.ceremonyLocation || 'A definir'}</strong>
            </div>
            <div className="guide-preview__row">
              <span>Recepção</span>
              <strong>{data.receptionLocation || 'A definir'}</strong>
            </div>
          </div>
        )}
      </WizardShell>
    );
  }

  const doneCount = data.tasks.filter((t) => t.done).length;

  return (
    <section className="app-shell" aria-label="Painel do casamento">
      <header className="app-head">
        <div>
          <span className="pill pill--lav">Casamento</span>
          <h1 style={{ fontSize: 'clamp(26px, 3.6vw, 38px)', marginTop: '6px' }}>{data.title}</h1>
          <p>{formatEventDatePtBr(data.eventDate)}</p>
        </div>
        <div className="actions-row">
          <button
            type="button"
            className="btn btn--outline btn--sm"
            onClick={() => {
              setStep(0);
              setMode('wizard');
            }}
          >
            Editar dados
          </button>
          {authenticated ? (
            <button
              type="button"
              className="btn btn--mint btn--sm"
              disabled={saving}
              onClick={handleSaveCloud}
            >
              {saving ? 'Salvando...' : data.eventId ? 'Salvar na conta' : 'Vincular à conta'}
            </button>
          ) : (
            <a className="btn btn--mint btn--sm" href="/entrar?returnTo=/casamento">
              Salvar na conta
            </a>
          )}
        </div>
      </header>

      {error && (
        <div className="alert alert--error" role="alert" style={{ marginBottom: '16px' }}>
          {error}
        </div>
      )}

      <div className="kpi-grid kpi-grid--3" style={{ marginBottom: '20px' }}>
        <div className="kpi-card">
          <small>Convidados previstos</small>
          <strong>{data.estimatedGuests ?? '—'}</strong>
        </div>
        <div className="kpi-card kpi-card--mint">
          <small>Tarefas concluídas</small>
          <strong>
            {doneCount}/{data.tasks.length}
          </strong>
        </div>
        <div className="kpi-card">
          <small>Orçamento previsto</small>
          <strong>{data.budgetCents !== null ? formatBrl(data.budgetCents) : '—'}</strong>
        </div>
      </div>

      {data.eventId && (
        <div className="actions-row" style={{ marginBottom: '20px' }}>
          <a
            className="btn btn--outline btn--sm"
            href={`/planejamento?eventId=${encodeURIComponent(data.eventId)}`}
          >
            Cardápio e compras
          </a>
          <a
            className="btn btn--outline btn--sm"
            href={`/eventos?id=${encodeURIComponent(data.eventId)}&tab=tasks`}
          >
            Tarefas do evento
          </a>
          <a
            className="btn btn--outline btn--sm"
            href={`/eventos?id=${encodeURIComponent(data.eventId)}&tab=invite`}
          >
            Convite digital
          </a>
          <a
            className="btn btn--outline btn--sm"
            href={`/eventos?id=${encodeURIComponent(data.eventId)}&tab=guests`}
          >
            Lista de convidados
          </a>
          <a
            className="btn btn--outline btn--sm"
            href={`/eventos?id=${encodeURIComponent(data.eventId)}&tab=gifts`}
          >
            Lista de presentes
          </a>
          <a
            className="btn btn--outline btn--sm"
            href={`/recepcao?eventId=${encodeURIComponent(data.eventId)}`}
          >
            Recepção QR
          </a>
        </div>
      )}

      <div className="stack">
        <div className="mod-wedding-tasks">
          {WEDDING_TASK_GROUPS.map((group) => {
            const groupTasks = data.tasks.filter((t) => t.group === group);
            return (
              <div key={group} className="card">
                <h3 style={{ marginBottom: '8px' }}>{group}</h3>
                {groupTasks.map((t) => (
                  <label key={t.id} className="mod-check">
                    <input
                      type="checkbox"
                      checked={t.done}
                      onChange={() => handleToggleTask(t.id)}
                    />
                    <span>{t.label}</span>
                  </label>
                ))}
              </div>
            );
          })}
        </div>

        <div className="card stack">
          <h3>Adicionar tarefa personalizada</h3>
          <form onSubmit={handleAddTask} className="r8-share-row">
            <select
              aria-label="Grupo da tarefa"
              value={newTaskGroup}
              onChange={(e) => setNewTaskGroup(e.target.value as WeddingTaskGroup)}
              style={{ flex: '0 1 180px' }}
            >
              {WEDDING_TASK_GROUPS.map((g) => (
                <option key={g} value={g}>
                  {g}
                </option>
              ))}
            </select>
            <input
              type="text"
              maxLength={140}
              aria-label="Descrição da tarefa"
              value={newTaskLabel}
              onChange={(e) => setNewTaskLabel(e.target.value)}
              placeholder="Ex: Confirmar floricultura"
            />
            <button type="submit" className="btn btn--sm">
              Adicionar
            </button>
          </form>
        </div>

        <div className="card stack">
          <h3>Fornecedores (registro informativo)</h3>
          <form onSubmit={handleAddVendor} className="form-grid">
            <div className="field">
              <label htmlFor="vendor-name">Nome</label>
              <input
                id="vendor-name"
                type="text"
                maxLength={100}
                value={newVendorName}
                onChange={(e) => setNewVendorName(e.target.value)}
                placeholder="Buffet Alegria"
              />
            </div>
            <div className="field">
              <label htmlFor="vendor-service">Serviço</label>
              <input
                id="vendor-service"
                type="text"
                maxLength={80}
                value={newVendorService}
                onChange={(e) => setNewVendorService(e.target.value)}
                placeholder="Buffet, fotografia, música..."
              />
            </div>
            <div>
              <button type="submit" className="btn btn--sm">
                Adicionar fornecedor
              </button>
            </div>
          </form>
          {data.vendors.length === 0 ? (
            <p className="small">Nenhum fornecedor registrado ainda.</p>
          ) : (
            <div>
              {data.vendors.map((v) => (
                <div key={v.id} className="r8-gift-row">
                  <div>
                    <strong>{v.name}</strong>
                    {v.service && <small style={{ display: 'block' }}>{v.service}</small>}
                  </div>
                  <button
                    type="button"
                    className="btn btn--outline btn--sm btn--icon"
                    aria-label={`Remover ${v.name}`}
                    onClick={() => handleRemoveVendor(v.id)}
                  >
                    <Trash2 size={14} aria-hidden="true" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {toast && (
        <div className="toast" role="status" aria-live="polite">
          {toast}
        </div>
      )}
    </section>
  );
}
