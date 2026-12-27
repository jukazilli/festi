import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

const VIEWPORTS = [
  { name: '360x800', width: 360, height: 800 },
  { name: '390x844', width: 390, height: 844 },
  { name: '768x1024', width: 768, height: 1024 },
  { name: '1280x800', width: 1280, height: 800 },
] as const;

test.describe('Festi — Fatia 1 pública (E2E, responsividade, a11y, SEO)', () => {
  test('home exibe identidade R08 e não tem links mortos', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Mais festa.');
    await expect(page.getByRole('link', { name: 'Calcular quantidades' })).toHaveAttribute(
      'href',
      '/calculadora-de-festa',
    );
    await expect(page.getByRole('link', { name: 'Abrir planejador', exact: true })).toHaveAttribute(
      'href',
      '/planejamento',
    );
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'index, follow');
    await expect(page.locator('img.r8-photo-img')).toBeVisible();
  });

  test('calculadora reproduz 10 adultos = 160 coxinhas e mantém estado ao voltar', async ({
    page,
  }) => {
    await page.goto('/calculadora-de-festa');
    await page.getByLabel('Adultos').fill('10');
    await page.getByLabel('Crianças').fill('0');
    await page.getByRole('button', { name: 'Continuar' }).click();

    await page.getByLabel(/Buscar no catálogo/).fill('coxinha');
    await page.getByRole('button', { name: 'Adicionar Coxinha' }).click();
    await page.getByRole('button', { name: 'Continuar' }).click();

    await expect(page.getByText('160 un')).toBeVisible();

    // Voltar e conferir persistência
    await page.getByRole('button', { name: 'Voltar' }).click();
    await expect(page.getByText('Meu cardápio (1)')).toBeVisible();
    await page.getByRole('button', { name: 'Continuar' }).click();
    await page.getByRole('button', { name: 'Ver meu resultado' }).click();

    await expect(page.getByRole('heading', { level: 1 })).toContainText('Seu resultado');
    await expect(page.getByText('160 un')).toBeVisible();
  });

  test('cenário R06 completo (36 adultos + 12 crianças -> 336, 336, 240) + compras, revisão e export', async ({
    page,
  }) => {
    await page.goto('/calculadora-de-festa');
    await page.getByLabel('Adultos').fill('36');
    await page.getByLabel('Crianças').fill('12');
    await page.getByLabel('Nome da festa (opcional)').fill('Festa E2E Teste');
    await page.getByRole('button', { name: 'Continuar' }).click();

    await page.getByLabel(/Buscar no catálogo/).fill('coxinha');
    await page.getByRole('button', { name: 'Adicionar Coxinha' }).click();
    await page.getByLabel(/Buscar no catálogo/).fill('risoles');
    await page.getByRole('button', { name: 'Adicionar Risoles' }).click();
    await page.getByLabel(/Buscar no catálogo/).fill('brigadeiro');
    await page.getByRole('button', { name: 'Adicionar Brigadeiro', exact: true }).click();
    await page.getByRole('button', { name: 'Continuar' }).click();

    // Verifica quantidades R06
    const coxCard = page.locator('article', { hasText: 'Coxinha' });
    const risCard = page.locator('article', { hasText: 'Risoles' });
    const briCard = page.locator('article', { hasText: 'Brigadeiro' });
    await expect(coxCard).toContainText('336 un');
    await expect(risCard).toContainText('336 un');
    await expect(briCard).toContainText('240 un');

    await page.getByRole('button', { name: 'Ver meu resultado' }).click();
    await page.getByRole('button', { name: 'Gerar lista de compras e orçamento' }).click();

    await page.waitForURL('**/planejamento');
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute(
      'content',
      'noindex, nofollow',
    );
    await expect(page.getByText('Subtotal conhecido · faltam 3')).toBeVisible();

    // Ir para aba Compras e registrar compra na Coxinha
    await page.getByRole('tab', { name: /Compras/ }).click();
    const coxShop = page.locator('article', { hasText: 'Coxinha' });
    await coxShop.getByRole('button', { name: 'Editar item' }).click();
    await page.getByLabel('Cotação por embalagem (R$)').fill('70');
    await page.getByRole('button', { name: 'Salvar', exact: true }).click();

    await coxShop.getByRole('button', { name: 'Registrar compra' }).click();
    const buyDialog = page.getByRole('dialog');
    await buyDialog.getByLabel('Quantidade (un)').fill('100');
    await buyDialog.getByLabel('Valor total acordado (R$)').fill('65');
    await buyDialog.getByLabel('Valor já pago (R$)').fill('65');
    await buyDialog.getByRole('button', { name: 'Registrar', exact: true }).click();

    await expect(coxShop).toContainText('100 un');

    // Marcar encomenda como recebida sem duplicar
    await coxShop.getByRole('button', { name: /Compras \(1\)/ }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Marcar recebida' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Fechar' }).click();

    // Revisar planejamento 36+12 -> 20+10 preservando compra
    await page.getByRole('button', { name: 'Revisar planejamento' }).click();
    const reviseDialog = page.getByRole('dialog');
    await reviseDialog.getByLabel('Adultos').fill('20');
    await reviseDialog.getByLabel('Crianças').fill('10');
    await reviseDialog.getByRole('button', { name: 'Aplicar revisão' }).click();
    await expect(page.locator('header.app-head')).toContainText('v2');
    await expect(coxShop.getByRole('button', { name: /Compras \(1\)/ })).toBeVisible();

    // Exportar CSV e validar download real
    await page.getByRole('button', { name: 'Exportar' }).click();
    const downloadPromise = page.waitForEvent('download');
    await page.getByRole('dialog').getByRole('button', { name: 'Baixar CSV' }).click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toMatch(/\.csv$/);
    await page.getByRole('dialog').getByRole('button', { name: 'Fechar' }).click();

    // Salvar localmente e verificar em /meus-planejamentos
    await page.getByRole('button', { name: 'Salvar neste dispositivo' }).click();
    await page.goto('/meus-planejamentos');
    await expect(page.getByText('Festa E2E Teste', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Duplicar' }).click();
    await expect(page.getByText('Festa E2E Teste (cópia)', { exact: true })).toBeVisible();
  });

  test('rotas SEO e privacidade estão configuradas corretamente', async ({ request }) => {
    const sitemap = await request.get('/sitemap.xml');
    expect(sitemap.status()).toBe(200);
    const sitemapText = await sitemap.text();
    expect(sitemapText).toContain('/calculadora-de-festa');
    expect(sitemapText).toContain('/blog/como-calcular-quantidades-de-festa');
    expect(sitemapText).not.toContain('/planejamento');
    expect(sitemapText).not.toContain('/meus-planejamentos');

    const robots = await request.get('/robots.txt');
    expect(robots.status()).toBe(200);
    expect(await robots.text()).toContain('Disallow: /planejamento');

    const feed = await request.get('/blog/feed.xml');
    expect(feed.status()).toBe(200);
    expect(await feed.text()).toContain('<rss version="2.0">');
  });

  test('responsividade sem overflow horizontal em 360, 390, 768 e 1280', async ({ page }) => {
    const routes = ['/', '/calculadora-de-festa', '/planejamento', '/blog', '/entrar', '/eventos'];
    for (const vp of VIEWPORTS) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      for (const route of routes) {
        await page.goto(route);
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
        );
        expect(overflow, `Overflow em ${route} (${vp.name})`).toBeLessThanOrEqual(1);
      }
    }
  });

  test('auditoria axe-core WCAG 2.2 AA sem violações críticas ou sérias', async ({ page }) => {
    const routes = [
      '/',
      '/calculadora-de-festa',
      '/planejamento',
      '/meus-planejamentos',
      '/entrar',
      '/eventos',
      '/blog',
      '/blog/como-calcular-quantidades-de-festa',
    ];
    for (const route of routes) {
      await page.goto(route);
      const results = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
        .analyze();
      const seriousOrCritical = results.violations.filter(
        (v) => v.impact === 'serious' || v.impact === 'critical',
      );
      expect(
        seriousOrCritical,
        `Violações axe em ${route}: ${seriousOrCritical.map((v) => `${v.id}: ${v.help}`).join('; ')}`,
      ).toEqual([]);
    }
  });
});

