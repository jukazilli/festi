import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Download } from 'lucide-react';
import { buildDownloadablePassSvg, type AccessPass } from '../../domain/admission';
import { formatEventDatePtBr } from '../../domain/events';

interface QrPassCardProps {
  readonly pass: AccessPass;
  readonly actions?: React.ReactNode;
}

export function QrPassCard({ pass, actions }: QrPassCardProps) {
  const [qrSvg, setQrSvg] = useState('');

  useEffect(() => {
    let active = true;
    // O QR codifica EXCLUSIVAMENTE o token opaco de 160 bits (zero PII).
    QRCode.toString(pass.publicToken, {
      type: 'svg',
      errorCorrectionLevel: 'M',
      margin: 1,
      width: 180,
      color: { dark: '#2b233d', light: '#ffffff' },
    })
      .then((svg) => {
        if (active) setQrSvg(svg);
      })
      .catch(() => {
        if (active) setQrSvg('');
      });
    return () => {
      active = false;
    };
  }, [pass.publicToken]);

  function handleDownloadSvg() {
    if (!qrSvg) return;
    const cardSvg = buildDownloadablePassSvg({
      eventTitle: pass.eventTitle,
      eventDate: pass.eventDate,
      guestName: pass.guestName,
      publicToken: pass.publicToken,
      qrSvgMarkup: qrSvg,
    });
    const url = URL.createObjectURL(new Blob([cardSvg], { type: 'image/svg+xml' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `convite-festi-${pass.guestId.slice(0, 8)}.svg`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return (
    <article className="r7-pass">
      <div className="r7-pass-head">
        <strong style={{ color: 'var(--brand-dark)' }}>festi.</strong>
        <span>Convite individual</span>
      </div>

      <div>
        <h3 style={{ fontSize: '18px' }}>{pass.eventTitle}</h3>
        <small>
          {formatEventDatePtBr(pass.eventDate)}
          {pass.location ? ` · ${pass.location}` : ''}
        </small>
      </div>

      <div className="r7-ticket-name">
        <small>Convidado</small>
        <strong>{pass.guestName}</strong>
      </div>

      <div
        className="r7-qr"
        role="img"
        aria-label={`QR Code individual de ${pass.guestName}`}
        dangerouslySetInnerHTML={qrSvg ? { __html: qrSvg } : undefined}
      >
        {!qrSvg ? <small>Gerando QR...</small> : null}
      </div>

      <code className="r7-code">{pass.publicToken}</code>

      <div className="r7-pass-foot">
        <span>{pass.checkedInAt ? 'Entrada registrada' : 'Apresente na entrada'}</span>
        <span>Entrada única</span>
      </div>

      <button
        type="button"
        className="btn btn--outline btn--sm"
        disabled={!qrSvg}
        onClick={handleDownloadSvg}
      >
        <Download size={14} aria-hidden="true" />
        Salvar cartão (SVG)
      </button>

      {actions}

      <small style={{ textAlign: 'center', fontSize: '11.5px' }}>
        Apple Wallet e Google Wallet: integração futura (ver avaliação técnica).
      </small>
    </article>
  );
}
