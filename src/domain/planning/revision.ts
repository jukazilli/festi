import { computeItemLedger, hasItemHistory } from './calculator';
import type {
  PartyPlan,
  PlanItem,
  Result,
  RevisionPremiseItem,
  RevisionSnapshot,
  ServiceMode,
} from './types';

export interface RevisionItemChange {
  readonly itemId: string;
  readonly name: string;
  readonly unit: PlanItem['unit'];
  readonly kind: 'unchanged' | 'changed' | 'added' | 'archived' | 'reactivated';
  readonly previousNeedBase: number | null;
  readonly nextNeedBase: number | null;
  readonly deltaNeedBase: number | null;
  readonly preservesHistory: boolean;
}

export interface RevisionDiff {
  readonly baseVersion: number;
  readonly previousAdults: number;
  readonly nextAdults: number;
  readonly previousKids: number;
  readonly nextKids: number;
  readonly previousServiceMode: ServiceMode;
  readonly nextServiceMode: ServiceMode;
  readonly changes: readonly RevisionItemChange[];
  readonly changedCount: number;
  readonly addedCount: number;
  readonly archivedCount: number;
  readonly reactivatedCount: number;
}

export interface RevisionProposal {
  readonly adults: number;
  readonly kids: number;
  readonly serviceMode: ServiceMode;
  readonly items: readonly RevisionPremiseItem[];
  readonly reason: string;
}

export function extractPremiseSnapshot(
  plan: PartyPlan,
  operationId: string | null,
  reason: string,
  nowIso: string,
): RevisionSnapshot {
  return {
    version: plan.version,
    createdAt: nowIso,
    operationId,
    reason,
    adults: plan.adults,
    kids: plan.kids,
    serviceMode: plan.serviceMode,
    items: plan.items.map((item) => ({
      id: item.id,
      name: item.name,
      category: item.category,
      unit: item.unit,
      mode: item.mode,
      adultMilli: item.adultMilli,
      kidMilli: item.kidMilli,
      manualTotalBase: item.manualTotalBase,
      marginBp: item.marginBp,
      archived: item.archived,
      manualItem: item.manualItem,
      suggested: item.suggested,
      suggestionGroup: item.suggestionGroup,
      sourceRef: item.sourceRef,
    })),
  };
}

function mergePremiseWithExistingItem(
  premise: RevisionPremiseItem,
  existing: PlanItem | undefined,
): PlanItem {
  if (!existing) {
    return {
      ...premise,
      stockBase: 0,
      packSizeBase: premise.unit === 'g' ? 1000 : premise.unit === 'mL' ? 2000 : 100,
      quoteCents: null,
      acquisitions: [],
    };
  }
  const hasHistory = hasItemHistory(existing);
  // Segurança: se dimensão mudou em item com histórico, preserva unidade existente.
  const unit = hasHistory ? existing.unit : premise.unit;
  return {
    ...existing,
    name: premise.name,
    category: premise.category,
    unit,
    mode: premise.mode,
    adultMilli: premise.adultMilli,
    kidMilli: premise.kidMilli,
    manualTotalBase: premise.manualTotalBase,
    marginBp: premise.marginBp,
    archived: premise.archived,
    manualItem: premise.manualItem,
    suggested: premise.suggested,
    suggestionGroup: premise.suggestionGroup,
    sourceRef: premise.sourceRef,
  };
}

