import { useId, useState } from 'react';
import { ChevronDown } from 'lucide-react';

interface CollapsibleSectionProps {
  readonly label: string;
  readonly defaultOpen?: boolean;
  readonly variant?: 'inline' | 'card';
  readonly children: React.ReactNode;
}

export function CollapsibleSection({
  label,
  defaultOpen = false,
  variant = 'inline',
  children,
}: CollapsibleSectionProps) {
  const [open, setOpen] = useState(defaultOpen);
  const contentId = useId();

  return (
    <div
      className={
        variant === 'card'
          ? 'r10-collapsible r10-collapsible--card'
          : 'r10-collapsible r10-collapsible--inline'
      }
    >
      <button
        type="button"
        className="r10-collapsible__trigger"
        aria-expanded={open}
        aria-controls={contentId}
        onClick={() => setOpen((cur) => !cur)}
      >
        <span>{label}</span>
        <ChevronDown
          size={16}
          aria-hidden="true"
          className={`r10-collapsible__chevron ${open ? 'r10-collapsible__chevron--open' : ''}`}
        />
      </button>
      {open && (
        <div id={contentId} className="r10-collapsible__body">
          {children}
        </div>
      )}
    </div>
  );
}
