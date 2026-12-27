import { DOMAIN_LIMITS, type EventType, type PartyPlan, type Result } from '../planning/types';
import type { CreateEventInput, EventKind, EventStatus, UpdateEventInput } from './types';

const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const VALID_EVENT_TYPES = new Set<EventType>([
  'Aniversário',
  'Chá de bebê',
  'Confraternização',
  'Churrasco',
  'Casamento',
  'Outro',
]);
const VALID_EVENT_KINDS = new Set<EventKind>(['party', 'wedding']);
const VALID_EVENT_STATUSES = new Set<EventStatus>(['active', 'archived']);
const VALID_SERVICE_MODES = new Set(['no_main_meal', 'with_hot_dish', 'with_full_meal']);
const VALID_UNITS = new Set(['un', 'g', 'mL']);
const VALID_ACQ_STATUSES = new Set(['ordered', 'received', 'cancelled']);

function isValidIsoDate(value: string): boolean {
  if (!ISO_DATE_PATTERN.test(value)) return false;
  const [y = 0, m = 0, d = 0] = value.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

function isSafeInt(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max;
}

function parseOptionalDate(raw: unknown, fieldLabel: string): Result<string | null> {
  if (raw === null || raw === undefined || raw === '') {
    return { ok: true, value: null };
  }
  if (typeof raw !== 'string' || !isValidIsoDate(raw.trim())) {
    return { ok: false, code: 'INVALID_DATE', message: `Informe uma ${fieldLabel} válida.` };
  }
  return { ok: true, value: raw.trim() };
}

export function validatePlanPayload(raw: unknown): Result<PartyPlan> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, code: 'INVALID_PLAN', message: 'Estrutura de planejamento inválida.' };
  }
  const p = raw as Record<string, unknown>;
  if (typeof p.id !== 'string' || p.id.trim().length < 1 || p.id.length > 100) {
    return { ok: false, code: 'INVALID_PLAN_ID', message: 'Identificador do plano inválido.' };
  }
  const title = typeof p.title === 'string' ? p.title.trim() : '';
  if (title.length > DOMAIN_LIMITS.MAX_TITLE_LENGTH) {
    return { ok: false, code: 'INVALID_TITLE', message: 'Nome do plano muito longo.' };
  }
  if (typeof p.eventType !== 'string' || !VALID_EVENT_TYPES.has(p.eventType as EventType)) {
    return { ok: false, code: 'INVALID_EVENT_TYPE', message: 'Tipo de evento inválido.' };
  }
  if (typeof p.serviceMode !== 'string' || !VALID_SERVICE_MODES.has(p.serviceMode)) {
    return { ok: false, code: 'INVALID_SERVICE_MODE', message: 'Formato de alimentação inválido.' };
  }
  if (
    !isSafeInt(p.adults, 0, DOMAIN_LIMITS.MAX_GUESTS) ||
    !isSafeInt(p.kids, 0, DOMAIN_LIMITS.MAX_GUESTS) ||
    p.adults + p.kids > DOMAIN_LIMITS.MAX_GUESTS
  ) {
    return {
      ok: false,
      code: 'INVALID_GUESTS',
      message: 'Quantidades de adultos e crianças inválidas.',
    };
  }
  if (
    p.targetBudgetCents !== null &&
    p.targetBudgetCents !== undefined &&
    !isSafeInt(p.targetBudgetCents, 0, DOMAIN_LIMITS.MAX_MONEY_CENTS)
  ) {
    return { ok: false, code: 'INVALID_BUDGET', message: 'Orçamento-alvo inválido.' };
  }
  if (!isSafeInt(p.version, 1, 1_000_000)) {
    return { ok: false, code: 'INVALID_VERSION', message: 'Versão do plano inválida.' };
  }
  if (!Array.isArray(p.items) || p.items.length > DOMAIN_LIMITS.MAX_ITEMS * 2) {
    return {
      ok: false,
      code: 'INVALID_ITEMS',
      message: 'Lista de itens inválida ou acima do limite.',
    };
  }

  let totalAcquisitions = 0;
  for (const itemRaw of p.items) {
    if (!itemRaw || typeof itemRaw !== 'object') {
      return { ok: false, code: 'INVALID_ITEM', message: 'Item inválido no planejamento.' };
    }
    const item = itemRaw as Record<string, unknown>;
    if (
      typeof item.id !== 'string' ||
      typeof item.name !== 'string' ||
      item.name.trim().length === 0 ||
      item.name.length > DOMAIN_LIMITS.MAX_ITEM_NAME_LENGTH
    ) {
      return { ok: false, code: 'INVALID_ITEM_NAME', message: 'Nome de item inválido.' };
    }
    if (typeof item.unit !== 'string' || !VALID_UNITS.has(item.unit)) {
      return { ok: false, code: 'INVALID_UNIT', message: 'Unidade de item inválida.' };
    }
    if (!isSafeInt(item.packSizeBase, 1, DOMAIN_LIMITS.MAX_BASE_QTY)) {
      return { ok: false, code: 'INVALID_PACK', message: 'Embalagem comercial inválida.' };
    }
    if (!isSafeInt(item.stockBase, 0, DOMAIN_LIMITS.MAX_BASE_QTY)) {
      return { ok: false, code: 'INVALID_STOCK', message: 'Estoque prévio inválido.' };
    }
    if (item.quoteCents !== null && !isSafeInt(item.quoteCents, 0, DOMAIN_LIMITS.MAX_MONEY_CENTS)) {
      return { ok: false, code: 'INVALID_QUOTE', message: 'Cotação inválida.' };
    }
    if (!Array.isArray(item.acquisitions)) {
      return { ok: false, code: 'INVALID_ACQUISITIONS', message: 'Histórico de compras inválido.' };
    }
    totalAcquisitions += item.acquisitions.length;
    if (totalAcquisitions > DOMAIN_LIMITS.MAX_ACQUISITIONS_PER_PLAN) {
      return {
        ok: false,
        code: 'MAX_ACQUISITIONS',
        message: 'Limite de compras por plano excedido.',
      };
    }
    for (const acqRaw of item.acquisitions) {
      if (!acqRaw || typeof acqRaw !== 'object') {
        return { ok: false, code: 'INVALID_ACQ', message: 'Registro de compra inválido.' };
      }
      const acq = acqRaw as Record<string, unknown>;
      if (typeof acq.status !== 'string' || !VALID_ACQ_STATUSES.has(acq.status)) {
        return { ok: false, code: 'INVALID_ACQ_STATUS', message: 'Situação de compra inválida.' };
      }
      if (!isSafeInt(acq.qtyBase, 1, DOMAIN_LIMITS.MAX_BASE_QTY)) {
        return { ok: false, code: 'INVALID_ACQ_QTY', message: 'Quantidade comprada inválida.' };
      }
      if (!isSafeInt(acq.paidCents, 0, DOMAIN_LIMITS.MAX_MONEY_CENTS)) {
        return { ok: false, code: 'INVALID_ACQ_PAID', message: 'Valor pago inválido.' };
      }
      if (acq.totalCents !== null && !isSafeInt(acq.totalCents, 0, DOMAIN_LIMITS.MAX_MONEY_CENTS)) {
        return { ok: false, code: 'INVALID_ACQ_TOTAL', message: 'Valor total inválido.' };
      }
      if (typeof acq.totalCents === 'number' && (acq.paidCents as number) > acq.totalCents) {
        return {
          ok: false,
          code: 'PAID_EXCEEDS_TOTAL',
          message: 'Valor pago não pode superar o valor total da compra.',
        };
      }
    }
  }

  if (!Array.isArray(p.extras) || p.extras.length > 200) {
    return { ok: false, code: 'INVALID_EXTRAS', message: 'Lista de despesas extras inválida.' };
  }
  for (const extraRaw of p.extras) {
    if (!extraRaw || typeof extraRaw !== 'object') {
      return { ok: false, code: 'INVALID_EXTRA', message: 'Despesa extra inválida.' };
    }
    const extra = extraRaw as Record<string, unknown>;
    if (
      typeof extra.name !== 'string' ||
      extra.name.trim().length === 0 ||
      extra.name.length > DOMAIN_LIMITS.MAX_EXTRA_NAME_LENGTH
    ) {
      return { ok: false, code: 'INVALID_EXTRA_NAME', message: 'Nome de despesa inválido.' };
    }
    if (!isSafeInt(extra.paidCents, 0, DOMAIN_LIMITS.MAX_MONEY_CENTS)) {
      return { ok: false, code: 'INVALID_EXTRA_PAID', message: 'Valor pago de despesa inválido.' };
    }
    if (
      extra.totalCents !== null &&
      !isSafeInt(extra.totalCents, 0, DOMAIN_LIMITS.MAX_MONEY_CENTS)
    ) {
      return {
        ok: false,
        code: 'INVALID_EXTRA_TOTAL',
        message: 'Valor total de despesa inválido.',
      };
    }
    if (typeof extra.totalCents === 'number' && (extra.paidCents as number) > extra.totalCents) {
      return {
        ok: false,
        code: 'PAID_EXCEEDS_TOTAL',
        message: 'Valor pago da despesa não pode superar o total.',
      };
    }
  }

  return { ok: true, value: raw as PartyPlan };
}

