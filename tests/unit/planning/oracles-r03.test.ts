import { describe, expect, it } from 'vitest';
import oracles from '../../../docs/research/rodada-03/calculation-checks.json';
import { computePackAndCostMetrics } from '../../../src/domain/planning/calculator';

describe('Oráculos aritméticos R03 (calculation-checks.json)', () => {
  for (const testCase of oracles.cases) {
    it(`valida caso: ${testCase.name}`, () => {
      const { need, stock, secured, pack, quote, paid, total } = testCase.input;
      const unknownAcquisitionPriceCount = total === null ? 1 : 0;
      const knownCommitmentsRemainingCents = total === null ? 0 : Math.max(0, total - paid);

      const metrics = computePackAndCostMetrics({
        needBase: need,
        stockBase: stock,
        securedBase: secured,
        packSizeBase: pack,
        quoteCents: quote,
        paidCents: paid,
        knownCommitmentsRemainingCents,
        unknownAcquisitionPriceCount,
      });

      const observed = [
        metrics.missingBase,
        metrics.packsToBuy,
        metrics.surplusBase,
        metrics.completeRemainingCents,
        metrics.completeTotalCents,
      ];

      expect(observed).toEqual(testCase.expected);
    });
  }
});
