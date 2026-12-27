export type InviteTheme = 'party' | 'romance' | 'nature' | 'night' | 'photo';

export type GuestAgeGroup = 'adult' | 'kid' | 'unknown';

export type GuestStatus = 'pending' | 'confirmed' | 'declined';

export type GuestSource = 'host' | 'rsvp';

export type InviteClosedReason = 'manual' | 'deadline_passed' | 'event_archived' | null;

export interface FestiInvite {
  readonly eventId: string;
  readonly publicToken: string;
  readonly title: string;
  readonly message: string;
  readonly location: string;
  readonly eventDate: string | null;
  readonly rsvpDeadline: string | null;
  readonly rsvpClosed: boolean;
  readonly theme: InviteTheme;
  readonly maxGuestsPerGroup: number;
  readonly version: number;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface PublicInviteView {
  readonly title: string;
  readonly message: string;
  readonly location: string;
  readonly eventDate: string | null;
  readonly rsvpDeadline: string | null;
  readonly rsvpClosed: boolean;
  readonly theme: InviteTheme;
  readonly maxGuestsPerGroup: number;
  readonly timezone: string;
  readonly eventType: string;
  readonly accessControlEnabled?: boolean;
  readonly isOpen: boolean;
  readonly closedReason: InviteClosedReason;
}

export interface RsvpGroupMember {
  readonly id: string;
  readonly name: string;
  readonly ageGroup: 'adult' | 'kid';
  readonly status: 'confirmed' | 'declined';
}

export interface FestiGuest {
  readonly id: string;
  readonly eventId: string;
  readonly groupId: string | null;
  readonly name: string;
  readonly ageGroup: GuestAgeGroup;
  readonly status: GuestStatus;
  readonly source: GuestSource;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface GuestSummaryCounts {
  readonly total: number;
  readonly confirmed: number;
  readonly confirmedAdults: number;
  readonly confirmedKids: number;
  readonly confirmedUnknown: number;
  readonly pending: number;
  readonly declined: number;
}

export type RsvpSyncStatus = 'no_confirmed' | 'blocked_unknown' | 'in_sync' | 'needs_revision';

export interface RsvpSyncEvaluation {
  readonly status: RsvpSyncStatus;
  readonly summary: GuestSummaryCounts;
  readonly proposedAdults: number;
  readonly proposedKids: number;
  readonly deltaAdults: number;
  readonly deltaKids: number;
}

export interface UpsertInviteInput {
  readonly title: string;
  readonly message?: string;
  readonly location?: string;
  readonly eventDate?: string | null;
  readonly rsvpDeadline?: string | null;
  readonly rsvpClosed?: boolean;
  readonly theme: InviteTheme;
  readonly maxGuestsPerGroup: number;
}

export interface CreateGuestInput {
  readonly name: string;
  readonly ageGroup?: GuestAgeGroup;
  readonly status?: GuestStatus;
}

export interface UpdateGuestInput {
  readonly name?: string;
  readonly ageGroup?: GuestAgeGroup;
  readonly status?: GuestStatus;
}

export interface PublicRsvpMemberInput {
  readonly name: string;
  readonly ageGroup: 'adult' | 'kid';
  readonly status: 'confirmed' | 'declined';
}

export interface UserParticipationPass {
  readonly guestId: string;
  readonly guestName: string;
  readonly publicToken: string;
  readonly eventTitle: string;
  readonly eventDate: string | null;
  readonly location: string;
  readonly checkedInAt: string | null;
}

export interface UserParticipation {
  readonly groupId: string;
  readonly eventTitle: string;
  readonly eventDate: string | null;
  readonly location: string;
  readonly eventType: string;
  readonly accessControlEnabled: boolean;
  readonly invitePublicToken: string | null;
  readonly members: readonly RsvpGroupMember[];
  readonly passes: readonly UserParticipationPass[];
}

export type InviteThemeIconName = 'party-popper' | 'heart' | 'leaf' | 'sparkles' | 'camera';

export const INVITE_THEMES: readonly InviteTheme[] = [
  'party',
  'romance',
  'nature',
  'night',
  'photo',
];

export const INVITE_THEME_META: Readonly<
  Record<
    InviteTheme,
    { readonly label: string; readonly iconName: InviteThemeIconName; readonly subtitle: string }
  >
> = {
  party: { label: 'Festa', iconName: 'party-popper', subtitle: 'Cores vivas e alegria' },
  romance: { label: 'Romântico', iconName: 'heart', subtitle: 'Moldura dupla e tons suaves' },
  nature: { label: 'Natural', iconName: 'leaf', subtitle: 'Verde leve e acolhedor' },
  night: { label: 'Noite', iconName: 'sparkles', subtitle: 'Lilás estrelado elegante' },
  photo: { label: 'Fotográfico', iconName: 'camera', subtitle: 'Capa festiva iluminada' },
};

export const INVITE_LIMITS = {
  TITLE_MAX: 120,
  MESSAGE_MAX: 600,
  LOCATION_MAX: 200,
  GUEST_NAME_MAX: 100,
  MAX_GUESTS_PER_GROUP_MIN: 1,
  MAX_GUESTS_PER_GROUP_MAX: 30,
  DEFAULT_MAX_GUESTS_PER_GROUP: 6,
} as const;