export function validateCreateEventInput(raw: unknown): Result<CreateEventInput> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, code: 'INVALID_BODY', message: 'Dados do evento inválidos.' };
  }
  const b = raw as Record<string, unknown>;
  const title = typeof b.title === 'string' ? b.title.trim() : '';
  if (title.length < 1 || title.length > DOMAIN_LIMITS.MAX_TITLE_LENGTH) {
    return {
      ok: false,
      code: 'INVALID_TITLE',
      message: `Informe o nome do evento (1 a ${DOMAIN_LIMITS.MAX_TITLE_LENGTH} caracteres).`,
    };
  }
  const kind = (typeof b.kind === 'string' ? b.kind : 'party') as EventKind;
  if (!VALID_EVENT_KINDS.has(kind)) {
    return { ok: false, code: 'INVALID_KIND', message: 'Categoria de evento inválida.' };
  }
  const eventType = (typeof b.eventType === 'string' ? b.eventType : 'Aniversário') as EventType;
  if (!VALID_EVENT_TYPES.has(eventType)) {
    return { ok: false, code: 'INVALID_EVENT_TYPE', message: 'Tipo de evento inválido.' };
  }
  const eventDateRes = parseOptionalDate(b.eventDate, 'data do evento');
  if (!eventDateRes.ok) return eventDateRes;
  const deadlineRes = parseOptionalDate(b.rsvpDeadline, 'data limite de confirmação');
  if (!deadlineRes.ok) return deadlineRes;
  if (deadlineRes.value && eventDateRes.value && deadlineRes.value > eventDateRes.value) {
    return {
      ok: false,
      code: 'DEADLINE_AFTER_EVENT',
      message: 'O prazo de confirmação deve ser até a data do evento.',
    };
  }
  const location = typeof b.location === 'string' ? b.location.trim() : '';
  if (location.length > 120) {
    return { ok: false, code: 'INVALID_LOCATION', message: 'O local aceita até 120 caracteres.' };
  }
  const estimatedAdults = b.estimatedAdults === undefined ? 0 : b.estimatedAdults;
  const estimatedKids = b.estimatedKids === undefined ? 0 : b.estimatedKids;
  if (
    !isSafeInt(estimatedAdults, 0, DOMAIN_LIMITS.MAX_GUESTS) ||
    !isSafeInt(estimatedKids, 0, DOMAIN_LIMITS.MAX_GUESTS) ||
    estimatedAdults + estimatedKids > DOMAIN_LIMITS.MAX_GUESTS
  ) {
    return {
      ok: false,
      code: 'INVALID_GUESTS',
      message: 'Revise as quantidades previstas de adultos e crianças (máx. 10.000).',
    };
  }
  const timezone =
    typeof b.timezone === 'string' &&
    b.timezone.trim().length >= 3 &&
    b.timezone.trim().length <= 64
      ? b.timezone.trim()
      : 'America/Sao_Paulo';
  const idempotencyKey =
    typeof b.idempotencyKey === 'string' && b.idempotencyKey.trim().length > 0
      ? b.idempotencyKey.trim().slice(0, 128)
      : null;

  let initialPlan: PartyPlan | null = null;
  if (b.initialPlan !== undefined && b.initialPlan !== null) {
    const planRes = validatePlanPayload(b.initialPlan);
    if (!planRes.ok) return planRes;
    initialPlan = planRes.value;
  }

  return {
    ok: true,
    value: {
      kind,
      title,
      eventType,
      eventDate: eventDateRes.value,
      rsvpDeadline: deadlineRes.value,
      timezone,
      location,
      estimatedAdults,
      estimatedKids,
      idempotencyKey,
      initialPlan,
    },
  };
}

