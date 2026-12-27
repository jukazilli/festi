import { findCatalogEntryByName } from './catalog';
import type { PartyPlan, PlanItem, ServiceMode, SuggestionRuleKey } from './types';

const BOLO_NAMES = new Set([
  'Bolo',
  'Bolo de chocolate',
  'Bolo de morango',
  'Bolo de brigadeiro',
  'Bolo de cenoura',
]);
const CREMOSA_NAMES = new Set(['Pudim', 'Mousse']);
const FRUTA_NAMES = new Set(['Frutas', 'Salada de frutas']);
const AGUA_NAMES = new Set(['Água', 'Água com gás']);
const REFRI_NAMES = new Set([
  'Refrigerante',
  'Cola',
  'Guaraná',
  'Refrigerante de laranja',
  'Refrigerante de limão',
  'Suco',
  'Suco de uva',
  'Suco de laranja',
  'Suco de maracujá',
]);
const MINI_SANDUICHE_NAMES = new Set(['Mini sanduíche', 'Mini sanduíches']);

export const SERVICE_MODE_LABELS: Readonly<Record<ServiceMode, string>> = {
  no_main_meal: 'Sem refeição principal',
  with_hot_dish: 'Com prato quente',
  with_full_meal: 'Com almoço ou jantar',
};

/**
 * Resolve o grupo de sugestão de um item do catálogo.
 * Bebidas alcoólicas e itens manuais nunca recebem sugestão automática (DOMAIN_RULES §2).
 */
export function resolveSuggestionRuleKey(
  item: Pick<PlanItem, 'name' | 'manualItem'>,
): SuggestionRuleKey | null {
  if (item.manualItem) return null;
  const entry = findCatalogEntryByName(item.name);
  if (!entry || entry.isAlcoholic) return null;

  switch (entry.group) {
    case 'salgados':
      return 'salgados';
    case 'doces':
      return 'doces';
    case 'carne':
      return 'carne';
    case 'sobremesa':
      if (BOLO_NAMES.has(item.name) || item.name.startsWith('Bolo de')) return 'bolo';
      if (CREMOSA_NAMES.has(item.name)) return 'cremosa';
      if (item.name === 'Sorvete') return 'sorvete';
      if (FRUTA_NAMES.has(item.name)) return 'fruta';
      return null;
    case 'bebida':
      if (AGUA_NAMES.has(item.name)) return 'agua';
      if (REFRI_NAMES.has(item.name)) return 'refri';
      return null;
    case 'refeicao':
      if (item.name === 'Arroz cozido') return 'arroz';
      if (item.name === 'Macarrão') return 'massa';
      return null;
    case 'lanches':
      if (MINI_SANDUICHE_NAMES.has(item.name)) return 'mini';
      return null;
    case 'acomp':
    case 'manual':
      return null;
  }
}

interface GroupRate {
  readonly adultBase: number | null;
  readonly kidBase: number | null;
  readonly sourceRef: string;
}

function getGroupRate(
  ruleKey: SuggestionRuleKey,
  serviceMode: ServiceMode,
  presentGroups: ReadonlySet<SuggestionRuleKey>,
): GroupRate {
  const hasOtherSweetDessert =
    presentGroups.has('bolo') || presentGroups.has('cremosa') || presentGroups.has('sorvete');
  const hasComplementarySweet =
    presentGroups.has('doces') || presentGroups.has('cremosa') || presentGroups.has('sorvete');

  switch (ruleKey) {
    case 'salgados':
      return {
        adultBase: serviceMode === 'with_full_meal' ? 7 : serviceMode === 'with_hot_dish' ? 13 : 16,
        kidBase: serviceMode === 'with_full_meal' ? 4 : serviceMode === 'with_hot_dish' ? 7 : 8,
        sourceRef: 'Senado p. 191–193 / PBH pp. 101–102 / ref. infantil',
      };
    case 'doces':
      return {
        adultBase: hasOtherSweetDessert ? 3 : 5,
        kidBase: hasOtherSweetDessert ? 3 : 5,
        sourceRef: 'Senado p. 191–193 / ref. infantil',
      };
    case 'bolo':
      return {
        adultBase: hasComplementarySweet ? 60 : 100,
        kidBase: hasComplementarySweet ? 60 : 100,
        sourceRef: 'Senado p. 191–193 / PBH pp. 101–102',
      };
    case 'cremosa':
      return {
        adultBase: 120,
        kidBase: 120,
        sourceRef: 'PBH pp. 101–102 (estimativa inicial)',
      };
    case 'sorvete':
      return {
        adultBase: 150,
        kidBase: 150,
        sourceRef: 'PBH pp. 101–102 (estimativa inicial)',
      };
    case 'fruta':
      return {
        adultBase: 120,
        kidBase: 120,
        sourceRef: 'PBH pp. 101–102 (estimativa inicial)',
      };
    case 'agua':
      return {
        adultBase: 200,
        kidBase: 200,
        sourceRef: 'Senado p. 191–193 (estimativa inicial)',
      };
    case 'refri':
      return {
        adultBase: 500,
        kidBase: 300,
        sourceRef: 'Senado p. 191–193 / ref. infantil',
      };
    case 'arroz':
      return {
        adultBase: 50,
        kidBase: 50,
        sourceRef: 'PBH pp. 101–102 (estimativa inicial)',
      };
    case 'massa':
      return {
        adultBase: 150,
        kidBase: 150,
        sourceRef: 'PBH pp. 101–102 (estimativa inicial)',
      };
    case 'carne':
      return {
        adultBase: 300,
        kidBase: null,
        sourceRef: 'PBH pp. 101–102 (infantil sem sugestão fixa)',
      };
    case 'mini':
      return {
        adultBase: 8,
        kidBase: null,
        sourceRef: 'Senado p. 191–193 (infantil sem sugestão fixa)',
      };
  }
}

