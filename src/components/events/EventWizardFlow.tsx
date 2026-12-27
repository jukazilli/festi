import { useState } from 'react';
import { ArrowLeft, Check, Gift, QrCode } from 'lucide-react';
import { validateCreateEventInput, type FestiEvent } from '../../domain/events';
import {
  createEmptyPlan,
  createId,
  DOMAIN_LIMITS,
  type EventType,
  type PartyPlan,
} from '../../domain/planning';
import {
  createRemoteEvent,
  saveHostGiftList,
  saveRemoteEventPlan,
  toggleAdmissionControl,
} from '../../infrastructure/apiClient';
import { PartyCalculatorApp } from '../calculator/PartyCalculatorApp';
import { InviteEditorPanel } from '../invites/InviteEditorPanel';
import { PlannerWorkspaceApp } from '../workspace/PlannerWorkspaceApp';

const EVENT_TYPES: readonly EventType[] = [
  'Aniversário',
  'Chá de bebê',
  'Confraternização',
  'Churrasco',
  'Casamento',
  'Outro',
];

const WIZARD_STEPS = [
  'O evento',
  'Cardápio',
  'Compras e orçamento',
  'Convite digital',
  'Presentes e entrada',
] as const;

interface EventWizardFlowProps {
  readonly existingEvent?: FestiEvent | null;
  readonly importDraft?: PartyPlan | null;
  readonly initialStep?: number;
  readonly onCancel: () => void;
  readonly onUnauthorized: () => void;
  readonly onToast: (msg: string) => void;
  readonly onComplete: (event: FestiEvent) => void;
}

