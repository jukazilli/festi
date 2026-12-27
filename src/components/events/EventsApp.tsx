import { useCallback, useEffect, useState } from 'react';
import { Calendar, Check } from 'lucide-react';
import {
  buildEventTimeline,
  formatEventDatePtBr,
  validateCreateEventInput,
  type AuthUser,
  type FestiEvent,
} from '../../domain/events';
import type { GuestSummaryCounts } from '../../domain/invites';
import { createId, DOMAIN_LIMITS, type EventType, type PartyPlan } from '../../domain/planning';
import {
  createRemoteEvent,
  deleteRemoteEvent,
  fetchAuthMe,
  getRemoteEvent,
  getRemoteInvite,
  listRemoteEvents,
  listRemoteGuests,
  logoutAccount,
  updateRemoteEvent,
} from '../../infrastructure/apiClient';
import { consumeSessionHandoff } from '../../infrastructure/localDraftStore';
import { AccountGateView } from '../auth/AccountGateView';
import { AdmissionPanel } from '../admission/AdmissionPanel';
import { GiftListPanel } from '../gifts/GiftListPanel';
import { GuestListPanel } from '../invites/GuestListPanel';
import { InviteEditorPanel } from '../invites/InviteEditorPanel';

const EVENT_TYPES: readonly EventType[] = [
  'Aniversário',
  'Chá de bebê',
  'Confraternização',
  'Churrasco',
  'Casamento',
  'Outro',
];

type ViewMode = 'loading' | 'unauth' | 'list' | 'create' | 'edit' | 'dashboard';
type DashboardTab = 'overview' | 'invite' | 'guests' | 'access' | 'gifts';