export function computeRevisionDiff(
  currentPlan: PartyPlan,
  proposal: RevisionProposal,
): RevisionDiff {
  const currentById = new Map(currentPlan.items.map((i) => [i.id, i]));
  const proposedIds = new Set(proposal.items.map((i) => i.id));
  const changes: RevisionItemChange[] = [];

  for (const premise of proposal.items) {
    const existing = currentById.get(premise.id);
    const merged = mergePremiseWithExistingItem(premise, existing);
    const nextCalc = computeItemLedger(merged, proposal.adults, proposal.kids);

    if (!existing) {
      if (premise.archived) continue;
      changes.push({
        itemId: premise.id,
        name: premise.name,
        unit: merged.unit,
        kind: 'added',
        previousNeedBase: null,
        nextNeedBase: nextCalc.needBase,
        deltaNeedBase: nextCalc.needBase,
        preservesHistory: false,
      });
      continue;
    }

    const prevCalc = computeItemLedger(existing, currentPlan.adults, currentPlan.kids);
    let kind: RevisionItemChange['kind'] = 'unchanged';
    if (!existing.archived && premise.archived) {
      kind = 'archived';
    } else if (existing.archived && !premise.archived) {
      kind = 'reactivated';
    } else if (
      prevCalc.needBase !== nextCalc.needBase ||
      existing.mode !== premise.mode ||
      existing.marginBp !== premise.marginBp ||
      existing.adultMilli !== premise.adultMilli ||
      existing.kidMilli !== premise.kidMilli
    ) {
      kind = 'changed';
    }

    const deltaNeedBase =
      prevCalc.needBase !== null && nextCalc.needBase !== null
        ? nextCalc.needBase - prevCalc.needBase
        : null;

    changes.push({
      itemId: premise.id,
      name: premise.name,
      unit: merged.unit,
      kind,
      previousNeedBase: prevCalc.needBase,
      nextNeedBase: nextCalc.needBase,
      deltaNeedBase,
      preservesHistory: hasItemHistory(existing),
    });
  }

  // Itens presentes no plano atual mas ausentes na proposta com histórico viram arquivados (não perdidos).
  for (const existing of currentPlan.items) {
    if (proposedIds.has(existing.id) || existing.archived) continue;
    const prevCalc = computeItemLedger(existing, currentPlan.adults, currentPlan.kids);
    changes.push({
      itemId: existing.id,
      name: existing.name,
      unit: existing.unit,
      kind: 'archived',
      previousNeedBase: prevCalc.needBase,
      nextNeedBase: 0,
      deltaNeedBase: prevCalc.needBase !== null ? -prevCalc.needBase : null,
      preservesHistory: hasItemHistory(existing),
    });
  }

  return {
    baseVersion: currentPlan.version,
    previousAdults: currentPlan.adults,
    nextAdults: proposal.adults,
    previousKids: currentPlan.kids,
    nextKids: proposal.kids,
    previousServiceMode: currentPlan.serviceMode,
    nextServiceMode: proposal.serviceMode,
    changes,
    changedCount: changes.filter((c) => c.kind === 'changed').length,
    addedCount: changes.filter((c) => c.kind === 'added').length,
    archivedCount: changes.filter((c) => c.kind === 'archived').length,
    reactivatedCount: changes.filter((c) => c.kind === 'reactivated').length,
  };
}

/**
 * Aplica uma revisão de premissas preservando integralmente compras, cotações, estoque e extras.
 * - Idempotente por `operationId`.
 * - Proteção de concorrência otimista por `baseVersion`.
 */
export function applyRevision(
  currentPlan: PartyPlan,
  proposal: RevisionProposal,
  options: {
    readonly baseVersion: number;
    readonly operationId: string;
    readonly nowIso: string;
  },
): Result<PartyPlan> {
  if (currentPlan.appliedOperationIds.includes(options.operationId)) {
    return { ok: true, value: currentPlan };
  }

  if (options.baseVersion !== currentPlan.version) {
    return {
      ok: false,
      code: 'VERSION_CONFLICT',
      message:
        'O planejamento foi alterado em outra aba ou sessão. Revise as diferenças sobre a versão mais recente.',
    };
  }

  const currentById = new Map(currentPlan.items.map((i) => [i.id, i]));
  const proposedIds = new Set(proposal.items.map((i) => i.id));
  const nextItems: PlanItem[] = [];

  for (const premise of proposal.items) {
    const existing = currentById.get(premise.id);
    if (!existing && premise.archived) continue;
    nextItems.push(mergePremiseWithExistingItem(premise, existing));
  }

  for (const existing of currentPlan.items) {
    if (proposedIds.has(existing.id)) continue;
    if (hasItemHistory(existing)) {
      nextItems.push({ ...existing, archived: true });
    }
  }

  const previousSnapshot = extractPremiseSnapshot(
    currentPlan,
    options.operationId,
    proposal.reason,
    options.nowIso,
  );

  const nextPlan: PartyPlan = {
    ...currentPlan,
    adults: proposal.adults,
    kids: proposal.kids,
    serviceMode: proposal.serviceMode,
    version: currentPlan.version + 1,
    appliedOperationIds: [...currentPlan.appliedOperationIds.slice(-49), options.operationId],
    items: nextItems,
    revisions: [...currentPlan.revisions, previousSnapshot],
  };

  return { ok: true, value: nextPlan };
}

/**
 * Restaura premissas de uma revisão anterior criando uma nova versão,
 * mantendo sempre o ledger financeiro e de compras atual.
 */
export function restoreRevisionPremises(
  currentPlan: PartyPlan,
  snapshotVersion: number,
  options: { readonly operationId: string; readonly nowIso: string },
): Result<PartyPlan> {
  const snapshot = currentPlan.revisions.find((r) => r.version === snapshotVersion);
  if (!snapshot) {
    return {
      ok: false,
      code: 'REVISION_NOT_FOUND',
      message: 'Revisão histórica não encontrada.',
    };
  }
  return applyRevision(
    currentPlan,
    {
      adults: snapshot.adults,
      kids: snapshot.kids,
      serviceMode: snapshot.serviceMode,
      items: snapshot.items,
      reason: `Restauração de premissas da versão ${snapshotVersion}`,
    },
    {
      baseVersion: currentPlan.version,
      operationId: options.operationId,
      nowIso: options.nowIso,
    },
  );
}
