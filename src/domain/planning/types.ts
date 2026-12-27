export type BaseUnit = 'un' | 'g' | 'mL';

export type InputUnit = 'un' | 'cento' | 'g' | 'kg' | 'mL' | 'L';

export type ServiceMode = 'no_main_meal' | 'with_hot_dish' | 'with_full_meal';

export type EventType =
  'Aniversário' | 'Chá de bebê' | 'Confraternização' | 'Churrasco' | 'Casamento' | 'Outro';

export type PremiseMode = 'per_guest' | 'manual_total';

export type AcquisitionStatus = 'ordered' | 'received' | 'cancelled';

export type SuggestionGroup =
  | 'salgados'
  | 'doces'
  | 'sobremesa'
  | 'lanches'
  | 'refeicao'
  | 'carne'
  | 'acomp'
  | 'bebida'
  | 'manual';

export type SuggestionRuleKey =
  | 'salgados'
  | 'doces'
  | 'bolo'
  | 'cremosa'
  | 'sorvete'
  | 'fruta'
  | 'agua'
  | 'refri'
  | 'arroz'
  | 'massa'
  | 'carne'
  | 'mini';

export const DOMAIN_LIMITS = {
  MAX_GUESTS: 10_000,
  MAX_ITEMS: 100,
  MAX_ACQUISITIONS_PER_PLAN: 1_000,
  MAX_BASE_QTY: 1_000_000_000,
  MAX_MONEY_CENTS: 10_000_000_000,
  MAX_MARGIN_BP: 10_000, // 100%
  MAX_TITLE_LENGTH: 90,
  MAX_ITEM_NAME_LENGTH: 80,
  MAX_CATEGORY_LENGTH: 50,
  MAX_EXTRA_NAME_LENGTH: 80,
  MAX_NOTE_LENGTH: 200,
} as const;

export interface CatalogEntry {
  readonly key: string;
  readonly name: string;
  readonly category: string;
  readonly unit: BaseUnit;
  readonly group: SuggestionGroup;
  readonly isAlcoholic: boolean;
}

export interface AcquisitionHistoryEntry {
  readonly qtyBase: number;
  readonly totalCents: number | null;
  readonly paidCents: number;
  readonly status: AcquisitionStatus;
  readonly changedAt: string;
  readonly reason: string;
}

export interface Acquisition {
  readonly id: string;
  readonly qtyBase: number;
  readonly totalCents: number | null;
  readonly paidCents: number;
  readonly status: AcquisitionStatus;
  readonly date: string | null;
  readonly version: number;
  readonly history: readonly AcquisitionHistoryEntry[];
}

export interface PlanItem {
  readonly id: string;
  readonly name: string;
  readonly category: string;
  readonly unit: BaseUnit;
  readonly mode: PremiseMode;
  /** Coeficiente por adulto em mili-unidades (1 un = 1000). null = não informado / pendente. */
  readonly adultMilli: number | null;
  /** Coeficiente por criança em mili-unidades (1 un = 1000). null = não informado / pendente. */
  readonly kidMilli: number | null;
  /** Quantidade total manual em unidades base inteiras. */
  readonly manualTotalBase: number | null;
  /** Margem de reserva em basis points (1000 = 10%). Ignorada no modo manual_total. */
  readonly marginBp: number;
  /** Estoque prévio já disponível em casa antes das compras do evento. */
  readonly stockBase: number;
  /** Tamanho comercial da embalagem em unidades base (> 0). */
  readonly packSizeBase: number;
  /** Cotação unitária por embalagem em centavos BRL. null = desconhecida; 0 = gratuita/cotada R$ 0. */
  readonly quoteCents: number | null;
  /** Origem manual do usuário (fora do catálogo padrão). */
  readonly manualItem: boolean;
  /** Indica se os coeficientes atuais vieram de sugestão automática (ainda não editados manualmente). */
  readonly suggested: boolean;
  readonly suggestionGroup: SuggestionRuleKey | null;
  readonly sourceRef: string | null;
  readonly archived: boolean;
  readonly acquisitions: readonly Acquisition[];
}

export interface ExtraExpense {
  readonly id: string;
  readonly name: string;
  readonly totalCents: number | null;
  readonly paidCents: number;
}

