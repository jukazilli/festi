import { describe, expect, it } from 'vitest';
import {
  CATALOG_ENTRIES,
  applyContextualSuggestions,
  applyRevision,
  archiveOrRemoveItem,
  buildCsvExport,
  buildTextExport,
  cancelAcquisition,
  computeBudgetSummary,
  computeItemLedger,
  computeItemNeed,
  computeRevisionDiff,
  createEmptyPlan,
  createPlanItem,
  formatBaseQuantity,
  formatBrl,
  markAcquisitionReceived,
  parseBrlCents,
  parseMarginBp,
  registerAcquisition,
  restoreRevisionPremises,
  sanitizeCsvCell,
  searchCatalog,
  toBaseQuantity,
  updateItemUnit,
  validateGuestCounts,
} from '../../../src/domain/planning';

describe('Validação de convidados e moeda (QA01 / QA02)', () => {
  it('rejeita negativos, decimais, zero e overflow de convidados', () => {
    expect(validateGuestCounts(-1, 5).ok).toBe(false);
    expect(validateGuestCounts(1.5, 0).ok).toBe(false);
    expect(validateGuestCounts(0, 0).ok).toBe(false);
    expect(validateGuestCounts(10001, 0).ok).toBe(false);
    expect(validateGuestCounts(10, 0).ok).toBe(true);
    expect(validateGuestCounts(0, 8).ok).toBe(true);
  });

  it('faz parse estrito de valores monetários BRL em centavos inteiros', () => {
    expect(parseBrlCents('')).toEqual({ ok: true, value: null });
    expect(parseBrlCents('0')).toEqual({ ok: true, value: 0 });
    expect(parseBrlCents('70')).toEqual({ ok: true, value: 7000 });
    expect(parseBrlCents('70,5')).toEqual({ ok: true, value: 7050 });
    expect(parseBrlCents('1.234,56')).toEqual({ ok: true, value: 123456 });
    expect(parseBrlCents('R$ 415,00')).toEqual({ ok: true, value: 41500 });
    expect(parseBrlCents('-10').ok).toBe(false);
    expect(parseBrlCents('10,123').ok).toBe(false);
    expect(parseBrlCents('1.234').ok).toBe(false); // ambíguo
    expect(parseBrlCents('NaN').ok).toBe(false);
    expect(parseBrlCents('100000000000').ok).toBe(false); // overflow
    expect(formatBrl(41500)).toContain('415,00');
  });

  it('converte unidades corretamente para base inteira (g, mL, un)', () => {
    expect(toBaseQuantity('1,5', 'kg')).toEqual({ ok: true, value: 1500, baseUnit: 'g' });
    expect(toBaseQuantity('2', 'L')).toEqual({ ok: true, value: 2000, baseUnit: 'mL' });
    expect(toBaseQuantity('1,5', 'cento')).toEqual({ ok: true, value: 150, baseUnit: 'un' });
    expect(toBaseQuantity('1,5', 'un').ok).toBe(false);
    expect(toBaseQuantity('1,123', 'cento').ok).toBe(false);
    expect(formatBaseQuantity(1500, 'g')).toBe('1,5 kg');
    expect(formatBaseQuantity(2000, 'mL')).toBe('2 L');
    expect(formatBaseQuantity(336, 'un')).toBe('336 un');
  });

  it('aplica margem uma única vez e exige premissa para grupo não vazio', () => {
    expect(parseMarginBp('10')).toEqual({ ok: true, value: 1000 });
    expect(parseMarginBp('105').ok).toBe(false);

    // 10 adultos * 5 un = 50; + 10% margem = 55; + 1% margem em 11 -> 11,11 ceil = 12
    expect(
      computeItemNeed(
        {
          mode: 'per_guest',
          adultMilli: 5000,
          kidMilli: 0,
          manualTotalBase: null,
          marginBp: 1000,
        },
        10,
        0,
      ),
    ).toEqual({ status: 'ready', needBase: 55 });

    expect(
      computeItemNeed(
        {
          mode: 'per_guest',
          adultMilli: 5000,
          kidMilli: null,
          manualTotalBase: null,
          marginBp: 0,
        },
        10,
        2,
      ).status,
    ).toBe('pending_premise');

    // Total manual ignora margem e número de convidados
    expect(
      computeItemNeed(
        {
          mode: 'manual_total',
          adultMilli: null,
          kidMilli: null,
          manualTotalBase: 120,
          marginBp: 5000,
        },
        40,
        10,
      ),
    ).toEqual({ status: 'ready', needBase: 120 });
  });
});

