import type {
  AuthUser,
  CountSource,
  CreateEventInput,
  EventWithPlan,
  FestiEvent,
  UpdateEventInput,
} from '../domain/events/types';
import type {
  CreateGuestInput,
  FestiGuest,
  FestiInvite,
  GuestSummaryCounts,
  PublicInviteView,
  PublicRsvpMemberInput,
  RsvpGroupMember,
  UpdateGuestInput,
  UpsertInviteInput,
} from '../domain/invites/types';
import type { PartyPlan } from '../domain/planning/types';

export interface AuthMeResponse {
  readonly authenticated: boolean;
  readonly ssoConfigured: boolean;
  readonly user: AuthUser | null;
}

export type ApiResult<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly kind: 'unauthorized'; readonly message: string }
  | {
      readonly ok: false;
      readonly kind: 'conflict';
      readonly message: string;
      readonly currentEvent?: FestiEvent;
      readonly currentPlan?: PartyPlan;
      readonly currentVersion?: number;
    }
  | { readonly ok: false; readonly kind: 'validation'; readonly message: string }
  | { readonly ok: false; readonly kind: 'not_found'; readonly message: string }
  | { readonly ok: false; readonly kind: 'unavailable'; readonly message: string };

async function parseErrorJson(res: Response): Promise<Record<string, unknown>> {
  try {
    const parsed: unknown = await res.json();
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

async function apiRequest<T>(path: string, init?: RequestInit): Promise<ApiResult<T>> {
  let res: Response;
  try {
    res = await fetch(path, {
      credentials: 'same-origin',
      ...init,
      headers: {
        ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
        ...(init?.headers ?? {}),
      },
    });
  } catch {
    return {
      ok: false,
      kind: 'unavailable',
      message: 'Não foi possível conectar ao servidor agora. Seus dados locais foram preservados.',
    };
  }

  const contentType = res.headers.get('Content-Type') ?? '';
  if (!contentType.includes('application/json')) {
    return {
      ok: false,
      kind: 'unavailable',
      message: 'Serviço de conta e eventos não está ativo neste ambiente de prévia estática.',
    };
  }

  if (res.ok) {
    return { ok: true, value: (await res.json()) as T };
  }

  const errBody = await parseErrorJson(res);
  const message =
    typeof errBody.error === 'string' && errBody.error
      ? errBody.error
      : 'Não foi possível concluir a operação.';

  if (res.status === 401) return { ok: false, kind: 'unauthorized', message };
  if (res.status === 404) return { ok: false, kind: 'not_found', message };
  if (res.status === 400 || res.status === 413 || res.status === 415 || res.status === 422) {
    return { ok: false, kind: 'validation', message };
  }
  if (res.status === 409) {
    return {
      ok: false,
      kind: 'conflict',
      message,
      ...(errBody.currentEvent ? { currentEvent: errBody.currentEvent as FestiEvent } : {}),
      ...(errBody.currentPlan ? { currentPlan: errBody.currentPlan as PartyPlan } : {}),
      ...(typeof errBody.currentVersion === 'number'
        ? { currentVersion: errBody.currentVersion }
        : {}),
    };
  }
  return { ok: false, kind: 'unavailable', message };
}

export function fetchAuthMe(): Promise<ApiResult<AuthMeResponse>> {
  return apiRequest<AuthMeResponse>('/api/v1/auth/me');
}

export function logoutAccount(): Promise<ApiResult<{ ok: true }>> {
  return apiRequest<{ ok: true }>('/api/v1/auth/logout', { method: 'POST' });
}

export function listRemoteEvents(): Promise<ApiResult<{ events: readonly FestiEvent[] }>> {
  return apiRequest<{ events: readonly FestiEvent[] }>('/api/v1/events');
}

export function getRemoteEvent(eventId: string): Promise<ApiResult<EventWithPlan>> {
  return apiRequest<EventWithPlan>(`/api/v1/events/${encodeURIComponent(eventId)}`);
}

export function createRemoteEvent(
  input: CreateEventInput,
): Promise<ApiResult<{ event: FestiEvent; duplicate: boolean }>> {
  return apiRequest<{ event: FestiEvent; duplicate: boolean }>('/api/v1/events', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export function updateRemoteEvent(
  eventId: string,
  input: UpdateEventInput,
): Promise<ApiResult<{ event: FestiEvent }>> {
  return apiRequest<{ event: FestiEvent }>(`/api/v1/events/${encodeURIComponent(eventId)}`, {
    method: 'PATCH',
    body: JSON.stringify(input),
  });
}

export function saveRemoteEventPlan(
  eventId: string,
  input: {
    readonly expectedVersion: number | null;
    readonly countSource: CountSource;
    readonly plan: PartyPlan;
  },
): Promise<ApiResult<{ plan: PartyPlan; planVersion: number; countSource: CountSource }>> {
  return apiRequest<{ plan: PartyPlan; planVersion: number; countSource: CountSource }>(
    `/api/v1/events/${encodeURIComponent(eventId)}/plan`,
    {
      method: 'PUT',
      body: JSON.stringify(input),
    },
  );
}

export function deleteRemoteEvent(eventId: string): Promise<ApiResult<{ ok: true }>> {
  return apiRequest<{ ok: true }>(`/api/v1/events/${encodeURIComponent(eventId)}`, {
    method: 'DELETE',
  });
}

export interface InviteResponse {
  readonly invite: FestiInvite | null;
  readonly sharePath: string | null;
  readonly eventDefaults: {
    readonly title: string;
    readonly eventDate: string | null;
    readonly rsvpDeadline: string | null;
    readonly location: string;
    readonly timezone: string;
    readonly eventType: string;
  };
}

export function getRemoteInvite(eventId: string): Promise<ApiResult<InviteResponse>> {
  return apiRequest<InviteResponse>(`/api/v1/events/${encodeURIComponent(eventId)}/invite`);
}

export function saveRemoteInvite(
  eventId: string,
  input: UpsertInviteInput,
): Promise<ApiResult<{ invite: FestiInvite; sharePath: string }>> {
  return apiRequest<{ invite: FestiInvite; sharePath: string }>(
    `/api/v1/events/${encodeURIComponent(eventId)}/invite`,
    {
      method: 'PUT',
      body: JSON.stringify(input),
    },
  );
}

export function rotateRemoteInviteToken(
  eventId: string,
): Promise<ApiResult<{ invite: FestiInvite; sharePath: string }>> {
  return apiRequest<{ invite: FestiInvite; sharePath: string }>(
    `/api/v1/events/${encodeURIComponent(eventId)}/invite/rotate-token`,
    { method: 'POST' },
  );
}

export function listRemoteGuests(
  eventId: string,
): Promise<ApiResult<{ guests: readonly FestiGuest[]; summary: GuestSummaryCounts }>> {
  return apiRequest<{ guests: readonly FestiGuest[]; summary: GuestSummaryCounts }>(
    `/api/v1/events/${encodeURIComponent(eventId)}/guests`,
  );
}

export function createRemoteGuest(
  eventId: string,
  input: CreateGuestInput,
): Promise<ApiResult<{ guest: FestiGuest }>> {
  return apiRequest<{ guest: FestiGuest }>(`/api/v1/events/${encodeURIComponent(eventId)}/guests`, {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export function updateRemoteGuest(
  eventId: string,
  guestId: string,
  input: UpdateGuestInput,
): Promise<ApiResult<{ guest: FestiGuest }>> {
  return apiRequest<{ guest: FestiGuest }>(
    `/api/v1/events/${encodeURIComponent(eventId)}/guests/${encodeURIComponent(guestId)}`,
    {
      method: 'PATCH',
      body: JSON.stringify(input),
    },
  );
}

export function deleteRemoteGuest(
  eventId: string,
  guestId: string,
): Promise<ApiResult<{ ok: true }>> {
  return apiRequest<{ ok: true }>(
    `/api/v1/events/${encodeURIComponent(eventId)}/guests/${encodeURIComponent(guestId)}`,
    { method: 'DELETE' },
  );
}

export function fetchPublicInvite(
  token: string,
  groupToken?: string | null,
): Promise<ApiResult<{ invite: PublicInviteView; ownGroup: readonly RsvpGroupMember[] | null }>> {
  return apiRequest<{ invite: PublicInviteView; ownGroup: readonly RsvpGroupMember[] | null }>(
    `/api/v1/public/invites/${encodeURIComponent(token)}`,
    groupToken ? { headers: { 'X-Festi-Group-Token': groupToken } } : undefined,
  );
}

export function submitPublicRsvp(
  token: string,
  payload: {
    readonly members: readonly PublicRsvpMemberInput[];
    readonly idempotencyKey?: string;
  },
  groupToken?: string | null,
): Promise<
  ApiResult<{
    ok: true;
    created: boolean;
    replayed: boolean;
    members: readonly RsvpGroupMember[];
    manageToken?: string;
  }>
> {
  return apiRequest(`/api/v1/public/invites/${encodeURIComponent(token)}/rsvp`, {
    method: 'POST',
    ...(groupToken ? { headers: { 'X-Festi-Group-Token': groupToken } } : {}),
    body: JSON.stringify(payload),
  });
}
