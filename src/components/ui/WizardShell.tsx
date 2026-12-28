import { useEffect, useRef } from 'react';
import { Check } from 'lucide-react';

interface WizardShellProps {
  readonly ariaLabel: string;
  readonly steps: readonly string[];
  readonly currentStep: number;
  readonly canJumpToStep?: (idx: number) => boolean;
  readonly onStepClick?: (idx: number) => void;
  readonly backAction?: React.ReactNode;
  readonly primaryAction?: React.ReactNode;
  readonly narrow?: boolean;
  readonly children: React.ReactNode;
}

export function WizardShell({
  ariaLabel,
  steps,
  currentStep,
  canJumpToStep,
  onStepClick,
  backAction,
  primaryAction,
  narrow = false,
  children,
}: WizardShellProps) {
  const prevStepRef = useRef(currentStep);

  useEffect(() => {
    if (prevStepRef.current !== currentStep) {
      prevStepRef.current = currentStep;
      window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
    }
  }, [currentStep]);

  return (
    <section className="r10-wizard" aria-label={ariaLabel}>
      <div className="r10-stepper-bar">
        <div className="r10-stepper-inner">
          <ol className="r10-stepper-list" aria-label="Etapas">
            {steps.map((label, idx) => {
              const isActive = idx === currentStep;
              const isDone = idx < currentStep;
              const clickable = Boolean(onStepClick && (canJumpToStep ? canJumpToStep(idx) : true));
              return (
                <li key={label}>
                  <button
                    type="button"
                    disabled={!clickable}
                    aria-current={isActive ? 'step' : undefined}
                    onClick={() => clickable && onStepClick?.(idx)}
                    className={`r10-step-btn ${
                      isActive ? 'r10-step-btn--active' : isDone ? 'r10-step-btn--done' : ''
                    }`}
                  >
                    <span className="r10-step-num" aria-hidden="true">
                      {isDone ? <Check size={13} /> : idx + 1}
                    </span>
                    <span>{label}</span>
                  </button>
                </li>
              );
            })}
          </ol>

          {(backAction || primaryAction) && (
            <div className="r10-top-nav-actions">
              {backAction}
              {primaryAction}
            </div>
          )}
        </div>
      </div>

      <div className={narrow ? 'r10-wizard-body r10-wizard-body--narrow' : 'r10-wizard-body'}>
        {children}
      </div>
    </section>
  );
}
