export function validateUndoReason(
  raw: unknown,
):
  { readonly ok: true; readonly value: string } | { readonly ok: false; readonly message: string } {
  const reason = typeof raw === 'string' ? raw.trim() : '';
  if (reason.length < 3 || reason.length > 200) {
    return { ok: false, message: 'Informe o motivo do estorno (3 a 200 caracteres).' };
  }
  return { ok: true, value: reason };
}

export function validateStaffLabel(
  raw: unknown,
):
  { readonly ok: true; readonly value: string } | { readonly ok: false; readonly message: string } {
  const label = typeof raw === 'string' ? raw.trim() : '';
  if (!label || label.length > 80) {
    return { ok: false, message: 'Informe um rótulo para a equipe (1 a 80 caracteres).' };
  }
  return { ok: true, value: label };
}

export function computeAdmissionMetrics(
  guests: readonly { readonly checkedInAt: string | null }[],
): { readonly confirmed: number; readonly entered: number; readonly waiting: number } {
  const confirmed = guests.length;
  const entered = guests.filter((g) => Boolean(g.checkedInAt)).length;
  return {
    confirmed,
    entered,
    waiting: Math.max(0, confirmed - entered),
  };
}
