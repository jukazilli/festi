import { useEffect, useState } from 'react';
import {
  deleteSavedPlan,
  duplicatePlanPremisesOnly,
  listSavedPlans,
  renameSavedPlan,
  savePlanLocally,
  type StoredPlanRecord,
} from '../../infrastructure/localDraftStore';

export function SavedPlansApp() {
  const [records, setRecords] = useState<readonly StoredPlanRecord[]>([]);
  const [error, setError] = useState('');
  const [toast, setToast] = useState('');
  const [renameTarget, setRenameTarget] = useState<StoredPlanRecord | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<StoredPlanRecord | null>(null);

  function refresh() {
    const res = listSavedPlans();
    if (!res.ok) {
      setError(res.message);
      setRecords([]);
      return;
    }
    setError('');
    setRecords(res.value);
  }

  useEffect(() => {
    refresh();
  }, []);

  function showToast(msg: string) {
    setToast(msg);
    window.setTimeout(() => setToast((cur) => (cur === msg ? '' : cur)), 3200);
  }

  function handleDuplicate(record: StoredPlanRecord) {
    const copy = duplicatePlanPremisesOnly(record.plan);
    const saved = savePlanLocally(copy);
    if (!saved.ok) {
      setError(saved.message);
      return;
    }
    refresh();
    showToast('Cópia criada sem compras, estoque ou pagamentos.');
  }

  function handleConfirmRename() {
    if (!renameTarget) return;
    const res = renameSavedPlan(renameTarget.id, renameValue);
    if (!res.ok) {
      setError(res.message);
      return;
    }
    setRenameTarget(null);
    refresh();
    showToast('Nome atualizado.');
  }

  function handleConfirmDelete() {
    if (!deleteTarget) return;
    const res = deleteSavedPlan(deleteTarget.id);
    if (!res.ok) {
      setError(res.message);
      return;
    }
    setDeleteTarget(null);
    refresh();
    showToast('Planejamento excluído deste dispositivo.');
  }

  return (
    <section className="app-shell app-shell--narrow" aria-label="Meus planejamentos salvos">
      <header className="app-head">
        <div>
          <h1 style={{ fontSize: 'clamp(28px, 3.8vw, 40px)' }}>Meus planejamentos</h1>
          <p>
            Rascunhos salvos somente neste navegador. Evite salvar em dispositivos compartilhados.
          </p>
        </div>
        <a className="btn btn--sm" href="/calculadora-de-festa">
          Novo planejamento
        </a>
      </header>

      {error && (
        <div className="alert alert--error" role="alert" style={{ marginBottom: '16px' }}>
          {error}
        </div>
      )}

      {records.length === 0 ? (
        <div className="card stack" style={{ alignItems: 'flex-start' }}>
          <h2>Nenhum planejamento salvo ainda</h2>
          <p>
            Calcule sua festa e clique em &ldquo;Salvar neste dispositivo&rdquo; para retomar
            depois.
          </p>
          <a className="btn" href="/calculadora-de-festa">
            Calcular quantidades
          </a>
        </div>
      ) : (
        <div className="stack">
          {records.map((rec) => (
            <article key={rec.id} className="card row-between">
              <div>
                <h3>{rec.plan.title.trim() || 'Minha festa'}</h3>
                <small style={{ display: 'block' }}>
                  {rec.plan.adults + rec.plan.kids} convidados ·{' '}
                  {rec.plan.items.filter((i) => !i.archived).length} itens · v{rec.plan.version} ·
                  salvo em {new Date(rec.savedAt).toLocaleDateString('pt-BR')}
                </small>
              </div>
              <div className="actions-row">
                <a className="btn btn--sm" href={`/planejamento?id=${encodeURIComponent(rec.id)}`}>
                  Abrir
                </a>
                <button
                  type="button"
                  className="btn btn--outline btn--sm"
                  onClick={() => {
                    setRenameTarget(rec);
                    setRenameValue(rec.plan.title.trim() || 'Minha festa');
                  }}
                >
                  Renomear
                </button>
                <button
                  type="button"
                  className="btn btn--secondary btn--sm"
                  onClick={() => handleDuplicate(rec)}
                >
                  Duplicar
                </button>
                <button
                  type="button"
                  className="btn btn--danger btn--sm"
                  onClick={() => setDeleteTarget(rec)}
                >
                  Excluir
                </button>
              </div>
            </article>
          ))}
        </div>
      )}

      <div className="alert alert--lav" style={{ marginTop: '24px' }}>
        <strong>Sincronização em nuvem (próxima etapa)</strong>
        <p className="small">
          A integração com a conta única gratuita Satortenet (SSO OIDC + PKCE) e salvamento em banco
          remoto está planejada para a Fatia 2.
        </p>
      </div>

      {renameTarget && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="rename-title"
        >
          <div className="modal-panel">
            <h2 id="rename-title" style={{ fontSize: '22px' }}>
              Renomear planejamento
            </h2>
            <div className="field">
              <label htmlFor="rename-input">Novo nome</label>
              <input
                id="rename-input"
                type="text"
                maxLength={90}
                value={renameValue}
                onChange={(e) => setRenameValue(e.target.value)}
              />
            </div>
            <div className="modal-foot">
              <button
                type="button"
                className="btn btn--outline"
                onClick={() => setRenameTarget(null)}
              >
                Cancelar
              </button>
              <button type="button" className="btn" onClick={handleConfirmRename}>
                Salvar
              </button>
            </div>
          </div>
        </div>
      )}

      {deleteTarget && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-title"
        >
          <div className="modal-panel">
            <h2 id="delete-title" style={{ fontSize: '22px' }}>
              Excluir planejamento?
            </h2>
            <p className="small">
              A cópia de &ldquo;{deleteTarget.plan.title.trim() || 'Minha festa'}&rdquo; será
              removida apenas deste navegador.
            </p>
            <div className="modal-foot">
              <button
                type="button"
                className="btn btn--outline"
                onClick={() => setDeleteTarget(null)}
              >
                Cancelar
              </button>
              <button type="button" className="btn btn--danger" onClick={handleConfirmDelete}>
                Excluir
              </button>
            </div>
          </div>
        </div>
      )}

      {toast && (
        <div className="toast" role="status" aria-live="polite">
          {toast}
        </div>
      )}
    </section>
  );
}
