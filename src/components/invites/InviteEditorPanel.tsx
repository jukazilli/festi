import { useCallback, useEffect, useState } from 'react';
import { Copy, ExternalLink, RefreshCw } from 'lucide-react';
import type { FestiEvent } from '../../domain/events';
import {
  INVITE_THEMES,
  INVITE_THEME_META,
  isDeadlineExpired,
  type FestiInvite,
  type InviteTheme,
} from '../../domain/invites';
import {
  getRemoteInvite,
  rotateRemoteInviteToken,
  saveRemoteInvite,
} from '../../infrastructure/apiClient';
import { InvitePreviewCard } from './InvitePreviewCard';
import { ThemeIcon } from './ThemeIcon';
import { CollapsibleSection } from '../ui/CollapsibleSection';
import { WizardShell } from '../ui/WizardShell';

const INVITE_STEPS = ['Informações', 'Tema visual', 'Compartilhar'] as const;

interface InviteEditorPanelProps {
  readonly event: FestiEvent;
  readonly onUnauthorized: () => void;
  readonly onToast: (msg: string) => void;
  readonly onOpenGuests?: () => void;
  readonly onBackToHub?: () => void;
  readonly embedded?: boolean;
  readonly onRegisterSave?: (fn: (() => Promise<boolean>) | null) => void;
}

