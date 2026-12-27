import { Camera, Heart, Leaf, PartyPopper, Sparkles } from 'lucide-react';
import type { InviteTheme } from '../../domain/invites';

interface ThemeIconProps {
  readonly theme: InviteTheme;
  readonly size?: number;
}

export function ThemeIcon({ theme, size = 24 }: ThemeIconProps) {
  switch (theme) {
    case 'party':
      return <PartyPopper size={size} strokeWidth={2} aria-hidden="true" />;
    case 'romance':
      return <Heart size={size} strokeWidth={2} aria-hidden="true" />;
    case 'nature':
      return <Leaf size={size} strokeWidth={2} aria-hidden="true" />;
    case 'night':
      return <Sparkles size={size} strokeWidth={2} aria-hidden="true" />;
    case 'photo':
      return <Camera size={size} strokeWidth={2} aria-hidden="true" />;
  }
}