function distributeMilliEvenly(
  totalBase: number | null,
  count: number,
  index: number,
): number | null {
  if (totalBase === null || count <= 0) return null;
  const totalMilli = Math.max(0, Math.round(totalBase * 1000));
  const baseShare = Math.floor(totalMilli / count);
  const remainder = totalMilli % count;
  return baseShare + (index < remainder ? 1 : 0);
}

/**
 * Aplica sugestões contextuais distribuídas por grupo (R06), em aritmética inteira (mili-unidades).
 * Quando `force = false`, preserva itens já editados manualmente pelo usuário e distribui apenas o saldo restante.
 */
export function applyContextualSuggestions(plan: PartyPlan, force = false): PartyPlan {
  const activeItems = plan.items.filter((item) => !item.archived && !item.manualItem);
  const grouped = new Map<SuggestionRuleKey, PlanItem[]>();

  for (const item of activeItems) {
    const key = resolveSuggestionRuleKey(item);
    if (!key) continue;
    const list = grouped.get(key) ?? [];
    list.push(item);
    grouped.set(key, list);
  }

  const presentGroups = new Set<SuggestionRuleKey>(grouped.keys());
  const updates = new Map<string, Partial<PlanItem>>();
  const totalGuests = plan.adults + plan.kids;

  for (const [ruleKey, items] of grouped.entries()) {
    const rate = getGroupRate(ruleKey, plan.serviceMode, presentGroups);
    const locked = force
      ? []
      : items.filter(
          (item) =>
            !item.suggested &&
            !(
              (item.mode === 'manual_total' && item.manualTotalBase === null) ||
              (item.mode === 'per_guest' && item.adultMilli === null && item.kidMilli === null)
            ),
        );
    const unlocked = items.filter((item) => !locked.includes(item));
    if (unlocked.length === 0) continue;

    let usedAdultBase = 0;
    let usedKidBase = 0;
    for (const item of locked) {
      if (item.mode === 'per_guest') {
        usedAdultBase += (item.adultMilli ?? 0) / 1000;
        usedKidBase += (item.kidMilli ?? 0) / 1000;
      } else if (item.manualTotalBase !== null && totalGuests > 0) {
        const avg = item.manualTotalBase / totalGuests;
        usedAdultBase += avg;
        usedKidBase += avg;
      }
    }

    const remainingAdult =
      rate.adultBase === null ? null : Math.max(0, rate.adultBase - usedAdultBase);
    const remainingKid = rate.kidBase === null ? null : Math.max(0, rate.kidBase - usedKidBase);

    for (let idx = 0; idx < unlocked.length; idx += 1) {
      const target = unlocked[idx];
      if (!target) continue;
      updates.set(target.id, {
        mode: 'per_guest',
        adultMilli: distributeMilliEvenly(remainingAdult, unlocked.length, idx),
        kidMilli: distributeMilliEvenly(remainingKid, unlocked.length, idx),
        manualTotalBase: null,
        marginBp: force ? 0 : target.marginBp,
        suggested: true,
        suggestionGroup: ruleKey,
        sourceRef: rate.sourceRef,
      });
    }
  }

  return {
    ...plan,
    items: plan.items.map((item) => {
      const patch = updates.get(item.id);
      return patch ? { ...item, ...patch } : item;
    }),
  };
}
