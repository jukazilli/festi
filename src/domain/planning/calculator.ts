import {
  DOMAIN_LIMITS,
  type Acquisition,
  type AcquisitionStatus,
  type BaseUnit,
  type BudgetSummary,
  type ItemLedgerCalculation,
  type ItemNeedResult,
  type PartyPlan,
  type PlanItem,
  type Result,
} from './types';

function ceilDivBigInt(numerator: bigint, denominator: bigint): bigint {
  if (denominator <= 0n) {
    throw new RangeError('Denominador deve ser positivo.');
  }
  if (numerator <= 0n) return 0n;
  return (numerator + denominator - 1n) / denominator;
}

export function validateGuestCounts(
  adults: number,
  kids: number,
): Result<{ adults: number; kids: number }> {
  if (!Number.isInteger(adults) || !Number.isInteger(kids)) {
    return {
      ok: false,
      code: 'INVALID_GUESTS',
      message: 'Informe números inteiros de convidados.',
    };
  }
  if (adults < 0 || kids < 0) {
    return {
      ok: false,
      code: 'NEGATIVE_GUESTS',
      message: 'A quantidade de convidados não pode ser negativa.',
    };
  }
  if (adults + kids <= 0) {
    return {
      ok: false,
      code: 'ZERO_GUESTS',
      message: 'Informe ao menos 1 adulto ou criança para calcular.',
    };
  }
  if (adults + kids > DOMAIN_LIMITS.MAX_GUESTS) {
    return {
      ok: false,
      code: 'MAX_GUESTS_EXCEEDED',
      message: `O limite máximo é de ${DOMAIN_LIMITS.MAX_GUESTS.toLocaleString('pt-BR')} convidados por plano.`,
    };
  }
  return { ok: true, value: { adults, kids } };
}

/**
 * Calcula a necessidade de um item em unidade base inteira.
 * - Modo `per_guest`: arredonda para cima uma única vez após somar grupos e margem (`BigInt`).
 * - Grupo não vazio sem coeficiente gera `pending_premise` (nunca zero silencioso).
 * - Modo `manual_total`: ignora convidados e margem.
 */
export function computeItemNeed(
  item: Pick<PlanItem, 'mode' | 'adultMilli' | 'kidMilli' | 'manualTotalBase' | 'marginBp'>,
  adults: number,
  kids: number,
): ItemNeedResult {
  if (item.mode === 'manual_total') {
    if (item.manualTotalBase === null) {
      return {
        status: 'pending_premise',
        needBase: null,
        reason: 'Informe a quantidade total manual.',
      };
    }
    return { status: 'ready', needBase: item.manualTotalBase };
  }

  if (adults > 0 && item.adultMilli === null) {
    return {
      status: 'pending_premise',
      needBase: null,
      reason: 'Informe a quantidade por adulto (ou 0 se não for servir).',
    };
  }
  if (kids > 0 && item.kidMilli === null) {
    return {
      status: 'pending_premise',
      needBase: null,
      reason: 'Informe a quantidade por criança (ou 0 se não for servir).',
    };
  }

  const adultTerm = BigInt(Math.max(0, adults)) * BigInt(Math.max(0, item.adultMilli ?? 0));
  const kidTerm = BigInt(Math.max(0, kids)) * BigInt(Math.max(0, item.kidMilli ?? 0));
  const marginFactor = 10_000n + BigInt(Math.max(0, item.marginBp));
  // 1000 (mili) * 10000 (basis points) = 10_000_000
  const needBig = ceilDivBigInt((adultTerm + kidTerm) * marginFactor, 10_000_000n);
  if (needBig > BigInt(DOMAIN_LIMITS.MAX_BASE_QTY)) {
    return {
      status: 'pending_premise',
      needBase: null,
      reason: 'Necessidade calculada ultrapassa o limite permitido.',
    };
  }
  return { status: 'ready', needBase: Number(needBig) };
}

/**
 * Núcleo aritmético puro para cálculo de saldo, embalagens e custos de um item (oráculos R03).
 */
