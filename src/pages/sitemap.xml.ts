import type { APIRoute } from 'astro';
import { getCollection } from 'astro:content';

export const GET: APIRoute = async ({ site }) => {
  const origin = (site ?? new URL('https://festi.satortenet.com')).origin;
  const posts = await getCollection('blog');
  const staticPaths = ['/', '/calculadora-de-festa', '/casamento', '/blog'];
  const postPaths = posts.map((post) => `/blog/${post.id}`);
  const allPaths = [...staticPaths, ...postPaths];

  const urls = allPaths
    .map((path) => `  <url>\n    <loc>${origin}${path}</loc>\n  </url>`)
    .join('\n');

  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`;

  return new Response(xml, {
    headers: { 'Content-Type': 'application/xml; charset=utf-8' },
  });
};
