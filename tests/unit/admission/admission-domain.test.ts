import { describe, expect, it } from 'vitest';
import {
  buildDownloadablePassSvg,
  computeAdmissionMetrics,
  validateStaffLabel,
  validateUndoReason,
} from '../../../src/domain/admission';

describe('Domínio de Controle de Acesso (Fatia 4)', () => {
  it('valida motivo de estorno e rótulo da equipe de recepção', () => {
    expect(validateUndoReason('ok').ok).toBe(false);
    expect(validateUndoReason('Leitura duplicada na fila').ok).toBe(true);
    expect(validateStaffLabel('').ok).toBe(false);
    expect(validateStaffLabel('Portaria Principal').ok).toBe(true);
  });

  it('calcula métricas confirmados/entraram/aguardando', () => {
    const metrics = computeAdmissionMetrics([
      { checkedInAt: '2026-12-27T20:00:00Z' },
      { checkedInAt: null },
      { checkedInAt: null },
    ]);
    expect(metrics).toEqual({ confirmed: 3, entered: 1, waiting: 2 });
  });

  it('gera cartão SVG escapando XML e embutindo o QR do token opaco', () => {
    const svg = buildDownloadablePassSvg({
      eventTitle: 'Festa <Lia> & Amigos',
      eventDate: '2027-02-20',
      guestName: 'Ana "A"',
      publicToken: 'tok_opaque_1234567890abcdef',
      qrSvgMarkup: '<svg viewBox="0 0 10 10"><rect width="10" height="10"/></svg>',
    });
    expect(svg).toContain('Festa &lt;Lia&gt; &amp; Amigos');
    expect(svg).toContain('Ana &quot;A&quot;');
    expect(svg).toContain('tok_opaque_1234567890abcdef');
    expect(svg).toContain('x="105" y="148"');
  });
});
