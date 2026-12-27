function escapeXml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function formatDatePtBr(iso: string | null): string {
  if (!iso) return 'Data a definir';
  const [y, m, d] = iso.slice(0, 10).split('-');
  if (!y || !m || !d) return iso;
  return `${d}/${m}/${y}`;
}

export function buildDownloadablePassSvg(params: {
  readonly eventTitle: string;
  readonly eventDate: string | null;
  readonly guestName: string;
  readonly publicToken: string;
  readonly qrSvgMarkup: string;
}): string {
  const positionedQr = params.qrSvgMarkup.replace(
    '<svg ',
    '<svg x="105" y="148" width="190" height="190" ',
  );
  return `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="440" viewBox="0 0 400 440">
  <rect width="400" height="440" rx="22" fill="#f3ecfc"/>
  <rect x="16" y="16" width="368" height="408" rx="16" fill="#ffffff" stroke="#e2d7f0"/>
  <text x="200" y="50" text-anchor="middle" font-family="sans-serif" font-weight="800" font-size="24" fill="#7350b6">festi.</text>
  <text x="200" y="80" text-anchor="middle" font-family="sans-serif" font-weight="700" font-size="16" fill="#2b233d">${escapeXml(params.eventTitle.slice(0, 36))}</text>
  <text x="200" y="102" text-anchor="middle" font-family="sans-serif" font-size="13" fill="#635675">${escapeXml(formatDatePtBr(params.eventDate))}</text>
  <text x="200" y="132" text-anchor="middle" font-family="sans-serif" font-weight="700" font-size="16" fill="#2b233d">${escapeXml(params.guestName.slice(0, 36))}</text>
  ${positionedQr}
  <text x="200" y="362" text-anchor="middle" font-family="monospace" font-size="11" fill="#5e4e73">${escapeXml(params.publicToken)}</text>
  <text x="200" y="394" text-anchor="middle" font-family="sans-serif" font-size="12" fill="#6c5f7d">Convite individual · validação na recepção</text>
</svg>`;
}
