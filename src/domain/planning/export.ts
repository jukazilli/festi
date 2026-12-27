import { computeBudgetSummary } from './calculator';
import { formatBrl } from './money';
import type { PartyPlan } from './types';
import { formatBaseQuantity } from './units';

/**
 * Neutraliza valores controlados pelo usuário para prevenir formula injection em planilhas (CSV/Excel).
 */
export function sanitizeCsvCell(raw: string): string {
  const trimmedStart = raw.replace(/^[\t\r\n ]+/, '');
  const dangerous = /^[=+\-@\t\r]/.test(raw) || /^[=+\-@]/.test(trimmedStart);
  const safe = dangerous ? `'${raw}` : raw;
  const escaped = safe.replaceAll('"', '""');
  return `"${escaped}"`;
}

export function buildTextExport(plan: PartyPlan): string {
  const summary = computeBudgetSummary(plan);
  const title = plan.title.trim() || 'Minha festa';
  const lines: string[] = [
    `Festi — ${title}`,
    `Convidados: ${plan.adults + plan.kids} (${plan.adults} adultos · ${plan.kids} crianças)`,
    plan.eventDate ? `Data: ${plan.eventDate.split('-').reverse().join('/')}` : 'Data: a definir',
    `Versão do plano: v${plan.version}`,
    '',
    'LISTA DE COMPRAS',
  ];

  const activeItems = plan.items.filter((i) => !i.archived);
  if (activeItems.length === 0) {
    lines.push('- Nenhum item ativo no planejamento.');
  } else {
    for (const item of activeItems) {
      const calc = summary.itemCalculations.find((c) => c.itemId === item.id);
      if (!calc) continue;
      if (calc.needStatus === 'pending_premise' || calc.needBase === null) {
        lines.push(`- ${item.name}: premissa pendente (${calc.pendingReason ?? 'revisar'})`);
        continue;
      }
      const status =
        calc.missingBase === 0
          ? 'coberto'
          : `comprar ${calc.packsToBuy} emb. (${formatBaseQuantity(calc.missingBase, item.unit)} faltando)`;
      const quoteText =
        calc.packsToBuy === 0
          ? 'custo adicional R$ 0,00'
          : calc.estimatedNewPurchaseCents === null
            ? 'sem cotação'
            : `estimativa ${formatBrl(calc.estimatedNewPurchaseCents)}`;
      lines.push(
        `- ${item.name}: necessidade ${formatBaseQuantity(calc.needBase, item.unit)} | garantido ${formatBaseQuantity(calc.coverageBase, item.unit)} | ${status} | ${quoteText}`,
      );
    }
  }

  lines.push('');
  lines.push('ORÇAMENTO');
  lines.push(`- Já pago: ${formatBrl(summary.paidCents)}`);
  lines.push(
    `- Compromissos a pagar (conhecidos): ${formatBrl(summary.knownCommitmentsRemainingCents)}`,
  );
  lines.push(
    `- Estimativa de novas compras (cotadas): ${formatBrl(summary.knownEstimatedNewPurchasesCents)}`,
  );
  if (summary.unknownCostCount > 0) {
    lines.push(
      `- Subtotal conhecido: ${formatBrl(summary.knownTotalCents)} (faltam ${summary.unknownCostCount} cotação(ões)/valor(es) ou premissa(s))`,
    );
  } else {
    lines.push(`- Total estimado: ${formatBrl(summary.knownTotalCents)}`);
  }
  if (summary.targetBudgetCents !== null) {
    lines.push(`- Orçamento-alvo: ${formatBrl(summary.targetBudgetCents)}`);
  }

  lines.push('');
  lines.push('Estimativas editáveis geradas localmente no Festi (Satortenet).');
  return lines.join('\n');
}

export function buildCsvExport(plan: PartyPlan): string {
  const summary = computeBudgetSummary(plan);
  const header = [
    'Item',
    'Categoria',
    'Status',
    'Unidade',
    'Necessidade',
    'Estoque prévio',
    'Garantido (compras)',
    'Falta comprar',
    'Embalagem',
    'Embalagens a comprar',
    'Sobra estimada',
    'Cotação por embalagem (BRL)',
    'Estimativa novas compras (BRL)',
    'Pago (BRL)',
  ]
    .map(sanitizeCsvCell)
    .join(';');

  const rows = plan.items.map((item) => {
    const calc = summary.itemCalculations.find((c) => c.itemId === item.id);
    const cols = [
      item.name,
      item.category,
      item.archived ? 'Arquivado' : calc?.needStatus === 'pending_premise' ? 'Pendente' : 'Ativo',
      item.unit,
      calc?.needBase !== null && calc?.needBase !== undefined ? String(calc.needBase) : '',
      String(item.stockBase),
      String(calc?.securedBase ?? 0),
      String(calc?.missingBase ?? 0),
      String(item.packSizeBase),
      String(calc?.packsToBuy ?? 0),
      String(calc?.surplusBase ?? 0),
      item.quoteCents === null ? '' : (item.quoteCents / 100).toFixed(2).replace('.', ','),
      calc?.estimatedNewPurchaseCents === null || calc?.estimatedNewPurchaseCents === undefined
        ? ''
        : (calc.estimatedNewPurchaseCents / 100).toFixed(2).replace('.', ','),
      ((calc?.paidCents ?? 0) / 100).toFixed(2).replace('.', ','),
    ];
    return cols.map(sanitizeCsvCell).join(';');
  });

  // UTF-8 BOM para abertura correta de acentos no Excel
  return `\uFEFF${[header, ...rows].join('\r\n')}`;
}

export function buildWhatsAppShareUrl(plan: PartyPlan): string {
  const text = buildTextExport(plan);
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}
