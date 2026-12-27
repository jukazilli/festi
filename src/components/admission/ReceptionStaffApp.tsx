import { useCallback, useEffect, useRef, useState } from 'react';
import { Camera } from 'lucide-react';
import type { CheckinOutcome, ReceptionSessionView } from '../../domain/admission';
import {
  fetchReceptionSession,
  staffCheckin,
  staffUndoCheckin,
} from '../../infrastructure/apiClient';

export function ReceptionStaffApp() {
  const [staffToken, setStaffToken] = useState('');
  const [session, setSession] = useState<ReceptionSessionView | null>(null);
  const [error, setError] = useState('');
  const [manualCode, setManualCode] = useState('');
  const [search, setSearch] = useState('');
  const [outcome, setOutcome] = useState<CheckinOutcome | null>(null);
  const [busy, setBusy] = useState(false);

  const [undoTarget, setUndoTarget] = useState<{ guestId: string; name: string } | null>(null);
  const [undoReason, setUndoReason] = useState('');
  const [cameraActive, setCameraActive] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const stopRef = useRef<(() => void) | null>(null);

  const load = useCallback(async (tok: string) => {
    const res = await fetchReceptionSession(tok);
    if (!res.ok) {
      setError(res.message);
      setSession(null);
      return;
    }
    setSession(res.value);
    setError('');
  }, []);

  useEffect(() => {
    const t = new URLSearchParams(window.location.search).get('t')?.trim() ?? '';
    setStaffToken(t);
    if (!t) {
      setError('Link de recepção ausente ou inválido.');
      return;
    }
    void load(t);
    return () => stopRef.current?.();
  }, [load]);

  async function runCheckin(payload: { readonly token?: string; readonly guestId?: string }) {
    if (!staffToken) return;
    setBusy(true);
    const res = await staffCheckin(staffToken, payload);
    setBusy(false);
    if (!res.ok) {
      setOutcome({ ok: false, result: 'invalid', message: res.message });
      return;
    }
    setOutcome(res.value);
    if (res.value.ok) setManualCode('');
    await load(staffToken);
  }

  async function handleStartCamera() {
    stopRef.current?.();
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
          void runCheckin({ token: result.getText().trim() });
        },
      );
      stopRef.current = () => {
        stopped = true;
        controls.stop();
        stream.getTracks().forEach((t) => t.stop());
        setCameraActive(false);
      };
    } catch {
      setCameraActive(false);
    }
  }

  if (error && !session) {
    return (
      <main className="r8-public-shell">
        <div
          className="card stack"
          style={{ maxWidth: '460px', width: '100%', textAlign: 'center' }}
        >
          <h1>Recepção indisponível</h1>
          <p className="small">{error}</p>
        </div>
      </main>
    );
  }

  if (!session) {
    return (
      <main className="r8-public-shell">
        <div className="card">Carregando recepção...</div>
      </main>
    );
  }

  const filtered = session.guests.filter((g) =>
    g.name.toLocaleLowerCase('pt-BR').includes(search.toLocaleLowerCase('pt-BR')),
  );

  return (
    <main className="app-shell">
      <header className="app-head">
        <div>
          <span className="pill pill--lav">Recepção · {session.label}</span>
          <h1 style={{ fontSize: 'clamp(26px, 3.6vw, 34px)', marginTop: '8px' }}>
            {session.eventTitle}
          </h1>
        </div>
      </header>

      <div className="kpi-grid kpi-grid--3" style={{ marginBottom: '16px' }}>
        <div className="kpi-card">
          <small>Confirmados</small>
          <strong>{session.metrics.confirmed}</strong>
        </div>
        <div className="kpi-card kpi-card--mint">
          <small>Entraram</small>
          <strong>{session.metrics.entered}</strong>
        </div>
        <div className="kpi-card">
          <small>Aguardando</small>
          <strong>{session.metrics.waiting}</strong>
        </div>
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
            {!cameraActive && <Camera size={32} aria-hidden="true" />}
          </div>
          <button
            type="button"
            className="btn btn--secondary btn--sm"
            onClick={cameraActive ? () => stopRef.current?.() : handleStartCamera}
          >
            {cameraActive ? 'Fechar câmera' : 'Abrir câmera'}
          </button>
          <div className="field">
            <label htmlFor="staff-manual-qr">Código do convite</label>
            <input
              id="staff-manual-qr"
              type="text"
              autoComplete="off"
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
                  : outcome.result === 'already_used'
                    ? 'alert--warn'
                    : 'alert--error'
              }`}
            >
              <strong>{outcome.message}</strong>
              {outcome.guestName && <small style={{ display: 'block' }}>{outcome.guestName}</small>}
            </div>
          )}
        </div>

        <div className="card stack">
          <h3>Lista de entrada</h3>
          <div className="field">
            <label htmlFor="staff-search">Buscar convidado</label>
            <input
              id="staff-search"
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <div className="r7-entry-list">
            {filtered.map((g) => (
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
            ))}
          </div>
        </div>
      </div>

      {undoTarget && (
        <div className="modal-backdrop" role="dialog" aria-modal="true">
          <div className="modal-panel">
            <h2 style={{ fontSize: '20px' }}>Estornar {undoTarget.name}?</h2>
            <div className="field">
              <label htmlFor="staff-undo-reason">Motivo</label>
              <input
                id="staff-undo-reason"
                type="text"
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
                  const res = await staffUndoCheckin(staffToken, undoTarget.guestId, undoReason);
                  if (res.ok) {
                    setUndoTarget(null);
                    await load(staffToken);
                  }
                }}
              >
                Confirmar
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
