import { findCatalogEntryByName } from './catalog';
import type { BaseUnit, EventType, PartyPlan, PlanItem, ServiceMode } from './types';

export function createId(): string {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return globalThis.crypto.randomUUID();
  }
  const bytes = new Uint8Array(16);
  globalThis.crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export function defaultPackSizeForUnit(unit: BaseUnit): number {
  switch (unit) {
    case 'un':
      return 100;
    case 'g':
      return 1000;
    case 'mL':
      return 2000;
  }
}

export function createPlanItem(input: {
  readonly id?: string;
  readonly name: string;
  readonly category: string;
  readonly unit: BaseUnit;
  readonly manualItem?: boolean;
  readonly manualTotalBase?: number | null;
}): PlanItem {
  const catalogMatch = input.manualItem ? undefined : findCatalogEntryByName(input.name);
  return {
    id: input.id ?? createId(),
    name: input.name.trim(),
    category: input.category.trim() || 'Outros',
    unit: input.unit,
    mode:
      input.manualTotalBase !== undefined && input.manualTotalBase !== null
        ? 'manual_total'
        : 'per_guest',
    adultMilli: null,
    kidMilli: null,
    manualTotalBase: input.manualTotalBase ?? null,
    marginBp: 0,
    stockBase: 0,
    packSizeBase: defaultPackSizeForUnit(input.unit),
    quoteCents: null,
    manualItem: input.manualItem ?? !catalogMatch,
    suggested: false,
    suggestionGroup: null,
    sourceRef: null,
    archived: false,
    acquisitions: [],
  };
}

export function createEmptyPlan(input?: {
  readonly id?: string;
  readonly title?: string;
  readonly eventType?: EventType;
  readonly eventDate?: string | null;
  readonly adults?: number;
  readonly kids?: number;
  readonly serviceMode?: ServiceMode;
}): PartyPlan {
  return {
    id: input?.id ?? createId(),
    title: input?.title ?? '',
    eventType: input?.eventType ?? 'Aniversário',
    eventDate: input?.eventDate ?? null,
    durationMinutes: null,
    adults: input?.adults ?? 10,
    kids: input?.kids ?? 0,
    serviceMode: input?.serviceMode ?? 'no_main_meal',
    targetBudgetCents: null,
    version: 1,
    appliedOperationIds: [],
    items: [],
    extras: [],
    revisions: [],
  };
}