export function EventsApp() {
  const [mode, setMode] = useState<ViewMode>('loading');
  const [dashboardTab, setDashboardTab] = useState<DashboardTab>('overview');
  const [hasInvite, setHasInvite] = useState(false);
  const [guestSummary, setGuestSummary] = useState<GuestSummaryCounts | null>(null);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [events, setEvents] = useState<readonly FestiEvent[]>([]);
  const [selectedEvent, setSelectedEvent] = useState<FestiEvent | null>(null);
  const [importDraft, setImportDraft] = useState<PartyPlan | null>(null);
  const [error, setError] = useState('');
  const [toast, setToast] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [createIdemKey, setCreateIdemKey] = useState('');
  const [showDeleteModal, setShowDeleteModal] = useState(false);

  // Campos de formulário
  const [formTitle, setFormTitle] = useState('');
  const [formType, setFormType] = useState<EventType>('Aniversário');
  const [formDate, setFormDate] = useState('');
  const [formDeadline, setFormDeadline] = useState('');
  const [formLocation, setFormLocation] = useState('');
  const [formAdults, setFormAdults] = useState('0');
  const [formKids, setFormKids] = useState('0');

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast((cur) => (cur === msg ? '' : cur)), 3400);
  }, []);

  const refreshEvents = useCallback(async () => {
    const res = await listRemoteEvents();
    if (!res.ok) {
      if (res.kind === 'unauthorized') {
        setMode('unauth');
        return;
      }
      setError(res.message);
      return;
    }
    setEvents(res.value.events);
  }, []);

  useEffect(() => {
    let active = true;
    const params = new URLSearchParams(window.location.search);
    const shouldImport = params.get('importDraft') === '1';
    const targetId = params.get('id');
    const targetTab = params.get('tab');
    if (
      targetTab === 'invite' ||
      targetTab === 'guests' ||
      targetTab === 'overview' ||
      targetTab === 'access' ||
      targetTab === 'gifts'
    ) {
      setDashboardTab(targetTab);
    }
    const handoff = shouldImport ? consumeSessionHandoff() : null;

    if (handoff) {
      setImportDraft(handoff);
      setFormTitle(handoff.title || 'Meu evento');
      setFormType(handoff.eventType);
      setFormDate(handoff.eventDate ?? '');
      setFormDeadline('');
      setFormLocation('');
      setFormAdults(String(handoff.adults));
      setFormKids(String(handoff.kids));
      setCreateIdemKey(createId());
    }

    fetchAuthMe().then(async (authRes) => {
      if (!active) return;
      if (!authRes.ok || !authRes.value.authenticated || !authRes.value.user) {
        setMode('unauth');
        return;
      }
      setUser(authRes.value.user);

      if (handoff) {
        setMode('create');
        return;
      }

      const listRes = await listRemoteEvents();
      if (!active) return;
      if (!listRes.ok) {
        if (listRes.kind === 'unauthorized') {
          setMode('unauth');
          return;
        }
        setError(listRes.message);
        setMode('list');
        return;
      }
      setEvents(listRes.value.events);

      if (targetId) {
        const found = await getRemoteEvent(targetId);
        if (!active) return;
        if (found.ok) {
          setSelectedEvent(found.value.event);
          setMode('dashboard');
          return;
        }
      }
      setMode('list');
    });

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (mode !== 'dashboard' || !selectedEvent) return;
    let active = true;
    Promise.all([getRemoteInvite(selectedEvent.id), listRemoteGuests(selectedEvent.id)]).then(
      ([invRes, gstRes]) => {
        if (!active) return;
        if (invRes.ok) setHasInvite(Boolean(invRes.value.invite));
        if (gstRes.ok) setGuestSummary(gstRes.value.summary);
      },
    );
    return () => {
      active = false;
    };
  }, [mode, selectedEvent]);

  const handleUnauthorized = useCallback(() => {
    setMode('unauth');
  }, []);

  function openCreateForm() {
    setError('');
    setImportDraft(null);
    setFormTitle('');
    setFormType('Aniversário');
    setFormDate('');
    setFormDeadline('');
    setFormLocation('');
    setFormAdults('10');
    setFormKids('0');
    setCreateIdemKey(createId());
    setMode('create');
  }

  function openEditForm(ev: FestiEvent) {
    setError('');
    setSelectedEvent(ev);
    setFormTitle(ev.title);
    setFormType(ev.eventType);
    setFormDate(ev.eventDate ?? '');
    setFormDeadline(ev.rsvpDeadline ?? '');
    setFormLocation(ev.location);
    setFormAdults(String(ev.estimatedAdults));
    setFormKids(String(ev.estimatedKids));
    setMode('edit');
  }

  async function handleSaveEvent() {
    setError('');
    const adults = formAdults.trim() === '' ? 0 : Number(formAdults);
    const kids = formKids.trim() === '' ? 0 : Number(formKids);

    if (mode === 'create') {
      const validation = validateCreateEventInput({
        kind: formType === 'Casamento' ? 'wedding' : 'party',
        title: formTitle,
        eventType: formType,
        eventDate: formDate || null,
        rsvpDeadline: formDeadline || null,
        location: formLocation,
        estimatedAdults: adults,
        estimatedKids: kids,
        idempotencyKey: createIdemKey || createId(),
        initialPlan: importDraft,
      });
      if (!validation.ok) {
        setError(validation.message);
        return;
      }
      setSubmitting(true);
      const res = await createRemoteEvent(validation.value);
      setSubmitting(false);
      if (!res.ok) {
        if (res.kind === 'unauthorized') {
          setMode('unauth');
          return;
        }
        setError(res.message);
        return;
      }
      setImportDraft(null);
      setSelectedEvent(res.value.event);
      await refreshEvents();
      setMode('dashboard');
      showToast(res.value.duplicate ? 'Evento já criado.' : 'Evento salvo na sua conta.');
      return;
    }

    if (mode === 'edit' && selectedEvent) {
      if (formDeadline && formDate && formDeadline > formDate) {
        setError('O prazo de confirmação deve ser até a data do evento.');
        return;
      }
      if (!formTitle.trim()) {
        setError('Informe o nome do evento.');
        return;
      }
      setSubmitting(true);
      const res = await updateRemoteEvent(selectedEvent.id, {
        expectedVersion: selectedEvent.version,
        title: formTitle.trim(),
        eventType: formType,
        eventDate: formDate || null,
        rsvpDeadline: formDeadline || null,
        location: formLocation.trim(),
        estimatedAdults: adults,
        estimatedKids: kids,
      });
      setSubmitting(false);
      if (!res.ok) {
        if (res.kind === 'unauthorized') {
          setMode('unauth');
          return;
        }
        if (res.kind === 'conflict' && res.currentEvent) {
          setSelectedEvent(res.currentEvent);
          setError(res.message);
          return;
        }
        setError(res.message);
        return;
      }
      setSelectedEvent(res.value.event);
      await refreshEvents();
      setMode('dashboard');
      showToast('Evento atualizado.');
    }
  }

  async function handleConfirmDelete() {
    if (!selectedEvent) return;
    setSubmitting(true);
    const res = await deleteRemoteEvent(selectedEvent.id);
    setSubmitting(false);
    setShowDeleteModal(false);
    if (!res.ok) {
      if (res.kind === 'unauthorized') {
        setMode('unauth');
        return;
      }
      setError(res.message);
      return;
    }
    setSelectedEvent(null);
    await refreshEvents();
    setMode('list');
    showToast('Evento excluído da sua conta.');
  }

  async function handleLogout() {
    await logoutAccount();
    setUser(null);
    setEvents([]);
    setSelectedEvent(null);
    setMode('unauth');
  }

  if (mode === 'loading') {
    return (
      <section className="app-shell app-shell--narrow">
        <div className="card">
          <p>Verificando sua sessão...</p>
        </div>
      </section>
    );
  }

  if (mode === 'unauth') {
    return <AccountGateView returnTo="/eventos" standalone={false} />;
  }

  if (mode === 'create' || mode === 'edit') {
    return (
      <section
        className="app-shell app-shell--narrow"
        aria-label={mode === 'create' ? 'Criar evento' : 'Editar evento'}
      >
        <header className="app-head">
          <div>
            <button
              type="button"
              className="link-btn"
              style={{ marginBottom: '8px' }}
              onClick={() => setMode(mode === 'edit' && selectedEvent ? 'dashboard' : 'list')}
            >
              Voltar
            </button>
            <h1 style={{ fontSize: 'clamp(26px, 3.6vw, 36px)' }}>
              {mode === 'create' ? 'Criar seu evento' : 'Editar evento'}
            </h1>
            <p>Informe os dados uma única vez. Você pode editar depois.</p>
          </div>
        </header>

        <div className="card stack">
          {importDraft && (
            <div className="alert alert--info">
              <strong>Cardápio importado da calculadora</strong>
              <p className="small">
                {importDraft.items.filter((i) => !i.archived).length} item(ns) serão vinculados ao
                novo evento ao salvar.
              </p>
            </div>
          )}

          {error && (
            <div className="alert alert--error" role="alert">
              {error}
            </div>
          )}

          <div className="field">
            <label htmlFor="ev-title">Nome do evento</label>
            <input
              id="ev-title"
              type="text"
              maxLength={DOMAIN_LIMITS.MAX_TITLE_LENGTH}
              placeholder="Ex.: Meu aniversário"
              value={formTitle}
              onChange={(e) => setFormTitle(e.target.value)}
            />
          </div>

          <div className="form-grid">
            <div className="field">
              <label htmlFor="ev-type">Tipo de evento</label>
              <select
                id="ev-type"
                value={formType}
                onChange={(e) => setFormType(e.target.value as EventType)}
              >
                {EVENT_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="ev-loc">Local (opcional)</label>
              <input
                id="ev-loc"
                type="text"
                maxLength={120}
                placeholder="Ex.: Salão de festas"
                value={formLocation}
                onChange={(e) => setFormLocation(e.target.value)}
              />
            </div>
          </div>

          <div className="form-grid">
            <div className="field">
              <label htmlFor="ev-date">Data da festa (opcional)</label>
              <input
                id="ev-date"
                type="date"
                value={formDate}
                onChange={(e) => setFormDate(e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="ev-deadline">Confirmar presença até (opcional)</label>
              <input
                id="ev-deadline"
                type="date"
                value={formDeadline}
                onChange={(e) => setFormDeadline(e.target.value)}
              />
              <span className="field-hint">Deve ser até a data da festa.</span>
            </div>
          </div>

          <div className="form-grid">
            <div className="field">
              <label htmlFor="ev-adults">Adultos previstos</label>
              <input
                id="ev-adults"
                type="number"
                min={0}
                max={DOMAIN_LIMITS.MAX_GUESTS}
                value={formAdults}
                onChange={(e) => setFormAdults(e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="ev-kids">Crianças previstas</label>
              <input
                id="ev-kids"
                type="number"
                min={0}
                max={DOMAIN_LIMITS.MAX_GUESTS}
                value={formKids}
                onChange={(e) => setFormKids(e.target.value)}
              />
            </div>
          </div>

          <div className="wizard-foot">
            <button
              type="button"
              className="btn btn--outline"
              onClick={() => setMode(mode === 'edit' && selectedEvent ? 'dashboard' : 'list')}
            >
              Cancelar
            </button>
            <button type="button" className="btn" disabled={submitting} onClick={handleSaveEvent}>
              {submitting ? 'Salvando...' : 'Salvar evento'}
            </button>
          </div>
        </div>
      </section>
    );
  }

  if (mode === 'dashboard' && selectedEvent) {
    const timeline = buildEventTimeline(selectedEvent, {
      hasInvite,
      confirmedCount: guestSummary?.confirmed ?? 0,
    });
    const totalEstimated = selectedEvent.estimatedAdults + selectedEvent.estimatedKids;
    return (
      <section className="app-shell" aria-label="Painel do evento">
        <div style={{ marginBottom: '10px' }}>
          <button
            type="button"
            className="link-btn"
            onClick={() => {
              setDashboardTab('overview');
              setMode('list');
            }}
          >
            Voltar para meus eventos
          </button>
        </div>

        <header className="app-head">
          <div>
            <h1 style={{ fontSize: 'clamp(26px, 3.6vw, 38px)' }}>Meu evento</h1>
            <p>Organize tudo a partir da mesma lista.</p>
          </div>
          <div className="actions-row">
            <button
              type="button"
              className="btn btn--outline btn--sm"
              onClick={() => openEditForm(selectedEvent)}
            >
              Editar dados
            </button>
            <button
              type="button"
              className="btn btn--danger btn--sm"
              onClick={() => setShowDeleteModal(true)}
            >
              Excluir evento
            </button>
          </div>
        </header>

        {error && (
          <div className="alert alert--error" role="alert" style={{ marginBottom: '16px' }}>
            {error}
          </div>
        )}

        <div className="r8-subtabs" role="tablist" aria-label="Seções do evento">
          <button
            type="button"
            role="tab"
            className="r8-subtab"
            aria-selected={dashboardTab === 'overview'}
            onClick={() => setDashboardTab('overview')}
          >
            Visão geral
          </button>
          <button
            type="button"
            role="tab"
            className="r8-subtab"
            aria-selected={dashboardTab === 'invite'}
            onClick={() => setDashboardTab('invite')}
          >
            Convite digital
          </button>
          <button
            type="button"
            role="tab"
            className="r8-subtab"
            aria-selected={dashboardTab === 'guests'}
            onClick={() => setDashboardTab('guests')}
          >
            Convidados
            {guestSummary && guestSummary.confirmed > 0 ? ` (${guestSummary.confirmed})` : ''}
          </button>
          <button
            type="button"
            role="tab"
            className="r8-subtab"
            aria-selected={dashboardTab === 'access'}
            onClick={() => setDashboardTab('access')}
          >
            Recepção &amp; QR
          </button>
          <button
            type="button"
            role="tab"
            className="r8-subtab"
            aria-selected={dashboardTab === 'gifts'}
            onClick={() => setDashboardTab('gifts')}
          >
            Presentes
          </button>
        </div>

        {dashboardTab === 'invite' && (
          <InviteEditorPanel
            event={selectedEvent}
            onUnauthorized={handleUnauthorized}
            onToast={(msg) => {
              if (msg.includes('Convite salvo')) setHasInvite(true);
              showToast(msg);
            }}
            onOpenGuests={() => setDashboardTab('guests')}
          />
        )}

        {dashboardTab === 'guests' && (
          <GuestListPanel
            event={selectedEvent}
            onUnauthorized={handleUnauthorized}
            onToast={showToast}
            onSummaryChange={setGuestSummary}
            onOpenInvite={() => setDashboardTab('invite')}
          />
        )}

        {dashboardTab === 'access' && (
          <AdmissionPanel
            event={selectedEvent}
            onUnauthorized={handleUnauthorized}
            onToast={showToast}
            onToggleChange={(enabled) =>
              setSelectedEvent((cur) => (cur ? { ...cur, accessControlEnabled: enabled } : cur))
            }
          />
        )}

        {dashboardTab === 'gifts' && (
          <GiftListPanel
            event={selectedEvent}
            onUnauthorized={handleUnauthorized}
            onToast={showToast}
          />
        )}

        {dashboardTab === 'overview' && (
          <>
            <div className="card r8-event-card" style={{ marginBottom: '18px' }}>
              <img
                className="r8-event-thumb"
                src="/images/party-cover.webp"
                alt=""
                width={96}
                height={96}
              />
              <div className="r8-event-title">
                <h2>{selectedEvent.title}</h2>
                <div className="actions-row" style={{ marginTop: '6px' }}>
                  <small style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
                    <Calendar size={14} aria-hidden="true" />
                    {formatEventDatePtBr(selectedEvent.eventDate)}
                  </small>
                  <span className="pill pill--lav">{selectedEvent.eventType}</span>
                  <span className="pill pill--muted">v{selectedEvent.version}</span>
                </div>
                {selectedEvent.rsvpDeadline && (
                  <small style={{ display: 'block', marginTop: '4px' }}>
                    Prazo de confirmação: {formatEventDatePtBr(selectedEvent.rsvpDeadline)}
                  </small>
                )}
              </div>
            </div>

            <div className="kpi-grid kpi-grid--3" style={{ marginBottom: '20px' }}>
              <div className="kpi-card">
                <small>Total previsto</small>
                <strong>{totalEstimated}</strong>
              </div>
              <div className="kpi-card kpi-card--mint">
                <small>Confirmados</small>
                <strong>{guestSummary?.confirmed ?? 0}</strong>
              </div>
              <div className="kpi-card">
                <small>Pendentes / Não vão</small>
                <strong>
                  {guestSummary ? `${guestSummary.pending} / ${guestSummary.declined}` : '0 / 0'}
                </strong>
              </div>
            </div>

            <div className="r8-event-layout">
              <div className="card">
                <h3>Seu planejamento</h3>
                <ul className="r8-timeline">
                  {timeline.map((step, index) => (
                    <li
                      key={step.key}
                      className={`r8-timeline__item r8-timeline__item--${step.status}`}
                    >
                      <span className="r8-timeline__dot" aria-hidden="true">
                        {step.status === 'done' ? <Check size={15} /> : index + 1}
                      </span>
                      <div className="r8-timeline__content">
                        <strong>{step.title}</strong>
                        <small>{step.description}</small>
                      </div>
                      <div className="r8-timeline__action">
                        {step.badge ? (
                          <span className="pill pill--muted">{step.badge}</span>
                        ) : step.key === 'event' ? (
                          <button
                            type="button"
                            className="btn btn--outline btn--sm"
                            onClick={() => openEditForm(selectedEvent)}
                          >
                            {step.actionLabel}
                          </button>
                        ) : step.key === 'invite' ? (
                          <button
                            type="button"
                            className="btn btn--outline btn--sm"
                            onClick={() => setDashboardTab('invite')}
                          >
                            {step.actionLabel}
                          </button>
                        ) : step.key === 'guests' ? (
                          <button
                            type="button"
                            className="btn btn--outline btn--sm"
                            onClick={() => setDashboardTab('guests')}
                          >
                            {step.actionLabel}
                          </button>
                        ) : step.actionHref && step.actionLabel ? (
                          <a className="btn btn--outline btn--sm" href={step.actionHref}>
                            {step.actionLabel}
                          </a>
                        ) : null}
                      </div>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="stack">
                <div className="card stack" style={{ gap: '10px' }}>
                  <h3>Convidados e convite</h3>
                  <p className="small">
                    {hasInvite
                      ? `Convite ativo · ${guestSummary?.confirmed ?? 0} confirmado(s). Compartilhe o link e gerencie acompanhantes.`
                      : 'Crie seu convite com 5 temas visuais R08 e receba confirmações sem login.'}
                  </p>
                  <div className="actions-row">
                    <button
                      type="button"
                      className="btn btn--sm"
                      onClick={() => setDashboardTab('invite')}
                    >
                      {hasInvite ? 'Abrir convite' : 'Criar convite'}
                    </button>
                    <button
                      type="button"
                      className="btn btn--outline btn--sm"
                      onClick={() => setDashboardTab('guests')}
                    >
                      Convidados
                    </button>
                  </div>
                </div>

                <div className="card stack" style={{ gap: '10px' }}>
                  <h3>Controle de acesso (QR)</h3>
                  <p className="small">
                    Status atual:{' '}
                    <strong>{selectedEvent.accessControlEnabled ? 'Ativo' : 'Opcional'}</strong>. QR
                    Code individual sem PII e validação atômica na recepção.
                  </p>
                  <div className="actions-row">
                    <button
                      type="button"
                      className="btn btn--outline btn--sm"
                      onClick={() => setDashboardTab('access')}
                    >
                      {selectedEvent.accessControlEnabled ? 'Abrir recepção' : 'Configurar QR'}
                    </button>
                    <button
                      type="button"
                      className="btn btn--outline btn--sm"
                      onClick={() => setDashboardTab('gifts')}
                    >
                      Presentes
                    </button>
                  </div>
                </div>

                {selectedEvent.kind === 'wedding' && (
                  <div className="card stack" style={{ gap: '10px' }}>
                    <h3>Planejador de casamento</h3>
                    <p className="small">Checklist, cerimônia/recepção e fornecedores.</p>
                    <a
                      className="btn btn--mint btn--sm"
                      style={{ justifySelf: 'start' }}
                      href={`/casamento?eventId=${encodeURIComponent(selectedEvent.id)}`}
                    >
                      Abrir casamento
                    </a>
                  </div>
                )}
              </div>
            </div>
          </>
        )}

        {showDeleteModal && (
          <div
            className="modal-backdrop"
            role="dialog"
            aria-modal="true"
            aria-labelledby="del-ev-title"
          >
            <div className="modal-panel">
              <h2 id="del-ev-title" style={{ fontSize: '22px' }}>
                Excluir evento?
              </h2>
              <p className="small">
                O evento &ldquo;{selectedEvent.title}&rdquo; e seu planejamento salvo na conta serão
                removidos permanentemente.
              </p>
              <div className="modal-foot">
                <button
                  type="button"
                  className="btn btn--outline"
                  onClick={() => setShowDeleteModal(false)}
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  className="btn btn--danger"
                  disabled={submitting}
                  onClick={handleConfirmDelete}
                >
                  Excluir definitivamente
                </button>
              </div>
            </div>
          </div>
        )}

        {toast && (
          <div className="toast" role="status" aria-live="polite">
            {toast}
          </div>
        )}
      </section>
    );
  }

  return (
    <section className="app-shell app-shell--narrow" aria-label="Meus eventos">
      <header className="app-head">
        <div>
          <h1 style={{ fontSize: 'clamp(28px, 3.8vw, 40px)' }}>Meus eventos</h1>
          <p>
            Conectado como <strong>{user?.displayName || user?.email}</strong>. Escolha um evento
            para organizar.
          </p>
        </div>
        <button type="button" className="btn btn--sm" onClick={openCreateForm}>
          Novo evento
        </button>
      </header>

      {error && (
        <div className="alert alert--error" role="alert" style={{ marginBottom: '16px' }}>
          {error}
        </div>
      )}

      <div className="stack">
        {events.length === 0 ? (
          <div className="card stack" style={{ alignItems: 'flex-start' }}>
            <h2>Seu primeiro evento começa aqui</h2>
            <p>Crie um evento para salvar seu cardápio, compras e orçamento na conta Satortenet.</p>
            <div className="actions-row">
              <button type="button" className="btn" onClick={openCreateForm}>
                Criar evento
              </button>
              <a className="btn btn--outline" href="/calculadora-de-festa">
                Calcular rápido sem evento
              </a>
            </div>
          </div>
        ) : (
          events.map((ev) => (
            <button
              key={ev.id}
              type="button"
              className="card r8-event-list-item"
              onClick={() => {
                setSelectedEvent(ev);
                setMode('dashboard');
              }}
            >
              <img
                className="r8-event-thumb r8-event-thumb--sm"
                src="/images/party-cover.webp"
                alt=""
                width={72}
                height={72}
              />
              <div style={{ flex: 1, textAlign: 'left', minWidth: 0 }}>
                <h3>{ev.title}</h3>
                <small>
                  {formatEventDatePtBr(ev.eventDate)} · {ev.estimatedAdults + ev.estimatedKids}{' '}
                  previstos · {ev.hasPlan ? `plano v${ev.planVersion ?? 1}` : 'sem cardápio'}
                </small>
              </div>
              <span className="pill">Abrir</span>
            </button>
          ))
        )}
      </div>

      <div className="wizard-foot" style={{ marginTop: '24px' }}>
        <a className="btn btn--outline btn--sm" href="/meus-planejamentos">
          Rascunhos locais
        </a>
        <button type="button" className="btn btn--outline btn--sm" onClick={handleLogout}>
          Sair da conta
        </button>
      </div>

      {toast && (
        <div className="toast" role="status" aria-live="polite">
          {toast}
        </div>
      )}
    </section>
  );
}
