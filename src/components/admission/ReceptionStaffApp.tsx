import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Camera,
  Copy,
  History,
  QrCode,
  RefreshCw,
  ShieldOff,
  Trash2,
  Users,
} from 'lucide-react';
import type {
  AdmissionOverview,
  CheckinOutcome,
  ReceptionSessionView,
} from '../../domain/admission';
import {
  createReceptionStaffLink,
  fetchReceptionSession,
  getAdmissionOverview,
  hostCheckin,
  hostUndoCheckin,
  reissueCredential,
  revokeCredential,
  revokeReceptionStaffLink,
  staffCheckin,
  staffUndoCheckin,
  toggleAdmissionControl,
} from '../../infrastructure/apiClient';
import { QrPassCard } from './QrPassCard';

const LOG_ACTION_LABELS: Readonly<Record<string, string>> = {
  issued: 'QR emitido',
  reissued: 'QR reemitido',
  revoked: 'QR revogado',
  checkin_authorized: 'Entrada autorizada',
  checkin_duplicate: 'Entrada duplicada bloqueada',
  checkin_rejected: 'Leitura recusada',
  checkin_undone: 'Entrada estornada',
  reception_link_created: 'Link de equipe criado',
  reception_link_revoked: 'Link de equipe revogado',
};

function formatLogAction(action: string): string {
  return LOG_ACTION_LABELS[action] ?? action;
}

