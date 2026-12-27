import { useCallback, useEffect, useState } from 'react';
import { Check, Copy, ExternalLink } from 'lucide-react';
import { formatEventDatePtBr } from '../../domain/events';
import type { PublicGiftListView } from '../../domain/gifts';
import {
  cancelPublicGiftReservation,
  fetchPublicGiftList,
  reservePublicGift,
} from '../../infrastructure/apiClient';

export function PublicGiftListApp() {
  const [token, setToken] = useState('');
  const [cancelToken, setCancelToken] = useState('');
  const [giftList, setGiftList] = useState<PublicGiftListView | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const [reserveTarget, setReserveTarget] = useState<{
    id: string;
    name: string;
    availableQty: number;
  } | null>(null);
  const [reserverName, setReserverName] = useState('');
  const [reserveQty, setReserveQty] = useState('1');
  const [modalError, setModalError] = useState('');

  const [receiptCancelUrl, setReceiptCancelUrl] = useState('');
  const [copied, setCopied] = useState(false);
  const [message, setMessage] = useState('');

  const load = useCallback(async (tok: string) => {
    const res = await fetchPublicGiftList(tok);
    if (!res.ok) {
      setError(res.message);
      setLoading(false);
      return;
    }
    setGiftList(res.value.giftList);
    setLoading(false);
  }, []);

  useEffect(() => {
    const t = new URLSearchParams(window.location.search).get('t')?.trim() ?? '';
    const r = new URLSearchParams(window.location.hash.replace(/^#/, '')).get('r')?.trim() ?? '';
    setToken(t);
    setCancelToken(r);
    if (!t) {
      setError('Link de lista de presentes inválido.');
      setLoading(false);
      return;
    }
    void load(t);
  }, [load]);

  async function handleConfirmReserve(e: React.SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!reserveTarget || !token) return;
    setModalError('');
    setBusy(true);
    const res = await reservePublicGift(token, {
      itemId: reserveTarget.id,
      reserverName: reserverName.trim(),
      qty: Number(reserveQty),
    });
    setBusy(false);
    if (!res.ok) {
      setModalError(res.message);
      await load(token);
      return;
    }
    const url = `${window.location.origin}/presentes?t=${encodeURIComponent(token)}#r=${encodeURIComponent(res.value.cancelToken)}`;
    setCancelToken(res.value.cancelToken);
    setReceiptCancelUrl(url);
    setReserveTarget(null);
    setReserverName('');
    setReserveQty('1');
    setMessage(`Reserva de "${res.value.itemName}" registrada com sucesso!`);
    await load(token);
  }

  async function handleCancelOwn() {
    if (!token || !cancelToken) return;
    setBusy(true);
    setError('');
    const res = await cancelPublicGiftReservation(token, cancelToken);
    setBusy(false);
    if (!res.ok) {
      setError(res.message);
      return;
    }
    setCancelToken('');
    setReceiptCancelUrl('');
    setMessage('Sua reserva foi cancelada e o item voltou a ficar disponível.');
    window.history.replaceState(null, '', `/presentes?t=${encodeURIComponent(token)}`);
    await load(token);
  }

  if (loading) {
    return (
      <main className="r8-public-shell">
        <div className="card">Carregando lista de presentes...</div>
      </main>
    );
  }

  if (error && !giftList) {
    return (
      <main className="r8-public-shell">
        <div
          className="card stack"
          style={{ maxWidth: '460px', width: '100%', textAlign: 'center' }}
        >
          <h1>Lista indisponível</h1>
          <p className="small">{error}</p>
        </div>
      </main>
    );
  }

  if (!giftList) return null;

  return (
    <main className="r8-public-shell">
      <div style={{ width: '100%', maxWidth: '640px' }} className="stack">
        <div style={{ textAlign: 'center' }}>
          <strong style={{ fontSize: '22px', color: 'var(--brand-dark)' }}>festi.</strong>
        </div>

        <div className="card stack" style={{ textAlign: 'center' }}>
          {giftList.eventDate && <small>{formatEventDatePtBr(giftList.eventDate)}</small>}
          <h1 style={{ fontSize: 'clamp(24px, 4vw, 32px)' }}>{giftList.title}</h1>
          {giftList.description && <p className="small">{giftList.description}</p>}
          <span className="pill pill--lav" style={{ justifySelf: 'center' }}>
            Reserva gratuita · sem pagamento online
          </span>
        </div>

        {message && (
          <div className="alert alert--info" role="status">
            <strong style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
              <Check size={16} aria-hidden="true" />
              {message}
            </strong>
          </div>
        )}

        {error && (
          <div className="alert alert--error" role="alert">
            {error}
          </div>
        )}

        {receiptCancelUrl && (
          <div className="alert alert--lav stack" style={{ gap: '8px' }}>
            <small>Guarde este link privado caso precise liberar sua reserva depois:</small>
            <button
              type="button"
              className="btn btn--outline btn--sm"
              onClick={async () => {
                await navigator.clipboard.writeText(receiptCancelUrl).catch(() => {});
                setCopied(true);
              }}
            >
              <Copy size={14} aria-hidden="true" />
              {copied ? 'Link privado copiado!' : 'Copiar link para cancelar reserva'}
            </button>
          </div>
        )}

        {cancelToken && !receiptCancelUrl && (
          <div className="alert alert--lav row-between">
            <small>Você abriu o link de uma reserva sua.</small>
            <button
              type="button"
              className="btn btn--danger btn--sm"
              disabled={busy}
              onClick={handleCancelOwn}
            >
              Cancelar minha reserva
            </button>
          </div>
        )}

        {!giftList.isActive && (
          <div className="alert alert--warn">Esta lista não está aceitando novas reservas.</div>
        )}

        <div className="card">
          {giftList.items.length === 0 ? (
            <p className="small">Nenhum presente disponível ainda.</p>
          ) : (
            giftList.items.map((item) => (
              <div key={item.id} className="r8-gift-row">
                <div style={{ minWidth: 0, flex: '1 1 220px' }}>
                  <strong>{item.name}</strong>
                  <small style={{ display: 'block' }}>
                    {item.availableQty > 0
                      ? `${item.availableQty} disponível(is) de ${item.desiredQty}`
                      : 'Totalmente reservado'}
                  </small>
                  {item.productUrl && (
                    <a
                      href={item.productUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="link-btn"
                      style={{
                        fontSize: '13px',
                        display: 'inline-flex',
                        gap: '4px',
                        alignItems: 'center',
                      }}
                    >
                      Ver referência
                      <ExternalLink size={12} aria-hidden="true" />
                    </a>
                  )}
                </div>
                <button
                  type="button"
                  className="btn btn--sm"
                  disabled={!giftList.isActive || item.availableQty <= 0 || busy}
                  onClick={() => {
                    setReserveTarget({
                      id: item.id,
                      name: item.name,
                      availableQty: item.availableQty,
                    });
                    setReserveQty('1');
                    setModalError('');
                  }}
                >
                  {item.availableQty > 0 ? 'Reservar' : 'Reservado'}
                </button>
              </div>
            ))
          )}
        </div>
      </div>

      {reserveTarget && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="reserve-gift-title"
        >
          <form className="modal-panel" onSubmit={handleConfirmReserve}>
            <h2 id="reserve-gift-title" style={{ fontSize: '20px' }}>
              Reservar {reserveTarget.name}
            </h2>
            <p className="small">
              Seu nome fica visível apenas para o organizador, nunca na lista pública.
            </p>
            <div className="field">
              <label htmlFor="reserver-name">Seu nome</label>
              <input
                id="reserver-name"
                type="text"
                maxLength={100}
                required
                value={reserverName}
                onChange={(e) => setReserverName(e.target.value)}
              />
            </div>
            {reserveTarget.availableQty > 1 && (
              <div className="field">
                <label htmlFor="reserve-qty">Quantidade (até {reserveTarget.availableQty})</label>
                <input
                  id="reserve-qty"
                  type="number"
                  min={1}
                  max={reserveTarget.availableQty}
                  value={reserveQty}
                  onChange={(e) => setReserveQty(e.target.value)}
                />
              </div>
            )}
            {modalError && (
              <div className="alert alert--error" role="alert">
                {modalError}
              </div>
            )}
            <div className="modal-foot">
              <button
                type="button"
                className="btn btn--outline"
                onClick={() => setReserveTarget(null)}
              >
                Cancelar
              </button>
              <button type="submit" className="btn" disabled={busy}>
                {busy ? 'Reservando...' : 'Confirmar reserva'}
              </button>
            </div>
          </form>
        </div>
      )}
    </main>
  );
}
