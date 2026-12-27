import { DOMAIN_LIMITS, type BaseUnit, type InputUnit } from './types';

export function getBaseUnitForInput(unit: InputUnit): BaseUnit {
  switch (unit) {
    case 'un':
    case 'cento':
      return 'un';
    case 'g':
    case 'kg':
      return 'g';
    case 'mL':
    case 'L':
      return 'mL';
  }
}

export function areUnitsCompatible(a: BaseUnit, b: BaseUnit): boolean {
  return a === b;
}

export function getInputUnitsForBase(baseUnit: BaseUnit): readonly InputUnit[] {
  switch (baseUnit) {
    case 'un':
      return ['un', 'cento'];
    case 'g':
      return ['g', 'kg'];
    case 'mL':
      return ['mL', 'L'];
  }
}

/**
 * Converte quantidade digitada em decimal (até 3 casas decimais) para escala mili (×1000) inteira.
 */
export function parseDecimalMilli(
  raw: string,
):
  | { readonly ok: true; readonly value: number | null }
  | { readonly ok: false; readonly message: string } {
  const trimmed = raw.trim().replace(/\s+/g, '');
  if (trimmed === '') {
    return { ok: true, value: null };
  }
  if (trimmed.startsWith('-')) {
    return { ok: false, message: 'Informe um valor maior ou igual a zero.' };
  }
  const normalized = trimmed.replace(',', '.');
  if (!/^\d+(?:\.\d{1,3})?$/.test(normalized)) {
    return { ok: false, message: 'Informe um número válido com até 3 casas decimais.' };
  }
  const [whole = '0', frac = ''] = normalized.split('.');
  const milliBig = BigInt(whole) * 1000n + BigInt(frac.padEnd(3, '0'));
  if (milliBig > BigInt(DOMAIN_LIMITS.MAX_BASE_QTY) * 1000n) {
    return { ok: false, message: 'Quantidade acima do limite permitido.' };
  }
  if (milliBig > BigInt(Number.MAX_SAFE_INTEGER)) {
    return { ok: false, message: 'Quantidade fora da faixa segura.' };
  }
  return { ok: true, value: Number(milliBig) };
}

/**
 * Converte valor em mili-unidades para texto editável pt-BR sem zeros supérfluos.
 */
export function milliToInput(milli: number | null): string {
  if (milli === null) return '';
  const whole = Math.floor(milli / 1000);
  const frac = milli % 1000;
  if (frac === 0) return String(whole);
  const fracStr = String(frac).padStart(3, '0').replace(/0+$/, '');
  return `${whole},${fracStr}`;
}

/**
 * Converte entrada textual com unidade comercial (ex.: 1,5 kg, 2 L, 3 centos) para unidade base inteira.
 */
export function toBaseQuantity(
  raw: string,
  inputUnit: InputUnit,
):
  | { readonly ok: true; readonly value: number | null; readonly baseUnit: BaseUnit }
  | { readonly ok: false; readonly message: string } {
  const parsed = parseDecimalMilli(raw);
  if (!parsed.ok) return parsed;
  const baseUnit = getBaseUnitForInput(inputUnit);
  if (parsed.value === null) {
    return { ok: true, value: null, baseUnit };
  }

  let baseBig: bigint;
  switch (inputUnit) {
    case 'un':
    case 'g':
    case 'mL': {
      // Base inteira: recusar frações para un, g, mL
      if (parsed.value % 1000 !== 0) {
        return { ok: false, message: `Use número inteiro para ${inputUnit}.` };
      }
      baseBig = BigInt(parsed.value / 1000);
      break;
    }
    case 'kg':
    case 'L': {
      // 1 kg = 1000 g; 1 L = 1000 mL => mili já está na unidade base inteira!
      baseBig = BigInt(parsed.value);
      break;
    }
    case 'cento': {
      // 1 cento = 100 un => precisa dar unidade inteira (até 2 casas decimais)
      if (parsed.value % 10 !== 0) {
        return { ok: false, message: 'Cento aceita no máximo 2 casas decimais (ex.: 1,5 cento).' };
      }
      baseBig = BigInt(parsed.value) / 10n;
      break;
    }
  }

  if (baseBig > BigInt(DOMAIN_LIMITS.MAX_BASE_QTY)) {
    return { ok: false, message: 'Quantidade acima do limite máximo permitido (1 bilhão).' };
  }

  return { ok: true, value: Number(baseBig), baseUnit };
}

/**
 * Converte percentual de margem digitado (0 a 100, até 2 casas decimais) para basis points (0 a 10000).
 */
export function parseMarginBp(
  raw: string,
):
  { readonly ok: true; readonly value: number } | { readonly ok: false; readonly message: string } {
  const trimmed = raw.trim().replace('%', '').trim();
  if (trimmed === '') return { ok: true, value: 0 };
  const normalized = trimmed.replace(',', '.');
  if (!/^\d+(?:\.\d{1,2})?$/.test(normalized)) {
    return { ok: false, message: 'Margem inválida. Use um valor entre 0 e 100%.' };
  }
  const [whole = '0', frac = ''] = normalized.split('.');
  const bp = Number(whole) * 100 + Number(frac.padEnd(2, '0'));
  if (bp < 0 || bp > DOMAIN_LIMITS.MAX_MARGIN_BP) {
    return { ok: false, message: 'A margem de reserva deve ficar entre 0% e 100%.' };
  }
  return { ok: true, value: bp };
}

export function marginBpToPercentLabel(bp: number): string {
  const whole = Math.floor(bp / 100);
  const frac = bp % 100;
  if (frac === 0) return `${whole}%`;
  return `${whole},${String(frac).padStart(2, '0').replace(/0+$/, '')}%`;
}

/**
 * Formata quantidade inteira na unidade base de forma legível em pt-BR (ex.: 1500 g -> "1,5 kg").
 */
export function formatBaseQuantity(qtyBase: number, unit: BaseUnit): string {
  const nf = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 3 });
  if (unit === 'g' && qtyBase >= 1000) {
    return `${nf.format(qtyBase / 1000)} kg`;
  }
  if (unit === 'mL' && qtyBase >= 1000) {
    return `${nf.format(qtyBase / 1000)} L`;
  }
  return `${new Intl.NumberFormat('pt-BR').format(qtyBase)} ${unit}`;
}

/**
 * Normaliza texto para busca insensível a maiúsculas e acentos.
 */
export function normalizeSearchText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}
