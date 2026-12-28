import { useCallback, useEffect, useState } from 'react';
import {
  ArrowLeft,
  Calendar,
  CheckSquare,
  Gift,
  Heart,
  Mail,
  QrCode,
  ShoppingBasket,
  Ticket,
  Users,
  WandSparkles,
} from 'lucide-react';
import { formatEventDatePtBr, type AuthUser, type FestiEvent } from '../../domain/events';
import type { GuestSummaryCounts, UserParticipation } from '../../domain/invites';
import { DOMAIN_LIMITS, type EventType, type PartyPlan } from '../../domain/planning';
import type { HostTaskSummary } from '../../domain/tasks';
import {
  claimRsvpParticipation,
  deleteRemoteEvent,
  fetchAuthMe,
  getRemoteEvent,
  getRemoteInvite,
  listEventTasks,
  listRemoteEvents,
  listRemoteGuests,
  listUserParticipations,
  logoutAccount,
  updateRemoteEvent,
} from '../../infrastructure/apiClient';
import {
  consumePendingParticipationClaim,
  consumeSessionHandoff,
} from '../../infrastructure/localDraftStore';
import { QrPassCard } from '../admission/QrPassCard';
import { AccountGateView } from '../auth/AccountGateView';
import { GiftListPanel } from '../gifts/GiftListPanel';
import { GuestListPanel } from '../invites/GuestListPanel';
import { InviteEditorPanel } from '../invites/InviteEditorPanel';
import { HostTasksPanel } from '../tasks/HostTasksPanel';
import { EventWizardFlow } from './EventWizardFlow';

const EVENT_TYPES: readonly EventType[] = [
  'Aniversário',
  'Chá de bebê',
  'Confraternização',
  'Churrasco',
  'Casamento',
  'Outro',
];

type ViewMode = 'loading' | 'unauth' | 'list' | 'wizard' | 'edit' | 'dashboard';
type ListScope = 'created' | 'participated';
type FocusedSection = 'hub' | 'invite' | 'guests' | 'gifts' | 'tasks';