export function InviteEditorPanel({
  event,
  onUnauthorized,
  onToast,
  onOpenGuests,
  onBackToHub,
  embedded = false,
  onRegisterSave,
}: InviteEditorPanelProps) {
  const [step, setStep] = useState<0 | 1 | 2>(0);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [rotating, setRotating] = useState(false);
  const [showRotateConfirm, setShowRotateConfirm] = useState(false);
  const [error, setError] = useState('');
  const [invite, setInvite] = useState<FestiInvite | null>(null);
  const [sharePath, setSharePath] = useState<string | null>(null);

  const [title, setTitle] = useState(event.title);
  const [message, setMessage] = useState('Vamos celebrar juntos! Confirme sua presença.');
  const [location, setLocation] = useState(event.location);
  const [eventDate, setEventDate] = useState(event.eventDate ?? '');
  const [rsvpDeadline, setRsvpDeadline] = useState(event.rsvpDeadline ?? '');
  const [rsvpClosed, setRsvpClosed] = useState(false);
  const [theme, setTheme] = useState<InviteTheme>(event.kind === 'wedding' ? 'romance' : 'party');
  const [maxGuests, setMaxGuests] = useState('6');

  useEffect(() => {
    let active = true;
    setLoading(true);
    getRemoteInvite(event.id).then((res) => {
      if (!active) return;
      if (!res.ok) {
        if (res.kind === 'unauthorized') {
          onUnauthorized();
          return;
        }
        setError(res.message);
        setLoading(false);
        return;
      }
      if (res.value.invite) {
        const inv = res.value.invite;
        setInvite(inv);
        setSharePath(res.value.sharePath);
        setTitle(inv.title);
        setMessage(inv.message);
        setLocation(inv.location);
        setEventDate(inv.eventDate ?? '');
        setRsvpDeadline(inv.rsvpDeadline ?? '');
        setRsvpClosed(inv.rsvpClosed);
        setTheme(inv.theme);
        setMaxGuests(String(inv.maxGuestsPerGroup));
        setStep(2);
      } else {
        setTitle(res.value.eventDefaults.title);
        setLocation(res.value.eventDefaults.location);
        setEventDate(res.value.eventDefaults.eventDate ?? '');
        setRsvpDeadline(res.value.eventDefaults.rsvpDeadline ?? '');
      }
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [event.id, onUnauthorized]);

  const persistInvite = useCallback(
    async (overrides?: { readonly rsvpClosed?: boolean }): Promise<boolean> => {
      setError('');
      const limit = Number(maxGuests);
      if (!title.trim()) {
        setError('Informe o nome do evento para o convite.');
        return false;
      }
      if (!Number.isInteger(limit) || limit < 1 || limit > 30) {
        setError('Informe um limite de 1 a 30 pessoas por confirmação.');
        return false;
      }
      if (rsvpDeadline && eventDate && rsvpDeadline > eventDate) {
        setError('O prazo de confirmação não pode ser depois da data do evento.');
        return false;
      }
      const nextClosed = overrides?.rsvpClosed ?? rsvpClosed;
      if (!nextClosed && rsvpDeadline && isDeadlineExpired(rsvpDeadline, event.timezone)) {
        setError(
          'O prazo de confirmação já encerrou. Altere ou limpe a data limite antes de reabrir.',
        );
        return false;
      }

      setSaving(true);
      const res = await saveRemoteInvite(event.id, {
        title: title.trim(),
        message: message.trim(),
        location: location.trim(),
        eventDate: eventDate || null,
        rsvpDeadline: rsvpDeadline || null,
        rsvpClosed: nextClosed,
        theme,
        maxGuestsPerGroup: limit,
      });
      setSaving(false);

      if (!res.ok) {
        if (res.kind === 'unauthorized') {
          onUnauthorized();
          return false;
        }
        setError(res.message);
        return false;
      }

      setInvite(res.value.invite);
      setSharePath(res.value.sharePath);
      setRsvpClosed(res.value.invite.rsvpClosed);
      onToast('Convite salvo com sucesso.');
      return true;
    },
    [
      event.id,
      event.timezone,
      eventDate,
      location,
      maxGuests,
      message,
      onToast,
      onUnauthorized,
      rsvpClosed,
      rsvpDeadline,
      theme,
      title,
    ],
  );

  useEffect(() => {
    if (!embedded || !onRegisterSave) return;
    onRegisterSave(() => persistInvite());
    return () => {
      onRegisterSave(null);
    };
  }, [embedded, onRegisterSave, persistInvite]);

  async function handleNext() {
    if (step === 0) {
      if (!title.trim()) {
        setError('Informe o nome do evento.');
        return;
      }
      const limit = Number(maxGuests);
      if (!Number.isInteger(limit) || limit < 1 || limit > 30) {
        setError('Informe um limite de 1 a 30 pessoas.');
        return;
      }
      if (rsvpDeadline && eventDate && rsvpDeadline > eventDate) {
        setError('O prazo de confirmação não pode ser depois da data do evento.');
        return;
      }
      setError('');
      setStep(1);
      return;
    }
    if (step === 1) {
      const ok = await persistInvite();
      if (ok) setStep(2);
    }
  }

  async function handleRotateToken() {
    setRotating(true);
    setError('');
    const res = await rotateRemoteInviteToken(event.id);
    setRotating(false);
    setShowRotateConfirm(false);
    if (!res.ok) {
      if (res.kind === 'unauthorized') {
        onUnauthorized();
        return;
      }
      setError(res.message);
      return;
    }
    setInvite(res.value.invite);
    setSharePath(res.value.sharePath);
    onToast('Novo link gerado. O link anterior foi desativado.');
  }

  const fullShareUrl =
    typeof window !== 'undefined' && sharePath ? `${window.location.origin}${sharePath}` : '';

  async function handleCopyLink() {
    if (!fullShareUrl) return;
    try {
      await navigator.clipboard.writeText(fullShareUrl);
      onToast('Link do convite copiado.');
    } catch {
      onToast('Selecione e copie o link manualmente.');
    }
  }

  if (loading) {
    return embedded ? (
      <div className="card">
        <p>Carregando convite...</p>
      </div>
    ) : (
      <section className="r10-wizard" aria-label="Convite digital">
        <div className="r10-wizard-body">
          <div className="card" style={{ boxShadow: 'none' }}>
            <p>Carregando convite...</p>
          </div>
        </div>
      </section>
    );
  }

  const parsedLimit = Number.isInteger(Number(maxGuests)) ? Number(maxGuests) : 6;
  const expired = Boolean(rsvpDeadline && isDeadlineExpired(rsvpDeadline, event.timezone));

  // Modo embutido R10: tela única limpa sem stepper, rodapé ou card duplicado
  if (embedded) {
    return (
      <div className="stack">
        <div className="r10-wizard-heading" style={{ marginBottom: '4px' }}>
          <h1>Personalize seu convite digital</h1>
          <p>Ao clicar em continuar, salvamos seu convite e geramos o link para compartilhar.</p>
        </div>

        {error && (
          <div className="alert alert--error" role="alert">
            {error}
          </div>
        )}

        <div className="mod-two">
          <div className="stack">
            <div className="field">
              <label htmlFor="inv-title">Nome do evento</label>
              <input
                id="inv-title"
                type="text"
                maxLength={120}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Aniversário da Lia"
              />
            </div>

            <div className="form-grid">
              <div className="field">
                <label htmlFor="inv-date">Data do evento</label>
                <input
                  id="inv-date"
                  type="date"
                  value={eventDate}
                  onChange={(e) => setEventDate(e.target.value)}
                />
              </div>
              <div className="field">
                <label htmlFor="inv-deadline">Prazo para confirmar</label>
                <input
                  id="inv-deadline"
                  type="date"
                  value={rsvpDeadline}
                  max={eventDate || undefined}
                  onChange={(e) => setRsvpDeadline(e.target.value)}
                />
              </div>
            </div>

            <div className="form-grid">
              <div className="field">
                <label htmlFor="inv-location">Local (opcional)</label>
                <input
                  id="inv-location"
                  type="text"
                  maxLength={200}
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  placeholder="Salão, casa ou referência"
                />
              </div>
              <div className="field">
                <label htmlFor="inv-limit">Máximo por confirmação</label>
                <input
                  id="inv-limit"
                  type="number"
                  min={1}
                  max={30}
                  value={maxGuests}
                  onChange={(e) => setMaxGuests(e.target.value)}
                />
              </div>
            </div>

            <div className="field">
              <label htmlFor="inv-message">Sua mensagem</label>
              <textarea
                id="inv-message"
                maxLength={600}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
              />
            </div>

            <div className="stack" style={{ gap: '8px' }}>
              <span style={{ fontSize: '14px', fontWeight: 800 }}>Estilo visual</span>
              <div className="theme-grid">
                {INVITE_THEMES.map((key) => {
                  const meta = INVITE_THEME_META[key];
                  return (
                    <button
                      key={key}
                      type="button"
                      className="theme-tile"
                      aria-pressed={theme === key}
                      onClick={() => setTheme(key)}
                    >
                      <span className={`theme-art theme-${key}`} aria-hidden="true">
                        {key !== 'photo' ? (
                          <span className="r9-theme-icon-badge">
                            <ThemeIcon theme={key} size={22} />
                          </span>
                        ) : null}
                      </span>
                      <strong>{meta.label}</strong>
                      <small>{meta.subtitle}</small>
                    </button>
                  );
                })}
              </div>
            </div>

            {fullShareUrl && (
              <div className="r8-share-row">
                <input
                  id="invite-share-url"
                  type="text"
                  readOnly
                  aria-label="Link público do convite"
                  value={fullShareUrl}
                />
                <button type="button" className="btn btn--outline btn--sm" onClick={handleCopyLink}>
                  <Copy size={14} aria-hidden="true" />
                  Copiar link
                </button>
                <a
                  className="btn btn--outline btn--sm"
                  href={sharePath ?? '#'}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <ExternalLink size={14} aria-hidden="true" />
                  Abrir
                </a>
              </div>
            )}
          </div>

          <div className="mod-preview">
            <InvitePreviewCard
              title={title}
              message={message}
              location={location}
              eventDate={eventDate || null}
              rsvpDeadline={rsvpDeadline || null}
              theme={theme}
              maxGuestsPerGroup={parsedLimit}
            />
          </div>
        </div>
      </div>
    );
  }

  const standaloneBackAction =
    step === 0 ? (
      onBackToHub ? (
        <button type="button" className="btn btn--outline btn--sm" onClick={onBackToHub}>
          Voltar
        </button>
      ) : null
    ) : step === 1 ? (
      <button
        type="button"
        className="btn btn--outline btn--sm"
        disabled={saving}
        onClick={() => {
          setError('');
          setStep(0);
        }}
      >
        Voltar
      </button>
    ) : (
      <button
        type="button"
        className="btn btn--outline btn--sm"
        onClick={onBackToHub ?? (() => setStep(1))}
      >
        Voltar ao painel
      </button>
    );

  const standalonePrimaryAction =
    step < 2 ? (
      <button type="button" className="btn btn--sm" disabled={saving} onClick={handleNext}>
        {saving ? 'Salvando...' : step === 1 ? 'Salvar e ver link' : 'Continuar'}
      </button>
    ) : onOpenGuests ? (
      <button type="button" className="btn btn--sm" onClick={onOpenGuests}>
        Ver convidados
      </button>
    ) : null;

  return (
    <>
      <WizardShell
        ariaLabel="Convite digital"
        steps={INVITE_STEPS}
        currentStep={step}
        canJumpToStep={(idx) => Boolean(invite) || idx <= step}
        onStepClick={(idx) => {
          if (Boolean(invite) || idx <= step) {
            setError('');
            setStep(idx as 0 | 1 | 2);
          }
        }}
        backAction={standaloneBackAction}
        primaryAction={standalonePrimaryAction}
      >
        <div className="r10-wizard-heading">
          <div className="row-between" style={{ alignItems: 'center', gap: '10px' }}>
            <h1>Convite digital</h1>
            {invite && (
              <span
                className={`pill ${invite.rsvpClosed || expired ? 'pill--warn' : 'pill--mint'}`}
              >
                {invite.rsvpClosed
                  ? 'Confirmações encerradas'
                  : expired
                    ? 'Prazo vencido'
                    : 'Aceitando respostas'}
              </span>
            )}
          </div>
          <p>
            {step === 0 && 'Defina os dados e a mensagem que seus convidados vão ver.'}
            {step === 1 && 'Escolha o visual que combina com a sua celebração.'}
            {step === 2 &&
              'Compartilhe este link com seus convidados. Eles confirmam presença sem precisar criar conta.'}
          </p>
        </div>

        {error && (
          <div className="alert alert--error" role="alert" style={{ marginBottom: '18px' }}>
            {error}
          </div>
        )}

        <div className="mod-two">
          <div className="stack">
            {step === 0 && (
              <>
                <div className="field">
                  <label htmlFor="inv-title">Nome do evento</label>
                  <input
                    id="inv-title"
                    type="text"
                    maxLength={120}
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="Aniversário da Lia"
                  />
                </div>
                <div className="form-grid">
                  <div className="field">
                    <label htmlFor="inv-date">Data do evento</label>
                    <input
                      id="inv-date"
                      type="date"
                      value={eventDate}
                      onChange={(e) => setEventDate(e.target.value)}
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="inv-deadline">Prazo para confirmar</label>
                    <input
                      id="inv-deadline"
                      type="date"
                      value={rsvpDeadline}
                      max={eventDate || undefined}
                      onChange={(e) => setRsvpDeadline(e.target.value)}
                    />
                    <small className="field-hint">
                      Válido até o fim do dia ({event.timezone}).
                    </small>
                  </div>
                </div>
                <div className="field">
                  <label htmlFor="inv-location">Local (opcional)</label>
                  <input
                    id="inv-location"
                    type="text"
                    maxLength={200}
                    value={location}
                    onChange={(e) => setLocation(e.target.value)}
                    placeholder="Salão, endereço ou referência"
                  />
                </div>
                <div className="field">
                  <label htmlFor="inv-message">Sua mensagem</label>
                  <textarea
                    id="inv-message"
                    maxLength={600}
                    value={message}
                    onChange={(e) => setMessage(e.target.value)}
                  />
                </div>
                <div className="field">
                  <label htmlFor="inv-limit">Máximo de pessoas por confirmação</label>
                  <input
                    id="inv-limit"
                    type="number"
                    min={1}
                    max={30}
                    value={maxGuests}
                    onChange={(e) => setMaxGuests(e.target.value)}
                  />
                </div>
              </>
            )}

            {step === 1 && (
              <div className="theme-grid">
                {INVITE_THEMES.map((key) => {
                  const meta = INVITE_THEME_META[key];
                  return (
                    <button
                      key={key}
                      type="button"
                      className="theme-tile"
                      aria-pressed={theme === key}
                      onClick={() => setTheme(key)}
                    >
                      <span className={`theme-art theme-${key}`} aria-hidden="true">
                        {key !== 'photo' ? (
                          <span className="r9-theme-icon-badge">
                            <ThemeIcon theme={key} size={22} />
                          </span>
                        ) : null}
                      </span>
                      <strong>{meta.label}</strong>
                      <small>{meta.subtitle}</small>
                    </button>
                  );
                })}
              </div>
            )}

            {step === 2 && (
              <div className="stack">
                {fullShareUrl ? (
                  <>
                    <div className="r8-share-row">
                      <input
                        id="invite-share-url"
                        type="text"
                        readOnly
                        aria-label="Link público do convite"
                        value={fullShareUrl}
                      />
                      <button type="button" className="btn btn--sm" onClick={handleCopyLink}>
                        <Copy size={15} aria-hidden="true" />
                        Copiar link
                      </button>
                    </div>
                    <div className="actions-row">
                      <a
                        className="btn btn--mint btn--sm"
                        href={`https://wa.me/?text=${encodeURIComponent(
                          `Você está convidado para ${title}! Confirme sua presença aqui: ${fullShareUrl}`,
                        )}`}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        Enviar por WhatsApp
                      </a>
                      <a
                        className="btn btn--outline btn--sm"
                        href={sharePath ?? '#'}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        <ExternalLink size={15} aria-hidden="true" />
                        Visualizar convite
                      </a>
                    </div>
                  </>
                ) : (
                  <div>
                    <button
                      type="button"
                      className="btn"
                      disabled={saving}
                      onClick={() => persistInvite()}
                    >
                      Gerar link de convite
                    </button>
                  </div>
                )}

                <CollapsibleSection label="Configurações do link" variant="card">
                  <div className="row-between">
                    <div>
                      <strong>Receber confirmações</strong>
                      <small style={{ display: 'block' }}>
                        {rsvpClosed
                          ? 'Encerrado manualmente pelo organizador.'
                          : expired
                            ? 'Prazo vencido — estenda ou limpe a data em Informações para reabrir.'
                            : 'Aberto para novas confirmações.'}
                      </small>
                    </div>
                    <button
                      type="button"
                      className="btn btn--outline btn--sm"
                      disabled={saving}
                      onClick={() => persistInvite({ rsvpClosed: !rsvpClosed })}
                    >
                      {rsvpClosed ? 'Reabrir' : 'Encerrar'}
                    </button>
                  </div>
                  {invite && (
                    <div className="row-between">
                      <div>
                        <strong>Substituir link</strong>
                        <small style={{ display: 'block' }}>
                          Desativa o link anterior e gera um novo endereço.
                        </small>
                      </div>
                      <button
                        type="button"
                        className="btn btn--outline btn--sm"
                        onClick={() => setShowRotateConfirm(true)}
                      >
                        <RefreshCw size={14} aria-hidden="true" />
                        Regenerar link
                      </button>
                    </div>
                  )}
                </CollapsibleSection>
              </div>
            )}
          </div>

          <div className="mod-preview">
            <InvitePreviewCard
              title={title}
              message={message}
              location={location}
              eventDate={eventDate || null}
              rsvpDeadline={rsvpDeadline || null}
              theme={theme}
              maxGuestsPerGroup={parsedLimit}
            />
          </div>
        </div>
      </WizardShell>

      {showRotateConfirm && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="rotate-token-title"
        >
          <div className="modal-panel">
            <h2 id="rotate-token-title" style={{ fontSize: '22px' }}>
              Regenerar link do convite?
            </h2>
            <p className="small">
              O link anterior deixará de funcionar imediatamente. Os convidados que já confirmaram
              continuam salvos na sua lista.
            </p>
            <div className="modal-foot">
              <button
                type="button"
                className="btn btn--outline"
                onClick={() => setShowRotateConfirm(false)}
              >
                Cancelar
              </button>
              <button
                type="button"
                className="btn btn--danger"
                disabled={rotating}
                onClick={handleRotateToken}
              >
                {rotating ? 'Gerando...' : 'Desativar antigo e gerar novo'}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
