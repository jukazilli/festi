import { useCallback, useEffect, useState } from 'react';
import { Copy, ExternalLink, RefreshCw, Trash2 } from 'lucide-react';
import type { FestiEvent } from '../../domain/events';
import type { FestiGiftItem, FestiGiftList, FestiGiftReservation } from '../../domain/gifts';
import {
  createHostGiftItem,
  deleteHostGiftItem,
  getHostGifts,
  releaseHostGiftReservation,
  rotateGiftListToken,
  saveHostGiftList,
} from '../../infrastructure/apiClient';

interface GiftListPanelProps {
  readonly event: FestiEvent;
  readonly onUnauthorized: () => void;
  readonly onToast: (msg: string) => void;
}

export function GiftListPanel({ event, onUnauthorized, onToast }: GiftListPanelProps) {
  const [giftList, setGiftList] = useState<FestiGiftList | null>(null);
  const [sharePath, setSharePath] = useState<string | null>(null);
  const [items, setItems] = useState<readonly FestiGiftItem[]>([]);
  const [reservations, setReservations] = useState<readonly FestiGiftReservation[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const [listTitle, setListTitle] = useState(`Lista de presentes · ${event.title}`);
  const [listDesc, setListDesc] = useState(
    'Escolha um item para reservar. Não há cobrança online — combinamos com carinho.',
  );
  const [isActive, setIsActive] = useState(true);

  const [itemName, setItemName] = useState('');
  const [itemUrl, setItemUrl] = useState('');
  const [itemQty, setItemQty] = useState('1');

  const load = useCallback(async () => {
    const res = await getHostGifts(event.id);
    if (!res.ok) {
      if (res.kind === 'unauthorized') {
        onUnauthorized();
        return;
      }
      setError(res.message);
      setLoading(false);
      return;
    }
    if (res.value.giftList) {
      setGiftList(res.value.giftList);
      setListTitle(res.value.giftList.title);
      setListDesc(res.value.giftList.description);
      setIsActive(res.value.giftList.isActive);
    }
    setSharePath(res.value.sharePath);
    setItems(res.value.items);
    setReservations(res.value.reservations);
    setLoading(false);
  }, [event.id, onUnauthorized]);

  useEffect(() => {
    void load();
  }, [load]);

  async function handleSaveList(nextActive?: boolean) {
    setBusy(true);
    setError('');
    const res = await saveHostGiftList(event.id, {
      title: listTitle.trim(),
      description: listDesc.trim(),
      isActive: nextActive ?? isActive,
    });
    setBusy(false);
    if (!res.ok) {
      if (res.kind === 'unauthorized') {
        onUnauthorized();
        return;
      }
      setError(res.message);
      return;
    }
    setGiftList(res.value.giftList);
    setSharePath(res.value.sharePath);
    setIsActive(res.value.giftList.isActive);
    onToast('Lista de presentes salva.');
  }

  async function handleRotate() {
    setBusy(true);
    const res = await rotateGiftListToken(event.id);
    setBusy(false);
    if (!res.ok) {
      if (res.kind === 'unauthorized') {
        onUnauthorized();
        return;
      }
      setError(res.message);
      return;
    }
    setSharePath(res.value.sharePath);
    onToast('Novo link de presentes gerado.');
  }

  async function handleAddItem(e: React.SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError('');
    const res = await createHostGiftItem(event.id, {
      name: itemName.trim(),
      productUrl: itemUrl.trim(),
      desiredQty: Number(itemQty),
    });
    setBusy(false);
    if (!res.ok) {
      if (res.kind === 'unauthorized') {
        onUnauthorized();
        return;
      }
      setError(res.message);
      return;
    }
    setItemName('');
    setItemUrl('');
    setItemQty('1');
    onToast('Presente adicionado.');
    await load();
  }

  async function handleDeleteItem(itemId: string) {
    setBusy(true);
    const res = await deleteHostGiftItem(event.id, itemId);
    setBusy(false);
    if (!res.ok) {
      if (res.kind === 'unauthorized') {
        onUnauthorized();
        return;
      }
      setError(res.message);
      return;
    }
    onToast('Presente removido.');
    await load();
  }

  async function handleRelease(resId: string) {
    setBusy(true);
    const res = await releaseHostGiftReservation(event.id, resId);
    setBusy(false);
    if (!res.ok) {
      if (res.kind === 'unauthorized') {
        onUnauthorized();
        return;
      }
      setError(res.message);
      return;
    }
    onToast('Reserva liberada.');
    await load();
  }

  if (loading) {
    return (
      <div className="card">
        <p>Carregando lista de presentes...</p>
      </div>
    );
  }

  const fullUrl =
    typeof window !== 'undefined' && sharePath ? `${window.location.origin}${sharePath}` : '';

  return (
    <div className="stack">
      {error && (
        <div className="alert alert--error" role="alert">
          {error}
        </div>
      )}

      <div className="card stack">
        <div className="row-between">
          <div>
            <h3>Lista de presentes</h3>
            <small>
              Reservas sem venda ou pagamento online. Ninguém vê quem reservou outros itens.
            </small>
          </div>
          {giftList && (
            <span className={`pill ${isActive ? 'pill--mint' : 'pill--muted'}`}>
              {isActive ? 'Ativa' : 'Pausada'}
            </span>
          )}
        </div>

        <div className="field">
          <label htmlFor="gift-list-title">Título da lista</label>
          <input
            id="gift-list-title"
            type="text"
            maxLength={120}
            value={listTitle}
            onChange={(e) => setListTitle(e.target.value)}
          />
        </div>
        <div className="field">
          <label htmlFor="gift-list-desc">Mensagem aos convidados</label>
          <textarea
            id="gift-list-desc"
            maxLength={500}
            value={listDesc}
            onChange={(e) => setListDesc(e.target.value)}
          />
        </div>
        <div className="actions-row">
          <button
            type="button"
            className="btn btn--sm"
            disabled={busy}
            onClick={() => handleSaveList()}
          >
            {giftList ? 'Salvar lista' : 'Ativar lista de presentes'}
          </button>
          {giftList && (
            <button
              type="button"
              className="btn btn--outline btn--sm"
              disabled={busy}
              onClick={() => handleSaveList(!isActive)}
            >
              {isActive ? 'Pausar reservas' : 'Reativar reservas'}
            </button>
          )}
        </div>

        {fullUrl && (
          <div
            className="stack"
            style={{ gap: '8px', paddingTop: '8px', borderTop: '1px solid var(--line)' }}
          >
            <div className="r8-share-row">
              <input
                type="text"
                readOnly
                aria-label="Link público da lista de presentes"
                value={fullUrl}
              />
              <button
                type="button"
                className="btn btn--sm"
                onClick={async () => {
                  await navigator.clipboard.writeText(fullUrl).catch(() => {});
                  onToast('Link da lista copiado.');
                }}
              >
                <Copy size={14} aria-hidden="true" />
                Copiar link
              </button>
            </div>
            <div className="actions-row">
              <a
                className="btn btn--outline btn--sm"
                href={sharePath ?? '#'}
                target="_blank"
                rel="noopener noreferrer"
              >
                <ExternalLink size={14} aria-hidden="true" />
                Abrir lista pública
              </a>
              <button
                type="button"
                className="btn btn--outline btn--sm"
                disabled={busy}
                onClick={handleRotate}
              >
                <RefreshCw size={14} aria-hidden="true" />
                Regenerar link
              </button>
            </div>
          </div>
        )}
      </div>

      {giftList && (
        <>
          <div className="card stack">
            <h3>Adicionar presente</h3>
            <form onSubmit={handleAddItem} className="form-grid form-grid--3" noValidate>
              <div className="field">
                <label htmlFor="gift-item-name">Nome do presente</label>
                <input
                  id="gift-item-name"
                  type="text"
                  maxLength={100}
                  value={itemName}
                  onChange={(e) => setItemName(e.target.value)}
                  placeholder="Jogo de toalhas"
                />
              </div>
              <div className="field">
                <label htmlFor="gift-item-url">Link da loja (opcional)</label>
                <input
                  id="gift-item-url"
                  type="url"
                  maxLength={400}
                  value={itemUrl}
                  onChange={(e) => setItemUrl(e.target.value)}
                  placeholder="https://"
                />
              </div>
              <div className="field">
                <label htmlFor="gift-item-qty">Quantidade desejada</label>
                <input
                  id="gift-item-qty"
                  type="number"
                  min={1}
                  max={100}
                  value={itemQty}
                  onChange={(e) => setItemQty(e.target.value)}
                />
              </div>
              <div>
                <button type="submit" className="btn btn--sm" disabled={busy}>
                  Adicionar presente
                </button>
              </div>
            </form>
          </div>

          <div className="card">
            <h3 style={{ marginBottom: '10px' }}>Itens ({items.length})</h3>
            {items.length === 0 ? (
              <p className="small">Nenhum presente cadastrado ainda.</p>
            ) : (
              <div>
                {items.map((it) => (
                  <div key={it.id} className="r8-gift-row">
                    <div>
                      <strong>{it.name}</strong>
                      <small style={{ display: 'block' }}>
                        {it.reservedQty}/{it.desiredQty} reservado(s) · {it.availableQty}{' '}
                        disponível(is)
                      </small>
                      {it.productUrl && (
                        <a
                          href={it.productUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="link-btn"
                          style={{ fontSize: '13px' }}
                        >
                          Ver produto
                        </a>
                      )}
                    </div>
                    <button
                      type="button"
                      className="btn btn--outline btn--sm btn--icon"
                      aria-label={`Remover ${it.name}`}
                      disabled={busy}
                      onClick={() => handleDeleteItem(it.id)}
                    >
                      <Trash2 size={14} aria-hidden="true" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {reservations.length > 0 && (
            <div className="card">
              <h3 style={{ marginBottom: '10px' }}>Reservas recebidas ({reservations.length})</h3>
              <p className="small" style={{ marginBottom: '8px' }}>
                Visível apenas para você (organizador).
              </p>
              {reservations.map((r) => (
                <div key={r.id} className="r8-gift-row">
                  <div>
                    <strong>{r.itemName}</strong>
                    <small style={{ display: 'block' }}>
                      {r.reserverName} · {r.qty} unidade(s)
                    </small>
                  </div>
                  <button
                    type="button"
                    className="btn btn--outline btn--sm"
                    disabled={busy}
                    onClick={() => handleRelease(r.id)}
                  >
                    Liberar reserva
                  </button>
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}
