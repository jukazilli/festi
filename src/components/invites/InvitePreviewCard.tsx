import { Calendar, MapPin } from 'lucide-react';
import { formatEventDatePtBr } from '../../domain/events';
import type { InviteTheme } from '../../domain/invites';
import { ThemeIcon } from './ThemeIcon';

interface InvitePreviewCardProps {
  readonly title: string;
  readonly message: string;
  readonly location: string;
  readonly eventDate: string | null;
  readonly rsvpDeadline: string | null;
  readonly theme: InviteTheme;
  readonly maxGuestsPerGroup: number;
  readonly children?: React.ReactNode;
}

export function InvitePreviewCard({
  title,
  message,
  location,
  eventDate,
  rsvpDeadline,
  theme,
  maxGuestsPerGroup,
  children,
}: InvitePreviewCardProps) {
  const formattedDate = eventDate ? formatEventDatePtBr(eventDate) : '';
  const formattedDeadline = rsvpDeadline ? formatEventDatePtBr(rsvpDeadline) : '';

  return (
    <div className="invite-card">
      <div className={`invite-cover theme-${theme} invite-cover--${theme}`} aria-hidden="true">
        {theme !== 'photo' ? (
          <span className="r9-theme-icon-badge">
            <ThemeIcon theme={theme} size={28} />
          </span>
        ) : null}
      </div>
      <div className="invite-inner">
        <div className="invite-title">
          {formattedDate && (
            <small style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
              <Calendar size={13} aria-hidden="true" />
              {formattedDate}
            </small>
          )}
          <h2>{title.trim() || 'Seu evento'}</h2>
          <p>{message.trim() || 'Vamos celebrar juntos! Confirme sua presença.'}</p>
          {location.trim() && (
            <div className="invite-location">
              <MapPin size={14} aria-hidden="true" />
              <span>{location}</span>
            </div>
          )}
          {formattedDeadline && (
            <div>
              <span className="invite-deadline">Confirmar até {formattedDeadline}</span>
            </div>
          )}
        </div>

        <div className="invite-form">
          {children ?? (
            <div className="stack" style={{ gap: '8px', textAlign: 'center' }}>
              <h3>Quem vai participar?</h3>
              <p className="small">
                Até {maxGuestsPerGroup} pessoa(s) por confirmação, informando se é adulto ou
                criança.
              </p>
              <div
                className="btn btn--outline btn--sm"
                aria-disabled="true"
                style={{ opacity: 0.7 }}
              >
                Prévia do formulário de confirmação
              </div>
            </div>
          )}
        </div>

        <div className="invite-brand">Criado com Festi</div>
      </div>
    </div>
  );
}