export interface RevisionPremiseItem {
  readonly id: string;
  readonly name: string;
  readonly category: string;
  readonly unit: BaseUnit;
  readonly mode: PremiseMode;
  readonly adultMilli: number | null;
  readonly kidMilli: number | null;
  readonly manualTotalBase: number | null;
  readonly marginBp: number;
  readonly archived: boolean;
  readonly manualItem: boolean;
  readonly suggested: boolean;
  readonly suggestionGroup: SuggestionRuleKey | null;
  readonly sourceRef: string | null;
}

export interface RevisionSnapshot {
  readonly version: number;
  readonly createdAt: string;
  readonly operationId: string | null;
  readonly reason: string;
  readonly adults: number;
  readonly kids: number;
  readonly serviceMode: ServiceMode;
  readonly items: readonly RevisionPremiseItem[];
}

export interface PartyPlan {
  readonly id: string;
  readonly title: string;
  readonly eventType: EventType;
  readonly eventDate: string | null;
  readonly durationMinutes: number | null;
  readonly adults: number;
  readonly kids: number;
  readonly serviceMode: ServiceMode;
  readonly targetBudgetCents: number | null;
  readonly version: number;
  readonly appliedOperationIds: readonly string[];
  readonly items: readonly PlanItem[];
  readonly extras: readonly ExtraExpense[];
  readonly revisions: readonly RevisionSnapshot[];
}

export type ItemNeedResult =
  | { readonly status: 'ready'; readonly needBase: number }
  | { readonly status: 'pending_premise'; readonly needBase: null; readonly reason: string };

export interface ItemLedgerCalculation {
  readonly itemId: string;
  readonly archived: boolean;
  readonly needStatus: 'ready' | 'pending_premise';
  readonly pendingReason: string | null;
  readonly needBase: number | null;
  readonly stockBase: number;
  readonly securedBase: number;
  readonly coverageBase: number;
  readonly missingBase: number;
  readonly packsToBuy: number;
  readonly surplusBase: number;
  /** Custo estimado apenas das embalagens faltantes (null se packs > 0 e cotação ausente). */
  readonly estimatedNewPurchaseCents: number | null;
  /** Soma paga líquida (inclui cancelamentos não reembolsados e itens arquivados). */
  readonly paidCents: number;
  /** Soma dos compromissos válidos com valor conhecido menos valor já pago desses registros. */
  readonly knownCommitmentsRemainingCents: number;
  /** Quantidade de aquisições válidas sem preço total informado. */
  readonly unknownAcquisitionPriceCount: number;
  /** Flag indicando se há cotação pendente para embalagens faltantes. */
  readonly hasUnknownQuote: boolean;
  /** Projeção restante completa para este item (null se houver cotação ou preço desconhecido). */
  readonly completeRemainingCents: number | null;
  /** Custo total completo para este item (null se houver cotação ou preço desconhecido). */
  readonly completeTotalCents: number | null;
  /** Projeção restante conhecida (ignora parcelas desconhecidas). */
  readonly knownRemainingCents: number;
  /** Total conhecido (pago + restante conhecido). */
  readonly knownTotalCents: number;
}

export interface BudgetSummary {
  readonly itemCalculations: readonly ItemLedgerCalculation[];
  readonly paidCents: number;
  readonly knownCommitmentsRemainingCents: number;
  readonly knownEstimatedNewPurchasesCents: number;
  readonly knownRemainingCents: number;
  readonly knownTotalCents: number;
  readonly completeRemainingCents: number | null;
  readonly completeTotalCents: number | null;
  readonly unknownCostCount: number;
  readonly missingQuoteItemIds: readonly string[];
  readonly unknownOrderCount: number;
  readonly unknownExtraCount: number;
  readonly pendingPremiseItemIds: readonly string[];
  readonly targetBudgetCents: number | null;
  readonly targetStatus: 'no_target' | 'within_known_complete' | 'exceeds' | 'incomplete_under';
  readonly targetDeltaCents: number | null;
}

export interface DomainResult<T> {
  readonly ok: true;
  readonly value: T;
}

export interface DomainError {
  readonly ok: false;
  readonly code: string;
  readonly message: string;
  readonly field?: string;
}

export type Result<T> = DomainResult<T> | DomainError;