export function computePackAndCostMetrics(input: {
  readonly needBase: number;
  readonly stockBase: number;
  readonly securedBase: number;
  readonly packSizeBase: number;
  readonly quoteCents: number | null;
  readonly paidCents: number;
  readonly knownCommitmentsRemainingCents: number;
  readonly unknownAcquisitionPriceCount: number;
}): {
  readonly coverageBase: number;
  readonly missingBase: number;
  readonly packsToBuy: number;
  readonly surplusBase: number;
  readonly estimatedNewPurchaseCents: number | null;
  readonly hasUnknownQuote: boolean;
  readonly knownRemainingCents: number;
  readonly knownTotalCents: number;
  readonly completeRemainingCents: number | null;
  readonly completeTotalCents: number | null;
} {
  if (input.packSizeBase <= 0 || !Number.isInteger(input.packSizeBase)) {
    throw new RangeError('Tamanho da embalagem deve ser inteiro maior que zero.');
  }
  const coverageBase = input.stockBase + input.securedBase;
  const missingBase = Math.max(0, input.needBase - coverageBase);
  const packsToBuy =
    missingBase === 0 ? 0 : Number(ceilDivBigInt(BigInt(missingBase), BigInt(input.packSizeBase)));
  const surplusBase = Math.max(0, coverageBase + packsToBuy * input.packSizeBase - input.needBase);

  const hasUnknownQuote = packsToBuy > 0 && input.quoteCents === null;
  const estimatedNewPurchaseCents =
    packsToBuy === 0 ? 0 : input.quoteCents === null ? null : packsToBuy * input.quoteCents;

  const knownRemainingCents =
    input.knownCommitmentsRemainingCents + (estimatedNewPurchaseCents ?? 0);
  const knownTotalCents = input.paidCents + knownRemainingCents;
  const isComplete = !hasUnknownQuote && input.unknownAcquisitionPriceCount === 0;

  return {
    coverageBase,
    missingBase,
    packsToBuy,
    surplusBase,
    estimatedNewPurchaseCents,
    hasUnknownQuote,
    knownRemainingCents,
    knownTotalCents,
    completeRemainingCents: isComplete ? knownRemainingCents : null,
    completeTotalCents: isComplete ? knownTotalCents : null,
  };
}

export function computeItemLedger(
  item: PlanItem,
  adults: number,
  kids: number,
): ItemLedgerCalculation {
  let securedBase = 0;
  let paidCents = 0;
  let knownCommitmentsRemainingCents = 0;
  let unknownAcquisitionPriceCount = 0;

  for (const acq of item.acquisitions) {
    paidCents += acq.paidCents;
    if (acq.status === 'cancelled') continue;
    securedBase += acq.qtyBase;
    if (acq.totalCents === null) {
      unknownAcquisitionPriceCount += 1;
    } else {
      knownCommitmentsRemainingCents += Math.max(0, acq.totalCents - acq.paidCents);
    }
  }

  // Itens arquivados não geram necessidade nem novas compras, mas preservam custos pagos/comprometidos.
  if (item.archived) {
    const isComplete = unknownAcquisitionPriceCount === 0;
    const knownTotalCents = paidCents + knownCommitmentsRemainingCents;
    return {
      itemId: item.id,
      archived: true,
      needStatus: 'ready',
      pendingReason: null,
      needBase: 0,
      stockBase: item.stockBase,
      securedBase,
      coverageBase: item.stockBase + securedBase,
      missingBase: 0,
      packsToBuy: 0,
      surplusBase: item.stockBase + securedBase,
      estimatedNewPurchaseCents: 0,
      paidCents,
      knownCommitmentsRemainingCents,
      unknownAcquisitionPriceCount,
      hasUnknownQuote: false,
      completeRemainingCents: isComplete ? knownCommitmentsRemainingCents : null,
      completeTotalCents: isComplete ? knownTotalCents : null,
      knownRemainingCents: knownCommitmentsRemainingCents,
      knownTotalCents,
    };
  }

  const needResult = computeItemNeed(item, adults, kids);
  if (needResult.status === 'pending_premise') {
    return {
      itemId: item.id,
      archived: false,
      needStatus: 'pending_premise',
      pendingReason: needResult.reason,
      needBase: null,
      stockBase: item.stockBase,
      securedBase,
      coverageBase: item.stockBase + securedBase,
      missingBase: 0,
      packsToBuy: 0,
      surplusBase: 0,
      estimatedNewPurchaseCents: null,
      paidCents,
      knownCommitmentsRemainingCents,
      unknownAcquisitionPriceCount,
      hasUnknownQuote: false,
      completeRemainingCents: null,
      completeTotalCents: null,
      knownRemainingCents: knownCommitmentsRemainingCents,
      knownTotalCents: paidCents + knownCommitmentsRemainingCents,
    };
  }

  const metrics = computePackAndCostMetrics({
    needBase: needResult.needBase,
    stockBase: item.stockBase,
    securedBase,
    packSizeBase: item.packSizeBase,
    quoteCents: item.quoteCents,
    paidCents,
    knownCommitmentsRemainingCents,
    unknownAcquisitionPriceCount,
  });

  return {
    itemId: item.id,
    archived: false,
    needStatus: 'ready',
    pendingReason: null,
    needBase: needResult.needBase,
    stockBase: item.stockBase,
    securedBase,
    ...metrics,
    paidCents,
    knownCommitmentsRemainingCents,
    unknownAcquisitionPriceCount,
  };
}

