import type { ServiceBinding } from './auth';

export interface EditorialBlogEnv {
  readonly PAINEL_SERVICE?: ServiceBinding;
  readonly ENV_NAME?: string;
}

const PAINEL_ORIGIN = 'https://painel.internal';
const PRODUCT_ID = 'festi';
const SITE_ORIGIN = 'https://festi.satortenet.com';

const MEDIA_ALLOWED_PREFIX = `${PRODUCT_ID}/`;

interface EditorialSummary {
  readonly slug?: string;
  readonly title?: string;
  readonly category?: string;
  readonly excerpt?: string;
  readonly seoDescription?: string;
  readonly coverAlt?: string;
  readonly coverMedia?: {
    readonly coverAvif?: string | null;
    readonly coverWebp?: string | null;
    readonly cardAvif?: string | null;
    readonly cardWebp?: string | null;
  } | null;
  readonly publishedAt?: string;
  readonly readingTimeMinutes?: number;
}

interface EditorialDetailResponse {
  readonly article?: EditorialSummary & {
    readonly authorName?: string;
    readonly markdownBody?: string;
    readonly ctaHref?: string;
    readonly ctaLabel?: string;
    readonly sources?: readonly { label?: string; url?: string }[];
    readonly faqItems?: readonly { question?: string; answer?: string }[];
  };
  readonly coverMedia?: EditorialSummary['coverMedia'];
  readonly related?: readonly EditorialSummary[];
  readonly publishedAt?: string;
}

function escapeHtml(raw: unknown): string {
  return String(raw ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function safeHref(raw: unknown): string {
  const s = String(raw ?? '').trim();
  if (s.startsWith('/') && !s.startsWith('//')) return s;
  if (s.startsWith('https://') || s.startsWith('http://')) return s;
  return '';
}

function formatDatePtBr(iso?: string): string {
  if (!iso) return '';
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    return new Intl.DateTimeFormat('pt-BR', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      timeZone: 'America/Sao_Paulo',
    }).format(d);
  } catch {
    return '';
  }
}

function renderPicture(item: EditorialSummary, eager = false): string {
  const cover = item.coverMedia;
  const alt = escapeHtml(item.coverAlt || item.title || 'Guia Festi');
  const avif = safeHref(cover?.cardAvif ?? cover?.coverAvif ?? '');
  const webp = safeHref(cover?.cardWebp ?? cover?.coverWebp ?? '');
  const load = eager ? 'fetchpriority="high"' : 'loading="lazy"';
  if (!avif && !webp) {
    return `<img class="ed-card__img" src="/images/party-cover.webp" alt="${alt}" width="1200" height="675" ${load} decoding="async" />`;
  }
  return `<picture>${avif ? `<source type="image/avif" srcset="${escapeHtml(avif)}" />` : ''}${webp ? `<source type="image/webp" srcset="${escapeHtml(webp)}" />` : ''}<img class="ed-card__img" src="${escapeHtml(webp || avif)}" alt="${alt}" width="1200" height="675" ${load} decoding="async" /></picture>`;
}

