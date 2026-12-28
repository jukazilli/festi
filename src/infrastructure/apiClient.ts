import type {
  AccessPass,
  AdmissionOverview,
  CheckinOutcome,
  ReceptionSessionView,
  ReceptionStaffLink,
} from '../domain/admission/types';
import type {
  AuthUser,
  CountSource,
  CreateEventInput,
  EventWithPlan,
  FestiEvent,
  UpdateEventInput,
} from '../domain/events/types';
import type {
  FestiGiftItem,
  FestiGiftList,
  FestiGiftReservation,
  PublicGiftListView,
} from '../domain/gifts/types';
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
  UserParticipation,
} from '../domain/invites/types';
import type { PartyPlan } from '../domain/planning/types';
import type {
  CreateHostTaskInput,
  HostTask,
  HostTaskSummary,
  UpdateHostTaskInput,
} from '../domain/tasks/types';
import type { WeddingPlanData } from '../domain/wedding/types';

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
      message: 'Não foi possível conectar ao servidor agora. Tente novamente em instantes.',
    };
  }

  const contentType = res.headers.get('Content-Type') ?? '';
  if (!contentType.includes('application/json')) {
    return {
      ok: false,
      kind: 'unavailable',
      message: 'O serviço não respondeu corretamente. Tente novamente em instantes.',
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
): Promise<
  ApiResult<{
    invite: PublicInviteView;
    ownGroup: readonly RsvpGroupMember[] | null;
    ownPasses?: readonly AccessPass[];
  }>
> {
  return apiRequest<{
    invite: PublicInviteView;
    ownGroup: readonly RsvpGroupMember[] | null;
    ownPasses?: readonly AccessPass[];
  }>(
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
    ownPasses?: readonly AccessPass[];
    manageToken?: string;
  }>
> {
  return apiRequest(`/api/v1/public/invites/${encodeURIComponent(token)}/rsvp`, {
    method: 'POST',
    ...(groupToken ? { headers: { 'X-Festi-Group-Token': groupToken } } : {}),
    body: JSON.stringify(payload),
  });
}

// Fatia 4: Controle de acesso QR & Recepção
export function getAdmissionOverview(eventId: string): Promise<ApiResult<AdmissionOverview>> {
  return apiRequest<AdmissionOverview>(
    `/api/v1/events/${encodeURIComponent(eventId)}/admission/overview`,
  );
}

export function toggleAdmissionControl(
  eventId: string,
  enabled: boolean,
): Promise<ApiResult<{ enabled: boolean; issuedCount: number }>> {
  return apiRequest<{ enabled: boolean; issuedCount: number }>(
    `/api/v1/events/${encodeURIComponent(eventId)}/admission/toggle`,
    { method: 'POST', body: JSON.stringify({ enabled }) },
  );
}

export function hostCheckin(
  eventId: string,
  payload: { readonly token?: string; readonly guestId?: string },
): Promise<ApiResult<CheckinOutcome>> {
  return apiRequest<CheckinOutcome>(
    `/api/v1/events/${encodeURIComponent(eventId)}/admission/checkin`,
    { method: 'POST', body: JSON.stringify(payload) },
  );
}

export function hostUndoCheckin(
  eventId: string,
  guestId: string,
  reason: string,
): Promise<ApiResult<{ ok: true }>> {
  return apiRequest<{ ok: true }>(`/api/v1/events/${encodeURIComponent(eventId)}/admission/undo`, {
    method: 'POST',
    body: JSON.stringify({ guestId, reason }),
  });
}

export function reissueCredential(
  eventId: string,
  guestId: string,
): Promise<ApiResult<{ ok: true; publicToken: string | null }>> {
  return apiRequest<{ ok: true; publicToken: string | null }>(
    `/api/v1/events/${encodeURIComponent(eventId)}/admission/credentials/${encodeURIComponent(guestId)}/reissue`,
    { method: 'POST' },
  );
}

export function revokeCredential(
  eventId: string,
  guestId: string,
): Promise<ApiResult<{ ok: true; publicToken: null }>> {
  return apiRequest<{ ok: true; publicToken: null }>(
    `/api/v1/events/${encodeURIComponent(eventId)}/admission/credentials/${encodeURIComponent(guestId)}/revoke`,
    { method: 'POST' },
  );
}

export function createReceptionStaffLink(
  eventId: string,
  label: string,
): Promise<ApiResult<{ link: ReceptionStaffLink; staffToken: string; sharePath: string }>> {
  return apiRequest<{ link: ReceptionStaffLink; staffToken: string; sharePath: string }>(
    `/api/v1/events/${encodeURIComponent(eventId)}/admission/reception-links`,
    { method: 'POST', body: JSON.stringify({ label }) },
  );
}

export function revokeReceptionStaffLink(
  eventId: string,
  linkId: string,
): Promise<ApiResult<{ ok: true }>> {
  return apiRequest<{ ok: true }>(
    `/api/v1/events/${encodeURIComponent(eventId)}/admission/reception-links/${encodeURIComponent(linkId)}`,
    { method: 'DELETE' },
  );
}

export function fetchReceptionSession(
  staffToken: string,
): Promise<ApiResult<ReceptionSessionView>> {
  return apiRequest<ReceptionSessionView>('/api/v1/reception/session', {
    headers: { 'X-Festi-Reception-Token': staffToken },
  });
}

export function staffCheckin(
  staffToken: string,
  payload: { readonly token?: string; readonly guestId?: string },
): Promise<ApiResult<CheckinOutcome>> {
  return apiRequest<CheckinOutcome>('/api/v1/reception/checkin', {
    method: 'POST',
    headers: { 'X-Festi-Reception-Token': staffToken },
    body: JSON.stringify(payload),
  });
}

export function staffUndoCheckin(
  staffToken: string,
  guestId: string,
  reason: string,
): Promise<ApiResult<CheckinOutcome>> {
  return apiRequest<CheckinOutcome>('/api/v1/reception/undo', {
    method: 'POST',
    headers: { 'X-Festi-Reception-Token': staffToken },
    body: JSON.stringify({ guestId, reason }),
  });
}

// Fatia 5: Lista de presentes & Planejador de casamento
export interface HostGiftsResponse {
  readonly giftList: FestiGiftList | null;
  readonly sharePath: string | null;
  readonly eventTitle: string;
  readonly items: readonly FestiGiftItem[];
  readonly reservations: readonly FestiGiftReservation[];
}

export function getHostGifts(eventId: string): Promise<ApiResult<HostGiftsResponse>> {
  return apiRequest<HostGiftsResponse>(`/api/v1/events/${encodeURIComponent(eventId)}/gifts`);
}

export function saveHostGiftList(
  eventId: string,
  input: { readonly title: string; readonly description: string; readonly isActive: boolean },
): Promise<ApiResult<{ giftList: FestiGiftList; sharePath: string }>> {
  return apiRequest<{ giftList: FestiGiftList; sharePath: string }>(
    `/api/v1/events/${encodeURIComponent(eventId)}/gifts`,
    { method: 'PUT', body: JSON.stringify(input) },
  );
}

export function rotateGiftListToken(
  eventId: string,
): Promise<ApiResult<{ sharePath: string; publicToken: string }>> {
  return apiRequest<{ sharePath: string; publicToken: string }>(
    `/api/v1/events/${encodeURIComponent(eventId)}/gifts/rotate-token`,
    { method: 'POST' },
  );
}

export function createHostGiftItem(
  eventId: string,
  input: {
    readonly name: string;
    readonly productUrl: string;
    readonly notes?: string;
    readonly desiredQty: number;
  },
): Promise<ApiResult<{ item: FestiGiftItem }>> {
  return apiRequest<{ item: FestiGiftItem }>(
    `/api/v1/events/${encodeURIComponent(eventId)}/gifts/items`,
    { method: 'POST', body: JSON.stringify(input) },
  );
}

export function deleteHostGiftItem(
  eventId: string,
  itemId: string,
): Promise<ApiResult<{ ok: true }>> {
  return apiRequest<{ ok: true }>(
    `/api/v1/events/${encodeURIComponent(eventId)}/gifts/items/${encodeURIComponent(itemId)}`,
    { method: 'DELETE' },
  );
}

export function releaseHostGiftReservation(
  eventId: string,
  resId: string,
): Promise<ApiResult<{ ok: true }>> {
  return apiRequest<{ ok: true }>(
    `/api/v1/events/${encodeURIComponent(eventId)}/gifts/reservations/${encodeURIComponent(resId)}/release`,
    { method: 'POST' },
  );
}

export function fetchPublicGiftList(
  token: string,
): Promise<ApiResult<{ giftList: PublicGiftListView }>> {
  return apiRequest<{ giftList: PublicGiftListView }>(
    `/api/v1/public/gifts/${encodeURIComponent(token)}`,
  );
}

export function reservePublicGift(
  token: string,
  input: { readonly itemId: string; readonly reserverName: string; readonly qty: number },
): Promise<ApiResult<{ ok: true; itemName: string; qty: number; cancelToken: string }>> {
  return apiRequest<{ ok: true; itemName: string; qty: number; cancelToken: string }>(
    `/api/v1/public/gifts/${encodeURIComponent(token)}/reserve`,
    { method: 'POST', body: JSON.stringify(input) },
  );
}

export function cancelPublicGiftReservation(
  token: string,
  cancelToken: string,
): Promise<ApiResult<{ ok: true }>> {
  return apiRequest<{ ok: true }>(`/api/v1/public/gifts/${encodeURIComponent(token)}/cancel`, {
    method: 'POST',
    headers: { 'X-Festi-Gift-Cancel-Token': cancelToken },
  });
}

export function getHostWedding(eventId: string): Promise<
  ApiResult<{
    wedding: WeddingPlanData | null;
    eventDefaults: { readonly title: string; readonly eventDate: string | null };
  }>
> {
  return apiRequest(`/api/v1/events/${encodeURIComponent(eventId)}/wedding`);
}

export function saveHostWedding(
  eventId: string,
  input: {
    readonly ceremonyLocation: string;
    readonly receptionLocation: string;
    readonly estimatedGuests: number | null;
    readonly budgetCents: number | null;
    readonly tasks: WeddingPlanData['tasks'];
    readonly vendors: WeddingPlanData['vendors'];
    readonly expectedVersion: number | null;
  },
): Promise<ApiResult<{ ok: true; version: number }>> {
  return apiRequest(`/api/v1/events/${encodeURIComponent(eventId)}/wedding`, {
    method: 'PUT',
    body: JSON.stringify(input),
  });
}

// R09: Participações do convidado ("Meus eventos -> Participei")
export function listUserParticipations(): Promise<
  ApiResult<{ participations: readonly UserParticipation[] }>
> {
  return apiRequest<{ participations: readonly UserParticipation[] }>('/api/v1/participations');
}

export function claimRsvpParticipation(input: {
  readonly inviteToken: string;
  readonly manageToken: string;
}): Promise<ApiResult<{ ok: true; groupId: string }>> {
  return apiRequest<{ ok: true; groupId: string }>('/api/v1/participations/claim', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

// Fatia 6: Tarefas do anfitrião por evento
export function listEventTasks(
  eventId: string,
): Promise<ApiResult<{ tasks: readonly HostTask[]; summary: HostTaskSummary }>> {
  return apiRequest<{ tasks: readonly HostTask[]; summary: HostTaskSummary }>(
    `/api/v1/events/${encodeURIComponent(eventId)}/tasks`,
  );
}

export function createEventTask(
  eventId: string,
  input: CreateHostTaskInput,
): Promise<ApiResult<{ task: HostTask }>> {
  return apiRequest<{ task: HostTask }>(`/api/v1/events/${encodeURIComponent(eventId)}/tasks`, {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export function seedEventTasks(
  eventId: string,
): Promise<ApiResult<{ tasks: readonly HostTask[]; summary: HostTaskSummary }>> {
  return apiRequest<{ tasks: readonly HostTask[]; summary: HostTaskSummary }>(
    `/api/v1/events/${encodeURIComponent(eventId)}/tasks/seed`,
    { method: 'POST' },
  );
}

export function updateEventTask(
  eventId: string,
  taskId: string,
  patch: UpdateHostTaskInput,
): Promise<ApiResult<{ task: HostTask }>> {
  return apiRequest<{ task: HostTask }>(
    `/api/v1/events/${encodeURIComponent(eventId)}/tasks/${encodeURIComponent(taskId)}`,
    { method: 'PATCH', body: JSON.stringify(patch) },
  );
}

export function deleteEventTask(eventId: string, taskId: string): Promise<ApiResult<{ ok: true }>> {
  return apiRequest<{ ok: true }>(
    `/api/v1/events/${encodeURIComponent(eventId)}/tasks/${encodeURIComponent(taskId)}`,
    { method: 'DELETE' },
  );
}

// Avaliações de utilidade (ADR R40 Satortenet)
export interface RatingSummary {
  readonly toolId: string;
  readonly count: number;
  readonly average: number | null;
  readonly minPublicCount: number;
}

export function fetchToolRatingSummary(toolId: string): Promise<ApiResult<RatingSummary>> {
  return apiRequest<RatingSummary>(`/api/v1/ratings?tool=${encodeURIComponent(toolId)}`);
}

export function submitToolRating(input: {
  readonly toolId: string;
  readonly value: number;
  readonly resultEventId: string;
  readonly comment?: string;
}): Promise<ApiResult<{ ok: true; summary: RatingSummary }>> {
  return apiRequest<{ ok: true; summary: RatingSummary }>('/api/v1/ratings', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}
