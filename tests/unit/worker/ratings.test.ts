import { describe, expect, it } from 'vitest';
import {
  ALLOWED_FESTI_RATING_TOOLS,
  MIN_PUBLIC_RATINGS,
  formatPublicRatingSummary,
  isValidFestiRatingToolId,
  validateRatingPayload,
} from '../../../worker/ratings';

describe('worker/ratings (ADR R40 Satortenet)', () => {
  it('aceita apenas IDs canônicos de ferramenta do Festi', () => {
    for (const id of ['calculadora', 'planejador', 'eventos', 'casamento', 'convites', 'geral']) {
      expect(ALLOWED_FESTI_RATING_TOOLS.has(id)).toBe(true);
      expect(isValidFestiRatingToolId(id)).toBe(true);
    }
    expect(isValidFestiRatingToolId('horas')).toBe(false);
    expect(isValidFestiRatingToolId('invalido')).toBe(false);
  });

  it('valida nota inteira 1..5, resultEventId e comentário <= 500 caracteres', () => {
    const ok = validateRatingPayload({
      toolId: 'calculadora',
      value: 5,
      resultEventId: 'festi-calculadora-123456',
      comment: '  Muito prático!  ',
    });
    expect(ok.ok).toBe(true);
    if (ok.ok) {
      expect(ok.data.comment).toBe('Muito prático!');
    }

    expect(
      validateRatingPayload({
        toolId: 'calculadora',
        value: 0,
        resultEventId: 'festi-calculadora-123456',
      }).ok,
    ).toBe(false);
    expect(
      validateRatingPayload({
        toolId: 'calculadora',
        value: 3.5,
        resultEventId: 'festi-calculadora-123456',
      }).ok,
    ).toBe(false);
    expect(
      validateRatingPayload({
        toolId: 'calculadora',
        value: 4,
        resultEventId: 'short',
      }).ok,
    ).toBe(false);
    expect(
      validateRatingPayload({
        toolId: 'calculadora',
        value: 4,
        resultEventId: 'festi-calculadora-123456',
        comment: 'a'.repeat(501),
      }).ok,
    ).toBe(false);
  });

  it('oculta média pública abaixo do limiar de 10 avaliações autênticas', () => {
    expect(MIN_PUBLIC_RATINGS).toBe(10);
    expect(formatPublicRatingSummary('calculadora', 0, null)).toEqual({
      toolId: 'calculadora',
      count: 0,
      average: null,
      minPublicCount: 10,
    });
    expect(formatPublicRatingSummary('calculadora', 9, 4.89)).toEqual({
      toolId: 'calculadora',
      count: 9,
      average: null,
      minPublicCount: 10,
    });
    expect(formatPublicRatingSummary('calculadora', 10, 4.64)).toEqual({
      toolId: 'calculadora',
      count: 10,
      average: 4.6,
      minPublicCount: 10,
    });
  });
});