export function computeBudgetSummary(plan: PartyPlan): BudgetSummary {
  const itemCalculations = plan.items.map((item) =>
    computeItemLedger(item, plan.adults, plan.kids),
  );

  let paidCents = 0;
  let knownCommitmentsRemainingCents = 0;
  let knownEstimatedNewPurchasesCents = 0;
  let unknownOrderCount = 0;
  let unknownExtraCount = 0;
  const missingQuoteItemIds: string[] = [];
  const pendingPremiseItemIds: string[] = [];

  for (const calc of itemCalculations) {
    paidCents += calc.paidCents;
    knownCommitmentsRemainingCents += calc.knownCommitmentsRemainingCents;
    knownEstimatedNewPurchasesCents += calc.estimatedNewPurchaseCents ?? 0;
    unknownOrderCount += calc.unknownAcquisitionPriceCount;
    if (calc.hasUnknownQuote) missingQuoteItemIds.push(calc.itemId);
    if (calc.needStatus === 'pending_premise') pendingPremiseItemIds.push(calc.itemId);
  }

  for (const extra of plan.extras) {
    paidCents += extra.paidCents;
    if (extra.totalCents === null) {
      unknownExtraCount += 1;
    } else {
      knownCommitmentsRemainingCents += Math.max(0, extra.totalCents - extra.paidCents);
    }
  }

  const unknownCostCount =
    missingQuoteItemIds.length +
    unknownOrderCount +
    unknownExtraCount +
    pendingPremiseItemIds.length;
  const knownRemainingCents = knownCommitmentsRemainingCents + knownEstimatedNewPurchasesCents;
  const knownTotalCents = paidCents + knownRemainingCents;
  const completeRemainingCents = unknownCostCount === 0 ? knownRemainingCents : null;
  const completeTotalCents = unknownCostCount === 0 ? knownTotalCents : null;

  let targetStatus: BudgetSummary['targetStatus'] = 'no_target';
  let targetDeltaCents: number | null = null;
  if (plan.targetBudgetCents !== null) {
    targetDeltaCents = plan.targetBudgetCents - knownTotalCents;
    if (knownTotalCents > plan.targetBudgetCents) {
      targetStatus = 'exceeds';
    } else if (unknownCostCount > 0) {
      targetStatus = 'incomplete_under';
    } else {
      targetStatus = 'within_known_complete';
    }
  }

  return {
    itemCalculations,
    paidCents,
    knownCommitmentsRemainingCents,
    knownEstimatedNewPurchasesCents,
    knownRemainingCents,
    knownTotalCents,
    completeRemainingCents,
    completeTotalCents,
    unknownCostCount,
    missingQuoteItemIds,
    unknownOrderCount,
    unknownExtraCount,
    pendingPremiseItemIds,
    targetBudgetCents: plan.targetBudgetCents,
    targetStatus,
    targetDeltaCents,
  };
}

