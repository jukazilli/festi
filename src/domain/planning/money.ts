import { DOMAIN_LIMITS } from './types';

const BRL_FORMATTER = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
});

/**
 * Formata centavos inteiros em moeda brasileira (pt-BR).
 */
export function formatBrl(cents: number): string {
  if (!Number.isSafeInteger(cents)) {
    throw new RangeError('Valor monetário deve ser inteiro seguro em centavos.');
  }
  return BRL_FORMATTER.format(cents / 100);
}

/**
 * Converte centavos inteiros para string editável no formato brasileiro (ex.: 1234 -> "12,34").
 */
export function centsToInput(cents: number | null): string {
  if (cents === null) return '';
  const abs = Math.abs(cents);
  const whole = Math.floor(abs / 100);
  const frac = String(abs % 100).padStart(2, '0');
  return cents < 0 ? `-${whole},${frac}` : `${whole},${frac}`;
}

/**
 * Faz parse estrito de entrada monetária BRL para centavos inteiros.
 * - Vazio -> `{ ok: true, value: null }`
 * - Aceita `"70"`, `"70,5"`, `"70,50"`, `"1.234,56"`, `"1234.56"`
 * - Rejeita negativos, NaN, Infinity, > 2 casas decimais, formatos ambíguos e overflow acima de `MAX_MONEY_CENTS`.
 */
export function parseBrlCents(
  raw: string,
):
  | { readonly ok: true; readonly value: number | null }
  | { readonly ok: false; readonly message: string } {
  const trimmed = raw
    .trim()
    .replace(/^R\$\s*/i, '')
    .replace(/\s+/g, '');
  if (trimmed === '') {
    return { ok: true, value: null };
  }
  if (trimmed.startsWith('-')) {
    return { ok: false, message: 'Informe um valor monetário maior ou igual a zero.' };
  }
  if (!/^[0-9.,]+$/.test(trimmed)) {
    return { ok: false, message: 'Use apenas números, vírgula ou ponto decimal.' };
  }

  let normalized = trimmed;
  const hasComma = trimmed.includes(',');
  const hasDot = trimmed.includes('.');

  if (hasComma && hasDot) {
    const lastComma = trimmed.lastIndexOf(',');
    const lastDot = trimmed.lastIndexOf('.');
    if (lastComma < lastDot) {
      return { ok: false, message: 'Formato monetário inválido. Use ex.: 1.234,56.' };
    }
    const [intPart = '', decPart = ''] = trimmed.split(',');
    if (trimmed.split(',').length !== 2) {
      return { ok: false, message: 'Use apenas uma vírgula para os centavos.' };
    }
    const dotGroups = intPart.split('.');
    if (dotGroups.some((g, idx) => (idx === 0 ? !/^\d{1,3}$/.test(g) : !/^\d{3}$/.test(g)))) {
      return { ok: false, message: 'Separador de milhar inválido. Use ex.: 1.234,56.' };
    }
    normalized = `${dotGroups.join('')}.${decPart}`;
  } else if (hasComma) {
    const parts = trimmed.split(',');
    if (parts.length !== 2) {
      return { ok: false, message: 'Use apenas uma vírgula para os centavos.' };
    }
    normalized = `${parts[0]}.${parts[1]}`;
  } else if (hasDot) {
    const parts = trimmed.split('.');
    if (parts.length > 2) {
      // Múltiplos pontos: somente válido como separador de milhar (ex.: 1.000.000)
      if (parts.some((g, idx) => (idx === 0 ? !/^\d{1,3}$/.test(g) : !/^\d{3}$/.test(g)))) {
        return { ok: false, message: 'Formato numérico inválido.' };
      }
      normalized = parts.join('');
    } else {
      const [intPart = '', decPart = ''] = parts;
      if (decPart.length === 3 && intPart.length >= 1 && intPart.length <= 3) {
        return {
          ok: false,
          message: 'Valor ambíguo. Use vírgula para centavos ou digite sem ponto de milhar.',
        };
      }
      normalized = trimmed;
    }
  }

  const [wholeStr = '0', fracStr = ''] = normalized.split('.');
  if (!/^\d+$/.test(wholeStr) || (fracStr !== '' && !/^\d+$/.test(fracStr))) {
    return { ok: false, message: 'Informe um valor monetário válido.' };
  }
  if (fracStr.length > 2) {
    return { ok: false, message: 'Use no máximo 2 casas decimais para reais e centavos.' };
  }

  const wholeBig = BigInt(wholeStr);
  const fracBig = BigInt(fracStr.padEnd(2, '0'));
  const totalBig = wholeBig * 100n + fracBig;

  if (totalBig > BigInt(DOMAIN_LIMITS.MAX_MONEY_CENTS)) {
    return { ok: false, message: 'Valor acima do limite permitido pelo planejador.' };
  }

  return { ok: true, value: Number(totalBig) };
}
