import { useEffect, useRef } from 'react';
import { Check } from 'lucide-react';

interface WizardShellProps {
  readonly ariaLabel: string;
  readonly steps: readonly string[];
  readonly currentStep: number;
  readonly canJumpToStep?: (idx: number) => boolean;
  readonly onStepClick?: (idx: number) => void;
  readonly topRightAction?: React.ReactNode;
  readonly narrow?: boolean;
  readonly footerLeft?: React.ReactNode;
  readonly footerRight?: React.ReactNode;
  readonly children: React.ReactNode;
}

export function WizardShell({
  ariaLabel,
  steps,
  currentStep,
  canJumpToStep,
  onStepClick,
  topRightAction,
  narrow = false,
  footerLeft,
  footerRight,
  children,
}: WizardShellProps) {
  const showFooter = Boolean(footerLeft || footerRight);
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
          {topRightAction ? <div>{topRightAction}</div> : null}
        </div>
      </div>

      <div className={narrow ? 'r10-wizard-body r10-wizard-body--narrow' : 'r10-wizard-body'}>
        {children}
      </div>

      {showFooter && (
        <div className="r10-wizard-footer">
          <div
            className={
              narrow
                ? 'r10-wizard-footer-inner r10-wizard-footer-inner--narrow'
                : 'r10-wizard-footer-inner'
            }
          >
            <div>{footerLeft}</div>
            <div className="r10-wizard-footer-right">{footerRight}</div>
          </div>
        </div>
      )}
    </section>
  );
}
