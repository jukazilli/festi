export type GiftValidationResult<T> =
  { readonly ok: true; readonly value: T } | { readonly ok: false; readonly message: string };

export function sanitizeGiftProductUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return null;
    }
    if (trimmed.length > 400) return null;
    return parsed.href;
  } catch {
    return null;
  }
}

export function validateGiftListInput(
  raw: Record<string, unknown>,
): GiftValidationResult<{ title: string; description: string; isActive: boolean }> {
  const title = typeof raw.title === 'string' ? raw.title.trim() : '';
  if (!title || title.length > 120) {
    return { ok: false, message: 'Informe um título para a lista (até 120 caracteres).' };
  }
  const description = typeof raw.description === 'string' ? raw.description.trim() : '';
  if (description.length > 500) {
    return { ok: false, message: 'A descrição pode ter até 500 caracteres.' };
  }
  return {
    ok: true,
    value: {
      title,
      description,
      isActive: raw.isActive === undefined ? true : Boolean(raw.isActive),
    },
  };
}

export function validateGiftItemInput(raw: Record<string, unknown>): GiftValidationResult<{
  name: string;
  productUrl: string;
  notes: string;
  desiredQty: number;
}> {
  const name = typeof raw.name === 'string' ? raw.name.trim() : '';
  if (!name || name.length > 100) {
    return { ok: false, message: 'Informe o nome do presente (até 100 caracteres).' };
  }
  const urlRaw = typeof raw.productUrl === 'string' ? raw.productUrl : '';
  const sanitizedUrl = sanitizeGiftProductUrl(urlRaw);
  if (sanitizedUrl === null) {
    return { ok: false, message: 'O link do produto deve começar com https:// ou http://.' };
  }
  const notes = typeof raw.notes === 'string' ? raw.notes.trim() : '';
  if (notes.length > 240) {
    return { ok: false, message: 'A observação pode ter até 240 caracteres.' };
  }
  const desiredQty = raw.desiredQty === undefined ? 1 : Number(raw.desiredQty);
  if (!Number.isInteger(desiredQty) || desiredQty < 1 || desiredQty > 100) {
    return { ok: false, message: 'A quantidade desejada deve ser entre 1 e 100.' };
  }
  return { ok: true, value: { name, productUrl: sanitizedUrl, notes, desiredQty } };
}

export function validateGiftReserveInput(
  raw: Record<string, unknown>,
): GiftValidationResult<{ reserverName: string; qty: number }> {
  const reserverName = typeof raw.reserverName === 'string' ? raw.reserverName.trim() : '';
  if (!reserverName || reserverName.length > 100) {
    return { ok: false, message: 'Informe seu nome para reservar (até 100 caracteres).' };
  }
  const qty = raw.qty === undefined ? 1 : Number(raw.qty);
  if (!Number.isInteger(qty) || qty < 1 || qty > 100) {
    return { ok: false, message: 'Informe uma quantidade válida (1 a 100).' };
  }
  return { ok: true, value: { reserverName, qty } };
}