export function validateUpdateEventInput(raw: unknown): Result<UpdateEventInput> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, code: 'INVALID_BODY', message: 'Dados de atualização inválidos.' };
  }
  const b = raw as Record<string, unknown>;
  if (!isSafeInt(b.expectedVersion, 1, 1_000_000)) {
    return { ok: false, code: 'INVALID_VERSION', message: 'expectedVersion é obrigatório.' };
  }

  let title: string | undefined;
  if (b.title !== undefined) {
    if (typeof b.title !== 'string') {
      return { ok: false, code: 'INVALID_TITLE', message: 'Nome do evento inválido.' };
    }
    const trimmed = b.title.trim();
    if (trimmed.length < 1 || trimmed.length > DOMAIN_LIMITS.MAX_TITLE_LENGTH) {
      return {
        ok: false,
        code: 'INVALID_TITLE',
        message: `Informe o nome do evento (1 a ${DOMAIN_LIMITS.MAX_TITLE_LENGTH} caracteres).`,
      };
    }
    title = trimmed;
  }

  let eventType: EventType | undefined;
  if (b.eventType !== undefined) {
    if (typeof b.eventType !== 'string' || !VALID_EVENT_TYPES.has(b.eventType as EventType)) {
      return { ok: false, code: 'INVALID_EVENT_TYPE', message: 'Tipo de evento inválido.' };
    }
    eventType = b.eventType as EventType;
  }

  let eventDate: string | null | undefined;
  if (b.eventDate !== undefined) {
    const d = parseOptionalDate(b.eventDate, 'data do evento');
    if (!d.ok) return d;
    eventDate = d.value;
  }

  let rsvpDeadline: string | null | undefined;
  if (b.rsvpDeadline !== undefined) {
    const d = parseOptionalDate(b.rsvpDeadline, 'data limite de confirmação');
    if (!d.ok) return d;
    rsvpDeadline = d.value;
  }

  let location: string | undefined;
  if (b.location !== undefined) {
    if (typeof b.location !== 'string' || b.location.trim().length > 120) {
      return {
        ok: false,
        code: 'INVALID_LOCATION',
        message: 'Local inválido (máx. 120 caracteres).',
      };
    }
    location = b.location.trim();
  }

  let estimatedAdults: number | undefined;
  if (b.estimatedAdults !== undefined) {
    if (!isSafeInt(b.estimatedAdults, 0, DOMAIN_LIMITS.MAX_GUESTS)) {
      return { ok: false, code: 'INVALID_GUESTS', message: 'Adultos previstos inválidos.' };
    }
    estimatedAdults = b.estimatedAdults;
  }

  let estimatedKids: number | undefined;
  if (b.estimatedKids !== undefined) {
    if (!isSafeInt(b.estimatedKids, 0, DOMAIN_LIMITS.MAX_GUESTS)) {
      return { ok: false, code: 'INVALID_GUESTS', message: 'Crianças previstas inválidas.' };
    }
    estimatedKids = b.estimatedKids;
  }

  let status: EventStatus | undefined;
  if (b.status !== undefined) {
    if (typeof b.status !== 'string' || !VALID_EVENT_STATUSES.has(b.status as EventStatus)) {
      return { ok: false, code: 'INVALID_STATUS', message: 'Status inválido.' };
    }
    status = b.status as EventStatus;
  }

  return {
    ok: true,
    value: {
      expectedVersion: b.expectedVersion,
      ...(title !== undefined ? { title } : {}),
      ...(eventType !== undefined ? { eventType } : {}),
      ...(eventDate !== undefined ? { eventDate } : {}),
      ...(rsvpDeadline !== undefined ? { rsvpDeadline } : {}),
      ...(location !== undefined ? { location } : {}),
      ...(estimatedAdults !== undefined ? { estimatedAdults } : {}),
      ...(estimatedKids !== undefined ? { estimatedKids } : {}),
      ...(status !== undefined ? { status } : {}),
    },
  };
}
