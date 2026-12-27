import type { APIRoute } from 'astro';

export const GET: APIRoute = ({ site }) => {
  const origin = (site ?? new URL('https://festi.satortenet.com')).origin;
  const body = [
    'User-agent: *',
    'Allow: /',
    'Disallow: /planejamento',
    'Disallow: /lista-de-compras-e-orcamento',
    'Disallow: /meus-planejamentos',
    'Disallow: /convite',
    'Disallow: /recepcao',
    'Disallow: /presentes',
    'Disallow: /api/',
    '',
    `Sitemap: ${origin}/sitemap.xml`,
    '',
  ].join('\n');

  return new Response(body, {
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  });
};