export function EventWizardFlow({
  existingEvent = null,
  importDraft = null,
  initialStep = 0,
  onCancel,
  onUnauthorized,
  onToast,
  onComplete,
}: EventWizardFlowProps) {
  const [step, setStep] = useState<number>(existingEvent ? Math.max(0, initialStep) : 0);
  const [event, setEvent] = useState<FestiEvent | null>(existingEvent);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  // Etapa 1 — O evento
  const [title, setTitle] = useState(existingEvent?.title ?? importDraft?.title ?? '');
  const [eventType, setEventType] = useState<EventType>(
    existingEvent?.eventType ?? importDraft?.eventType ?? 'Aniversário',
  );
  const [eventDate, setEventDate] = useState(
    existingEvent?.eventDate ?? importDraft?.eventDate ?? '',
  );
  const [rsvpDeadline, setRsvpDeadline] = useState(existingEvent?.rsvpDeadline ?? '');
  const [location, setLocation] = useState(existingEvent?.location ?? '');
  const [adults, setAdults] = useState(
    String(existingEvent?.estimatedAdults ?? importDraft?.adults ?? 15),
  );
  const [kids, setKids] = useState(String(existingEvent?.estimatedKids ?? importDraft?.kids ?? 0));
  const [idemKey] = useState(() => createId());

  // Etapa 5 — Opcionais
  const [enableGifts, setEnableGifts] = useState(false);
  const [enableAccessQr, setEnableAccessQr] = useState(
    existingEvent?.accessControlEnabled ?? false,
  );

  async function handleStep1Submit(e: React.SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    setError('');
    if (event) {
      setStep(importDraft ? 2 : 1);
      return;
    }

    const validation = validateCreateEventInput({
      kind: eventType === 'Casamento' ? 'wedding' : 'party',
      title,
      eventType,
      eventDate: eventDate || null,
      rsvpDeadline: rsvpDeadline || null,
      location,
      estimatedAdults: Number(adults),
      estimatedKids: Number(kids || '0'),
      idempotencyKey: idemKey,
      ...(importDraft ? { initialPlan: importDraft } : {}),
    });
    if (!validation.ok) {
      setError(validation.message);
      return;
    }

    setSaving(true);
    const res = await createRemoteEvent(validation.value);
    setSaving(false);
    if (!res.ok) {
      if (res.kind === 'unauthorized') {
        onUnauthorized();
        return;
      }
      setError(res.message);
      return;
    }
    setEvent(res.value.event);
    onToast('Evento criado! Continue pelas etapas opcionais ou pule o que preferir.');
    setStep(importDraft ? 2 : 1);
  }

  async function handleSaveMenuFromStep2(plan: PartyPlan) {
    if (!event) return;
    setSaving(true);
    setError('');
    const res = await saveRemoteEventPlan(event.id, {
      expectedVersion: event.planVersion,
      countSource: 'estimated',
      plan: { ...plan, id: event.id, title: event.title },
    });
    setSaving(false);
    if (!res.ok) {
      if (res.kind === 'unauthorized') {
        onUnauthorized();
        return;
      }
      setError(res.message);
      return;
    }
    setEvent((cur) => (cur ? { ...cur, hasPlan: true, planVersion: res.value.planVersion } : cur));
    onToast('Cardápio salvo no evento.');
    setStep(2);
  }

  async function handleFinishStep5() {
    if (!event) return;
    setSaving(true);
    setError('');
    let nextEvent = event;

    if (enableGifts) {
      const gRes = await saveHostGiftList(event.id, {
        title: `Lista de presentes · ${event.title}`,
        description: 'Escolha um item para reservar. Sem cobrança online.',
        isActive: true,
      });
      if (!gRes.ok && gRes.kind === 'unauthorized') {
        onUnauthorized();
        return;
      }
    }

    if (enableAccessQr !== event.accessControlEnabled) {
      const aRes = await toggleAdmissionControl(event.id, enableAccessQr);
      if (aRes.ok) {
        nextEvent = { ...nextEvent, accessControlEnabled: enableAccessQr };
      } else if (aRes.kind === 'unauthorized') {
        onUnauthorized();
        return;
      }
    }

    setSaving(false);
    onToast('Tudo pronto! Gerencie seu evento com tranquilidade.');
    onComplete(nextEvent);
  }

  const pct = Math.round(((step + 1) / WIZARD_STEPS.length) * 100);

  return (
    <section
      className={step === 2 ? 'app-shell' : 'app-shell app-shell--narrow'}
      aria-label="Assistente guiado de festa"
    >
      <div style={{ marginBottom: '12px' }}>
        <button type="button" className="link-btn" onClick={onCancel} style={{ gap: '6px' }}>
          <ArrowLeft size={16} aria-hidden="true" />
          Voltar para meus eventos
        </button>
      </div>

      <div className="wizard-bar">
        <span className="wizard-steps-label">
          Etapa {step + 1} de {WIZARD_STEPS.length} · {WIZARD_STEPS[step]}
        </span>
        {step > 0 && step < 4 && (
          <button type="button" className="link-btn" onClick={() => setStep((s) => s + 1)}>
            Pular esta etapa
          </button>
        )}
      </div>

      <div
        className="progress-track"
        role="progressbar"
        aria-label={`Progresso do assistente: etapa ${step + 1} de ${WIZARD_STEPS.length}`}
        aria-valuemin={1}
        aria-valuemax={WIZARD_STEPS.length}
        aria-valuenow={step + 1}
      >
        <span className="progress-fill" style={{ width: `${pct}%` }} />
      </div>

      <div className="r9-wizard-steps" aria-label="Etapas">
        {WIZARD_STEPS.map((label, idx) => {
          const canJump = Boolean(event) || idx === 0;
          const isActive = idx === step;
          const isDone = idx < step;
          return (
            <button
              key={label}
              type="button"
              disabled={!canJump}
              onClick={() => canJump && setStep(idx)}
              className={`r9-stepper-pill ${
                isActive ? 'r9-stepper-pill--active' : isDone ? 'r9-stepper-pill--done' : ''
              }`}
            >
              {isDone ? <Check size={13} aria-hidden="true" /> : <span>{idx + 1}</span>}
              <span>{label}</span>
            </button>
          );
        })}
      </div>

      {error && (
        <div className="alert alert--error" role="alert" style={{ marginBottom: '16px' }}>
          {error}
        </div>
      )}

      {/* Etapa 1: Dados do evento */}
      {step === 0 && (
        <form className="card wizard-card" onSubmit={handleStep1Submit} noValidate>
          <div>
            <h1 style={{ fontSize: 'clamp(24px, 3.6vw, 32px)' }}>Vamos começar pelo evento</h1>
            <p className="small" style={{ marginTop: '4px' }}>
              Depois você decide quais etapas configurar agora e quais deixar para depois.
            </p>
          </div>

          {importDraft && (
            <div className="alert alert--info">
              Cardápio importado da calculadora ({importDraft.items.length} item(ns) pronto(s) para
              o evento).
            </div>
          )}

          <div className="field">
            <label htmlFor="wiz-title">Nome do evento</label>
            <input
              id="wiz-title"
              type="text"
              maxLength={90}
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Ex.: Aniversário da Lia"
            />
          </div>

          <div className="form-grid">
            <div className="field">
              <label htmlFor="wiz-type">Tipo</label>
              <select
                id="wiz-type"
                value={eventType}
                onChange={(e) => setEventType(e.target.value as EventType)}
              >
                {EVENT_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="wiz-location">Local (opcional)</label>
              <input
                id="wiz-location"
                type="text"
                maxLength={120}
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                placeholder="Salão, casa ou referência"
              />
            </div>
          </div>

          <div className="form-grid">
            <div className="field">
              <label htmlFor="wiz-date">Data do evento</label>
              <input
                id="wiz-date"
                type="date"
                value={eventDate}
                onChange={(e) => setEventDate(e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="wiz-deadline">Prazo para confirmar (opcional)</label>
              <input
                id="wiz-deadline"
                type="date"
                value={rsvpDeadline}
                max={eventDate || undefined}
                onChange={(e) => setRsvpDeadline(e.target.value)}
              />
            </div>
          </div>

          <div className="form-grid">
            <div className="field">
              <label htmlFor="wiz-adults">Adultos previstos</label>
              <input
                id="wiz-adults"
                type="number"
                min={0}
                max={DOMAIN_LIMITS.MAX_GUESTS}
                value={adults}
                onChange={(e) => setAdults(e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="wiz-kids">Crianças previstas</label>
              <input
                id="wiz-kids"
                type="number"
                min={0}
                max={DOMAIN_LIMITS.MAX_GUESTS}
                value={kids}
                onChange={(e) => setKids(e.target.value)}
              />
            </div>
          </div>

          <div className="wizard-foot">
            <button type="button" className="btn btn--outline" onClick={onCancel}>
              Cancelar
            </button>
            <button type="submit" className="btn" disabled={saving}>
              {saving ? 'Salvando...' : event ? 'Continuar' : 'Criar evento e continuar'}
            </button>
          </div>
        </form>
      )}

      {/* Etapa 2: Cardápio e quantidades */}
      {step === 1 && event && (
        <div className="stack">
          <div className="card">
            <h2 style={{ fontSize: '22px' }}>Cardápio e quantidades</h2>
            <p className="small">
              Escolha o que vai servir para {event.estimatedAdults} adulto(s) e{' '}
              {event.estimatedKids} criança(s). Você pode pular e voltar quando quiser.
            </p>
          </div>
          <PartyCalculatorApp
            embedded
            initialPlan={createEmptyPlan({
              id: event.id,
              title: event.title,
              eventType: event.eventType,
              eventDate: event.eventDate,
              adults: event.estimatedAdults || 10,
              kids: event.estimatedKids || 0,
            })}
            onSaveToEvent={handleSaveMenuFromStep2}
            onSkip={() => setStep(2)}
          />
        </div>
      )}

      {/* Etapa 3: Lista de compras e orçamento (nativa dentro do assistente!) */}
      {step === 2 && event && (
        <PlannerWorkspaceApp
          embeddedEventId={event.id}
          initialTab="shopping"
          onSkipStep={() => setStep(3)}
          onFinishStep={() => setStep(3)}
        />
      )}

      {/* Etapa 4: Convite digital */}
      {step === 3 && event && (
        <div className="stack">
          <InviteEditorPanel
            event={event}
            onUnauthorized={onUnauthorized}
            onToast={onToast}
            onSkip={() => setStep(4)}
          />
          <div className="wizard-foot">
            <button type="button" className="btn btn--outline" onClick={() => setStep(2)}>
              Voltar
            </button>
            <button type="button" className="btn" onClick={() => setStep(4)}>
              Continuar para presentes e QR
            </button>
          </div>
        </div>
      )}

      {/* Etapa 5: Presentes e entrada (QR) */}
      {step === 4 && event && (
        <div className="card wizard-card">
          <div>
            <h2 style={{ fontSize: '24px' }}>Recursos extras (opcionais)</h2>
            <p className="small" style={{ marginTop: '4px' }}>
              Ative agora apenas o que fizer sentido para o seu evento. Você poderá ajustar tudo no
              painel depois.
            </p>
          </div>

          <label
            className="card r9-event-card-row"
            style={{ cursor: 'pointer', boxShadow: 'none' }}
          >
            <span className="r9-hub-card__icon" aria-hidden="true">
              <Gift size={22} />
            </span>
            <div style={{ flex: 1, minWidth: 0 }}>
              <strong>Ativar lista de presentes</strong>
              <small style={{ display: 'block' }}>
                Seus convidados reservam itens gratuitamente, sem pagamento online.
              </small>
            </div>
            <input
              type="checkbox"
              checked={enableGifts}
              onChange={(e) => setEnableGifts(e.target.checked)}
              style={{ width: '20px', height: '20px', accentColor: 'var(--brand)' }}
            />
          </label>

          <label
            className="card r9-event-card-row"
            style={{ cursor: 'pointer', boxShadow: 'none' }}
          >
            <span className="r9-hub-card__icon" aria-hidden="true">
              <QrCode size={22} />
            </span>
            <div style={{ flex: 1, minWidth: 0 }}>
              <strong>Controlar entrada com QR Code na recepção</strong>
              <small style={{ display: 'block' }}>
                Gera passes individuais sem dados pessoais para validar em &ldquo;Iniciar
                recepção&rdquo;.
              </small>
            </div>
            <input
              type="checkbox"
              checked={enableAccessQr}
              onChange={(e) => setEnableAccessQr(e.target.checked)}
              style={{ width: '20px', height: '20px', accentColor: 'var(--brand)' }}
            />
          </label>

          <div className="wizard-foot">
            <button type="button" className="btn btn--outline" onClick={() => setStep(3)}>
              Voltar
            </button>
            <button type="button" className="btn" disabled={saving} onClick={handleFinishStep5}>
              {saving ? 'Finalizando...' : 'Concluir e abrir painel'}
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