export function EventsApp() {
  const [mode, setMode] = useState<ViewMode>('loading');
  const [listScope, setListScope] = useState<ListScope>('created');
  const [section, setSection] = useState<FocusedSection>('hub');
  const [wizardInitialStep, setWizardInitialStep] = useState(0);

  const [user, setUser] = useState<AuthUser | null>(null);
  const [events, setEvents] = useState<readonly FestiEvent[]>([]);
  const [participations, setParticipations] = useState<readonly UserParticipation[]>([]);
  const [selectedEvent, setSelectedEvent] = useState<FestiEvent | null>(null);
  const [selectedParticipation, setSelectedParticipation] = useState<UserParticipation | null>(
    null,
  );
  const [importDraft, setImportDraft] = useState<PartyPlan | null>(null);

  const [hasInvite, setHasInvite] = useState(false);
  const [guestSummary, setGuestSummary] = useState<GuestSummaryCounts | null>(null);
  const [taskSummary, setTaskSummary] = useState<HostTaskSummary | null>(null);

  const [error, setError] = useState('');
  const [toast, setToast] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [showDeleteModal, setShowDeleteModal] = useState(false);

  // Campos de edição rápida
  const [formTitle, setFormTitle] = useState('');
  const [formType, setFormType] = useState<EventType>('Aniversário');
  const [formDate, setFormDate] = useState('');
  const [formDeadline, setFormDeadline] = useState('');
  const [formLocation, setFormLocation] = useState('');
  const [formAdults, setFormAdults] = useState('0');
  const [formKids, setFormKids] = useState('0');

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast((cur) => (cur === msg ? '' : cur)), 3600);
  }, []);

  const handleUnauthorized = useCallback(() => {
    setMode('unauth');
  }, []);

  const refreshLists = useCallback(async () => {
    const [evtRes, partRes] = await Promise.all([listRemoteEvents(), listUserParticipations()]);
    if (evtRes.ok) {
      setEvents(evtRes.value.events);
    } else if (evtRes.kind === 'unauthorized') {
      setMode('unauth');
      return;
    } else {
      setError(evtRes.message);
    }
    if (partRes.ok) {
      setParticipations(partRes.value.participations);
    }
  }, []);

  useEffect(() => {
    let active = true;
    const params = new URLSearchParams(window.location.search);
    const shouldImport = params.get('importDraft') === '1';
    const openNew = params.get('novo') === '1';
    const targetId = params.get('id');
    const targetTab = params.get('tab');
    const viewParam = params.get('view');

    if (viewParam === 'participated') {
      setListScope('participated');
    }
    if (
      targetTab === 'invite' ||
      targetTab === 'guests' ||
      targetTab === 'gifts' ||
      targetTab === 'tasks'
    ) {
      setSection(targetTab);
    }

    const handoff = shouldImport ? consumeSessionHandoff() : null;
    if (handoff) {
      setImportDraft(handoff);
    }

    fetchAuthMe().then(async (authRes) => {
      if (!active) return;
      if (!authRes.ok || !authRes.value.authenticated || !authRes.value.user) {
        setMode('unauth');
        return;
      }
      setUser(authRes.value.user);

      // Vincula automaticamente convite salvo antes do login
      const pendingClaim = consumePendingParticipationClaim();
      if (pendingClaim) {
        const claimRes = await claimRsvpParticipation(pendingClaim);
        if (claimRes.ok) {
          showToast('Convite guardado na sua conta em Participei!');
          setListScope('participated');
        }
      }

      const [listRes, partRes] = await Promise.all([listRemoteEvents(), listUserParticipations()]);
      if (!active) return;
      if (!listRes.ok) {
        if (listRes.kind === 'unauthorized') {
          setMode('unauth');
          return;
        }
        setError(listRes.message);
      } else {
        setEvents(listRes.value.events);
      }
      if (partRes.ok) {
        setParticipations(partRes.value.participations);
      }

      if (handoff || openNew) {
        setSelectedEvent(null);
        setWizardInitialStep(0);
        setMode('wizard');
        return;
      }

      if (targetId) {
        const found = await getRemoteEvent(targetId);
        if (!active) return;
        if (found.ok) {
          setSelectedEvent(found.value.event);
          if (targetTab === 'access') {
            window.location.href = `/recepcao?eventId=${encodeURIComponent(found.value.event.id)}`;
            return;
          }
          setMode('dashboard');
          return;
        }
      }

      setMode('list');
    });

    return () => {
      active = false;
    };
  }, [showToast]);

  useEffect(() => {
    if (mode !== 'dashboard' || !selectedEvent) return;
    let active = true;
    Promise.all([
      getRemoteInvite(selectedEvent.id),
      listRemoteGuests(selectedEvent.id),
      listEventTasks(selectedEvent.id),
    ]).then(([invRes, gstRes, tskRes]) => {
      if (!active) return;
      if (invRes.ok) setHasInvite(Boolean(invRes.value.invite));
      if (gstRes.ok) setGuestSummary(gstRes.value.summary);
      if (tskRes.ok) setTaskSummary(tskRes.value.summary);
    });
    return () => {
      active = false;
    };
  }, [mode, selectedEvent]);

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

  async function handleSaveEdit() {
    if (!selectedEvent) return;
    setError('');
    if (!formTitle.trim()) {
      setError('Informe o nome do evento.');
      return;
    }
    if (formDeadline && formDate && formDeadline > formDate) {
      setError('O prazo de confirmação não pode ser depois da data do evento.');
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
      estimatedAdults: Number(formAdults || '0'),
      estimatedKids: Number(formKids || '0'),
    });
    setSubmitting(false);
    if (!res.ok) {
      if (res.kind === 'unauthorized') {
        setMode('unauth');
        return;
      }
      setError(res.message);
      return;
    }
    setSelectedEvent(res.value.event);
    await refreshLists();
    setMode('dashboard');
    showToast('Dados do evento atualizados.');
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
    await refreshLists();
    setMode('list');
    showToast('Evento excluído.');
  }

  async function handleLogout() {
    await logoutAccount();
    setUser(null);
    setEvents([]);
    setParticipations([]);
    setMode('unauth');
  }

  if (mode === 'loading') {
    return (
      <section className="app-shell app-shell--narrow">
        <div className="card">
          <p>Verificando sua conta...</p>
        </div>
      </section>
    );
  }

  if (mode === 'unauth') {
    return <AccountGateView returnTo="/eventos" standalone={false} />;
  }

  // Assistente guiado unificado de 5 etapas (com Pular esta etapa)
  if (mode === 'wizard') {
    return (
      <>
        <EventWizardFlow
          existingEvent={selectedEvent}
          importDraft={importDraft}
          initialStep={wizardInitialStep}
          onUnauthorized={handleUnauthorized}
          onToast={showToast}
          onCancel={() => {
            setImportDraft(null);
            setMode(selectedEvent ? 'dashboard' : 'list');
          }}
          onComplete={async (ev) => {
            setImportDraft(null);
            setSelectedEvent(ev);
            setSection('hub');
            await refreshLists();
            setMode('dashboard');
          }}
        />
        {toast && (
          <div className="toast" role="status" aria-live="polite">
            {toast}
          </div>
        )}
      </>
    );
  }

  // Edição dos dados gerais + exclusão segura fora do cabeçalho do dashboard
  if (mode === 'edit' && selectedEvent) {
    return (
      <section className="app-shell app-shell--narrow" aria-label="Editar evento">
        <div style={{ marginBottom: '12px' }}>
          <button
            type="button"
            className="link-btn"
            style={{ gap: '6px' }}
            onClick={() => setMode('dashboard')}
          >
            <ArrowLeft size={16} aria-hidden="true" />
            Voltar ao painel
          </button>
        </div>

        <div className="card wizard-card">
          <h1 style={{ fontSize: '26px' }}>Editar dados do evento</h1>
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
              maxLength={90}
              value={formTitle}
              onChange={(e) => setFormTitle(e.target.value)}
            />
          </div>
          <div className="form-grid">
            <div className="field">
              <label htmlFor="ev-type">Tipo</label>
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
              <label htmlFor="ev-location">Local</label>
              <input
                id="ev-location"
                type="text"
                maxLength={120}
                value={formLocation}
                onChange={(e) => setFormLocation(e.target.value)}
              />
            </div>
          </div>
          <div className="form-grid">
            <div className="field">
              <label htmlFor="ev-date">Data do evento</label>
              <input
                id="ev-date"
                type="date"
                value={formDate}
                onChange={(e) => setFormDate(e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="ev-deadline">Prazo para confirmar</label>
              <input
                id="ev-deadline"
                type="date"
                value={formDeadline}
                max={formDate || undefined}
                onChange={(e) => setFormDeadline(e.target.value)}
              />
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
              className="btn btn--danger btn--sm"
              onClick={() => setShowDeleteModal(true)}
            >
              Excluir evento
            </button>
            <div className="actions-row">
              <button
                type="button"
                className="btn btn--outline"
                onClick={() => setMode('dashboard')}
              >
                Cancelar
              </button>
              <button type="button" className="btn" disabled={submitting} onClick={handleSaveEdit}>
                {submitting ? 'Salvando...' : 'Salvar alterações'}
              </button>
            </div>
          </div>
        </div>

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
                O evento &ldquo;{selectedEvent.title}&rdquo;, convidados, convite e planejamento
                serão removidos permanentemente.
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
      </section>
    );
  }

  // Dashboard limpo do evento (1 tarefa mental por tela, sem abas aninhadas)
  if (mode === 'dashboard' && selectedEvent) {
    if (section === 'invite') {
      return (
        <>
          <InviteEditorPanel
            event={selectedEvent}
            onUnauthorized={handleUnauthorized}
            onToast={(msg) => {
              if (msg.includes('Convite salvo')) setHasInvite(true);
              showToast(msg);
            }}
            onBackToHub={() => setSection('hub')}
            onOpenGuests={() => setSection('guests')}
          />
          {toast && (
            <div className="toast" role="status" aria-live="polite">
              {toast}
            </div>
          )}
        </>
      );
    }

    if (section !== 'hub') {
      return (
        <section className="app-shell" aria-label="Gerenciar seção do evento">
          <div style={{ marginBottom: '12px' }}>
            <button
              type="button"
              className="link-btn"
              style={{ gap: '6px' }}
              onClick={() => setSection('hub')}
            >
              <ArrowLeft size={16} aria-hidden="true" />
              Voltar ao painel de {selectedEvent.title}
            </button>
          </div>

          {section === 'guests' && (
            <GuestListPanel
              event={selectedEvent}
              onUnauthorized={handleUnauthorized}
              onToast={showToast}
              onSummaryChange={setGuestSummary}
              onOpenInvite={() => setSection('invite')}
            />
          )}

          {section === 'gifts' && (
            <GiftListPanel
              event={selectedEvent}
              onUnauthorized={handleUnauthorized}
              onToast={showToast}
            />
          )}

          {section === 'tasks' && (
            <HostTasksPanel
              event={selectedEvent}
              onUnauthorized={handleUnauthorized}
              onToast={showToast}
              onSummaryChange={setTaskSummary}
            />
          )}

          {toast && (
            <div className="toast" role="status" aria-live="polite">
              {toast}
            </div>
          )}
        </section>
      );
    }

    const totalEstimated = selectedEvent.estimatedAdults + selectedEvent.estimatedKids;
    const receptionUrl = `/recepcao?eventId=${encodeURIComponent(selectedEvent.id)}`;

    return (
      <section className="app-shell" aria-label="Painel do evento">
        <div style={{ marginBottom: '12px' }}>
          <button
            type="button"
            className="link-btn"
            style={{ gap: '6px' }}
            onClick={() => {
              setSection('hub');
              setMode('list');
            }}
          >
            <ArrowLeft size={16} aria-hidden="true" />
            Voltar para meus eventos
          </button>
        </div>

        <header className="app-head">
          <div>
            <div className="actions-row" style={{ marginBottom: '6px' }}>
              <span className="pill pill--lav">{selectedEvent.eventType}</span>
              <small style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
                <Calendar size={14} aria-hidden="true" />
                {formatEventDatePtBr(selectedEvent.eventDate)}
              </small>
            </div>
            <h1 style={{ fontSize: 'clamp(26px, 3.8vw, 38px)' }}>{selectedEvent.title}</h1>
          </div>
          <div className="actions-row">
            <a className="btn btn--mint btn--sm" href={receptionUrl}>
              <QrCode size={15} aria-hidden="true" />
              Iniciar recepção
            </a>
            <button
              type="button"
              className="btn btn--outline btn--sm"
              onClick={() => {
                setWizardInitialStep(1);
                setMode('wizard');
              }}
            >
              <WandSparkles size={15} aria-hidden="true" />
              Assistente guiado
            </button>
            <button
              type="button"
              className="btn btn--outline btn--sm"
              onClick={() => openEditForm(selectedEvent)}
            >
              Editar
            </button>
          </div>
        </header>

        {error && (
          <div className="alert alert--error" role="alert" style={{ marginBottom: '16px' }}>
            {error}
          </div>
        )}

        <div className="kpi-grid kpi-grid--3" style={{ marginBottom: '22px' }}>
          <div className="kpi-card">
            <small>Previsão de convidados</small>
            <strong>{totalEstimated}</strong>
          </div>
          <div className="kpi-card kpi-card--mint">
            <small>Confirmados (RSVP)</small>
            <strong>{guestSummary?.confirmed ?? 0}</strong>
          </div>
          <div className="kpi-card">
            <small>Cardápio e compras</small>
            <strong>
              {selectedEvent.hasPlan ? `Plano v${selectedEvent.planVersion ?? 1}` : 'A montar'}
            </strong>
          </div>
        </div>

        <h2 style={{ fontSize: '20px', marginBottom: '12px' }}>O que deseja gerenciar agora?</h2>

        <div className="r9-hub-grid">
          <a
            className="r9-hub-card r9-hub-card--mint"
            href={`/planejamento?eventId=${encodeURIComponent(selectedEvent.id)}`}
          >
            <span className="r9-hub-card__icon" aria-hidden="true">
              <ShoppingBasket size={22} />
            </span>
            <h3>Cardápio e compras</h3>
            <p className="small">Quantidades, embalagens comerciais, encomendas e orçamento.</p>
            <span className="r9-hub-card__meta">
              {selectedEvent.hasPlan ? 'Abrir planejamento' : 'Montar cardápio'}
            </span>
          </a>

          <button type="button" className="r9-hub-card" onClick={() => setSection('invite')}>
            <span className="r9-hub-card__icon" aria-hidden="true">
              <Mail size={22} />
            </span>
            <h3>Convite digital</h3>
            <p className="small">Personalize tema, mensagem, prazo e link para compartilhar.</p>
            <span className="r9-hub-card__meta">
              {hasInvite ? 'Ver link e editar' : 'Criar convite'}
            </span>
          </button>

          <button type="button" className="r9-hub-card" onClick={() => setSection('guests')}>
            <span className="r9-hub-card__icon" aria-hidden="true">
              <Users size={22} />
            </span>
            <h3>Lista de convidados</h3>
            <p className="small">Gerencie confirmados, acompanhantes e revise o cardápio.</p>
            <span className="r9-hub-card__meta">
              {guestSummary && guestSummary.total > 0
                ? `${guestSummary.confirmed} confirmado(s)`
                : 'Gerenciar lista'}
            </span>
          </button>

          <button type="button" className="r9-hub-card" onClick={() => setSection('tasks')}>
            <span className="r9-hub-card__icon" aria-hidden="true">
              <CheckSquare size={22} />
            </span>
            <h3>Tarefas do anfitrião</h3>
            <p className="small">Checklist, categorias e prazos para não esquecer nada.</p>
            <span className="r9-hub-card__meta">
              {taskSummary && taskSummary.total > 0
                ? `${taskSummary.done}/${taskSummary.total} concluídas`
                : 'Organizar tarefas'}
            </span>
          </button>

          <button type="button" className="r9-hub-card" onClick={() => setSection('gifts')}>
            <span className="r9-hub-card__icon" aria-hidden="true">
              <Gift size={22} />
            </span>
            <h3>Lista de presentes</h3>
            <p className="small">Adicione itens e acompanhe reservas sem cobrança online.</p>
            <span className="r9-hub-card__meta">Abrir presentes</span>
          </button>

          <a className="r9-hub-card r9-hub-card--mint" href={receptionUrl}>
            <span className="r9-hub-card__icon" aria-hidden="true">
              <QrCode size={22} />
            </span>
            <h3>Recepção e QR</h3>
            <p className="small">Valide entradas com câmera, códigos ou link de equipe.</p>
            <span className="r9-hub-card__meta">
              {selectedEvent.accessControlEnabled ? 'Iniciar recepção' : 'Configurar acesso'}
            </span>
          </a>

          {selectedEvent.kind === 'wedding' && (
            <a
              className="r9-hub-card"
              href={`/casamento?eventId=${encodeURIComponent(selectedEvent.id)}`}
            >
              <span className="r9-hub-card__icon" aria-hidden="true">
                <Heart size={22} />
              </span>
              <h3>Planejador de casamento</h3>
              <p className="small">Checklist completo, cerimônia, recepção e fornecedores.</p>
              <span className="r9-hub-card__meta">Abrir casamento</span>
            </a>
          )}
        </div>

        {toast && (
          <div className="toast" role="status" aria-live="polite">
            {toast}
          </div>
        )}
      </section>
    );
  }

  // Visão principal: Meus eventos (Criei | Participei)
  return (
    <section className="app-shell app-shell--narrow" aria-label="Meus eventos">
      <header className="app-head">
        <div>
          <h1 style={{ fontSize: 'clamp(28px, 3.8vw, 40px)' }}>Meus eventos</h1>
          <p>
            Conectado como <strong>{user?.displayName || user?.email}</strong>.
          </p>
        </div>
        <button
          type="button"
          className="btn btn--sm"
          onClick={() => {
            setSelectedEvent(null);
            setImportDraft(null);
            setWizardInitialStep(0);
            setMode('wizard');
          }}
        >
          Planejar novo evento
        </button>
      </header>

      <div className="r9-view-tabs" role="tablist" aria-label="Filtrar eventos">
        <button
          type="button"
          role="tab"
          className="r9-view-tab"
          aria-selected={listScope === 'created'}
          onClick={() => setListScope('created')}
        >
          Criei ({events.length})
        </button>
        <button
          type="button"
          role="tab"
          className="r9-view-tab"
          aria-selected={listScope === 'participated'}
          onClick={() => setListScope('participated')}
        >
          Participei ({participations.length})
        </button>
      </div>

      {error && (
        <div className="alert alert--error" role="alert" style={{ marginBottom: '16px' }}>
          {error}
        </div>
      )}

      {listScope === 'created' ? (
        <div className="stack">
          {events.length === 0 ? (
            <div className="card stack" style={{ alignItems: 'flex-start' }}>
              <h2>Seu primeiro evento começa aqui</h2>
              <p className="small">
                Use o assistente guiado para montar cardápio, compras, convite e recepção no seu
                ritmo — você pode pular qualquer etapa.
              </p>
              <div className="actions-row">
                <button
                  type="button"
                  className="btn"
                  onClick={() => {
                    setSelectedEvent(null);
                    setWizardInitialStep(0);
                    setMode('wizard');
                  }}
                >
                  Começar assistente guiado
                </button>
                <a className="btn btn--outline" href="/calculadora-de-festa">
                  Calculadora rápida
                </a>
              </div>
            </div>
          ) : (
            events.map((ev) => (
              <article key={ev.id} className="card r9-event-card-row">
                <img
                  className="r8-event-thumb r8-event-thumb--sm"
                  src="/images/party-cover.webp"
                  alt=""
                  width={72}
                  height={72}
                />
                <div style={{ flex: '1 1 200px', minWidth: 0 }}>
                  <h2 style={{ fontSize: '19px' }}>{ev.title}</h2>
                  <small>
                    {formatEventDatePtBr(ev.eventDate)} · {ev.estimatedAdults + ev.estimatedKids}{' '}
                    previstos · {ev.hasPlan ? `plano v${ev.planVersion ?? 1}` : 'sem cardápio'}
                  </small>
                </div>
                <div className="r9-event-card-actions">
                  <button
                    type="button"
                    className="btn btn--sm"
                    onClick={() => {
                      setSelectedEvent(ev);
                      setSection('hub');
                      setMode('dashboard');
                    }}
                  >
                    Gerenciar
                  </button>
                  <a
                    className="btn btn--mint btn--sm"
                    href={`/recepcao?eventId=${encodeURIComponent(ev.id)}`}
                  >
                    <QrCode size={14} aria-hidden="true" />
                    Iniciar recepção
                  </a>
                </div>
              </article>
            ))
          )}
        </div>
      ) : (
        <div className="stack">
          {participations.length === 0 ? (
            <div className="card stack" style={{ alignItems: 'flex-start' }}>
              <h2>Nenhum convite salvo ainda</h2>
              <p className="small">
                Quando você confirmar presença em um convite do Festi, clique em &ldquo;Guardar em
                Meus eventos&rdquo; para acompanhar data, local e baixar seu QR Code aqui.
              </p>
            </div>
          ) : (
            participations.map((p) => (
              <article key={p.groupId} className="card r9-participation-card">
                <div className="row-between">
                  <div>
                    <h2 style={{ fontSize: '19px' }}>{p.eventTitle}</h2>
                    <small>
                      {formatEventDatePtBr(p.eventDate)}
                      {p.location ? ` · ${p.location}` : ''}
                    </small>
                  </div>
                  <span className="pill pill--mint">Confirmado</span>
                </div>

                <div className="r9-member-chip-list">
                  {p.members.map((m) => (
                    <span key={m.id} className="r9-member-chip">
                      {m.name} · {m.status === 'confirmed' ? 'Vou' : 'Não vou'}
                    </span>
                  ))}
                </div>

                <div className="actions-row">
                  {p.passes.length > 0 && (
                    <button
                      type="button"
                      className="btn btn--sm"
                      onClick={() => setSelectedParticipation(p)}
                    >
                      <Ticket size={15} aria-hidden="true" />
                      Ver meu convite / QR
                    </button>
                  )}
                  {p.invitePublicToken && (
                    <a
                      className="btn btn--outline btn--sm"
                      href={`/convite?t=${encodeURIComponent(p.invitePublicToken)}`}
                    >
                      Abrir convite
                    </a>
                  )}
                </div>
              </article>
            ))
          )}
        </div>
      )}

      <div className="wizard-foot" style={{ marginTop: '28px' }}>
        <a className="btn btn--outline btn--sm" href="/meus-planejamentos">
          Rascunhos locais
        </a>
        <button type="button" className="btn btn--outline btn--sm" onClick={handleLogout}>
          Sair da conta
        </button>
      </div>

      {selectedParticipation && (
        <div className="modal-backdrop" role="dialog" aria-modal="true">
          <div
            className="modal-panel"
            style={{ width: 'min(760px, 100%)', maxHeight: '88vh', overflow: 'auto' }}
          >
            <div className="row-between">
              <h2 style={{ fontSize: '20px' }}>{selectedParticipation.eventTitle}</h2>
              <button
                type="button"
                className="btn btn--outline btn--sm"
                onClick={() => setSelectedParticipation(null)}
              >
                Fechar
              </button>
            </div>
            <div className="r7-pass-grid">
              {selectedParticipation.passes.map((pass) => (
                <QrPassCard key={pass.guestId} pass={pass} />
              ))}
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
