import { describe, expect, it } from 'vitest';
import {
  sanitizeGiftProductUrl,
  validateGiftItemInput,
  validateGiftListInput,
  validateGiftReserveInput,
} from '../../../src/domain/gifts';

describe('Domínio de Lista de Presentes (Fatia 5)', () => {
  it('sanitiza URLs permitindo apenas http/https', () => {
    expect(sanitizeGiftProductUrl('')).toBe('');
    expect(sanitizeGiftProductUrl('https://loja.exemplo.com/item')).toBe(
      'https://loja.exemplo.com/item',
    );
    expect(sanitizeGiftProductUrl('javascript:alert(1)')).toBeNull();
    expect(sanitizeGiftProductUrl('data:text/html,hi')).toBeNull();
  });

  it('valida lista, item e reserva', () => {
    expect(validateGiftListInput({ title: '' }).ok).toBe(false);
    expect(validateGiftListInput({ title: 'Lista do Casamento' }).ok).toBe(true);
    expect(validateGiftItemInput({ name: 'Jogo de copos', desiredQty: 2 }).ok).toBe(true);
    expect(
      validateGiftItemInput({
        name: 'Inválido',
        productUrl: 'javascript:void(0)',
        desiredQty: 1,
      }).ok,
    ).toBe(false);
    expect(validateGiftReserveInput({ reserverName: 'Ana', qty: 1 }).ok).toBe(true);
    expect(validateGiftReserveInput({ reserverName: 'Ana', qty: 0 }).ok).toBe(false);
  });
});
