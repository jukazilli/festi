import { useEffect, useState } from 'react';
import {
  buildCsvExport,
  buildTextExport,
  buildWhatsAppShareUrl,
  type PartyPlan,
} from '../../domain/planning';

interface ExportModalProps {
  readonly plan: PartyPlan;
  readonly onClose: () => void;
}

function triggerDownload(content: string, filename: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function ExportModal({ plan, onClose }: ExportModalProps) {
  const [feedback, setFeedback] = useState<string>('');
  const textContent = buildTextExport(plan);
  const slug = (plan.title.trim() || 'festi-planejamento')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 48);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(textContent);
      setFeedback('Texto copiado para a área de transferência.');
    } catch {
      setFeedback('Não foi possível copiar automaticamente. Selecione o texto acima.');
    }
  }

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="export-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal-panel">
        <div className="row-between">
          <h2 id="export-modal-title" style={{ fontSize: '22px' }}>
            Exportar planejamento
          </h2>
          <button type="button" className="btn btn--outline btn--sm" onClick={onClose}>
            Fechar
          </button>
        </div>

        <p className="small">
          O arquivo gerado reflete o estado atual da sua lista e orçamento, sinalizando valores
          pendentes quando houver.
        </p>

        <pre className="export-pre" tabIndex={0}>
          {textContent}
        </pre>

        {feedback && (
          <div className="alert alert--info" role="status">
            {feedback}
          </div>
        )}

        <div className="modal-foot">
          <button type="button" className="btn btn--outline btn--sm" onClick={handleCopy}>
            Copiar texto
          </button>
          <button
            type="button"
            className="btn btn--secondary btn--sm"
            onClick={() => {
              triggerDownload(textContent, `${slug || 'festi'}.txt`, 'text/plain;charset=utf-8');
              setFeedback('Arquivo TXT baixado.');
            }}
          >
            Baixar TXT
          </button>
          <button
            type="button"
            className="btn btn--mint btn--sm"
            onClick={() => {
              triggerDownload(
                buildCsvExport(plan),
                `${slug || 'festi'}.csv`,
                'text/csv;charset=utf-8',
              );
              setFeedback('Planilha CSV (UTF-8) baixada.');
            }}
          >
            Baixar CSV
          </button>
          <button
            type="button"
            className="btn btn--outline btn--sm"
            onClick={() => {
              onClose();
              window.print();
            }}
          >
            Imprimir
          </button>
          <a
            className="btn btn--sm"
            href={buildWhatsAppShareUrl(plan)}
            target="_blank"
            rel="noopener noreferrer"
          >
            Abrir no WhatsApp
          </a>
        </div>
      </div>
    </div>
  );
}