test.describe('Festi — Fatia 2 (Conta SSO, Multi-Eventos e Sincronização com Harness E2E)', () => {
  test('fluxo /entrar -> /eventos -> importar da calculadora -> salvar -> conflito 409 -> sessão expirada 401', async ({
    page,
  }) => {
    const events: Array<Record<string, unknown>> = [];
    let currentPlan: Record<string, unknown> | null = null;
    let planVersion = 1;
    let nextSaveMode: 'ok' | 'conflict' | 'unauth' = 'ok';
    let authenticated = false;

    // Harness explícito de API somente no teste E2E
    await page.route('**/api/v1/auth/me', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          authenticated,
          ssoConfigured: true,
          user: authenticated
            ? {
                id: '11111111-1111-4111-8111-111111111111',
                email: 'ana@example.com',
                displayName: 'Ana Teste',
                emailVerified: true,
              }
            : null,
        }),
      });
    });

    await page.route('**/api/v1/events', async (route) => {
      if (!authenticated) {
        await route.fulfill({
          status: 401,
          contentType: 'application/json',
          body: JSON.stringify({ error: 'Autenticação necessária.' }),
        });
        return;
      }
      if (route.request().method() === 'GET') {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ events }),
        });
        return;
      }
      const body = JSON.parse(route.request().postData() ?? '{}') as Record<string, unknown>;
      const evId = '33333333-3333-4333-8333-333333333333';
      const created = {
        id: evId,
        kind: body.kind ?? 'party',
        title: body.title,
        eventType: body.eventType,
        eventDate: body.eventDate ?? null,
        rsvpDeadline: body.rsvpDeadline ?? null,
        timezone: 'America/Sao_Paulo',
        location: body.location ?? '',
        estimatedAdults: body.estimatedAdults ?? 0,
        estimatedKids: body.estimatedKids ?? 0,
        accessControlEnabled: false,
        status: 'active',
        version: 1,
        createdAt: '2026-12-27T12:00:00Z',
        updatedAt: '2026-12-27T12:00:00Z',
        hasPlan: Boolean(body.initialPlan),
        planVersion: body.initialPlan ? 1 : null,
      };
      events.push(created);
      if (body.initialPlan) {
        currentPlan = { ...(body.initialPlan as Record<string, unknown>), id: evId };
        planVersion = 1;
      }
      await route.fulfill({
        status: 201,
        contentType: 'application/json',
        body: JSON.stringify({ event: created, duplicate: false }),
      });
    });

    await page.route('**/api/v1/events/33333333-3333-4333-8333-333333333333', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          event: events[0],
          plan: currentPlan,
          planVersion: currentPlan ? planVersion : null,
          countSource: 'estimated',
        }),
      });
    });

    await page.route(
      '**/api/v1/events/33333333-3333-4333-8333-333333333333/plan',
      async (route) => {
        if (nextSaveMode === 'unauth') {
          await route.fulfill({
            status: 401,
            contentType: 'application/json',
            body: JSON.stringify({ error: 'Sessão expirada.' }),
          });
          return;
        }
        if (nextSaveMode === 'conflict') {
          await route.fulfill({
            status: 409,
            contentType: 'application/json',
            body: JSON.stringify({
              error: 'Conflito: versão mais recente encontrada.',
              code: 'VERSION_CONFLICT',
              currentPlan,
              currentVersion: 3,
            }),
          });
          return;
        }
        const body = JSON.parse(route.request().postData() ?? '{}') as {
          plan: Record<string, unknown>;
        };
        currentPlan = body.plan;
        planVersion += 1;
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ plan: currentPlan, planVersion, countSource: 'estimated' }),
        });
      },
    );

    // 1. /entrar não autenticado exibe card R08 + noindex
    await page.goto('/entrar');
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute(
      'content',
      'noindex, nofollow',
    );
    await expect(page.getByText('Sua próxima festa começa aqui.')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Entrar com conta Satortenet' })).toHaveAttribute(
      'href',
      /\/api\/v1\/auth\/sso\/login/,
    );

    // 2. Autentica no harness e converte cálculo em evento
    authenticated = true;
    await page.goto('/calculadora-de-festa');
    await page.getByLabel('Adultos').fill('15');
    await page.getByLabel('Nome da festa (opcional)').fill('Festa da Ana SSO');
    await page.getByRole('button', { name: 'Continuar' }).click();
    await page.getByLabel(/Buscar no catálogo/).fill('coxinha');
    await page.getByRole('button', { name: 'Adicionar Coxinha', exact: true }).click();
    await page.getByRole('button', { name: 'Continuar' }).click();
    await page.getByRole('button', { name: 'Ver meu resultado' }).click();
    await page.getByRole('button', { name: 'Criar evento com este cardápio' }).click();

    await page.waitForURL('**/eventos?importDraft=1');
    await expect(page.getByText('Cardápio importado da calculadora')).toBeVisible();
    await page.getByRole('button', { name: 'Salvar evento' }).click();

    // 3. Painel do evento R08 com timeline e badges honestos
    await expect(page.getByRole('heading', { level: 2, name: 'Festa da Ana SSO' })).toBeVisible();
    await expect(page.getByText('Previsto · Fatia 3').first()).toBeVisible();
    await page.getByRole('link', { name: 'Abrir cardápio' }).click();

    // 4. Planejador vinculado ao evento: salvar OK -> conflito 409 -> sessão expirada 401
    await page.waitForURL('**/planejamento?eventId=33333333-3333-4333-8333-333333333333');
    await expect(page.getByText('Sincronizado · plano v1')).toBeVisible();
    await page.getByRole('button', { name: 'Salvar na conta' }).click();
    await expect(page.getByText('Sincronizado · plano v2')).toBeVisible();

    nextSaveMode = 'conflict';
    await page.getByRole('button', { name: 'Salvar na conta' }).click();
    await expect(page.getByText(/Conflito de versão detectado/)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Guardar meu rascunho local' })).toBeVisible();

    nextSaveMode = 'unauth';
    await page.getByRole('button', { name: 'Salvar na conta' }).click();
    await expect(page.getByText(/Sessão expirada/)).toBeVisible();
    await expect(page.getByRole('link', { name: 'Entrar novamente' })).toBeVisible();
  });
});