describe('Catálogo R06/R08 e sugestões contextuais', () => {
  it('preserva todas as 203 entradas do catálogo e permite busca sem acentos', () => {
    expect(CATALOG_ENTRIES.length).toBe(203);
    expect(searchCatalog('pao de queijo').some((e) => e.name === 'Pão de queijo')).toBe(true);
    expect(searchCatalog('acucar').length).toBe(0);
    expect(searchCatalog('', 'Salgados fritos').length).toBe(16);
  });

  it('reproduz cenário R06: 10 adultos sem refeição = 160 coxinhas', () => {
    const plan = applyContextualSuggestions({
      ...createEmptyPlan({ adults: 10, kids: 0, serviceMode: 'no_main_meal' }),
      items: [createPlanItem({ name: 'Coxinha', category: 'Salgados fritos', unit: 'un' })],
    });
    const item = plan.items[0];
    expect(item).toBeDefined();
    if (!item) return;
    expect(computeItemLedger(item, 10, 0).needBase).toBe(160);
  });

  it('reproduz cenário R06: 36 adultos + 12 crianças (Coxinha, Risoles, Brigadeiro) = 336, 336, 240', () => {
    const plan = applyContextualSuggestions({
      ...createEmptyPlan({ adults: 36, kids: 12, serviceMode: 'no_main_meal' }),
      items: [
        createPlanItem({ id: 'cox', name: 'Coxinha', category: 'Salgados fritos', unit: 'un' }),
        createPlanItem({ id: 'ris', name: 'Risoles', category: 'Salgados fritos', unit: 'un' }),
        createPlanItem({ id: 'bri', name: 'Brigadeiro', category: 'Doces', unit: 'un' }),
      ],
    });
    const byId = new Map(plan.items.map((i) => [i.id, computeItemLedger(i, 36, 12).needBase]));
    expect(byId.get('cox')).toBe(336);
    expect(byId.get('ris')).toBe(336);
    expect(byId.get('bri')).toBe(240);
  });

  it('não sugere automaticamente para bebidas alcoólicas, descartáveis ou criança em churrasco', () => {
    const plan = applyContextualSuggestions({
      ...createEmptyPlan({ adults: 20, kids: 5, serviceMode: 'no_main_meal' }),
      items: [
        createPlanItem({ id: 'cerv', name: 'Cerveja', category: 'Bebidas', unit: 'mL' }),
        createPlanItem({ id: 'copo', name: 'Copos', category: 'Descartáveis', unit: 'un' }),
        createPlanItem({ id: 'pic', name: 'Picanha', category: 'Churrasco', unit: 'g' }),
      ],
    });
    const cerv = plan.items.find((i) => i.id === 'cerv');
    const copo = plan.items.find((i) => i.id === 'copo');
    const pic = plan.items.find((i) => i.id === 'pic');
    expect(cerv).toBeDefined();
    expect(copo).toBeDefined();
    expect(pic).toBeDefined();
    if (!cerv || !copo || !pic) return;
    expect(cerv.adultMilli).toBeNull();
    expect(copo.adultMilli).toBeNull();
    expect(pic.adultMilli).toBe(300_000);
    expect(pic.kidMilli).toBeNull();
    expect(computeItemLedger(pic, 20, 5).needStatus).toBe('pending_premise');
  });
});

