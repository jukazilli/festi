import { isDeadlineExpired } from './counts';
import {
  INVITE_LIMITS,
  INVITE_THEMES,
  type CreateGuestInput,
  type GuestAgeGroup,
  type GuestStatus,
  type InviteTheme,
  type PublicRsvpMemberInput,
  type UpdateGuestInput,
  type UpsertInviteInput,
} from './types';

export type InviteValidationResult<T> =
  { readonly ok: true; readonly value: T } | { readonly ok: false; readonly message: string };

const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const THEME_SET = new Set<string>(INVITE_THEMES);
const AGE_GROUP_SET = new Set<string>(['adult', 'kid', 'unknown']);
const STATUS_SET = new Set<string>(['pending', 'confirmed', 'declined']);

function isValidIsoDate(value: string): boolean {
  if (!ISO_DATE_PATTERN.test(value)) return false;
  const parsed = new Date(`${value}T12:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return false;
  return parsed.toISOString().slice(0, 10) === value;
}

export function isInviteTheme(value: string): value is InviteTheme {
  return THEME_SET.has(value);
}

export function validateUpsertInviteInput(
  raw: Record<string, unknown>,
  options: { readonly timezone?: string; readonly now?: Date } = {},
): InviteValidationResult<UpsertInviteInput> {
  const title = typeof raw.title === 'string' ? raw.title.trim() : '';
  if (!title || title.length > INVITE_LIMITS.TITLE_MAX) {
    return {
      ok: false,
      message: `Informe o título do convite (até ${INVITE_LIMITS.TITLE_MAX} caracteres).`,
    };
  }

  const message = typeof raw.message === 'string' ? raw.message.trim() : '';
  if (message.length > INVITE_LIMITS.MESSAGE_MAX) {
    return {
      ok: false,
      message: `A mensagem pode ter até ${INVITE_LIMITS.MESSAGE_MAX} caracteres.`,
    };
  }

  const location = typeof raw.location === 'string' ? raw.location.trim() : '';
  if (location.length > INVITE_LIMITS.LOCATION_MAX) {
    return {
      ok: false,
      message: `O local pode ter até ${INVITE_LIMITS.LOCATION_MAX} caracteres.`,
    };
  }

  let eventDate: string | null = null;
  if (raw.eventDate !== undefined && raw.eventDate !== null && raw.eventDate !== '') {
    if (typeof raw.eventDate !== 'string' || !isValidIsoDate(raw.eventDate)) {
      return { ok: false, message: 'Data do evento inválida.' };
    }
    eventDate = raw.eventDate;
  }

  let rsvpDeadline: string | null = null;
  if (raw.rsvpDeadline !== undefined && raw.rsvpDeadline !== null && raw.rsvpDeadline !== '') {
    if (typeof raw.rsvpDeadline !== 'string' || !isValidIsoDate(raw.rsvpDeadline)) {
      return { ok: false, message: 'Prazo de confirmação inválido.' };
    }
    rsvpDeadline = raw.rsvpDeadline;
  }

  if (rsvpDeadline && eventDate && rsvpDeadline > eventDate) {
    return {
      ok: false,
      message: 'O prazo de confirmação não pode ser depois da data do evento.',
    };
  }

  const themeRaw = typeof raw.theme === 'string' ? raw.theme : 'party';
  if (!isInviteTheme(themeRaw)) {
    return { ok: false, message: 'Tema visual do convite inválido.' };
  }

  const maxRaw =
    raw.maxGuestsPerGroup === undefined
      ? INVITE_LIMITS.DEFAULT_MAX_GUESTS_PER_GROUP
      : Number(raw.maxGuestsPerGroup);
  if (
    !Number.isInteger(maxRaw) ||
    maxRaw < INVITE_LIMITS.MAX_GUESTS_PER_GROUP_MIN ||
    maxRaw > INVITE_LIMITS.MAX_GUESTS_PER_GROUP_MAX
  ) {
    return {
      ok: false,
      message: `O limite por confirmação deve ser entre ${INVITE_LIMITS.MAX_GUESTS_PER_GROUP_MIN} e ${INVITE_LIMITS.MAX_GUESTS_PER_GROUP_MAX} pessoas.`,
    };
  }

  const rsvpClosed = Boolean(raw.rsvpClosed);
  if (
    !rsvpClosed &&
    rsvpDeadline &&
    isDeadlineExpired(rsvpDeadline, options.timezone ?? 'America/Sao_Paulo', options.now)
  ) {
    return {
      ok: false,
      message:
        'O prazo de confirmação já encerrou. Escolha uma nova data ou limpe o prazo para deixar as confirmações abertas.',
    };
  }

  return {
    ok: true,
    value: {
      title,
      message,
      location,
      eventDate,
      rsvpDeadline,
      rsvpClosed,
      theme: themeRaw,
      maxGuestsPerGroup: maxRaw,
    },
  };
}

export function validateCreateGuestInput(
  raw: Record<string, unknown>,
): InviteValidationResult<CreateGuestInput> {
  const name = typeof raw.name === 'string' ? raw.name.trim() : '';
  if (!name || name.length > INVITE_LIMITS.GUEST_NAME_MAX) {
    return {
      ok: false,
      message: `Informe o nome do convidado (até ${INVITE_LIMITS.GUEST_NAME_MAX} caracteres).`,
    };
  }

  const ageGroupRaw = raw.ageGroup === undefined ? 'unknown' : String(raw.ageGroup);
  if (!AGE_GROUP_SET.has(ageGroupRaw)) {
    return { ok: false, message: 'Faixa etária inválida.' };
  }

  const statusRaw = raw.status === undefined ? 'pending' : String(raw.status);
  if (!STATUS_SET.has(statusRaw)) {
    return { ok: false, message: 'Status do convidado inválido.' };
  }

  return {
    ok: true,
    value: {
      name,
      ageGroup: ageGroupRaw as GuestAgeGroup,
      status: statusRaw as GuestStatus,
    },
  };
}

export function validateUpdateGuestInput(
  raw: Record<string, unknown>,
): InviteValidationResult<UpdateGuestInput> {
  let name: string | undefined;
  let ageGroup: GuestAgeGroup | undefined;
  let status: GuestStatus | undefined;

  if (raw.name !== undefined) {
    if (typeof raw.name !== 'string') {
      return { ok: false, message: 'Nome do convidado inválido.' };
    }
    const trimmed = raw.name.trim();
    if (!trimmed || trimmed.length > INVITE_LIMITS.GUEST_NAME_MAX) {
      return {
        ok: false,
        message: `O nome deve ter entre 1 e ${INVITE_LIMITS.GUEST_NAME_MAX} caracteres.`,
      };
    }
    name = trimmed;
  }

  if (raw.ageGroup !== undefined) {
    const val = String(raw.ageGroup);
    if (!AGE_GROUP_SET.has(val)) {
      return { ok: false, message: 'Faixa etária inválida.' };
    }
    ageGroup = val as GuestAgeGroup;
  }

  if (raw.status !== undefined) {
    const val = String(raw.status);
    if (!STATUS_SET.has(val)) {
      return { ok: false, message: 'Status do convidado inválido.' };
    }
    status = val as GuestStatus;
  }

  if (name === undefined && ageGroup === undefined && status === undefined) {
    return { ok: false, message: 'Nenhum campo informado para atualizar.' };
  }

  return {
    ok: true,
    value: {
      ...(name !== undefined ? { name } : {}),
      ...(ageGroup !== undefined ? { ageGroup } : {}),
      ...(status !== undefined ? { status } : {}),
    },
  };
}

export function validatePublicRsvpMembers(
  rawMembers: unknown,
  maxGuestsPerGroup: number,
): InviteValidationResult<readonly PublicRsvpMemberInput[]> {
  if (!Array.isArray(rawMembers) || rawMembers.length < 1) {
    return { ok: false, message: 'Adicione pelo menos uma pessoa para enviar a resposta.' };
  }
  if (rawMembers.length > maxGuestsPerGroup) {
    return {
      ok: false,
      message: `Este convite permite até ${maxGuestsPerGroup} pessoa(s) por confirmação.`,
    };
  }

  const seen = new Set<string>();
  const normalized: PublicRsvpMemberInput[] = [];

  for (const item of rawMembers) {
    if (!item || typeof item !== 'object') {
      return { ok: false, message: 'Dados de convidado inválidos.' };
    }
    const rec = item as Record<string, unknown>;
    const name = typeof rec.name === 'string' ? rec.name.trim() : '';
    if (!name || name.length > INVITE_LIMITS.GUEST_NAME_MAX) {
      return {
        ok: false,
        message: `Cada nome deve ter entre 1 e ${INVITE_LIMITS.GUEST_NAME_MAX} caracteres.`,
      };
    }

    const dedupeKey = name.toLocaleLowerCase('pt-BR');
    if (seen.has(dedupeKey)) {
      return {
        ok: false,
        message: `O nome "${name}" foi adicionado mais de uma vez nesta confirmação.`,
      };
    }
    seen.add(dedupeKey);

    const ageGroup = String(rec.ageGroup ?? '');
    if (ageGroup !== 'adult' && ageGroup !== 'kid') {
      return { ok: false, message: `Informe se ${name} é adulto ou criança.` };
    }

    const status = String(rec.status ?? 'confirmed');
    if (status !== 'confirmed' && status !== 'declined') {
      return { ok: false, message: 'Escolha entre confirmar presença ou informar ausência.' };
    }

    normalized.push({ name, ageGroup, status });
  }

  return { ok: true, value: normalized };
}
