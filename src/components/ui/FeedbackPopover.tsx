import { useEffect, useRef, useState, type SyntheticEvent } from 'react';
import { MessageSquareHeart, X } from 'lucide-react';
import {
  fetchToolRatingSummary,
  submitToolRating,
  type RatingSummary,
} from '../../infrastructure/apiClient';

export type FestiRatingToolId =
  'calculadora' | 'planejador' | 'eventos' | 'casamento' | 'convites' | 'geral';

export interface FeedbackPopoverProps {
  readonly toolId: FestiRatingToolId;
}

const SCORE_LABELS: readonly string[] = [
  '1: Nada útil',
  '2: Pouco útil',
  '3: Razoavelmente útil',
  '4: Útil',
  '5: Muito útil',
];

function createResultEventId(toolId: string): string {
  try {
    const bytes = new Uint8Array(6);
    crypto.getRandomValues(bytes);
    const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
    return `festi-${toolId}-${hex}`;
  } catch {
    return `festi-${toolId}-${Date.now().toString(36)}`;
  }
}

/**
 * Popover não modal de avaliação de utilidade (ADR R40 Satortenet).
 * Nunca exibe médias abaixo de 10 avaliações autênticas e nunca bloqueia tarefas.
 */
export function FeedbackPopover({ toolId }: FeedbackPopoverProps) {
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState<number | null>(null);
  const [comment, setComment] = useState('');
  const [summary, setSummary] = useState<RatingSummary | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState('');

  const resultEventIdRef = useRef<string>('');
  const containerRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const loadedSummaryRef = useRef(false);

  useEffect(() => {
    resultEventIdRef.current = createResultEventId(toolId);
    try {
      if (window.sessionStorage.getItem(`festi:rated:${toolId}`) === '1') {
        setSubmitted(true);
      }
    } catch {
      // sessionStorage opcional
    }
  }, [toolId]);

  useEffect(() => {
    if (!open) return;

    if (!loadedSummaryRef.current) {
      loadedSummaryRef.current = true;
      void fetchToolRatingSummary(toolId).then((res) => {
        if (res.ok) {
          setSummary(res.value);
        }
      });
    }

    function handleKeyDown(event: KeyboardEvent): void {
      if (event.key === 'Escape') {
        setOpen(false);
        triggerRef.current?.focus();
      }
    }

    function handlePointerDown(event: MouseEvent): void {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    }

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('mousedown', handlePointerDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('mousedown', handlePointerDown);
    };
  }, [open, toolId]);

  async function handleSubmit(event: SyntheticEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (selected === null) {
      setError('Escolha uma nota de 1 a 5 para enviar sua avaliação.');
      return;
    }
    setSubmitting(true);
    setError('');
    const trimmed = comment.trim();
    const res = await submitToolRating({
      toolId,
      value: selected,
      resultEventId: resultEventIdRef.current || createResultEventId(toolId),
      ...(trimmed !== '' ? { comment: trimmed } : {}),
    });
    setSubmitting(false);

    if (!res.ok) {
      setError(res.message);
      return;
    }

    setSummary(res.value.summary);
    setSubmitted(true);
    try {
      window.sessionStorage.setItem(`festi:rated:${toolId}`, '1');
    } catch {
      // sessionStorage opcional
    }
  }

  return (
    <div ref={containerRef} className="fb-anchor no-print">
      {open && (
        <div
          id="festi-feedback-popover"
          className="fb-popover"
          role="dialog"
          aria-modal="false"
          aria-labelledby="fb-popover-title"
        >
          <div className="fb-popover__head">
            <h2 id="fb-popover-title" className="fb-popover__title">
              Esta ferramenta foi útil?
            </h2>
            <button
              type="button"
              className="fb-popover__close"
              aria-label="Fechar avaliação"
              onClick={() => {
                setOpen(false);
                triggerRef.current?.focus();
              }}
            >
              <X size={16} aria-hidden="true" />
            </button>
          </div>

          {summary && summary.count >= summary.minPublicCount && summary.average !== null && (
            <p className="fb-popover__public">
              Média {summary.average.toFixed(1).replace('.', ',')}/5 ({summary.count} avaliações)
            </p>
          )}

          {submitted ? (
            <p className="fb-popover__done" role="status">
              Obrigado! Sua avaliação ajuda a melhorar o Festi.
            </p>
          ) : (
            <form className="fb-popover__form" onSubmit={(e) => void handleSubmit(e)}>
              <div className="fb-scale" role="group" aria-label="Nota de 1 a 5">
                {[1, 2, 3, 4, 5].map((score) => (
                  <button
                    key={score}
                    type="button"
                    className="fb-scale__btn"
                    aria-pressed={selected === score}
                    aria-label={SCORE_LABELS[score - 1]}
                    onClick={() => {
                      setSelected(score);
                      setError('');
                    }}
                  >
                    {score}
                  </button>
                ))}
              </div>
              <div className="fb-scale__hints" aria-hidden="true">
                <span>Nada útil</span>
                <span>Muito útil</span>
              </div>

              {selected !== null && (
                <div className="fb-popover__comment">
                  <label htmlFor={`fb-comment-${toolId}`}>
                    Comentário privado (opcional) — não inclua dados pessoais.
                  </label>
                  <textarea
                    id={`fb-comment-${toolId}`}
                    rows={3}
                    maxLength={500}
                    value={comment}
                    placeholder="Conte o que funcionou bem ou o que podemos melhorar."
                    onChange={(e) => setComment(e.target.value)}
                  />
                  <div className="fb-popover__meta">
                    <small>{comment.length}/500</small>
                    <button type="submit" className="btn btn--sm" disabled={submitting}>
                      {submitting ? 'Enviando...' : 'Enviar avaliação'}
                    </button>
                  </div>
                </div>
              )}

              {error && (
                <p className="alert alert--error fb-popover__err" role="alert">
                  {error}
                </p>
              )}
            </form>
          )}
        </div>
      )}

      <button
        ref={triggerRef}
        type="button"
        className="fb-trigger"
        aria-expanded={open}
        aria-controls="festi-feedback-popover"
        aria-haspopup="dialog"
        onClick={() => setOpen((prev) => !prev)}
      >
        <MessageSquareHeart size={17} aria-hidden="true" />
        <span>Avaliar</span>
      </button>
    </div>
  );
}