export function registerAcquisition(
  item: PlanItem,
  input: {
    readonly id: string;
    readonly qtyBase: number;
    readonly totalCents: number | null;
    readonly paidCents: number;
    readonly status: Exclude<AcquisitionStatus, 'cancelled'>;
    readonly date: string | null;
    readonly nowIso: string;
    readonly existingPlanAcquisitionCount: number;
    readonly editAcquisitionId?: string;
  },
): Result<PlanItem> {
  if (
    !Number.isInteger(input.qtyBase) ||
    input.qtyBase <= 0 ||
    input.qtyBase > DOMAIN_LIMITS.MAX_BASE_QTY
  ) {
    return { ok: false, code: 'INVALID_QTY', message: 'Informe uma quantidade maior que zero.' };
  }
  if (
    !Number.isInteger(input.paidCents) ||
    input.paidCents < 0 ||
    input.paidCents > DOMAIN_LIMITS.MAX_MONEY_CENTS
  ) {
    return { ok: false, code: 'INVALID_PAID', message: 'Valor pago inválido.' };
  }
  if (
    input.totalCents !== null &&
    (!Number.isInteger(input.totalCents) ||
      input.totalCents < 0 ||
      input.totalCents > DOMAIN_LIMITS.MAX_MONEY_CENTS)
  ) {
    return { ok: false, code: 'INVALID_TOTAL', message: 'Valor total inválido.' };
  }
  if (input.totalCents !== null && input.paidCents > input.totalCents) {
    return {
      ok: false,
      code: 'PAID_EXCEEDS_TOTAL',
      message: 'O valor pago não pode ser maior que o valor total da compra.',
    };
  }

  if (input.editAcquisitionId) {
    const existing = item.acquisitions.find((a) => a.id === input.editAcquisitionId);
    if (!existing) {
      return { ok: false, code: 'NOT_FOUND', message: 'Registro de compra não encontrado.' };
    }
    if (existing.status === 'cancelled') {
      return {
        ok: false,
        code: 'CANNOT_EDIT_CANCELLED',
        message: 'Não é possível editar uma compra já cancelada.',
      };
    }
    const updated: Acquisition = {
      ...existing,
      qtyBase: input.qtyBase,
      totalCents: input.totalCents,
      paidCents: input.paidCents,
      status: input.status,
      date: input.date,
      version: existing.version + 1,
      history: [
        ...existing.history,
        {
          qtyBase: existing.qtyBase,
          totalCents: existing.totalCents,
          paidCents: existing.paidCents,
          status: existing.status,
          changedAt: input.nowIso,
          reason: 'Edição manual de compra',
        },
      ],
    };
    return {
      ok: true,
      value: {
        ...item,
        acquisitions: item.acquisitions.map((a) => (a.id === updated.id ? updated : a)),
      },
    };
  }

  if (input.existingPlanAcquisitionCount >= DOMAIN_LIMITS.MAX_ACQUISITIONS_PER_PLAN) {
    return {
      ok: false,
      code: 'MAX_ACQUISITIONS',
      message: `Limite máximo de ${DOMAIN_LIMITS.MAX_ACQUISITIONS_PER_PLAN} aquisições por plano atingido.`,
    };
  }

  const created: Acquisition = {
    id: input.id,
    qtyBase: input.qtyBase,
    totalCents: input.totalCents,
    paidCents: input.paidCents,
    status: input.status,
    date: input.date,
    version: 1,
    history: [],
  };

  return { ok: true, value: { ...item, acquisitions: [...item.acquisitions, created] } };
}