function renderInline(text: string): string {
  let out = escapeHtml(text);
  out = out.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_m, label: string, url: string) => {
    const safe = safeHref(url.replaceAll('&amp;', '&'));
    if (!safe) return label;
    const ext = safe.startsWith('http') ? ' target="_blank" rel="noopener noreferrer"' : '';
    return `<a href="${escapeHtml(safe)}"${ext}>${label}</a>`;
  });
  out = out.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  out = out.replace(/(?<!\*)\*([^*\n]+)\*(?!\*)/g, '<em>$1</em>');
  out = out.replace(/`([^`]+)`/g, '<code>$1</code>');
  return out;
}

function renderMarkdown(md: string): string {
  const lines = md.replace(/\r\n/g, '\n').split('\n');
  const out: string[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = (lines[i] ?? '').trim();
    if (!line) {
      i += 1;
      continue;
    }
    const h3 = /^###\s+(.+)$/.exec(line);
    if (h3) {
      out.push(`<h3>${renderInline(h3[1] ?? '')}</h3>`);
      i += 1;
      continue;
    }
    const h2 = /^##?\s+(.+)$/.exec(line);
    if (h2) {
      out.push(`<h2>${renderInline(h2[1] ?? '')}</h2>`);
      i += 1;
      continue;
    }
    if (/^[-*]\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^[-*]\s+/.test((lines[i] ?? '').trim())) {
        items.push(`<li>${renderInline((lines[i] ?? '').trim().replace(/^[-*]\s+/, ''))}</li>`);
        i += 1;
      }
      out.push(`<ul>${items.join('')}</ul>`);
      continue;
    }
    if (/^\d+\.\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\d+\.\s+/.test((lines[i] ?? '').trim())) {
        items.push(`<li>${renderInline((lines[i] ?? '').trim().replace(/^\d+\.\s+/, ''))}</li>`);
        i += 1;
      }
      out.push(`<ol>${items.join('')}</ol>`);
      continue;
    }
    if (line.startsWith('>')) {
      const quotes: string[] = [];
      while (i < lines.length && (lines[i] ?? '').trim().startsWith('>')) {
        quotes.push((lines[i] ?? '').trim().replace(/^>\s?/, ''));
        i += 1;
      }
      out.push(`<blockquote><p>${renderInline(quotes.join(' '))}</p></blockquote>`);
      continue;
    }
    const para: string[] = [];
    while (
      i < lines.length &&
      (lines[i] ?? '').trim() !== '' &&
      !/^#{1,3}\s+/.test((lines[i] ?? '').trim()) &&
      !/^[-*]\s+/.test((lines[i] ?? '').trim()) &&
      !/^\d+\.\s+/.test((lines[i] ?? '').trim()) &&
      !(lines[i] ?? '').trim().startsWith('>')
    ) {
      para.push((lines[i] ?? '').trim());
      i += 1;
    }
    out.push(`<p>${renderInline(para.join(' '))}</p>`);
  }
  return out.join('\n');
}

function renderDoc(opts: {
  title: string;
  description: string;
  canonical: string;
  body: string;
  jsonLd?: unknown[];
}): string {
  const ld = (opts.jsonLd ?? [])
    .map(
      (b) =>
        `<script type="application/ld+json">${JSON.stringify(b).replaceAll('<', '\\u003c')}</script>`,
    )
    .join('\n');
  return `<!doctype html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escapeHtml(opts.title)}</title>
  <meta name="description" content="${escapeHtml(opts.description)}" />
  <link rel="canonical" href="${escapeHtml(opts.canonical)}" />
  <meta name="theme-color" content="#7350b6" />
  <style>
    body{margin:0;font-family:'Nunito Sans',system-ui,-apple-system,'Segoe UI',sans-serif;color:#1f182e;background:#fff;line-height:1.6}
    .top{position:sticky;top:0;background:#fff;border-bottom:1px solid #e6e2ec;z-index:20}
    .wrap{width:min(1240px,calc(100% - 48px));margin:0 auto}
    .nav{height:72px;display:flex;align-items:center;justify-content:space-between;gap:12px}
    .brand{font-size:26px;font-weight:900;color:#5b3bb4;text-decoration:none}
    .links{display:flex;align-items:center;gap:16px;font-size:14px;font-weight:700}
    .links a{color:#5e566d;text-decoration:none}
    .btn{display:inline-flex;align-items:center;min-height:40px;padding:0 16px;border-radius:10px;background:#5b3bb4;color:#fff !important;text-decoration:none;font-weight:800;font-size:14px}
    .ed-cat-bar{border-bottom:1px solid #e4e4e7}
    .ed-cat-tabs{display:flex;gap:4px;overflow-x:auto;scrollbar-width:none}
    .ed-cat-tab{display:inline-flex;align-items:center;min-height:46px;padding:0 14px;color:#5e566d;text-decoration:none;font-size:.88rem;font-weight:700;white-space:nowrap;border-bottom:3px solid transparent;margin-bottom:-1px}
    .ed-cat-tab--active{color:#1f182e;border-bottom-color:#1f182e}
    .ed-mast{padding:24px 0 18px}
    .ed-eyebrow{margin:0 0 6px;font-size:.72rem;font-weight:800;text-transform:uppercase;letter-spacing:.1em;color:#5b3bb4}
    .ed-mast h1{margin:0 0 6px;font-size:clamp(1.45rem,2.5vw,1.9rem);line-height:1.18}
    .ed-mast p{margin:0;color:#5e566d;max-width:72ch}
    .ed-bbc-hero{display:grid;grid-template-columns:minmax(0,1.15fr) minmax(0,1fr);gap:28px;align-items:start}
    .ed-bbc-subgrid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:24px 20px}
    .ed-feed-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:32px 24px;margin-top:40px;padding-top:22px;border-top:2px solid #1f182e}
    .ed-card{display:flex;flex-direction:column;gap:8px;color:#1f182e;text-decoration:none}
    .ed-card__img{width:100%;aspect-ratio:16/9;object-fit:cover;background:#f2f2f4;display:block}
    .ed-kicker{font-size:.7rem;font-weight:800;color:#5b3bb4;letter-spacing:.06em;text-transform:uppercase}
    .ed-card h2,.ed-card h3{margin:0;font-size:1.02rem;line-height:1.3}
    .ed-card h2.lead{font-size:clamp(1.45rem,2.35vw,1.95rem);line-height:1.18}
    .ed-meta{font-size:.78rem;color:#5e566d}
    .art{width:min(760px,calc(100% - 48px));margin:0 auto;padding:24px 0 64px}
    .prose{font-size:1.05rem;line-height:1.8;color:#272235}
    .prose blockquote{margin:24px 0;padding:14px 20px;border-left:3px solid #5b3bb4;background:#faf9fc}
    .ftr{margin-top:48px;padding:28px 0;border-top:1px solid #e4e4e7;font-size:14px;color:#5e566d;text-align:center}
    @media (hover:hover) and (pointer:fine){.ed-card:hover h2,.ed-card:hover h3{text-decoration:underline}}
    @media (max-width:900px){.ed-bbc-hero{grid-template-columns:1fr}.ed-feed-grid{grid-template-columns:repeat(2,1fr)}}
    @media (max-width:640px){.wrap,.art{width:calc(100% - 32px)}.ed-bbc-subgrid,.ed-feed-grid{grid-template-columns:1fr}.links a:not(.btn){display:none}}
  </style>
  ${ld}
</head>
<body>
  <header class="top"><div class="wrap nav"><a class="brand" href="/">festi.</a><nav class="links"><a href="/eventos">Meus eventos</a><a href="/calculadora-de-festa">Calculadora</a><a href="/blog">Blog</a><a class="btn" href="/eventos?novo=1">Planejar festa</a></nav></div></header>
  <main>${opts.body}</main>
  <footer class="ftr"><div class="wrap"><strong>festi.</strong> · Parte do ecossistema <a href="https://satortenet.com">Satortenet</a></div></footer>
</body>
</html>`;
}

/**
 * Integra o Blog do Festi ao CMS editorial central (satortenet-painel).
 * Enquanto não houver artigos publicados no Painel para productId="festi",
 * retorna null para manter fallback transparente no blog estático Astro (BBC editorial).
 */
export async function handleBlogRequest(
  request: Request,
  env: EditorialBlogEnv,
  url: URL,
): Promise<Response | null> {
  const { pathname } = url;
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return null;
  }
  if (!env.PAINEL_SERVICE) {
    return null;
  }

  // Proxy de mídia editorial publicada pelo Painel
  if (pathname.startsWith('/media/')) {
    const key = pathname.slice('/media/'.length);
    if (!key || key.includes('..') || !key.startsWith(MEDIA_ALLOWED_PREFIX)) {
      return new Response('Not Found', { status: 404 });
    }
    try {
      const upstream = await env.PAINEL_SERVICE.fetch(
        `${PAINEL_ORIGIN}/api/v1/public/media/${key}`,
        { method: request.method },
      );
      if (!upstream.ok) return new Response('Not Found', { status: 404 });
      const headers = new Headers();
      headers.set(
        'Content-Type',
        upstream.headers.get('Content-Type') ?? 'application/octet-stream',
      );
      headers.set('Cache-Control', 'public, max-age=31536000, immutable');
      headers.set('X-Content-Type-Options', 'nosniff');
      return new Response(request.method === 'HEAD' ? null : upstream.body, {
        status: 200,
        headers,
      });
    } catch {
      return new Response('Not Found', { status: 404 });
    }
  }

  const isProduction = env.ENV_NAME === 'production';
  const htmlHeaders = {
    'Content-Type': 'text/html; charset=utf-8',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'X-Frame-Options': 'DENY',
    'X-Robots-Tag': isProduction ? 'index, follow, max-image-preview:large' : 'noindex, nofollow',
    'Cache-Control': isProduction
      ? 'public, max-age=60, s-maxage=300, stale-while-revalidate=3600'
      : 'private, no-store',
  };

  if (pathname === '/blog' || pathname === '/blog/') {
    const activeCat = (url.searchParams.get('categoria') ?? '').trim();
    const qs = activeCat ? `?category=${encodeURIComponent(activeCat)}&limit=40` : '?limit=40';
    try {
      const res = await env.PAINEL_SERVICE.fetch(
        `${PAINEL_ORIGIN}/api/v1/public/editorial/${PRODUCT_ID}/articles${qs}`,
        { method: 'GET', headers: { Accept: 'application/json' } },
      );
      if (!res.ok) return null;
      const data = (await res.json()) as {
        categories?: string[];
        articles?: EditorialSummary[];
      };
      const articles = Array.isArray(data.articles) ? data.articles : [];
      if (articles.length === 0) return null;

      const categories = Array.isArray(data.categories) ? data.categories : [];
      const lead = articles[0];
      if (!lead) return null;
      const secondary = articles.slice(1, 5);
      const extra = articles.slice(5);

      const tabs = [
        `<a class="ed-cat-tab${!activeCat ? ' ed-cat-tab--active' : ''}" href="/blog">Todos</a>`,
        ...categories.map(
          (c) =>
            `<a class="ed-cat-tab${c.toLowerCase() === activeCat.toLowerCase() ? ' ed-cat-tab--active' : ''}" href="/blog?categoria=${encodeURIComponent(c)}">${escapeHtml(c)}</a>`,
        ),
      ].join('');

      const card = (a: EditorialSummary, isLead = false) =>
        `<article><a class="ed-card" href="/blog/${escapeHtml(a.slug)}">${renderPicture(a, isLead)}<span class="ed-kicker">${escapeHtml(a.category)}</span><h2 class="${isLead ? 'lead' : ''}">${escapeHtml(a.title)}</h2>${isLead && (a.excerpt || a.seoDescription) ? `<p style="margin:0;color:#3f3850;font-size:.94rem">${escapeHtml(a.excerpt || a.seoDescription)}</p>` : ''}<span class="ed-meta">${escapeHtml(formatDatePtBr(a.publishedAt))} · ${a.readingTimeMinutes || 4} min de leitura</span></a></article>`;

      const body = `<nav class="ed-cat-bar" aria-label="Categorias do blog"><div class="wrap ed-cat-tabs">${tabs}</div></nav>
        <section class="ed-mast"><div class="wrap"><p class="ed-eyebrow">Editorial Festi</p><h1>${escapeHtml(activeCat ? `${activeCat}: guias práticos` : 'Guias práticos para planejar festas, compras e orçamento')}</h1><p>Leitura direta e organizada, com base em fontes institucionais brasileiras.</p></div></section>
        <section class="wrap"><div class="ed-bbc-hero">${card(lead, true)}<div class="ed-bbc-subgrid">${secondary.map((a) => card(a)).join('')}</div></div>${extra.length ? `<div class="ed-feed-grid">${extra.map((a) => card(a)).join('')}</div>` : ''}</section>`;

      return new Response(
        renderDoc({
          title: activeCat
            ? `${activeCat} | Blog Festi`
            : 'Blog Festi: guias de planejamento, compras e orçamento',
          description:
            'Guias práticos e organizados sobre cálculo de quantidades, compras em embalagens, orçamento, convites e recepção.',
          canonical: activeCat
            ? `${SITE_ORIGIN}/blog?categoria=${encodeURIComponent(activeCat)}`
            : `${SITE_ORIGIN}/blog`,
          body,
        }),
        { status: 200, headers: htmlHeaders },
      );
    } catch {
      return null;
    }
  }

  const slugMatch = /^\/blog\/([a-z0-9-]+)\/?$/i.exec(pathname);
  const rawSlug = slugMatch?.[1] ?? '';
  if (rawSlug && rawSlug !== 'feed.xml' && rawSlug !== 'rss.xml') {
    const slug = rawSlug.toLowerCase();
    try {
      const res = await env.PAINEL_SERVICE.fetch(
        `${PAINEL_ORIGIN}/api/v1/public/editorial/${PRODUCT_ID}/articles/${encodeURIComponent(slug)}`,
        { method: 'GET', headers: { Accept: 'application/json' } },
      );
      if (!res.ok) return null;
      const payload = (await res.json()) as EditorialDetailResponse;
      const art = payload.article;
      if (!art?.title) return null;

      const body = `<article class="art">
        <p class="ed-eyebrow">${escapeHtml(art.category)}</p>
        <h1 style="font-size:clamp(1.75rem,3.6vw,2.45rem);line-height:1.15;margin:8px 0 12px">${escapeHtml(art.title)}</h1>
        <p style="font-size:1.06rem;color:#5e566d;margin:0 0 18px">${escapeHtml(art.excerpt || art.seoDescription)}</p>
        <p class="ed-meta" style="padding:12px 0;border-top:1px solid #e4e4e7;border-bottom:1px solid #e4e4e7;margin:0 0 22px">Por <strong>${escapeHtml(art.authorName || 'Equipe Editorial Festi')}</strong> · ${escapeHtml(formatDatePtBr(payload.publishedAt))} · ${art.readingTimeMinutes || 4} min de leitura</p>
        <figure style="margin:0 0 28px">${renderPicture({ ...art, coverMedia: payload.coverMedia ?? art.coverMedia ?? null }, true)}</figure>
        <div class="prose">${renderMarkdown(art.markdownBody ?? '')}</div>
      </article>`;

      return new Response(
        renderDoc({
          title: `${art.title} | Blog Festi`,
          description: art.seoDescription || art.excerpt || '',
          canonical: `${SITE_ORIGIN}/blog/${encodeURIComponent(slug)}`,
          body,
        }),
        { status: 200, headers: htmlHeaders },
      );
    } catch {
      return null;
    }
  }

  return null;
}
