export type CredentialStatus = 'active' | 'revoked';

export type CheckinResultKind =
  | 'authorized'
  | 'already_used'
  | 'revoked'
  | 'not_confirmed'
  | 'wrong_event'
  | 'invalid'
  | 'access_disabled'
  | 'invalid_staff'
  | 'undone';

export interface AccessPass {
  readonly guestId: string;
  readonly guestName: string;
  readonly publicToken: string;
  readonly eventTitle: string;
  readonly eventDate: string | null;
  readonly location: string;
  readonly checkedInAt: string | null;
}

export interface AdmissionGuestRow {
  readonly guestId: string;
  readonly name: string;
  readonly ageGroup: 'adult' | 'kid' | 'unknown';
  readonly credentialId: string | null;
  readonly publicToken: string | null;
  readonly credentialStatus: CredentialStatus | null;
  readonly checkedInAt: string | null;
  readonly checkedInBy: string | null;
}

export interface AdmissionLogEntry {
  readonly id: string;
  readonly action: string;
  readonly actorType: string;
  readonly actorLabel: string;
  readonly reason: string | null;
  readonly createdAt: string;
}

export interface ReceptionStaffLink {
  readonly id: string;
  readonly label: string;
  readonly revokedAt: string | null;
  readonly createdAt: string;
}

export interface AdmissionMetrics {
  readonly confirmed: number;
  readonly entered: number;
  readonly waiting: number;
}

export interface AdmissionOverview {
  readonly accessControlEnabled: boolean;
  readonly eventTitle: string;
  readonly eventDate: string | null;
  readonly location: string;
  readonly metrics: AdmissionMetrics;
  readonly guests: readonly AdmissionGuestRow[];
  readonly logs: readonly AdmissionLogEntry[];
  readonly staffLinks: readonly ReceptionStaffLink[];
}

export interface CheckinOutcome {
  readonly ok: boolean;
  readonly result: CheckinResultKind;
  readonly message: string;
  readonly guestId?: string;
  readonly guestName?: string;
  readonly checkedInAt?: string;
}

export interface ReceptionSessionView {
  readonly label: string;
  readonly eventTitle: string;
  readonly eventDate: string | null;
  readonly location: string;
  readonly accessControlEnabled: boolean;
  readonly metrics: AdmissionMetrics;
  readonly guests: readonly Omit<AdmissionGuestRow, 'publicToken'>[];
}
