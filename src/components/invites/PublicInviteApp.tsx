import { useEffect, useState } from 'react';
import { Check, Copy, Plus, Ticket, Trash2, UserPlus } from 'lucide-react';
import type { AccessPass } from '../../domain/admission';
import type { PublicInviteView, PublicRsvpMemberInput } from '../../domain/invites';
import { createId } from '../../domain/planning';
import {
  claimRsvpParticipation,
  fetchAuthMe,
  fetchPublicInvite,
  submitPublicRsvp,
} from '../../infrastructure/apiClient';
import { savePendingParticipationClaim } from '../../infrastructure/localDraftStore';
import { QrPassCard } from '../admission/QrPassCard';
import { InvitePreviewCard } from './InvitePreviewCard';

export function PublicInviteApp() {
  const [token, setToken] = useState<string>('');
  const [groupToken, setGroupToken] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [invite, setInvite] = useState<PublicInviteView | null>(null);
  const [loadError, setLoadError] = useState('');

  const [members, setMembers] = useState<PublicRsvpMemberInput[]>([
    { name: '', ageGroup: 'adult', status: 'confirmed' },
  ]);
  const [idempotencyKey] = useState<string>(() => createId());
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [ownPasses, setOwnPasses] = useState<readonly AccessPass[]>([]);
  const [receiptUrl, setReceiptUrl] = useState('');
  const [copied, setCopied] = useState(false);
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [claimState, setClaimState] = useState<'idle' | 'saving' | 'done' | 'error'>('idle');

  useEffect(() => {
    fetchAuthMe().then((res) => {
      if (res.ok && res.value.authenticated) setIsAuthenticated(true);
    });
  }, []);

  async function handleSaveToAccount() {
    if (!token || !groupToken) return;
    if (!isAuthenticated) {
      savePendingParticipationClaim({ inviteToken: token, manageToken: groupToken });
      window.location.href = '/entrar?returnTo=%2Feventos%3Fview%3Dparticipated';
      return;
    }
    setClaimState('saving');
    const res = await claimRsvpParticipation({ inviteToken: token, manageToken: groupToken });
    if (res.ok) {
      setClaimState('done');
    } else {
      setClaimState('error');
    }
  }

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const t = params.get('t')?.trim() ?? '';
    const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ''));
    const g = hashParams.get('g')?.trim() ?? null;

    setToken(t);
    setGroupToken(g || null);

    if (!t) {
      setLoadError('Link de convite inválido ou incompleto.');
      setLoading(false);
      return;
    }

    let active = true;
    fetchPublicInvite(t, g).then((res) => {
      if (!active) return;
      if (!res.ok) {
        setLoadError(res.message);
        setLoading(false);
        return;
      }
      setInvite(res.value.invite);
      if (Array.isArray(res.value.ownPasses)) {
        setOwnPasses(res.value.ownPasses);
      }
      if (res.value.ownGroup && res.value.ownGroup.length > 0) {
        setMembers(
          res.value.ownGroup.map((m) => ({
            name: m.name,
            ageGroup: m.ageGroup,
            status: m.status,
          })),
        );
      }
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, []);

  function updateMember(index: number, patch: Partial<PublicRsvpMemberInput>) {
    setMembers((prev) => prev.map((m, i) => (i === index ? { ...m, ...patch } : m)));
  }

  function addMember() {
    if (!invite || members.length >= invite.maxGuestsPerGroup) return;
    setMembers((prev) => [...prev, { name: '', ageGroup: 'adult', status: 'confirmed' }]);
  }

  function removeMember(index: number) {
    setMembers((prev) => (prev.length <= 1 ? prev : prev.filter((_, i) => i !== index)));
  }

  async function handleSubmit(e: React.SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!invite || !token) return;
    setFormError('');

    const cleaned = members.map((m) => ({ ...m, name: m.name.trim() }));
    if (cleaned.some((m) => !m.name)) {
      setFormError('Preencha o nome de cada pessoa adicionada.');
      return;
    }

    const seen = new Set<string>();
    for (const m of cleaned) {
      const k = m.name.toLocaleLowerCase('pt-BR');
      if (seen.has(k)) {
        setFormError(`O nome "${m.name}" aparece mais de uma vez.`);
        return;
      }
      seen.add(k);
    }

    setSubmitting(true);
    const res = await submitPublicRsvp(
      token,
      {
        members: cleaned,
        ...(groupToken ? {} : { idempotencyKey }),
      },
      groupToken,
    );
    setSubmitting(false);

    if (!res.ok) {
      setFormError(res.message);
      return;
    }

    const nextGroupToken = res.value.manageToken ?? groupToken;
    if (nextGroupToken) {
      setGroupToken(nextGroupToken);
      const url = `${window.location.origin}/convite?t=${encodeURIComponent(token)}#g=${encodeURIComponent(nextGroupToken)}`;
      setReceiptUrl(url);
      window.history.replaceState(
        null,
        '',
        `/convite?t=${encodeURIComponent(token)}#g=${encodeURIComponent(nextGroupToken)}`,
      );
    }
    setMembers(
      res.value.members.map((m) => ({
        name: m.name,
        ageGroup: m.ageGroup,
        status: m.status,
      })),
    );
    if (Array.isArray(res.value.ownPasses)) {
      setOwnPasses(res.value.ownPasses);
    }
    setSubmitted(true);
  }

  async function handleCopyReceipt() {
    if (!receiptUrl) return;
    try {
      await navigator.clipboard.writeText(receiptUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 3000);
    } catch {
      setCopied(false);
    }
  }

  if (loading) {
    return (
      <div className="r8-public-shell">
        <div className="card" style={{ maxWidth: '430px', width: '100%', textAlign: 'center' }}>
          <p>Carregando convite...</p>
        </div>
      </div>
    );
  }

  if (loadError || !invite) {
    return (
      <div className="r8-public-shell">
        <div
          className="card stack"
          style={{ maxWidth: '430px', width: '100%', textAlign: 'center', marginTop: '48px' }}
        >
          <h1 style={{ fontSize: '24px' }}>Convite indisponível</h1>
          <p className="small">{loadError || 'Este link não está mais ativo.'}</p>
          <a className="btn btn--outline btn--sm" href="/" style={{ justifySelf: 'center' }}>
            Conhecer o Festi
          </a>
        </div>
      </div>
    );
  }

  const closedMessage =
    invite.closedReason === 'deadline_passed'
      ? 'O prazo de confirmação para este evento já encerrou.'
      : invite.closedReason === 'event_archived'
        ? 'Este evento foi arquivado e não aceita mais confirmações.'
        : 'As confirmações foram encerradas pelo organizador.';

  return (
    <main className="r8-public-shell">
      <div style={{ width: '100%', maxWidth: '430px', marginBottom: '18px', textAlign: 'center' }}>
        <a
          className="brand"
          href="/"
          aria-label="Festi, início"
          style={{ justifyContent: 'center' }}
        >
          <span className="brand-mark" aria-hidden="true">
            <svg
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.6"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M12 3v18M4.2 7.5l15.6 9M19.8 7.5l-15.6 9" />
            </svg>
          </span>
          <span>festi.</span>
        </a>
      </div>

      <div style={{ width: '100%', maxWidth: '430px' }}>
        <InvitePreviewCard
          title={invite.title}
          message={invite.message}
          location={invite.location}
          eventDate={invite.eventDate}
          rsvpDeadline={invite.rsvpDeadline}
          theme={invite.theme}
          maxGuestsPerGroup={invite.maxGuestsPerGroup}
        >
          {submitted ? (
            <div className="stack" style={{ textAlign: 'center', gap: '12px' }}>
              <div
                style={{
                  width: '44px',
                  height: '44px',
                  borderRadius: '50%',
                  background: '#dcf7e9',
                  color: '#176b49',
                  display: 'grid',
                  placeItems: 'center',
                  margin: '0 auto',
                }}
              >
                <Check size={22} aria-hidden="true" />
              </div>
              <h3>Resposta registrada!</h3>
              <p className="small">
                O organizador já recebeu sua resposta com {members.length} pessoa(s).
              </p>

              <div className="invite-names" style={{ textAlign: 'left' }}>
                {members.map((m, idx) => (
                  <div key={`${m.name}-${idx}`} className="invite-name">
                    <span>
                      <strong>{m.name}</strong>
                      <small style={{ display: 'block' }}>
                        {m.ageGroup === 'kid' ? 'Criança' : 'Adulto'} ·{' '}
                        {m.status === 'confirmed' ? 'Confirmado' : 'Não vai'}
                      </small>
                    </span>
                  </div>
                ))}
              </div>

              {receiptUrl && (
                <div className="alert alert--lav" style={{ textAlign: 'left' }}>
                  <small style={{ display: 'block', marginBottom: '6px' }}>
                    Guarde este link privado caso precise editar apenas a sua resposta depois:
                  </small>
                  <button
                    type="button"
                    className="btn btn--outline btn--sm"
                    style={{ width: '100%' }}
                    onClick={handleCopyReceipt}
                  >
                    <Copy size={14} aria-hidden="true" />
                    {copied ? 'Link privado copiado!' : 'Copiar link para editar depois'}
                  </button>
                </div>
              )}

              {invite.isOpen && (
                <button
                  type="button"
                  className="btn btn--outline btn--sm"
                  onClick={() => setSubmitted(false)}
                >
                  Editar minha resposta
                </button>
              )}
            </div>
          ) : !invite.isOpen ? (
            <div className="alert alert--warn" role="status">
              <p>{closedMessage}</p>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="stack" style={{ gap: '12px' }} noValidate>
              <div>
                <h3>Quem vai participar?</h3>
                <p className="small" style={{ marginTop: '4px' }}>
                  Não precisa criar conta. Informe seu nome e acompanhantes (até{' '}
                  {invite.maxGuestsPerGroup}).
                </p>
              </div>

              {members.map((m, idx) => (
                <div
                  key={idx}
                  className="stack"
                  style={{
                    gap: '8px',
                    padding: '12px',
                    background: '#f6f4fa',
                    borderRadius: '14px',
                  }}
                >
                  <div className="row-between">
                    <label
                      htmlFor={`rsvp-name-${idx}`}
                      style={{ fontSize: '13px', fontWeight: 800 }}
                    >
                      {idx === 0 ? 'Seu nome' : `Acompanhante ${idx}`}
                    </label>
                    {members.length > 1 && (
                      <button
                        type="button"
                        className="link-btn"
                        aria-label={`Remover pessoa ${idx + 1}`}
                        onClick={() => removeMember(idx)}
                      >
                        <Trash2 size={14} aria-hidden="true" />
                      </button>
                    )}
                  </div>
                  <input
                    id={`rsvp-name-${idx}`}
                    type="text"
                    maxLength={100}
                    value={m.name}
                    onChange={(e) => updateMember(idx, { name: e.target.value })}
                    placeholder={idx === 0 ? 'Escreva seu nome' : 'Nome do acompanhante'}
                  />
                  <div className="stack" style={{ gap: '6px' }}>
                    <div
                      className="actions-row"
                      role="group"
                      aria-label={`Faixa etária de ${idx === 0 ? 'você' : `acompanhante ${idx}`}`}
                    >
                      <button
                        type="button"
                        className="chip-btn"
                        aria-pressed={m.ageGroup === 'adult'}
                        onClick={() => updateMember(idx, { ageGroup: 'adult' })}
                      >
                        Adulto
                      </button>
                      <button
                        type="button"
                        className="chip-btn"
                        aria-pressed={m.ageGroup === 'kid'}
                        onClick={() => updateMember(idx, { ageGroup: 'kid' })}
                      >
                        Criança
                      </button>
                    </div>
                    <div
                      className="actions-row"
                      role="group"
                      aria-label={`Confirmação de ${idx === 0 ? 'você' : `acompanhante ${idx}`}`}
                    >
                      <button
                        type="button"
                        className="chip-btn"
                        aria-pressed={m.status === 'confirmed'}
                        onClick={() => updateMember(idx, { status: 'confirmed' })}
                      >
                        Vou
                      </button>
                      <button
                        type="button"
                        className="chip-btn"
                        aria-pressed={m.status === 'declined'}
                        onClick={() => updateMember(idx, { status: 'declined' })}
                      >
                        Não vou
                      </button>
                    </div>
                  </div>
                </div>
              ))}

              {members.length < invite.maxGuestsPerGroup && (
                <button type="button" className="btn btn--outline btn--sm" onClick={addMember}>
                  <Plus size={15} aria-hidden="true" />
                  Adicionar acompanhante ({members.length}/{invite.maxGuestsPerGroup})
                </button>
              )}

              {formError && (
                <div className="alert alert--error" role="alert">
                  {formError}
                </div>
              )}

              <button type="submit" className="btn" style={{ width: '100%' }} disabled={submitting}>
                {submitting
                  ? 'Enviando...'
                  : groupToken
                    ? 'Atualizar minha resposta'
                    : 'Confirmar presença'}
              </button>
            </form>
          )}
        </InvitePreviewCard>

        {submitted && groupToken && (
          <div className="r9-account-cta-card" style={{ marginTop: '18px' }}>
            <div
              style={{
                display: 'inline-flex',
                justifyContent: 'center',
                color: 'var(--brand-dark)',
              }}
            >
              {ownPasses.length > 0 ? (
                <Ticket size={24} aria-hidden="true" />
              ) : (
                <UserPlus size={24} aria-hidden="true" />
              )}
            </div>
            <h2 style={{ fontSize: '19px' }}>
              {isAuthenticated
                ? 'Guarde este convite em Meus eventos'
                : 'Crie sua conta e baixe seu convite'}
            </h2>
            <p className="small">
              {isAuthenticated
                ? 'Acesse sua resposta e seu QR Code na aba Participei sempre que precisar.'
                : 'Crie uma conta gratuita no Festi para guardar este convite e baixar seu QR Code sem perder o link.'}
            </p>
            {claimState === 'done' ? (
              <a className="btn btn--mint btn--sm" href="/eventos?view=participated">
                Ver em Meus eventos
              </a>
            ) : (
              <button
                type="button"
                className="btn btn--sm"
                disabled={claimState === 'saving'}
                onClick={handleSaveToAccount}
              >
                {claimState === 'saving'
                  ? 'Salvando...'
                  : isAuthenticated
                    ? 'Guardar em Meus eventos'
                    : 'Criar conta e guardar convite'}
              </button>
            )}
            {claimState === 'error' && (
              <small style={{ color: 'var(--danger)' }}>
                Não foi possível vincular agora. Use o link privado acima.
              </small>
            )}
          </div>
        )}

        {submitted && ownPasses.length > 0 && (
          <section
            className="stack"
            style={{ marginTop: '20px' }}
            aria-label="Seus convites individuais"
          >
            <h2 style={{ fontSize: '22px', textAlign: 'center' }}>Seus convites individuais</h2>
            <p className="small" style={{ textAlign: 'center' }}>
              Salve um cartão para cada pessoa confirmada. Apresente na entrada.
            </p>
            <div className="r7-pass-grid">
              {ownPasses.map((p) => (
                <QrPassCard key={p.guestId} pass={p} />
              ))}
            </div>
          </section>
        )}
      </div>
    </main>
  );
}