function formatLogDateTime(iso: string): string {
  try {
    return new Intl.DateTimeFormat('pt-BR', {
      dateStyle: 'short',
      timeStyle: 'short',
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export function ReceptionStaffApp() {
  const [mode, setMode] = useState<'loading' | 'staff' | 'host'>('loading');
  const [staffToken, setStaffToken] = useState('');
  const [eventId, setEventId] = useState('');

  const [staffSession, setStaffSession] = useState<ReceptionSessionView | null>(null);
  const [hostOverview, setHostOverview] = useState<AdmissionOverview | null>(null);
  const [error, setError] = useState('');
  const [manualCode, setManualCode] = useState('');
  const [search, setSearch] = useState('');
  const [outcome, setOutcome] = useState<CheckinOutcome | null>(null);
  const [busy, setBusy] = useState(false);

  const [showPassesModal, setShowPassesModal] = useState(false);
  const [showLinksModal, setShowLinksModal] = useState(false);
  const [showHistoryModal, setShowHistoryModal] = useState(false);
  const [staffLabel, setStaffLabel] = useState('');
  const [latestStaffUrl, setLatestStaffUrl] = useState('');

  const [undoTarget, setUndoTarget] = useState<{ guestId: string; name: string } | null>(null);
  const [undoReason, setUndoReason] = useState('');
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraMsg, setCameraMsg] = useState('Posicione o QR Code na câmera ou digite o código.');
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const stopRef = useRef<(() => void) | null>(null);

  const loadStaff = useCallback(async (tok: string) => {
    const res = await fetchReceptionSession(tok);
    if (!res.ok) {
      setError(res.message);
      setStaffSession(null);
      return;
    }
    setStaffSession(res.value);
    setError('');
  }, []);

  const loadHost = useCallback(async (eid: string) => {
    const res = await getAdmissionOverview(eid);
    if (!res.ok) {
      if (res.kind === 'unauthorized') {
        window.location.href = `/entrar?returnTo=${encodeURIComponent(`/recepcao?eventId=${eid}`)}`;
        return;
      }
      setError(res.message);
      setHostOverview(null);
      return;
    }
    setHostOverview(res.value);
    setError('');
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const eid = params.get('eventId')?.trim() ?? '';
    const t = params.get('t')?.trim() ?? '';

    if (eid) {
      setMode('host');
      setEventId(eid);
      void loadHost(eid);
    } else if (t) {
      setMode('staff');
      setStaffToken(t);
      void loadStaff(t);
    } else {
      setError('Link de recepção ausente ou inválido.');
      setMode('staff');
    }
    return () => stopRef.current?.();
  }, [loadHost, loadStaff]);

  async function runCheckin(payload: { readonly token?: string; readonly guestId?: string }) {
    setBusy(true);
    const res =
      mode === 'host'
        ? await hostCheckin(eventId, payload)
        : await staffCheckin(staffToken, payload);
    setBusy(false);

    if (!res.ok) {
      setOutcome({ ok: false, result: 'invalid', message: res.message });
      return;
    }
    setOutcome(res.value);
    if (res.value.ok) setManualCode('');
    if (mode === 'host') await loadHost(eventId);
    else await loadStaff(staffToken);
  }

  async function handleStartCamera() {
    stopRef.current?.();
    setCameraMsg('Iniciando câmera...');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' } },
        audio: false,
      });
      setCameraActive(true);
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      const { BrowserQRCodeReader } = await import('@zxing/browser');
      const reader = new BrowserQRCodeReader();
      let stopped = false;
      const controls = await reader.decodeFromStream(
        stream,
        videoRef.current ?? undefined,
        (result) => {
          if (stopped || !result) return;
          stopped = true;
          controls.stop();
          stream.getTracks().forEach((t) => t.stop());
          setCameraActive(false);
          setCameraMsg('QR lido! Validando...');
          void runCheckin({ token: result.getText().trim() });
        },
      );
      stopRef.current = () => {
        stopped = true;
        controls.stop();
        stream.getTracks().forEach((t) => t.stop());
        setCameraActive(false);
      };
      setCameraMsg('Aponte para o QR Code do convidado.');
    } catch {
      setCameraActive(false);
      setCameraMsg('Câmera indisponível. Use o código manual ou a busca.');
    }
  }

  async function handleEnableControl() {
    if (mode !== 'host') return;
    setBusy(true);
    const res = await toggleAdmissionControl(eventId, true);
    setBusy(false);
    if (res.ok) await loadHost(eventId);
    else setError(res.message);
  }

  if (mode === 'loading') {
    return (
      <main className="r8-public-shell">
        <div className="card">Carregando recepção...</div>
      </main>
    );
  }

  const activeData = mode === 'host' ? hostOverview : staffSession;

  if (error && !activeData) {
    return (
      <main className="r8-public-shell">
        <div
          className="card stack"
          style={{ maxWidth: '460px', width: '100%', textAlign: 'center', marginTop: '48px' }}
        >
          <h1>Recepção indisponível</h1>
          <p className="small">{error}</p>
          <a className="btn btn--outline btn--sm" href="/eventos" style={{ justifySelf: 'center' }}>
            Voltar para Meus eventos
          </a>
        </div>
      </main>
    );
  }

  if (!activeData) return null;

  const pct = activeData.metrics.confirmed
    ? Math.round((activeData.metrics.entered / activeData.metrics.confirmed) * 100)
    : 0;
  const filtered = activeData.guests.filter((g) =>
    g.name.toLocaleLowerCase('pt-BR').includes(search.toLocaleLowerCase('pt-BR')),
  );

  return (
    <main className="app-shell">
      <div style={{ marginBottom: '12px' }}>
        {mode === 'host' ? (
          <a className="link-btn" href="/eventos" style={{ gap: '6px' }}>
            <ArrowLeft size={16} aria-hidden="true" />
            Voltar para meus eventos
          </a>
        ) : (
          <span className="pill pill--lav">Recepção · {staffSession?.label}</span>
        )}
      </div>

      <header className="app-head">
        <div>
          <h1 style={{ fontSize: 'clamp(26px, 3.6vw, 36px)' }}>{activeData.eventTitle}</h1>
          <p>Validação online de entrada na portaria.</p>
        </div>
        {mode === 'host' && hostOverview && (
          <div className="actions-row">
            {hostOverview.accessControlEnabled && (
              <>
                <button
                  type="button"
                  className="btn btn--outline btn--sm"
                  onClick={() => setShowPassesModal(true)}
                >
                  <QrCode size={15} aria-hidden="true" />
                  Convites QR
                </button>
                <button
                  type="button"
                  className="btn btn--outline btn--sm"
                  onClick={() => setShowLinksModal(true)}
                >
                  <Users size={15} aria-hidden="true" />
                  Link da equipe
                </button>
              </>
            )}
            <button
              type="button"
              className="btn btn--outline btn--sm"
              onClick={() => setShowHistoryModal(true)}
            >
              <History size={15} aria-hidden="true" />
              Histórico
            </button>
          </div>
        )}
      </header>

      {error && (
        <div className="alert alert--error" role="alert" style={{ marginBottom: '16px' }}>
          {error}
        </div>
      )}

      {mode === 'host' && hostOverview && !hostOverview.accessControlEnabled ? (
        <div className="card stack" style={{ maxWidth: '560px' }}>
          <h2 style={{ fontSize: '22px' }}>Ative o controle de acesso para começar</h2>
          <p className="small">
            Ao ativar, cada convidado confirmado recebe um QR Code individual sem dados pessoais.
            Você pode desativar depois sem perder o histórico.
          </p>
          <div>
            <button
              type="button"
              className="btn btn--mint"
              disabled={busy}
              onClick={handleEnableControl}
            >
              {busy ? 'Ativando...' : 'Ativar QR e iniciar recepção'}
            </button>
          </div>
        </div>
      ) : (
        <>
          <div className="kpi-grid kpi-grid--3" style={{ marginBottom: '12px' }}>
            <div className="kpi-card">
              <small>Confirmados</small>
              <strong>{activeData.metrics.confirmed}</strong>
            </div>
            <div className="kpi-card kpi-card--mint">
              <small>Entraram</small>
              <strong>{activeData.metrics.entered}</strong>
            </div>
            <div className="kpi-card">
              <small>Aguardando</small>
              <strong>{activeData.metrics.waiting}</strong>
            </div>
          </div>

          <div
            className="r7-progress"
            style={{ marginBottom: '20px' }}
            role="progressbar"
            aria-label="Percentual de confirmados que já entraram"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={pct}
          >
            <i style={{ width: `${pct}%` }} />
          </div>

          <div className="mod-two">
            <div className="card stack">
              <h3>Ler QR Code</h3>
              <div className="r7-camera">
                <video
                  ref={videoRef}
                  playsInline
                  muted
                  style={{ display: cameraActive ? 'block' : 'none' }}
                />
                {!cameraActive && (
                  <div
                    className="stack"
                    style={{ gap: '8px', justifyItems: 'center', alignItems: 'center' }}
                  >
                    <Camera size={32} aria-hidden="true" />
                    <small style={{ color: '#dcf5e8' }}>{cameraMsg}</small>
                  </div>
                )}
              </div>
              <button
                type="button"
                className="btn btn--secondary btn--sm"
                onClick={cameraActive ? () => stopRef.current?.() : handleStartCamera}
              >
                {cameraActive ? 'Fechar câmera' : 'Abrir câmera'}
              </button>
              <div className="field">
                <label htmlFor="rec-manual-qr">Código do convite</label>
                <input
                  id="rec-manual-qr"
                  type="text"
                  autoComplete="off"
                  placeholder="Cole o código opaco"
                  value={manualCode}
                  onChange={(e) => setManualCode(e.target.value)}
                />
              </div>
              <button
                type="button"
                className="btn btn--sm"
                disabled={busy || !manualCode.trim()}
                onClick={() => runCheckin({ token: manualCode.trim() })}
              >
                Validar entrada
              </button>
              {outcome && (
                <div
                  role="status"
                  className={`alert ${
                    outcome.ok
                      ? 'alert--info'
                      : outcome.result === 'already_used' || outcome.result === 'undone'
                        ? 'alert--warn'
                        : 'alert--error'
                  }`}
                >
                  <strong>{outcome.message}</strong>
                  {outcome.guestName && (
                    <small style={{ display: 'block' }}>{outcome.guestName}</small>
                  )}
                </div>
              )}
            </div>

            <div className="card stack">
              <h3>Lista de entrada</h3>
              <div className="field">
                <label htmlFor="rec-search">Buscar convidado</label>
                <input
                  id="rec-search"
                  type="search"
                  placeholder="Pesquisar nome"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </div>
              <div className="r7-entry-list">
                {filtered.length === 0 ? (
                  <p className="small">Nenhum convidado confirmado.</p>
                ) : (
                  filtered.map((g) => (
                    <div key={g.guestId} className="r7-entry">
                      <div>
                        <strong>{g.name}</strong>
                        <small>{g.checkedInAt ? 'Entrada registrada' : 'Aguardando'}</small>
                      </div>
                      {g.checkedInAt ? (
                        <button
                          type="button"
                          className="btn btn--outline btn--sm"
                          onClick={() => {
                            setUndoTarget({ guestId: g.guestId, name: g.name });
                            setUndoReason('');
                          }}
                        >
                          Estornar
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="btn btn--outline btn--sm"
                          disabled={busy || g.credentialStatus !== 'active'}
                          onClick={() => runCheckin({ guestId: g.guestId })}
                        >
                          Registrar
                        </button>
                      )}
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </>
      )}

      {/* Modal: Estorno */}
      {undoTarget && (
        <div className="modal-backdrop" role="dialog" aria-modal="true">
          <div className="modal-panel">
            <h2 style={{ fontSize: '20px' }}>Estornar entrada de {undoTarget.name}?</h2>
            <div className="field">
              <label htmlFor="rec-undo-reason">Motivo obrigatório</label>
              <input
                id="rec-undo-reason"
                type="text"
                maxLength={200}
                placeholder="Ex.: leitura acidental"
                value={undoReason}
                onChange={(e) => setUndoReason(e.target.value)}
              />
            </div>
            <div className="modal-foot">
              <button
                type="button"
                className="btn btn--outline"
                onClick={() => setUndoTarget(null)}
              >
                Cancelar
              </button>
              <button
                type="button"
                className="btn btn--danger"
                onClick={async () => {
                  const res =
                    mode === 'host'
                      ? await hostUndoCheckin(eventId, undoTarget.guestId, undoReason)
                      : await staffUndoCheckin(staffToken, undoTarget.guestId, undoReason);
                  if (res.ok) {
                    setError('');
                    setUndoTarget(null);
                    if (mode === 'host') await loadHost(eventId);
                    else await loadStaff(staffToken);
                  } else {
                    setError(res.message);
                  }
                }}
              >
                Confirmar estorno
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Convites individuais QR (Host) */}
      {showPassesModal && hostOverview && (
        <div className="modal-backdrop" role="dialog" aria-modal="true">
          <div
            className="modal-panel"
            style={{ width: 'min(860px, 100%)', maxHeight: '88vh', overflow: 'auto' }}
          >
            <div className="row-between">
              <h2 style={{ fontSize: '22px' }}>
                Convites individuais ({hostOverview.guests.length})
              </h2>
              <button
                type="button"
                className="btn btn--outline btn--sm"
                onClick={() => setShowPassesModal(false)}
              >
                Fechar
              </button>
            </div>
            <div className="r7-pass-grid">
              {hostOverview.guests.map((g) =>
                g.publicToken ? (
                  <QrPassCard
                    key={g.guestId}
                    pass={{
                      guestId: g.guestId,
                      guestName: g.name,
                      publicToken: g.publicToken,
                      eventTitle: hostOverview.eventTitle,
                      eventDate: hostOverview.eventDate,
                      location: hostOverview.location,
                      checkedInAt: g.checkedInAt,
                    }}
                    actions={
                      <div className="actions-row" style={{ justifyContent: 'center' }}>
                        <button
                          type="button"
                          className="btn btn--outline btn--sm"
                          onClick={async () => {
                            const res = await reissueCredential(eventId, g.guestId);
                            if (!res.ok) {
                              setError(res.message);
                              return;
                            }
                            await loadHost(eventId);
                          }}
                        >
                          <RefreshCw size={13} aria-hidden="true" />
                          Reemitir
                        </button>
                        <button
                          type="button"
                          className="btn btn--danger btn--sm"
                          onClick={async () => {
                            const res = await revokeCredential(eventId, g.guestId);
                            if (!res.ok) {
                              setError(res.message);
                              return;
                            }
                            await loadHost(eventId);
                          }}
                        >
                          <ShieldOff size={13} aria-hidden="true" />
                          Revogar
                        </button>
                      </div>
                    }
                  />
                ) : (
                  <div key={g.guestId} className="card stack">
                    <strong>{g.name}</strong>
                    <small>QR revogado.</small>
                    <button
                      type="button"
                      className="btn btn--sm"
                      onClick={async () => {
                        const res = await reissueCredential(eventId, g.guestId);
                        if (!res.ok) {
                          setError(res.message);
                          return;
                        }
                        await loadHost(eventId);
                      }}
                    >
                      Emitir novo QR
                    </button>
                  </div>
                ),
              )}
            </div>
          </div>
        </div>
      )}

      {/* Modal: Links de equipe (Host) */}
      {showLinksModal && hostOverview && (
        <div className="modal-backdrop" role="dialog" aria-modal="true">
          <div className="modal-panel">
            <div className="row-between">
              <h2 style={{ fontSize: '20px' }}>Links da equipe de recepção</h2>
              <button
                type="button"
                className="btn btn--outline btn--sm"
                onClick={() => setShowLinksModal(false)}
              >
                Fechar
              </button>
            </div>
            <p className="small">
              Compartilhe com a portaria sem passar sua senha. Pode ser revogado quando quiser.
            </p>
            <form
              className="r8-share-row"
              onSubmit={async (e) => {
                e.preventDefault();
                if (!staffLabel.trim()) return;
                const res = await createReceptionStaffLink(eventId, staffLabel.trim());
                if (res.ok) {
                  setError('');
                  setLatestStaffUrl(`${window.location.origin}${res.value.sharePath}`);
                  setStaffLabel('');
                  await loadHost(eventId);
                } else {
                  setError(res.message);
                }
              }}
            >
              <input
                type="text"
                placeholder="Ex.: Portaria Principal"
                aria-label="Rótulo do link de recepção"
                value={staffLabel}
                onChange={(e) => setStaffLabel(e.target.value)}
              />
              <button type="submit" className="btn btn--sm">
                Gerar link
              </button>
            </form>
            {latestStaffUrl && (
              <div className="alert alert--info stack" style={{ gap: '8px' }}>
                <small>Copie agora (não será exibido novamente):</small>
                <div className="r8-share-row">
                  <input type="text" readOnly value={latestStaffUrl} />
                  <button
                    type="button"
                    className="btn btn--sm"
                    onClick={() => navigator.clipboard.writeText(latestStaffUrl).catch(() => {})}
                  >
                    <Copy size={14} aria-hidden="true" />
                    Copiar
                  </button>
                </div>
              </div>
            )}
            <div>
              {hostOverview.staffLinks.map((lnk) => (
                <div key={lnk.id} className="r7-entry">
                  <div>
                    <strong>{lnk.label}</strong>
                    <small>{lnk.revokedAt ? 'Revogado' : 'Ativo'}</small>
                  </div>
                  {!lnk.revokedAt && (
                    <button
                      type="button"
                      className="btn btn--outline btn--sm btn--icon"
                      aria-label={`Revogar ${lnk.label}`}
                      onClick={async () => {
                        const res = await revokeReceptionStaffLink(eventId, lnk.id);
                        if (!res.ok) {
                          setError(res.message);
                          return;
                        }
                        await loadHost(eventId);
                      }}
                    >
                      <Trash2 size={14} aria-hidden="true" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Modal: Histórico de utilização e auditoria (Host) */}
      {showHistoryModal && hostOverview && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="rec-history-title"
        >
          <div
            className="modal-panel"
            style={{ width: 'min(640px, 100%)', maxHeight: '85vh', overflow: 'auto' }}
          >
            <div className="row-between">
              <h2 id="rec-history-title" style={{ fontSize: '20px' }}>
                Histórico de recepção
              </h2>
              <button
                type="button"
                className="btn btn--outline btn--sm"
                onClick={() => setShowHistoryModal(false)}
              >
                Fechar
              </button>
            </div>
            {hostOverview.logs.length === 0 ? (
              <p className="small">Nenhum registro de emissão, entrada ou estorno ainda.</p>
            ) : (
              <div className="stack" style={{ gap: '8px' }}>
                {hostOverview.logs.map((entry) => (
                  <div key={entry.id} className="r7-entry">
                    <div>
                      <strong>{formatLogAction(entry.action)}</strong>
                      <small style={{ display: 'block' }}>
                        {entry.actorLabel} · {formatLogDateTime(entry.createdAt)}
                        {entry.reason ? ` · Motivo: ${entry.reason}` : ''}
                      </small>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </main>
  );
}
