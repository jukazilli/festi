import { describe, expect, it } from 'vitest';
import worker, { type FestiEnv } from '../../../worker/index';

function makeMockAssets(body = '<html>ok</html>'): FestiEnv['ASSETS'] {
  return {
    fetch: async () => new Response(body, { headers: { 'Content-Type': 'text/html' } }),
  };
}

describe('Cloudflare Worker Festi (Fatia 2)', () => {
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
      slice: 'r09-ux-participations',
      db: 'unconfigured',
      festiAppRole: false,
      ssoBound: false,
      persistence: 'local-opt-in',
    });
  });

  it('retorna 404 JSON para rotas /api desconhecidas', async () => {
    const req = new Request('https://festi.satortenet.com/api/v1/unknown');
    const res = await worker.fetch(req, { ASSETS: makeMockAssets() });
    expect(res.status).toBe(404);
  });

  it('aplica noindex, no-store e no-referrer em rotas privadas do workspace, conta, eventos, convite, recepção e presentes', async () => {
    for (const path of [
      '/planejamento',
      '/meus-planejamentos',
      '/lista-de-compras-e-orcamento',
      '/eventos',
      '/entrar',
      '/convite',
      '/recepcao',
      '/presentes',
    ]) {
      const res = await worker.fetch(new Request(`https://festi.satortenet.com${path}`), {
        ASSETS: makeMockAssets(),
      });
      expect(res.headers.get('X-Robots-Tag')).toBe('noindex, nofollow');
      expect(res.headers.get('Cache-Control')).toBe('private, no-store');
      expect(res.headers.get('Referrer-Policy')).toBe('no-referrer');
      expect(res.headers.get('X-Frame-Options')).toBe('DENY');
    }
  });

  it('permite indexação com headers de segurança na home pública em produção', async () => {
    const res = await worker.fetch(new Request('https://festi.satortenet.com/'), {
      ASSETS: makeMockAssets(),
      ENV_NAME: 'production',
    });
    expect(res.headers.get('X-Robots-Tag')).toBeNull();
    expect(res.headers.get('X-Content-Type-Options')).toBe('nosniff');
    expect(res.headers.get('Content-Security-Policy')).toContain("default-src 'self'");
  });

  it('aplica noindex, nofollow na home pública em staging/local', async () => {
    const res = await worker.fetch(new Request('https://festi-staging.smkahrun01.workers.dev/'), {
      ASSETS: makeMockAssets(),
      ENV_NAME: 'staging',
    });
    expect(res.headers.get('X-Robots-Tag')).toBe('noindex, nofollow');
    expect(res.headers.get('X-Frame-Options')).toBe('DENY');
  });
});