export function markAcquisitionReceived(
  item: PlanItem,
  acquisitionId: string,
  nowIso: string,
): Result<PlanItem> {
  const existing = item.acquisitions.find((a) => a.id === acquisitionId);
  if (!existing) {
    return { ok: false, code: 'NOT_FOUND', message: 'Registro de compra não encontrado.' };
  }
  if (existing.status === 'cancelled') {
    return {
      ok: false,
      code: 'CANNOT_RECEIVE_CANCELLED',
      message: 'Uma compra cancelada não pode ser marcada como recebida.',
    };
  }
  if (existing.status === 'received') {
    return { ok: true, value: item };
  }
  const updated: Acquisition = {
    ...existing,
    status: 'received',
    version: existing.version + 1,
    history: [
      ...existing.history,
      {
        qtyBase: existing.qtyBase,
        totalCents: existing.totalCents,
        paidCents: existing.paidCents,
        status: existing.status,
        changedAt: nowIso,
        reason: 'Encomenda marcada como recebida',
      },
    ],
  };
  return {
    ok: true,
    value: {
      ...item,
      acquisitions: item.acquisitions.map((a) => (a.id === updated.id ? updated : a)),
    },
  };
}

export function cancelAcquisition(
  item: PlanItem,
  acquisitionId: string,
  confirmedRefundCents: number,
  nowIso: string,
): Result<PlanItem> {
  const existing = item.acquisitions.find((a) => a.id === acquisitionId);
  if (!existing) {
    return { ok: false, code: 'NOT_FOUND', message: 'Registro de compra não encontrado.' };
  }
  if (existing.status === 'cancelled') {
    return { ok: true, value: item };
  }
  if (
    !Number.isInteger(confirmedRefundCents) ||
    confirmedRefundCents < 0 ||
    confirmedRefundCents > existing.paidCents
  ) {
    return {
      ok: false,
      code: 'INVALID_REFUND',
      message: 'O valor reembolsado confirmado deve ficar entre R$ 0,00 e o valor já pago.',
    };
  }
  const updated: Acquisition = {
    ...existing,
    paidCents: existing.paidCents - confirmedRefundCents,
    status: 'cancelled',
    version: existing.version + 1,
    history: [
      ...existing.history,
      {
        qtyBase: existing.qtyBase,
        totalCents: existing.totalCents,
        paidCents: existing.paidCents,
        status: existing.status,
        changedAt: nowIso,
        reason:
          confirmedRefundCents > 0
            ? `Cancelada com reembolso confirmado de ${confirmedRefundCents} centavos`
            : 'Cancelada sem reembolso confirmado (valor pago preservado)',
      },
    ],
  };
  return {
    ok: true,
    value: {
      ...item,
      acquisitions: item.acquisitions.map((a) => (a.id === updated.id ? updated : a)),
    },
  };
}

export function hasItemHistory(item: PlanItem): boolean {
  return item.stockBase > 0 || item.acquisitions.length > 0;
}

export function updateItemUnit(item: PlanItem, nextUnit: BaseUnit): Result<PlanItem> {
  if (item.unit === nextUnit) {
    return { ok: true, value: item };
  }
  if (hasItemHistory(item)) {
    return {
      ok: false,
      code: 'UNIT_CHANGE_BLOCKED',
      message:
        'Não é possível mudar a dimensão de um item com estoque ou compra registrada. Arquive-o e crie um novo item.',
    };
  }
  return { ok: true, value: { ...item, unit: nextUnit } };
}

export function archiveOrRemoveItem(
  plan: PartyPlan,
  itemId: string,
): { readonly plan: PartyPlan; readonly outcome: 'archived' | 'removed' | 'not_found' } {
  const target = plan.items.find((i) => i.id === itemId);
  if (!target) {
    return { plan, outcome: 'not_found' };
  }
  if (hasItemHistory(target)) {
    return {
      plan: {
        ...plan,
        items: plan.items.map((i) => (i.id === itemId ? { ...i, archived: true } : i)),
      },
      outcome: 'archived',
    };
  }
  return {
    plan: {
      ...plan,
      items: plan.items.filter((i) => i.id !== itemId),
    },
    outcome: 'removed',
  };
}