describe('Aquisições, estorno, orçamento e revisões (QA03–QA06)', () => {
  it('encomenda -> recebida não duplica; cancelamento preserva valor não reembolsado', () => {
    let item = createPlanItem({
      id: 'item-1',
      name: 'Coxinha',
      category: 'Salgados fritos',
      unit: 'un',
    });
    item = {
      ...item,
      mode: 'manual_total',
      manualTotalBase: 200,
      packSizeBase: 100,
      quoteCents: 7000,
    };

    const reg = registerAcquisition(item, {
      id: 'acq-1',
      qtyBase: 100,
      totalCents: 7000,
      paidCents: 3000,
      status: 'ordered',
      date: '2026-12-27',
      nowIso: '2026-12-27T12:00:00Z',
      existingPlanAcquisitionCount: 0,
    });
    expect(reg.ok).toBe(true);
    if (!reg.ok) return;
    item = reg.value;
    expect(computeItemLedger(item, 10, 0).securedBase).toBe(100);

    const rec = markAcquisitionReceived(item, 'acq-1', '2026-12-27T13:00:00Z');
    expect(rec.ok).toBe(true);
    if (!rec.ok) return;
    item = rec.value;
    expect(computeItemLedger(item, 10, 0).securedBase).toBe(100); // sem duplicar

    // Tenta mudar dimensão com histórico -> bloqueado
    expect(updateItemUnit(item, 'g').ok).toBe(false);

    // Cancelar com reembolso inválido > pago -> bloqueado
    expect(cancelAcquisition(item, 'acq-1', 4000, '2026-12-27T14:00:00Z').ok).toBe(false);

    // Cancelar com reembolso parcial de R$ 10 -> preserva R$ 20 pagos, remove garantia
    const canc = cancelAcquisition(item, 'acq-1', 1000, '2026-12-27T14:00:00Z');
    expect(canc.ok).toBe(true);
    if (!canc.ok) return;
    const calc = computeItemLedger(canc.value, 10, 0);
    expect(calc.securedBase).toBe(0);
    expect(calc.paidCents).toBe(2000);
    expect(calc.missingBase).toBe(200);
    expect(calc.packsToBuy).toBe(2);
  });

  it('revisão preserva compras/cotações, é idempotente e detecta conflito de versão', () => {
    const baseItem = {
      ...createPlanItem({ id: 'sal', name: 'Salgados', category: 'Salgados fritos', unit: 'un' }),
      mode: 'per_guest' as const,
      adultMilli: 10_000,
      kidMilli: 5_000,
      packSizeBase: 100,
      quoteCents: 7000,
      acquisitions: [
        {
          id: 'o1',
          qtyBase: 100,
          totalCents: 6500,
          paidCents: 6500,
          status: 'received' as const,
          date: null,
          version: 1,
          history: [],
        },
      ],
    };
    const plan = {
      ...createEmptyPlan({ adults: 40, kids: 0 }),
      targetBudgetCents: 50000,
      items: [baseItem],
    };

    const proposal = {
      adults: 35,
      kids: 0,
      serviceMode: plan.serviceMode,
      reason: 'Ajuste de convidados',
      items: [
        {
          id: 'sal',
          name: 'Salgados',
          category: 'Salgados fritos',
          unit: 'un' as const,
          mode: 'per_guest' as const,
          adultMilli: 10_000,
          kidMilli: 5_000,
          manualTotalBase: null,
          marginBp: 0,
          archived: false,
          manualItem: false,
          suggested: false,
          suggestionGroup: null,
          sourceRef: null,
        },
      ],
    };

    const diff = computeRevisionDiff(plan, proposal);
    expect(diff.changedCount).toBe(1);
    expect(diff.changes[0]?.previousNeedBase).toBe(400);
    expect(diff.changes[0]?.nextNeedBase).toBe(350);

    // Conflito de versão
    expect(
      applyRevision(plan, proposal, {
        baseVersion: 99,
        operationId: 'op-1',
        nowIso: '2026-12-27T12:00:00Z',
      }).ok,
    ).toBe(false);

    const applied = applyRevision(plan, proposal, {
      baseVersion: 1,
      operationId: 'op-1',
      nowIso: '2026-12-27T12:00:00Z',
    });
    expect(applied.ok).toBe(true);
    if (!applied.ok) return;
    expect(applied.value.version).toBe(2);
    expect(applied.value.items[0]?.acquisitions.length).toBe(1);
    expect(applied.value.items[0]?.quoteCents).toBe(7000);

    // Idempotência: repetir mesmo operationId não incrementa versão
    const repeated = applyRevision(applied.value, proposal, {
      baseVersion: 1,
      operationId: 'op-1',
      nowIso: '2026-12-27T12:01:00Z',
    });
    expect(repeated.ok).toBe(true);
    if (!repeated.ok) return;
    expect(repeated.value.version).toBe(2);

    // Arquivamento preserva custo no orçamento
    const archived = archiveOrRemoveItem(applied.value, 'sal');
    expect(archived.outcome).toBe('archived');
    expect(computeBudgetSummary(archived.plan).paidCents).toBe(6500);

    // Restaurar revisão anterior cria versão 3 mantendo ledger atual
    const restored = restoreRevisionPremises(applied.value, 1, {
      operationId: 'op-restore',
      nowIso: '2026-12-27T12:02:00Z',
    });
    expect(restored.ok).toBe(true);
    if (!restored.ok) return;
    expect(restored.value.version).toBe(3);
    expect(restored.value.adults).toBe(40);
    expect(restored.value.items[0]?.acquisitions.length).toBe(1);
  });

  it('marca orçamento como incompleto e nunca afirma folga quando falta cotação', () => {
    const plan = {
      ...createEmptyPlan({ adults: 10, kids: 0 }),
      targetBudgetCents: 10000,
      items: [
        {
          ...createPlanItem({ id: 'a', name: 'Bolo', category: 'Sobremesas', unit: 'g' }),
          mode: 'manual_total' as const,
          manualTotalBase: 1000,
          packSizeBase: 1000,
          quoteCents: null,
        },
      ],
    };
    const summary = computeBudgetSummary(plan);
    expect(summary.unknownCostCount).toBe(1);
    expect(summary.completeTotalCents).toBeNull();
    expect(summary.targetStatus).toBe('incomplete_under');
    expect(buildTextExport(plan)).toContain('Subtotal conhecido');
  });
});

describe('Exportação segura CSV (QA07)', () => {
  it('neutraliza formula injection e inclui BOM UTF-8', () => {
    expect(sanitizeCsvCell('=SUM(A1:A2)')).toBe('"\'=SUM(A1:A2)"');
    expect(sanitizeCsvCell('+cmd|x')).toBe('"\'+cmd|x"');
    expect(sanitizeCsvCell('@HYPERLINK("http://x")')).toBe('"\'@HYPERLINK(""http://x"")"');
    expect(sanitizeCsvCell('Coxinha')).toBe('"Coxinha"');

    const plan = {
      ...createEmptyPlan({ title: 'Festa', adults: 10, kids: 0 }),
      items: [
        {
          ...createPlanItem({ id: 'x', name: '=1+1', category: 'Doces', unit: 'un' }),
          mode: 'manual_total' as const,
          manualTotalBase: 10,
        },
      ],
    };
    const csv = buildCsvExport(plan);
    expect(csv.startsWith('\uFEFF')).toBe(true);
    expect(csv).toContain('"\'=1+1"');
  });
});
