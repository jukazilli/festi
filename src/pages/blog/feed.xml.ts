import type { APIRoute } from 'astro';
import { getCollection } from 'astro:content';

function escapeXml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');
}

export const GET: APIRoute = async ({ site }) => {
  const origin = (site ?? new URL('https://festi.satortenet.com')).origin;
  const posts = (await getCollection('blog')).sort((a, b) =>
    b.data.publishedAt.localeCompare(a.data.publishedAt),
  );

  const items = posts
    .map((post) => {
      const link = `${origin}/blog/${post.id}`;
      const pubDate = new Date(`${post.data.publishedAt}T12:00:00Z`).toUTCString();
      return [
        '    <item>',
        `      <title>${escapeXml(post.data.title)}</title>`,
        `      <link>${link}</link>`,
        `      <guid>${link}</guid>`,
        `      <pubDate>${pubDate}</pubDate>`,
        `      <description>${escapeXml(post.data.description)}</description>`,
        '    </item>',
      ].join('\n');
    })
    .join('\n');

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0">
  <channel>
    <title>Festi — Guia de Planejamento</title>
    <link>${origin}/blog</link>
    <description>Guias práticos para calcular quantidades, organizar compras e revisar o orçamento da festa.</description>
    <language>pt-BR</language>
${items}
  </channel>
</rss>
`;

  return new Response(xml, {
    headers: { 'Content-Type': 'application/rss+xml; charset=utf-8' },
  });
};
