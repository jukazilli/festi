import { useCallback, useEffect, useRef, useState } from 'react';
import { Camera, Copy, RefreshCw, ShieldOff, Trash2 } from 'lucide-react';
import type { AdmissionOverview, CheckinOutcome } from '../../domain/admission';
import type { FestiEvent } from '../../domain/events';
import {
  createReceptionStaffLink,
  getAdmissionOverview,
  hostCheckin,
  hostUndoCheckin,
  reissueCredential,
  revokeCredential,
  revokeReceptionStaffLink,
  toggleAdmissionControl,
} from '../../infrastructure/apiClient';
import { QrPassCard } from './QrPassCard';

interface AdmissionPanelProps {
  readonly event: FestiEvent;
  readonly onUnauthorized: () => void;
  readonly onToast: (msg: string) => void;
  readonly onToggleChange?: (enabled: boolean) => void;
}

export function AdmissionPanel({
  event,
  onUnauthorized,
  onToast,
  onToggleChange,
}: AdmissionPanelProps) {
  const [overview, setOverview] = useState<AdmissionOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [manualCode, setManualCode] = useState('');
  const [search, setSearch] = useState('');
  const [outcome, setOutcome] = useState<CheckinOutcome | null>(null);
  const [busy, setBusy] = useState(false);
  const [subView, setSubView] = useState<'reception' | 'passes' | 'links'>('reception');

  const [undoTarget, setUndoTarget] = useState<{ guestId: string; name: string } | null>(null);
  const [undoReason, setUndoReason] = useState('');
  const [undoError, setUndoError] = useState('');

  const [staffLabel, setStaffLabel] = useState('');
  const [latestStaffUrl, setLatestStaffUrl] = useState('');

  const [cameraMsg, setCameraMsg] = useState('Se a câmera não abrir, informe o código abaixo.');
  const [cameraActive, setCameraActive] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const stopCameraRef = useRef<(() => void) | null>(null);

  const loadOverview = useCallback(async () => {
    const res = await getAdmissionOverview(event.id);
    if (!res.ok) {
      if (res.kind === 'unauthorized') {
        onUnauthorized();
        return;
      }
      setError(res.message);
      setLoading(false);
      return;
    }
    setOverview(res.value);
    setLoading(false);
  }, [event.id, onUnauthorized]);

  useEffect(() => {
    loadOverview();
    return () => {
      stopCameraRef.current?.();
    };
  }, [loadOverview]);

  async function handleToggle(enabled: boolean) {
    setBusy(true);
    setError('');
    const res = await toggleAdmissionControl(event.id, enabled);
    setBusy(false);
    if (!res.ok) {
      if (res.kind === 'unauthorized') {
        onUnauthorized();
        return;
      }
      setError(res.message);
      return;
    }
    onToggleChange?.(enabled);
    onToast(
      enabled
        ? `Controle ativado (${res.value.issuedCount} QR Code(s) emitido(s)).`
        : 'Controle desativado. Histórico preservado.',
    );
    await loadOverview();
  }

  async function runCheckin(payload: { readonly token?: string; readonly guestId?: string }) {
    setBusy(true);
    setError('');
    const res = await hostCheckin(event.id, payload);
    setBusy(false);
    if (!res.ok) {
      if (res.kind === 'unauthorized') {
        onUnauthorized();
        return;
      }
      setOutcome({ ok: false, result: 'invalid', message: res.message });
      return;
    }
    setOutcome(res.value);
    if (res.value.ok) setManualCode('');
    await loadOverview();
  }

  async function handleStartCamera() {
    stopCameraRef.current?.();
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
          setCameraMsg('QR lido! Validando no servidor...');
          void runCheckin({ token: result.getText().trim() });
        },
      );
      stopCameraRef.current = () => {
        stopped = true;
        controls.stop();
        stream.getTracks().forEach((t) => t.stop());
        setCameraActive(false);
      };
      setCameraMsg('Aponte para o QR Code do convidado.');
    } catch {
      setCameraActive(false);
      setCameraMsg('Não foi possível abrir a câmera. Use o código manual ou a busca.');
    }
  }

  async function handleConfirmUndo() {
    if (!undoTarget) return;
    if (undoReason.trim().length < 3) {
      setUndoError('Informe um motivo com pelo menos 3 caracteres.');
      return;
    }
    setBusy(true);
    const res = await hostUndoCheckin(event.id, undoTarget.guestId, undoReason.trim());
    setBusy(false);
    if (!res.ok) {
      if (res.kind === 'unauthorized') {
        onUnauthorized();
        return;
      }
      setUndoError(res.message);
      return;
    }
    setUndoTarget(null);
    setUndoReason('');
    setUndoError('');
    setOutcome({
      ok: false,
      result: 'undone',
      message: `Entrada de ${undoTarget.name} estornada.`,
    });
    await loadOverview();
  }

  async function handleReissue(guestId: string) {
    setBusy(true);
    const res = await reissueCredential(event.id, guestId);
    setBusy(false);
    if (!res.ok) {
      if (res.kind === 'unauthorized') {
        onUnauthorized();
        return;
      }
      setError(res.message);
      return;
    }
    onToast('QR reemitido. O código anterior foi invalidado.');
    await loadOverview();
  }

  async function handleRevoke(guestId: string) {
    setBusy(true);
    const res = await revokeCredential(event.id, guestId);
    setBusy(false);
    if (!res.ok) {
      if (res.kind === 'unauthorized') {
        onUnauthorized();
        return;
      }
      setError(res.message);
      return;
    }
    onToast('QR revogado.');
    await loadOverview();
  }

  async function handleCreateStaffLink(e: React.SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!staffLabel.trim()) return;
    setBusy(true);
    const res = await createReceptionStaffLink(event.id, staffLabel.trim());
    setBusy(false);
    if (!res.ok) {
      if (res.kind === 'unauthorized') {
        onUnauthorized();
        return;
      }
      setError(res.message);
      return;
    }
    setLatestStaffUrl(`${window.location.origin}${res.value.sharePath}`);
    setStaffLabel('');
    onToast('Link de recepção criado.');
    await loadOverview();
  }

  async function handleRevokeStaffLink(linkId: string) {
    setBusy(true);
    const res = await revokeReceptionStaffLink(event.id, linkId);
    setBusy(false);
    if (!res.ok) {
      if (res.kind === 'unauthorized') {
        onUnauthorized();
        return;
      }
      setError(res.message);
      return;
    }
    onToast('Link de recepção revogado.');
    await loadOverview();
  }

  if (loading || !overview) {
    return (
      <div className="card">
        <p>Carregando controle de acesso...</p>
      </div>
    );
  }

  const pct = overview.metrics.confirmed
    ? Math.round((overview.metrics.entered / overview.metrics.confirmed) * 100)
    : 0;
  const filteredGuests = overview.guests.filter((g) =>
    g.name.toLocaleLowerCase('pt-BR').includes(search.toLocaleLowerCase('pt-BR')),
  );

  return (
    <div className="stack">
      <div className="card row-between">
        <div>
          <h3>Controle de acesso por QR Code</h3>
          <small>
            Opcional por evento. Cada confirmado recebe um QR opaco (sem dados pessoais) validado
            online na entrada.
          </small>
        </div>
        <button
          type="button"
          className={`btn btn--sm ${overview.accessControlEnabled ? 'btn--outline' : 'btn--mint'}`}
          disabled={busy}
          onClick={() => handleToggle(!overview.accessControlEnabled)}
        >
          {overview.accessControlEnabled ? 'Desativar controle' : 'Ativar controle'}
        </button>
      </div>

      {error && (
        <div className="alert alert--error" role="alert">
          {error}
        </div>
      )}

      {!overview.accessControlEnabled ? (
        <div className="card">
          <p className="small">
            O controle de acesso está desativado. Eventos simples não precisam de QR Code. Ative
            acima caso queira emitir passes individuais e validar entradas na recepção.
          </p>
        </div>
      ) : (
        <>
          <div className="kpi-grid kpi-grid--3">
            <div className="kpi-card">
              <small>Confirmados</small>
              <strong>{overview.metrics.confirmed}</strong>
            </div>
            <div className="kpi-card kpi-card--mint">
              <small>Entraram</small>
              <strong>{overview.metrics.entered}</strong>
            </div>
            <div className="kpi-card">
              <small>Aguardando</small>
              <strong>{overview.metrics.waiting}</strong>
            </div>
          </div>
          <div className="r7-progress" aria-label={`${pct}% dos confirmados já entraram`}>
            <i style={{ width: `${pct}%` }} />
          </div>

          <div className="r8-subtabs" role="tablist" aria-label="Modo de recepção">
            <button
              type="button"
              role="tab"
              className="r8-subtab"
              aria-selected={subView === 'reception'}
              onClick={() => setSubView('reception')}
            >
              Recepção
            </button>
            <button
              type="button"
              role="tab"
              className="r8-subtab"
              aria-selected={subView === 'passes'}
              onClick={() => setSubView('passes')}
            >
              Convites individuais ({overview.guests.length})
            </button>
            <button
              type="button"
              role="tab"
              className="r8-subtab"
              aria-selected={subView === 'links'}
              onClick={() => setSubView('links')}
            >
              Equipe de recepção
            </button>
          </div>

          {subView === 'reception' && (
            <div className="mod-two">
              <div className="card stack">
                <h3>Validar entrada</h3>
                <div className="r7-camera">
                  <video
                    ref={videoRef}
                    playsInline
                    muted
                    style={{ display: cameraActive ? 'block' : 'none' }}
                  />
                  {!cameraActive && (
                    <div className="stack" style={{ gap: '8px', alignItems: 'center' }}>
                      <Camera size={32} aria-hidden="true" />
                      <small style={{ color: '#dcf5e8' }}>{cameraMsg}</small>
                    </div>
                  )}
                </div>
                <button
                  type="button"
                  className="btn btn--secondary btn--sm"
                  onClick={cameraActive ? () => stopCameraRef.current?.() : handleStartCamera}
                >
                  {cameraActive ? 'Fechar câmera' : 'Abrir câmera'}
                </button>

                <div className="field">
                  <label htmlFor="host-manual-qr">Código do convite</label>
                  <input
                    id="host-manual-qr"
                    type="text"
                    autoComplete="off"
                    value={manualCode}
                    onChange={(e) => setManualCode(e.target.value)}
                    placeholder="Cole o código opaco"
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
                  <label htmlFor="host-entry-search">Buscar convidado</label>
                  <input
                    id="host-entry-search"
                    type="search"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Pesquisar nome"
                  />
                </div>
                <div className="r7-entry-list">
                  {filteredGuests.length === 0 ? (
                    <p className="small">Nenhum convidado confirmado encontrado.</p>
                  ) : (
                    filteredGuests.map((g) => (
                      <div key={g.guestId} className="r7-entry">
                        <div>
                          <strong>{g.name}</strong>
                          <small>
                            {g.checkedInAt
                              ? `Entrada às ${new Date(g.checkedInAt).toLocaleTimeString('pt-BR', {
                                  hour: '2-digit',
                                  minute: '2-digit',
                                })}`
                              : g.credentialStatus === 'active'
                                ? 'Aguardando entrada'
                                : 'Sem QR ativo'}
                          </small>
                        </div>
                        {g.checkedInAt ? (
                          <button
                            type="button"
                            className="btn btn--outline btn--sm"
                            onClick={() => {
                              setUndoTarget({ guestId: g.guestId, name: g.name });
                              setUndoReason('');
                              setUndoError('');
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
          )}

          {subView === 'passes' && (
            <div className="r7-pass-grid">
              {overview.guests.map((g) =>
                g.publicToken ? (
                  <QrPassCard
                    key={g.guestId}
                    pass={{
                      guestId: g.guestId,
                      guestName: g.name,
                      publicToken: g.publicToken,
                      eventTitle: overview.eventTitle,
                      eventDate: overview.eventDate,
                      location: overview.location,
                      checkedInAt: g.checkedInAt,
                    }}
                    actions={
                      <div className="actions-row" style={{ justifyContent: 'center' }}>
                        <button
                          type="button"
                          className="btn btn--outline btn--sm"
                          disabled={busy}
                          onClick={() => handleReissue(g.guestId)}
                        >
                          <RefreshCw size={13} aria-hidden="true" />
                          Reemitir
                        </button>
                        <button
                          type="button"
                          className="btn btn--danger btn--sm"
                          disabled={busy}
                          onClick={() => handleRevoke(g.guestId)}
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
                    <small>QR Code revogado.</small>
                    <button
                      type="button"
                      className="btn btn--sm"
                      disabled={busy}
                      onClick={() => handleReissue(g.guestId)}
                    >
                      Emitir novo QR
                    </button>
                  </div>
                ),
              )}
            </div>
          )}

          {subView === 'links' && (
            <div className="card stack">
              <h3>Links de recepção (sem compartilhar sua senha)</h3>
              <p className="small">
                Quem recebe este link consegue apenas validar entradas e consultar confirmados deste
                evento. Você pode revogar o acesso a qualquer momento.
              </p>
              <form onSubmit={handleCreateStaffLink} className="r8-share-row">
                <input
                  type="text"
                  maxLength={80}
                  aria-label="Rótulo do link de recepção"
                  placeholder="Ex: Portaria Principal"
                  value={staffLabel}
                  onChange={(e) => setStaffLabel(e.target.value)}
                />
                <button type="submit" className="btn btn--sm" disabled={busy || !staffLabel.trim()}>
                  Gerar link de equipe
                </button>
              </form>

              {latestStaffUrl && (
                <div className="alert alert--info stack" style={{ gap: '8px' }}>
                  <small>Copie agora (por segurança o token não é exibido novamente):</small>
                  <div className="r8-share-row">
                    <input
                      type="text"
                      readOnly
                      value={latestStaffUrl}
                      aria-label="Novo link de recepção"
                    />
                    <button
                      type="button"
                      className="btn btn--sm"
                      onClick={async () => {
                        await navigator.clipboard.writeText(latestStaffUrl).catch(() => {});
                        onToast('Link de recepção copiado.');
                      }}
                    >
                      <Copy size={14} aria-hidden="true" />
                      Copiar
                    </button>
                  </div>
                </div>
              )}

              <div>
                {overview.staffLinks.map((lnk) => (
                  <div key={lnk.id} className="r7-entry">
                    <div>
                      <strong>{lnk.label}</strong>
                      <small>{lnk.revokedAt ? 'Revogado' : 'Ativo'}</small>
                    </div>
                    {!lnk.revokedAt && (
                      <button
                        type="button"
                        className="btn btn--outline btn--sm btn--icon"
                        aria-label={`Revogar link ${lnk.label}`}
                        onClick={() => handleRevokeStaffLink(lnk.id)}
                      >
                        <Trash2 size={14} aria-hidden="true" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </>
      )}

      {undoTarget && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="undo-checkin-title"
        >
          <div className="modal-panel">
            <h2 id="undo-checkin-title" style={{ fontSize: '20px' }}>
              Estornar entrada de {undoTarget.name}?
            </h2>
            <div className="field">
              <label htmlFor="undo-reason-input">Motivo obrigatório</label>
              <input
                id="undo-reason-input"
                type="text"
                maxLength={200}
                value={undoReason}
                onChange={(e) => setUndoReason(e.target.value)}
                placeholder="Ex: leitura acidental"
              />
            </div>
            {undoError && (
              <div className="alert alert--error" role="alert">
                {undoError}
              </div>
            )}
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
                disabled={busy}
                onClick={handleConfirmUndo}
              >
                Confirmar estorno
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
