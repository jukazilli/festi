import { useCallback, useEffect, useState } from 'react';
import { Trash2 } from 'lucide-react';
import type { FestiEvent } from '../../domain/events';
import {
  summarizeGuests,
  type FestiGuest,
  type GuestAgeGroup,
  type GuestStatus,
  type GuestSummaryCounts,
} from '../../domain/invites';
import {
  createRemoteGuest,
  deleteRemoteGuest,
  listRemoteGuests,
  updateRemoteGuest,
} from '../../infrastructure/apiClient';

interface GuestListPanelProps {
  readonly event: FestiEvent;
  readonly onUnauthorized: () => void;
  readonly onToast: (msg: string) => void;
  readonly onSummaryChange?: (summary: GuestSummaryCounts) => void;
  readonly onOpenInvite: () => void;
}

export function GuestListPanel({
  event,
  onUnauthorized,
  onToast,
  onSummaryChange,
  onOpenInvite,
}: GuestListPanelProps) {
  const [guests, setGuests] = useState<readonly FestiGuest[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const [newName, setNewName] = useState('');
  const [newAge, setNewAge] = useState<GuestAgeGroup>('adult');
  const [newStatus, setNewStatus] = useState<GuestStatus>('pending');

  const syncSummary = useCallback(
    (nextGuests: readonly FestiGuest[]) => {
      const next = summarizeGuests(nextGuests);
      onSummaryChange?.(next);
    },
    [onSummaryChange],
  );

  useEffect(() => {
    let active = true;
    setLoading(true);
    listRemoteGuests(event.id).then((res) => {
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
      setGuests(res.value.guests);
      syncSummary(res.value.guests);
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [event.id, onUnauthorized, syncSummary]);

  const summary = summarizeGuests(guests);

  async function handleAddGuest(e: React.SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    const trimmed = newName.trim();
    if (!trimmed) {
      setError('Informe o nome do convidado.');
      return;
    }
    setError('');
    setSubmitting(true);
    const res = await createRemoteGuest(event.id, {
      name: trimmed,
      ageGroup: newAge,
      status: newStatus,
    });
    setSubmitting(false);
    if (!res.ok) {
      if (res.kind === 'unauthorized') {
        onUnauthorized();
        return;
      }
      setError(res.message);
      return;
    }
    const next = [res.value.guest, ...guests];
    setGuests(next);
    syncSummary(next);
    setNewName('');
    onToast('Convidado adicionado.');
  }

  async function handlePatchGuest(
    guestId: string,
    patch: { readonly ageGroup?: GuestAgeGroup; readonly status?: GuestStatus },
  ) {
    setError('');
    const res = await updateRemoteGuest(event.id, guestId, patch);
    if (!res.ok) {
      if (res.kind === 'unauthorized') {
        onUnauthorized();
        return;
      }
      setError(res.message);
      return;
    }
    const next = guests.map((g) => (g.id === guestId ? res.value.guest : g));
    setGuests(next);
    syncSummary(next);
  }

  async function handleDeleteGuest(guestId: string) {
    setError('');
    const res = await deleteRemoteGuest(event.id, guestId);
    if (!res.ok) {
      if (res.kind === 'unauthorized') {
        onUnauthorized();
        return;
      }
      setError(res.message);
      return;
    }
    const next = guests.filter((g) => g.id !== guestId);
    setGuests(next);
    syncSummary(next);
    onToast('Convidado removido.');
  }

  if (loading) {
    return (
      <div className="card">
        <p>Carregando lista de convidados...</p>
      </div>
    );
  }

  const canProposeToPlanner = summary.confirmed > 0 && summary.confirmedUnknown === 0;

  return (
    <div className="stack">
      <div className="kpi-grid kpi-grid--3">
        <div className="kpi-card kpi-card--mint">
          <small>Confirmados</small>
          <strong>{summary.confirmed}</strong>
        </div>
        <div className="kpi-card">
          <small>Adultos confirmados</small>
          <strong>{summary.confirmedAdults}</strong>
        </div>
        <div className="kpi-card">
          <small>Crianças confirmadas</small>
          <strong>{summary.confirmedKids}</strong>
        </div>
      </div>

      <div className="actions-row">
        <span className="pill pill--muted">Pendentes: {summary.pending}</span>
        <span className="pill pill--muted">Não vão: {summary.declined}</span>
        {summary.confirmedUnknown > 0 && (
          <span className="pill pill--warn">Sem classificação: {summary.confirmedUnknown}</span>
        )}
      </div>

      {summary.confirmedUnknown > 0 && (
        <div className="alert alert--warn" role="alert">
          Há <strong>{summary.confirmedUnknown}</strong> convidado(s) confirmado(s) sem definição de
          adulto ou criança. Classifique abaixo para liberar a atualização do planejamento.
        </div>
      )}

      {error && (
        <div className="alert alert--error" role="alert">
          {error}
        </div>
      )}

      <div className="card stack">
        <h3>Adicionar convidado manualmente</h3>
        <form onSubmit={handleAddGuest} className="form-grid form-grid--3" noValidate>
          <div className="field">
            <label htmlFor="guest-name-new">Nome</label>
            <input
              id="guest-name-new"
              type="text"
              maxLength={100}
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="Nome completo ou apelido"
            />
          </div>
          <div className="field">
            <label htmlFor="guest-age-new">Faixa etária</label>
            <select
              id="guest-age-new"
              value={newAge}
              onChange={(e) => setNewAge(e.target.value as GuestAgeGroup)}
            >
              <option value="adult">Adulto</option>
              <option value="kid">Criança</option>
              <option value="unknown">Sem classificação</option>
            </select>
          </div>
          <div className="field">
            <label htmlFor="guest-status-new">Status</label>
            <select
              id="guest-status-new"
              value={newStatus}
              onChange={(e) => setNewStatus(e.target.value as GuestStatus)}
            >
              <option value="pending">Pendente</option>
              <option value="confirmed">Confirmado</option>
              <option value="declined">Não vai</option>
            </select>
          </div>
          <div>
            <button type="submit" className="btn btn--sm" disabled={submitting}>
              {submitting ? 'Adicionando...' : 'Adicionar convidado'}
            </button>
          </div>
        </form>
      </div>

      <div className="card">
        <div className="row-between" style={{ marginBottom: '10px' }}>
          <h3>Convidados ({guests.length})</h3>
          <div className="actions-row">
            <button type="button" className="btn btn--outline btn--sm" onClick={onOpenInvite}>
              Editar convite
            </button>
            {canProposeToPlanner ? (
              <a
                className="btn btn--mint btn--sm"
                href={`/planejamento?eventId=${encodeURIComponent(event.id)}&proposeConfirmed=1`}
              >
                Planejar cardápio com confirmados
              </a>
            ) : (
              <button
                type="button"
                className="btn btn--mint btn--sm"
                disabled
                title={
                  summary.confirmedUnknown > 0
                    ? 'Classifique todos os confirmados como adulto ou criança primeiro.'
                    : 'Aguarde pelo menos 1 convidado confirmado.'
                }
              >
                Planejar cardápio com confirmados
              </button>
            )}
          </div>
        </div>

        {guests.length === 0 ? (
          <p className="small">
            Nenhum convidado ainda. Compartilhe seu convite digital ou adicione manualmente acima.
          </p>
        ) : (
          <div>
            {guests.map((g) => (
              <div key={g.id} className="r8-guest-row">
                <div style={{ minWidth: 0, flex: '1 1 180px' }}>
                  <strong>{g.name}</strong>
                  <small style={{ display: 'block' }}>
                    Origem: {g.source === 'rsvp' ? 'Convite (RSVP)' : 'Manual'}
                  </small>
                </div>
                <div className="r8-guest-controls">
                  <select
                    className="control--sm"
                    aria-label={`Faixa etária de ${g.name}`}
                    value={g.ageGroup}
                    onChange={(e) =>
                      handlePatchGuest(g.id, { ageGroup: e.target.value as GuestAgeGroup })
                    }
                  >
                    <option value="adult">Adulto</option>
                    <option value="kid">Criança</option>
                    <option value="unknown">Sem classificação</option>
                  </select>
                  <select
                    className="control--sm"
                    aria-label={`Status de ${g.name}`}
                    value={g.status}
                    onChange={(e) =>
                      handlePatchGuest(g.id, { status: e.target.value as GuestStatus })
                    }
                  >
                    <option value="pending">Pendente</option>
                    <option value="confirmed">Confirmado</option>
                    <option value="declined">Não vai</option>
                  </select>
                  <button
                    type="button"
                    className="btn btn--outline btn--sm btn--icon"
                    aria-label={`Remover ${g.name}`}
                    onClick={() => handleDeleteGuest(g.id)}
                  >
                    <Trash2 size={15} aria-hidden="true" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <p className="small">
        A quantidade planejada de adultos e crianças nunca muda silenciosamente: ao clicar em
        &ldquo;Planejar cardápio com confirmados&rdquo;, você revisa as diferenças antes de aplicar.
      </p>
    </div>
  );
}
