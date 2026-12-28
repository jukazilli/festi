import { useCallback, useRef, useState } from 'react';
import { Gift, QrCode } from 'lucide-react';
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
import { WizardShell } from '../ui/WizardShell';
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
  'Extras',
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

  // Estado sincronizado da Etapa 2 (Cardápio) e callback de salvar da Etapa 4 (Convite)
  const menuPlanRef = useRef<PartyPlan | null>(null);
  const saveInviteRef = useRef<(() => Promise<boolean>) | null>(null);

  const handleMenuPlanChange = useCallback((plan: PartyPlan) => {
    menuPlanRef.current = plan;
  }, []);

  const handleRegisterInviteSave = useCallback((fn: (() => Promise<boolean>) | null) => {
    saveInviteRef.current = fn;
  }, []);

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
    onToast('Evento criado! Continue pelas etapas ou pule o que preferir.');
    setStep(importDraft ? 2 : 1);
  }

  async function handleContinueStep2() {
    if (!event) return;
    const plan = menuPlanRef.current;
    const activeCount = plan ? plan.items.filter((i) => !i.archived).length : 0;
    if (!plan || activeCount === 0) {
      setStep(2);
      return;
    }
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

  async function handleContinueStep4() {
    setError('');
    if (!saveInviteRef.current) {
      setStep(4);
      return;
    }
    setSaving(true);
    const ok = await saveInviteRef.current();
    setSaving(false);
    if (ok) {
      setStep(4);
    }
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

  const isNarrow = step === 0 || step === 4;

  const footerLeft =
    step === 0 ? (
      <button type="button" className="btn btn--outline" onClick={onCancel}>
        Cancelar
      </button>
    ) : (
      <button
        type="button"
        className="btn btn--outline"
        disabled={saving}
        onClick={() => {
          setError('');
          setStep((s) => Math.max(0, s - 1));
        }}
      >
        Voltar
      </button>
    );

  const footerRight =
    step === 0 ? (
      <button type="submit" form="festi-wizard-step1" className="btn" disabled={saving}>
        {saving ? 'Salvando...' : event ? 'Continuar' : 'Criar evento e continuar'}
      </button>
    ) : step === 1 ? (
      <>
        <button type="button" className="link-btn" disabled={saving} onClick={() => setStep(2)}>
          Pular esta etapa
        </button>
        <button
          type="button"
          className="btn"
          disabled={saving}
          onClick={() => void handleContinueStep2()}
        >
          {saving ? 'Salvando...' : 'Continuar'}
        </button>
      </>
    ) : step === 2 ? (
      <>
        <button type="button" className="link-btn" onClick={() => setStep(3)}>
          Pular esta etapa
        </button>
        <button type="button" className="btn" onClick={() => setStep(3)}>
          Continuar
        </button>
      </>
    ) : step === 3 ? (
      <>
        <button type="button" className="link-btn" disabled={saving} onClick={() => setStep(4)}>
          Pular esta etapa
        </button>
        <button
          type="button"
          className="btn"
          disabled={saving}
          onClick={() => void handleContinueStep4()}
        >
          {saving ? 'Salvando...' : 'Continuar'}
        </button>
      </>
    ) : (
      <button
        type="button"
        className="btn"
        disabled={saving}
        onClick={() => void handleFinishStep5()}
      >
        {saving ? 'Finalizando...' : 'Concluir e abrir painel'}
      </button>
    );

  return (
    <WizardShell
      ariaLabel="Assistente guiado de festa"
      steps={WIZARD_STEPS}
      currentStep={step}
      narrow={isNarrow}
      canJumpToStep={(idx) => Boolean(event) || idx === 0}
      onStepClick={(idx) => {
        if (Boolean(event) || idx === 0) {
          setError('');
          setStep(idx);
        }
      }}
      topRightAction={
        <button type="button" className="link-btn" onClick={onCancel}>
          Meus eventos
        </button>
      }
      footerLeft={footerLeft}
      footerRight={footerRight}
    >
      {error && (
        <div className="alert alert--error" role="alert" style={{ marginBottom: '20px' }}>
          {error}
        </div>
      )}

      {/* Etapa 1: Dados do evento */}
      {step === 0 && (
        <form
          id="festi-wizard-step1"
          className="stack"
          style={{ gap: '20px' }}
          onSubmit={handleStep1Submit}
          noValidate
        >
          <div className="r10-wizard-heading" style={{ marginBottom: '4px' }}>
            <h1>Vamos começar pelo evento</h1>
            <p>Depois você decide quais etapas configurar agora e quais pular.</p>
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
        </form>
      )}

      {/* Etapa 2: Cardápio (embutido, sem stepper nem rodapé interno) */}
      {step === 1 && event && (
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
          onPlanChange={handleMenuPlanChange}
        />
      )}

      {/* Etapa 3: Compras e orçamento (embutido, sem rodapé duplicado) */}
      {step === 2 && event && (
        <PlannerWorkspaceApp embeddedEventId={event.id} initialTab="shopping" />
      )}

      {/* Etapa 4: Convite digital (embutido, tela única, zero wizard dentro de wizard) */}
      {step === 3 && event && (
        <InviteEditorPanel
          embedded
          event={event}
          onUnauthorized={onUnauthorized}
          onToast={onToast}
          onRegisterSave={handleRegisterInviteSave}
        />
      )}

      {/* Etapa 5: Extras opcionais */}
      {step === 4 && event && (
        <div className="stack" style={{ gap: '20px' }}>
          <div className="r10-wizard-heading" style={{ marginBottom: '4px' }}>
            <h1>Recursos extras (opcionais)</h1>
            <p>Ative agora o que fizer sentido. Você poderá ajustar tudo no painel depois.</p>
          </div>

          <div className="r10-option-grid">
            <label className={`r10-option-card ${enableGifts ? 'r10-option-card--selected' : ''}`}>
              <span className="r9-hub-card__icon" aria-hidden="true">
                <Gift size={22} />
              </span>
              <div style={{ flex: 1, minWidth: 0 }}>
                <strong>Lista de presentes</strong>
                <small style={{ display: 'block', marginTop: '4px' }}>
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
              className={`r10-option-card ${enableAccessQr ? 'r10-option-card--selected' : ''}`}
            >
              <span className="r9-hub-card__icon" aria-hidden="true">
                <QrCode size={22} />
              </span>
              <div style={{ flex: 1, minWidth: 0 }}>
                <strong>Entrada com QR Code</strong>
                <small style={{ display: 'block', marginTop: '4px' }}>
                  Passes individuais sem dados pessoais para validar em &ldquo;Iniciar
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
          </div>
        </div>
      )}
    </WizardShell>
  );
}
