import { describe, expect, it } from 'vitest';
import worker, { type FestiEnv } from '../../../worker/index';

function makeMockAssets(body = '<html>ok</html>'): FestiEnv['ASSETS'] {
  return {
    fetch: async () => new Response(body, { headers: { 'Content-Type': 'text/html' } }),
    connect: () => {
      throw new Error('not used');
    },
  } as unknown as FestiEnv['ASSETS'];
}

describe('Cloudflare Worker Festi (Fatia 1)', () => {
  it('responde /api/v1/health honestamente com noindex e no-store', async () => {
    const req = new Request('https://festi.satortenet.com/api/v1/health');
    const res = await worker.fetch(req, { ASSETS: makeMockAssets() });
    expect(res.status).toBe(200);
    expect(res.headers.get('X-Robots-Tag')).toBe('noindex, nofollow');
    expect(res.headers.get('Cache-Control')).toBe('private, no-store');
    expect(res.headers.get('Referrer-Policy')).toBe('no-referrer');
    const data = (await res.json()) as Record<string, unknown>;
    expect(data).toMatchObject({
      ok: true,
      product: 'festi',
      slice: '1-public',
      persistence: 'local-opt-in',
      auth: 'planned-slice-2',
    });
  });

  it('retorna 404 JSON para rotas /api desconhecidas', async () => {
    const req = new Request('https://festi.satortenet.com/api/v1/unknown');
    const res = await worker.fetch(req, { ASSETS: makeMockAssets() });
    expect(res.status).toBe(404);
  });

  it('aplica noindex, no-store e no-referrer em rotas privadas do workspace', async () => {
    for (const path of ['/planejamento', '/meus-planejamentos', '/lista-de-compras-e-orcamento']) {
      const res = await worker.fetch(new Request(`https://festi.satortenet.com${path}`), {
        ASSETS: makeMockAssets(),
      });
      expect(res.headers.get('X-Robots-Tag')).toBe('noindex, nofollow');
      expect(res.headers.get('Cache-Control')).toBe('private, no-store');
      expect(res.headers.get('Referrer-Policy')).toBe('no-referrer');
      expect(res.headers.get('X-Frame-Options')).toBe('DENY');
    }
  });

  it('permite indexação com headers de segurança na home pública', async () => {
    const res = await worker.fetch(new Request('https://festi.satortenet.com/'), {
      ASSETS: makeMockAssets(),
    });
    expect(res.headers.get('X-Robots-Tag')).toBeNull();
    expect(res.headers.get('X-Content-Type-Options')).toBe('nosniff');
    expect(res.headers.get('Content-Security-Policy')).toContain("default-src 'self'");
  });
});
