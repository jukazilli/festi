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
      '/eventos?novo=1',
    );
    await expect(page.locator('header').getByRole('link', { name: 'Entrar' })).toBeVisible();
    await expect(page.locator('footer a[href="/meus-planejamentos"]')).toHaveCount(0);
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

  test('cenário R06 completo (36 adultos + 12 crianças -> 336, 336, 240) + compras, revisão, export e login obrigatório', async ({
    page,
  }) => {
    const authUser = {
      id: '11111111-1111-4111-8111-111111111111',
      email: 'ana@example.com',
      displayName: 'Ana',
      emailVerified: true,
    };
    const evId = '99999999-9999-4999-8999-999999999999';
    let savedRemote = false;

    await page.route('**/api/v1/auth/me', (r) =>
      r.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ authenticated: true, ssoConfigured: true, user: authUser }),
      }),
    );
    await page.route('**/api/v1/events', (r) => {
      if (r.request().method() === 'POST') {
        const body = r.request().postDataJSON() as Record<string, unknown>;
        return r.fulfill({
          status: 201,
          contentType: 'application/json',
          body: JSON.stringify({
            event: {
              id: evId,
              kind: 'party',
              title: String(body.title ?? 'Festa E2E Teste'),
              eventType: String(body.eventType ?? 'Aniversário'),
              eventDate: null,
              rsvpDeadline: null,
              timezone: 'America/Sao_Paulo',
              location: '',
              estimatedAdults: Number(body.estimatedAdults ?? 20),
              estimatedKids: Number(body.estimatedKids ?? 10),
              accessControlEnabled: false,
              status: 'active',
              version: 1,
              createdAt: '2026-12-27T12:00:00Z',
              updatedAt: '2026-12-27T12:00:00Z',
              hasPlan: false,
              planVersion: null,
            },
            duplicate: false,
          }),
        });
      }
      return r.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ events: [] }),
      });
    });
    await page.route(`**/api/v1/events/${evId}/plan`, (r) => {
      savedRemote = true;
      const body = r.request().postDataJSON() as { plan: unknown; countSource: string };
      return r.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ plan: body.plan, planVersion: 1, countSource: body.countSource }),
      });
    });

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
    await expect(page.getByRole('button', { name: 'Salvar neste dispositivo' })).toHaveCount(0);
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

    // Salvar na conta (zero salvamento local)
    await expect(page.getByRole('button', { name: 'Salvar neste dispositivo' })).toHaveCount(0);
    await page.getByRole('button', { name: 'Salvar na conta' }).click();
    await expect.poll(() => savedRemote).toBe(true);
    await expect(page).toHaveURL(new RegExp(`eventId=${evId}`));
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

    await page.route('**/api/v1/participations', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ participations: [] }),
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
      '**/api/v1/events/33333333-3333-4333-8333-333333333333/invite',
      async (route) => {
        if (route.request().method() === 'PUT') {
          const body = JSON.parse(route.request().postData() ?? '{}') as Record<string, unknown>;
          await route.fulfill({
            status: 200,
            contentType: 'application/json',
            body: JSON.stringify({
              invite: {
                eventId: '33333333-3333-4333-8333-333333333333',
                publicToken: 'festi_e2e_fatia2_invite_token_1234',
                title: body.title ?? 'Festa da Ana SSO',
                message: body.message ?? '',
                location: body.location ?? '',
                eventDate: body.eventDate ?? null,
                rsvpDeadline: body.rsvpDeadline ?? null,
                rsvpClosed: false,
                theme: body.theme ?? 'party',
                maxGuestsPerGroup: 6,
                version: 1,
                createdAt: '2026-12-27T12:00:00Z',
                updatedAt: '2026-12-27T12:00:00Z',
              },
              sharePath: '/convite?t=festi_e2e_fatia2_invite_token_1234',
            }),
          });
          return;
        }
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            invite: null,
            sharePath: null,
            eventDefaults: {
              title: 'Festa da Ana SSO',
              eventDate: null,
              rsvpDeadline: null,
              location: '',
              timezone: 'America/Sao_Paulo',
              eventType: 'Aniversário',
            },
          }),
        });
      },
    );

    await page.route(
      '**/api/v1/events/33333333-3333-4333-8333-333333333333/guests',
      async (route) => {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            guests: [],
            summary: {
              total: 0,
              confirmed: 0,
              confirmedAdults: 0,
              confirmedKids: 0,
              confirmedUnknown: 0,
              pending: 0,
              declined: 0,
            },
          }),
        });
      },
    );

    await page.route(
      '**/api/v1/events/33333333-3333-4333-8333-333333333333/tasks',
      async (route) => {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ tasks: [], summary: { total: 0, pending: 0, done: 0 } }),
        });
      },
    );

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
    await page.getByRole('button', { name: 'Criar evento completo' }).click();

    await page.waitForURL('**/eventos?importDraft=1');
    await expect(page.getByText('Cardápio importado da calculadora')).toBeVisible();
    await page.getByRole('button', { name: 'Criar evento e continuar' }).click();

    // Avança pelas etapas do assistente guiado R10 usando apenas "Continuar" no topo (sem botão Pular)
    await page.getByRole('button', { name: 'Continuar' }).click(); // compras -> convite
    await page.getByRole('button', { name: 'Continuar' }).click(); // convite -> extras
    await page.getByRole('button', { name: 'Concluir e abrir painel' }).click();

    // 3. Painel limpo R09 (Action Hub sem abas aninhadas)
    await expect(page.getByRole('heading', { level: 1, name: 'Festa da Ana SSO' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Iniciar recepção' }).first()).toHaveAttribute(
      'href',
      /\/recepcao\?eventId=33333333-3333-4333-8333-333333333333/,
    );
    await page.getByRole('link', { name: /Cardápio e compras/ }).click();

    // 4. Planejador vinculado ao evento: salvar OK -> conflito 409 -> sessão expirada 401
    await page.waitForURL('**/planejamento?eventId=33333333-3333-4333-8333-333333333333');
    await expect(page.getByText('Sincronizado · plano v1')).toBeVisible();
    await page.getByRole('button', { name: 'Salvar na conta' }).click();
    await expect(page.getByText('Sincronizado · plano v2')).toBeVisible();

    nextSaveMode = 'conflict';
    await page.getByRole('button', { name: 'Salvar na conta' }).click();
    await expect(page.getByText(/Conflito de versão detectado/)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Exportar lista atual' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Guardar meu rascunho local' })).toHaveCount(0);

    nextSaveMode = 'unauth';
    await page.getByRole('button', { name: 'Salvar na conta' }).click();
    await expect(page.getByText(/Sessão expirada/)).toBeVisible();
    await expect(page.getByRole('link', { name: 'Entrar novamente' })).toBeVisible();
  });
});

test.describe('Festi — Fatia 3 (Convites R08, RSVP público sem login, Convidados e Revisão)', () => {
  test('fluxo completo convite -> RSVP sem login -> recibo #g= -> bloqueio unknown -> revisão preservando compras', async ({
    page,
  }) => {
    const evId = '44444444-4444-4444-8444-444444444444';
    const inviteToken = 'festi_e2e_public_invite_token_123456';
    const manageToken = 'festi_e2e_private_group_token_654321';
    const eventData = {
      id: evId,
      kind: 'party',
      title: 'Aniversário da Lia',
      eventType: 'Aniversário',
      eventDate: '2027-02-20',
      rsvpDeadline: '2027-02-15',
      timezone: 'America/Sao_Paulo',
      location: 'Salão Lilás',
      estimatedAdults: 10,
      estimatedKids: 2,
      accessControlEnabled: false,
      status: 'active',
      version: 1,
      createdAt: '2026-12-27T12:00:00Z',
      updatedAt: '2026-12-27T12:00:00Z',
      hasPlan: true,
      planVersion: 1,
    };
    let invite: Record<string, unknown> | null = null;
    let guests: Array<{
      id: string;
      eventId: string;
      groupId: string | null;
      name: string;
      ageGroup: 'adult' | 'kid' | 'unknown';
      status: 'pending' | 'confirmed' | 'declined';
      source: 'host' | 'rsvp';
      createdAt: string;
      updatedAt: string;
    }> = [];
    const plan: Record<string, unknown> = {
      id: evId,
      schemaVersion: 1,
      version: 1,
      title: 'Aniversário da Lia',
      eventType: 'Aniversário',
      eventDate: '2027-02-20',
      serviceMode: 'no_main_meal',
      adults: 10,
      kids: 2,
      targetBudgetCents: null,
      appliedOperationIds: [],
      durationMinutes: null,
      items: [
        {
          id: 'item-cox',
          name: 'Coxinha',
          category: 'Salgados',
          unit: 'un',
          mode: 'per_guest',
          adultMilli: 16000,
          kidMilli: 8000,
          manualTotalBase: null,
          marginBp: 0,
          packSizeBase: 100,
          stockBase: 0,
          quoteCents: 7000,
          archived: false,
          manualItem: false,
          suggested: true,
          suggestionGroup: null,
          sourceRef: null,
          acquisitions: [
            {
              id: 'acq-1',
              qtyBase: 100,
              totalCents: 6500,
              paidCents: 6500,
              refundCents: 0,
              status: 'received',
              date: '2026-12-27',
              createdAt: '2026-12-27T12:00:00Z',
              updatedAt: '2026-12-27T12:00:00Z',
            },
          ],
        },
      ],
      extras: [],
      revisions: [],
      createdAt: '2026-12-27T12:00:00Z',
      updatedAt: '2026-12-27T12:00:00Z',
    };

    const summarize = () => ({
      total: guests.length,
      confirmed: guests.filter((g) => g.status === 'confirmed').length,
      confirmedAdults: guests.filter((g) => g.status === 'confirmed' && g.ageGroup === 'adult')
        .length,
      confirmedKids: guests.filter((g) => g.status === 'confirmed' && g.ageGroup === 'kid').length,
      confirmedUnknown: guests.filter((g) => g.status === 'confirmed' && g.ageGroup === 'unknown')
        .length,
      pending: guests.filter((g) => g.status === 'pending').length,
      declined: guests.filter((g) => g.status === 'declined').length,
    });

    await page.route('**/api/v1/auth/me', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          authenticated: true,
          ssoConfigured: true,
          user: {
            id: '11111111-1111-4111-8111-111111111111',
            email: 'lia@example.com',
            displayName: 'Lia',
            emailVerified: true,
          },
        }),
      });
    });

    await page.route('**/api/v1/participations', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ participations: [] }),
      });
    });

    await page.route('**/api/v1/events', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ events: [eventData] }),
      });
    });

    await page.route('**/api/v1/participations', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ participations: [] }),
      });
    });

    await page.route(`**/api/v1/events/${evId}`, async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ event: eventData, plan, planVersion: 1, countSource: 'estimated' }),
      });
    });

    await page.route(`**/api/v1/events/${evId}/tasks`, async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ tasks: [], summary: { total: 0, pending: 0, done: 0 } }),
      });
    });

    await page.route(`**/api/v1/events/${evId}/invite`, async (route) => {
      if (route.request().method() === 'PUT') {
        const body = JSON.parse(route.request().postData() ?? '{}') as Record<string, unknown>;
        invite = {
          eventId: evId,
          publicToken: inviteToken,
          title: body.title,
          message: body.message ?? '',
          location: body.location ?? '',
          eventDate: body.eventDate ?? null,
          rsvpDeadline: body.rsvpDeadline ?? null,
          rsvpClosed: Boolean(body.rsvpClosed),
          theme: body.theme ?? 'party',
          maxGuestsPerGroup: Number(body.maxGuestsPerGroup ?? 6),
          version: 1,
          createdAt: '2026-12-27T12:00:00Z',
          updatedAt: '2026-12-27T12:00:00Z',
        };
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ invite, sharePath: `/convite?t=${inviteToken}` }),
        });
        return;
      }
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          invite,
          sharePath: invite ? `/convite?t=${inviteToken}` : null,
          eventDefaults: {
            title: eventData.title,
            eventDate: eventData.eventDate,
            rsvpDeadline: eventData.rsvpDeadline,
            location: eventData.location,
            timezone: eventData.timezone,
            eventType: eventData.eventType,
          },
        }),
      });
    });

    await page.route(`**/api/v1/events/${evId}/guests`, async (route) => {
      if (route.request().method() === 'POST') {
        const body = JSON.parse(route.request().postData() ?? '{}') as {
          name: string;
          ageGroup: 'adult' | 'kid' | 'unknown';
          status: 'pending' | 'confirmed' | 'declined';
        };
        const created = {
          id: `g-${guests.length + 1}`,
          eventId: evId,
          groupId: null,
          name: body.name,
          ageGroup: body.ageGroup,
          status: body.status,
          source: 'host' as const,
          createdAt: '2026-12-27T12:00:00Z',
          updatedAt: '2026-12-27T12:00:00Z',
        };
        guests = [created, ...guests];
        await route.fulfill({
          status: 201,
          contentType: 'application/json',
          body: JSON.stringify({ guest: created }),
        });
        return;
      }
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ guests, summary: summarize() }),
      });
    });

    await page.route(`**/api/v1/events/${evId}/guests/*`, async (route) => {
      const id = route.request().url().split('/').pop() ?? '';
      if (route.request().method() === 'PATCH') {
        const patch = JSON.parse(route.request().postData() ?? '{}') as Partial<{
          ageGroup: 'adult' | 'kid' | 'unknown';
          status: 'pending' | 'confirmed' | 'declined';
        }>;
        guests = guests.map((g) => (g.id === id ? { ...g, ...patch } : g));
        const updated = guests.find((g) => g.id === id);
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ guest: updated }),
        });
        return;
      }
      guests = guests.filter((g) => g.id !== id);
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ ok: true }),
      });
    });

    await page.route(`**/api/v1/public/invites/${inviteToken}`, async (route) => {
      const grpHeader = route.request().headers()['x-festi-group-token'];
      const ownGroup =
        grpHeader === manageToken ? guests.filter((g) => g.groupId === 'grp-1') : null;
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          invite: {
            title: invite?.title ?? eventData.title,
            message: invite?.message ?? '',
            location: invite?.location ?? '',
            eventDate: invite?.eventDate ?? null,
            rsvpDeadline: invite?.rsvpDeadline ?? null,
            rsvpClosed: Boolean(invite?.rsvpClosed),
            theme: invite?.theme ?? 'party',
            maxGuestsPerGroup: invite?.maxGuestsPerGroup ?? 6,
            timezone: 'America/Sao_Paulo',
            eventType: 'Aniversário',
            isOpen: !invite?.rsvpClosed,
            closedReason: invite?.rsvpClosed ? 'manual' : null,
          },
          ownGroup: ownGroup
            ? ownGroup.map((m) => ({
                id: m.id,
                name: m.name,
                ageGroup: m.ageGroup === 'kid' ? 'kid' : 'adult',
                status: m.status === 'declined' ? 'declined' : 'confirmed',
              }))
            : null,
        }),
      });
    });

    await page.route(`**/api/v1/public/invites/${inviteToken}/rsvp`, async (route) => {
      const body = JSON.parse(route.request().postData() ?? '{}') as {
        members: Array<{
          name: string;
          ageGroup: 'adult' | 'kid';
          status: 'confirmed' | 'declined';
        }>;
      };
      const grpHeader = route.request().headers()['x-festi-group-token'];
      const isEdit = grpHeader === manageToken;
      guests = [
        ...guests.filter((g) => g.groupId !== 'grp-1'),
        ...body.members.map((m, i) => ({
          id: `rsvp-${i + 1}`,
          eventId: evId,
          groupId: 'grp-1',
          name: m.name,
          ageGroup: m.ageGroup,
          status: m.status,
          source: 'rsvp' as const,
          createdAt: '2026-12-27T12:00:00Z',
          updatedAt: '2026-12-27T12:00:00Z',
        })),
      ];
      await route.fulfill({
        status: isEdit ? 200 : 201,
        contentType: 'application/json',
        body: JSON.stringify({
          ok: true,
          created: !isEdit,
          replayed: false,
          members: body.members.map((m, i) => ({ id: `rsvp-${i + 1}`, ...m })),
          ...(isEdit ? {} : { manageToken }),
        }),
      });
    });

    // 1. Host cria convite no wizard limpo de 3 etapas (WizardShell no topo) escolhendo tema Fotográfico
    await page.goto(`/eventos?id=${evId}&tab=invite`);
    await expect(page.getByRole('heading', { level: 1, name: 'Convite digital' })).toBeVisible();
    await expect(page.locator('.wizard-foot')).toHaveCount(0);
    await expect(page.locator('.mod-progress')).toHaveCount(0);
    await expect(page.locator('.r10-wizard details')).toHaveCount(0);
    await page.getByLabel('Sua mensagem').fill('Venha comemorar com a gente!');
    await page.getByRole('button', { name: 'Continuar' }).click();
    await page.getByRole('button', { name: /Fotográfico/ }).click();
    await page.getByRole('button', { name: 'Salvar e ver link' }).click();
    await expect(page.getByLabel('Link público do convite')).toHaveValue(
      new RegExp(`/convite\\?t=${inviteToken}`),
    );
    await expect(page.locator('.wizard-foot')).toHaveCount(0);
    await expect(page.locator('.mod-progress')).toHaveCount(0);
    await expect(page.locator('.r10-wizard details')).toHaveCount(0);

    // 2. Auditoria axe-core na aba de convite
    const invAxe = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
      .analyze();
    expect(
      invAxe.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical'),
    ).toEqual([]);

    // 3. Convidado anônimo abre /convite?t=... e confirma 1 adulto + 1 criança sem login
    await page.goto(`/convite?t=${inviteToken}`);
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute(
      'content',
      'noindex, nofollow',
    );
    await expect(page.getByRole('heading', { level: 2, name: 'Aniversário da Lia' })).toBeVisible();
    await page.getByLabel('Seu nome').fill('Carlos Mendes');
    await page.getByRole('button', { name: /Adicionar acompanhante/ }).click();
    await page.getByRole('textbox', { name: 'Acompanhante 1' }).fill('Sofi Mendes');
    await page.getByRole('button', { name: 'Criança' }).nth(1).click();
    await page.getByRole('button', { name: 'Confirmar presença' }).click();
    await expect(page.getByText('Resposta registrada!')).toBeVisible();
    await expect(page).toHaveURL(new RegExp(`#g=${manageToken}`));
    await expect(page.getByRole('button', { name: /Guardar em Meus eventos/ })).toBeVisible();

    // Auditoria axe-core na página pública /convite
    const pubAxe = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
      .analyze();
    expect(
      pubAxe.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical'),
    ).toEqual([]);

    // 4. Host vê confirmados, adiciona um "unknown" -> bloqueia -> classifica -> propõe revisão
    await page.goto(`/eventos?id=${evId}&tab=guests`);
    await expect(page.getByText('Carlos Mendes')).toBeVisible();
    await expect(page.getByText('Sofi Mendes')).toBeVisible();
    await page.getByLabel('Nome', { exact: true }).fill('Tio Marcos');
    await page.getByLabel('Faixa etária', { exact: true }).selectOption('unknown');
    await page.getByLabel('Status', { exact: true }).selectOption('confirmed');
    await page.getByRole('button', { name: 'Adicionar convidado' }).click();
    await expect(page.getByText(/Sem classificação: 1/)).toBeVisible();
    await expect(
      page.getByRole('button', { name: 'Planejar cardápio com confirmados' }),
    ).toBeDisabled();

    // Auditoria axe-core na aba de convidados
    const gstAxe = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
      .analyze();
    expect(
      gstAxe.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical'),
    ).toEqual([]);

    // Classifica Tio Marcos como adulto -> libera CTA -> planejador abre modal de revisão!
    await page.getByLabel('Faixa etária de Tio Marcos').selectOption('adult');
    await page.getByRole('link', { name: 'Planejar cardápio com confirmados' }).click();
    await page.waitForURL(`**/planejamento?eventId=${evId}&proposeConfirmed=1`);
    const revDialog = page.getByRole('dialog');
    await expect(revDialog).toBeVisible();
    await expect(revDialog.getByLabel('Adultos')).toHaveValue('2');
    await expect(revDialog.getByLabel('Crianças')).toHaveValue('1');
    await revDialog.getByRole('button', { name: 'Aplicar revisão' }).click();

    await expect(page.locator('header.app-head')).toContainText(
      '3 convidados (2 adultos · 1 crianças) · v2',
    );
    await page.getByRole('tab', { name: /Compras/ }).click();
    await expect(page.getByRole('button', { name: /Compras \(1\)/ })).toBeVisible();
  });

  test('página /convite sem overflow horizontal em 360, 390, 768 e 1280', async ({ page }) => {
    const inviteToken = 'festi_e2e_resp_token_1234567890';
    await page.route(`**/api/v1/public/invites/${inviteToken}`, async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          invite: {
            title: 'Noite de Comemoração da Bia',
            message: 'Esperamos você!',
            location: 'Terraço Festi',
            eventDate: '2027-03-10',
            rsvpDeadline: '2027-03-01',
            rsvpClosed: false,
            theme: 'night',
            maxGuestsPerGroup: 6,
            timezone: 'America/Sao_Paulo',
            eventType: 'Aniversário',
            isOpen: true,
            closedReason: null,
          },
          ownGroup: null,
        }),
      });
    });

    for (const vp of VIEWPORTS) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.goto(`/convite?t=${inviteToken}`);
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(overflow, `Overflow em /convite (${vp.name})`).toBeLessThanOrEqual(1);
    }
  });
});

test.describe('Festi — Fatia 4 e Fatia 5 (Recepção QR, Presentes, Casamento e Home completa)', () => {
  test('home tem todos os 6 cards R08 ativos sem badges de etapa futura', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('.module-card--planned')).toHaveCount(0);
    await expect(page.getByRole('link', { name: /Planejador de casamentos/ })).toHaveAttribute(
      'href',
      '/casamento',
    );
    await expect(page.getByRole('link', { name: /Lista de presentes/ })).toHaveAttribute(
      'href',
      '/eventos',
    );
  });

  test('fluxo /casamento (gate de login + wizard 3 etapas -> dashboard -> checklist e fornecedor) + a11y + responsividade', async ({
    page,
  }) => {
    await page.route('**/api/v1/auth/me', (r) =>
      r.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ authenticated: false, ssoConfigured: true, user: null }),
      }),
    );

    await page.goto('/casamento');
    await expect(page.getByRole('link', { name: 'Entrar com conta Satortenet' })).toBeVisible();

    await page.route('**/api/v1/auth/me', (r) =>
      r.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          authenticated: true,
          ssoConfigured: true,
          user: {
            id: '11111111-1111-4111-8111-111111111111',
            email: 'ana@example.com',
            displayName: 'Ana',
            emailVerified: true,
          },
        }),
      }),
    );
    await page.route('**/api/v1/events', (r) =>
      r.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ events: [] }),
      }),
    );
    await page.reload();
    await page.getByLabel('Nome do casal ou evento').fill('Ana e Gabriel');
    await page.getByLabel('Estimativa de convidados').fill('120');
    await page.getByLabel('Orçamento previsto (R$)').fill('35000');
    await page.getByRole('button', { name: 'Continuar' }).click();

    await page.getByLabel('Local da cerimônia').fill('Capela Jardim');
    await page.getByLabel('Local da recepção').fill('Salão Lilás');
    await page.getByRole('button', { name: 'Continuar' }).click();

    await page.getByRole('button', { name: 'Abrir painel do casamento' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Ana e Gabriel' })).toBeVisible();
    await page.getByLabel('Definir local da cerimônia').check();
    await expect(page.getByText('1/12')).toBeVisible();

    await page.getByLabel('Nome', { exact: true }).fill('Buffet Alegria');
    await page.getByLabel('Serviço', { exact: true }).fill('Buffet');
    await page.getByRole('button', { name: 'Adicionar fornecedor' }).click();
    await expect(page.getByText('Buffet Alegria')).toBeVisible();

    const axeRes = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
      .analyze();
    expect(
      axeRes.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical'),
    ).toEqual([]);

    for (const vp of VIEWPORTS) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(overflow, `Overflow em /casamento (${vp.name})`).toBeLessThanOrEqual(1);
    }
  });

  test('fluxo /presentes (reserva anônima + recibo privado #r= + cancelamento) + a11y', async ({
    page,
  }) => {
    const giftTok = 'festi_e2e_gift_list_token_123456';
    const cancelTok = 'festi_e2e_cancel_token_654321';
    let reserved = 0;

    await page.route(`**/api/v1/public/gifts/${giftTok}`, (r) =>
      r.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          giftList: {
            title: 'Presentes de Ana e Gabriel',
            description: 'Escolha um item para reservar.',
            isActive: true,
            eventDate: '2027-05-15',
            items: [
              {
                id: 'item-1',
                name: 'Cafeteira Elétrica',
                productUrl: 'https://loja.exemplo.com/cafeteira',
                notes: '',
                desiredQty: 1,
                reservedQty: reserved,
                availableQty: Math.max(0, 1 - reserved),
              },
            ],
          },
        }),
      }),
    );

    await page.route(`**/api/v1/public/gifts/${giftTok}/reserve`, (r) => {
      reserved = 1;
      return r.fulfill({
        status: 201,
        contentType: 'application/json',
        body: JSON.stringify({
          ok: true,
          itemName: 'Cafeteira Elétrica',
          qty: 1,
          cancelToken: cancelTok,
        }),
      });
    });

    await page.route(`**/api/v1/public/gifts/${giftTok}/cancel`, (r) => {
      reserved = 0;
      return r.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ ok: true }),
      });
    });

    await page.goto(`/presentes?t=${giftTok}`);
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute(
      'content',
      'noindex, nofollow',
    );
    await page.getByRole('button', { name: 'Reservar' }).click();
    await page.getByLabel('Seu nome').fill('Tia Rosa');
    await page.getByRole('button', { name: 'Confirmar reserva' }).click();
    await expect(page.getByText(/registrada com sucesso/)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Reservado' })).toBeDisabled();

    const axeRes = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
      .analyze();
    expect(
      axeRes.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical'),
    ).toEqual([]);
  });

  test('fluxo /recepcao (check-in staff + prevenção de duplicado) + a11y', async ({ page }) => {
    const staffTok = 'festi_e2e_staff_token_1234567890';
    let enteredAt: string | null = null;

    await page.route('**/api/v1/reception/session', (r) =>
      r.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          label: 'Portaria Principal',
          eventTitle: 'Aniversário da Lia',
          eventDate: '2027-02-20',
          location: 'Salão Lilás',
          accessControlEnabled: true,
          metrics: { confirmed: 1, entered: enteredAt ? 1 : 0, waiting: enteredAt ? 0 : 1 },
          guests: [
            {
              guestId: 'g-1',
              name: 'Carlos Mendes',
              ageGroup: 'adult',
              credentialId: 'c-1',
              credentialStatus: 'active',
              checkedInAt: enteredAt,
              checkedInBy: enteredAt ? 'Portaria Principal' : null,
            },
          ],
        }),
      }),
    );

    await page.route('**/api/v1/reception/checkin', (r) => {
      if (enteredAt) {
        return r.fulfill({
          status: 409,
          contentType: 'application/json',
          body: JSON.stringify({
            ok: false,
            result: 'already_used',
            guestName: 'Carlos Mendes',
            message: 'Este convite já foi utilizado.',
          }),
        });
      }
      enteredAt = '2026-12-27T20:00:00Z';
      return r.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          ok: true,
          result: 'authorized',
          guestName: 'Carlos Mendes',
          message: 'Entrada autorizada!',
        }),
      });
    });

    await page.goto(`/recepcao?t=${staffTok}`);
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute(
      'content',
      'noindex, nofollow',
    );
    await page.getByRole('button', { name: 'Registrar' }).click();
    await expect(page.getByText('Entrada autorizada!')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Estornar' })).toBeVisible();

    const axeRes = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
      .analyze();
    expect(
      axeRes.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical'),
    ).toEqual([]);
  });

  test('Meus eventos R09: abas Criei e Participei + Iniciar recepção direto do card', async ({
    page,
  }) => {
    const evId = '55555555-5555-4555-8555-555555555555';
    await page.route('**/api/v1/auth/me', (r) =>
      r.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          authenticated: true,
          ssoConfigured: true,
          user: {
            id: '11111111-1111-4111-8111-111111111111',
            email: 'ana@example.com',
            displayName: 'Ana',
            emailVerified: true,
          },
        }),
      }),
    );
    await page.route('**/api/v1/events', (r) =>
      r.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          events: [
            {
              id: evId,
              kind: 'party',
              title: 'Churrasco da Ana',
              eventType: 'Churrasco',
              eventDate: '2027-04-12',
              rsvpDeadline: null,
              timezone: 'America/Sao_Paulo',
              location: 'Quintal',
              estimatedAdults: 20,
              estimatedKids: 4,
              accessControlEnabled: true,
              status: 'active',
              version: 1,
              createdAt: '2026-12-27T12:00:00Z',
              updatedAt: '2026-12-27T12:00:00Z',
              hasPlan: true,
              planVersion: 2,
            },
          ],
        }),
      }),
    );
    await page.route('**/api/v1/participations', (r) =>
      r.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          participations: [
            {
              groupId: 'grp-p1',
              eventTitle: 'Aniversário do Pedro',
              eventDate: '2027-05-03',
              location: 'Salão Sol',
              eventType: 'Aniversário',
              accessControlEnabled: true,
              invitePublicToken: 'festi_e2e_pedro_invite_token_123456',
              members: [{ id: 'm1', name: 'Ana', ageGroup: 'adult', status: 'confirmed' }],
              passes: [
                {
                  guestId: 'm1',
                  guestName: 'Ana',
                  publicToken: 'festi_e2e_pass_token_1234567890',
                  eventTitle: 'Aniversário do Pedro',
                  eventDate: '2027-05-03',
                  location: 'Salão Sol',
                  checkedInAt: null,
                },
              ],
            },
          ],
        }),
      }),
    );

    await page.goto('/eventos');
    await expect(page.getByRole('tab', { name: 'Criei (1)' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await expect(page.getByRole('link', { name: 'Iniciar recepção' })).toHaveAttribute(
      'href',
      `/recepcao?eventId=${evId}`,
    );

    await page.getByRole('tab', { name: 'Participei (1)' }).click();
    await expect(page.getByText('Aniversário do Pedro')).toBeVisible();
    await page.getByRole('button', { name: 'Ver meu convite / QR' }).click();
    await expect(page.getByRole('dialog')).toContainText('festi_e2e_pass_token_1234567890');
    await page.getByRole('button', { name: 'Fechar' }).click();

    const axeRes = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
      .analyze();
    expect(
      axeRes.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical'),
    ).toEqual([]);
  });

  test('Fatia 6: Tarefas do anfitrião (seed, criar, concluir, filtrar, remover) + Histórico da recepção', async ({
    page,
  }) => {
    const evId = '66666666-6666-4666-8666-666666666666';
    const eventData = {
      id: evId,
      kind: 'party',
      title: 'Festa Completa da Bia',
      eventType: 'Churrasco',
      eventDate: '2027-06-15',
      rsvpDeadline: null,
      timezone: 'America/Sao_Paulo',
      location: 'Área Gourmet',
      estimatedAdults: 20,
      estimatedKids: 5,
      accessControlEnabled: true,
      status: 'active',
      version: 1,
      createdAt: '2026-12-27T12:00:00Z',
      updatedAt: '2026-12-27T12:00:00Z',
      hasPlan: false,
      planVersion: null,
    };
    let tasks: Array<{
      id: string;
      eventId: string;
      title: string;
      category: string;
      dueDate: string | null;
      status: 'pending' | 'done';
      position: number;
      createdAt: string;
      updatedAt: string;
    }> = [];
    const summarizeTasks = () => {
      const done = tasks.filter((t) => t.status === 'done').length;
      return { total: tasks.length, pending: tasks.length - done, done };
    };

    await page.route('**/api/v1/auth/me', (r) =>
      r.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          authenticated: true,
          ssoConfigured: true,
          user: {
            id: '11111111-1111-4111-8111-111111111111',
            email: 'bia@example.com',
            displayName: 'Bia',
            emailVerified: true,
          },
        }),
      }),
    );
    await page.route('**/api/v1/participations', (r) =>
      r.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ participations: [] }),
      }),
    );
    await page.route('**/api/v1/events', (r) =>
      r.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ events: [eventData] }),
      }),
    );
    await page.route(`**/api/v1/events/${evId}`, (r) =>
      r.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          event: eventData,
          plan: null,
          planVersion: null,
          countSource: 'estimated',
        }),
      }),
    );
    await page.route(`**/api/v1/events/${evId}/invite`, (r) =>
      r.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          invite: null,
          sharePath: null,
          eventDefaults: {
            title: eventData.title,
            eventDate: eventData.eventDate,
            rsvpDeadline: null,
            location: eventData.location,
            timezone: eventData.timezone,
            eventType: eventData.eventType,
          },
        }),
      }),
    );
    await page.route(`**/api/v1/events/${evId}/guests`, (r) =>
      r.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          guests: [],
          summary: {
            total: 0,
            confirmed: 0,
            confirmedAdults: 0,
            confirmedKids: 0,
            confirmedUnknown: 0,
            pending: 0,
            declined: 0,
          },
        }),
      }),
    );
    await page.route(`**/api/v1/events/${evId}/tasks`, (r) => {
      if (r.request().method() === 'POST') {
        const body = JSON.parse(r.request().postData() ?? '{}') as {
          title: string;
          category: string;
          dueDate: string | null;
        };
        const created = {
          id: `t-${tasks.length + 1}`,
          eventId: evId,
          title: body.title,
          category: body.category,
          dueDate: body.dueDate,
          status: 'pending' as const,
          position: tasks.length,
          createdAt: '2026-12-27T12:00:00Z',
          updatedAt: '2026-12-27T12:00:00Z',
        };
        tasks = [...tasks, created];
        return r.fulfill({
          status: 201,
          contentType: 'application/json',
          body: JSON.stringify({ task: created }),
        });
      }
      return r.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ tasks, summary: summarizeTasks() }),
      });
    });
    await page.route(`**/api/v1/events/${evId}/tasks/*`, (r) => {
      const id = r.request().url().split('/').pop() ?? '';
      if (r.request().method() === 'PATCH') {
        const patch = JSON.parse(r.request().postData() ?? '{}') as { status?: 'pending' | 'done' };
        tasks = tasks.map((t) => (t.id === id ? { ...t, ...patch } : t));
        return r.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ task: tasks.find((t) => t.id === id) }),
        });
      }
      tasks = tasks.filter((t) => t.id !== id);
      return r.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ ok: true }),
      });
    });
    await page.route(`**/api/v1/events/${evId}/tasks/seed`, (r) => {
      tasks = [
        {
          id: 't-seed-1',
          eventId: evId,
          title: 'Comprar carvão, acendedor e espetos',
          category: 'Dia da festa',
          dueDate: null,
          status: 'pending',
          position: 0,
          createdAt: '2026-12-27T12:00:00Z',
          updatedAt: '2026-12-27T12:00:00Z',
        },
      ];
      return r.fulfill({
        status: 201,
        contentType: 'application/json',
        body: JSON.stringify({ tasks, summary: summarizeTasks() }),
      });
    });
    await page.route(`**/api/v1/events/${evId}/admission/overview`, (r) =>
      r.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          accessControlEnabled: true,
          eventTitle: eventData.title,
          eventDate: eventData.eventDate,
          location: eventData.location,
          metrics: { confirmed: 1, entered: 1, waiting: 0 },
          guests: [
            {
              guestId: 'g-1',
              name: 'Pedro Silva',
              ageGroup: 'adult',
              credentialId: 'c-1',
              credentialStatus: 'active',
              publicToken: 'festi_e2e_pedro_pass_1234567890',
              checkedInAt: '2026-12-27T21:00:00Z',
              checkedInBy: 'Anfitrião',
            },
          ],
          staffLinks: [],
          logs: [
            {
              id: 'log-1',
              action: 'checkin_authorized',
              actorType: 'host',
              actorLabel: 'Organizador',
              reason: null,
              createdAt: '2026-12-27T21:00:00Z',
            },
          ],
        }),
      }),
    );

    await page.goto(`/eventos?id=${evId}&tab=tasks`);
    await page.getByRole('button', { name: 'Usar checklist sugerido' }).click();
    await expect(page.getByText('Comprar carvão, acendedor e espetos')).toBeVisible();

    await page.getByLabel('Nova tarefa').fill('Separar copos reutilizáveis');
    await page.getByRole('button', { name: 'Adicionar tarefa' }).click();
    await expect(page.getByText('Separar copos reutilizáveis')).toBeVisible();

    await page.getByRole('checkbox', { name: /Separar copos reutilizáveis/ }).check();
    await page.getByRole('tab', { name: 'Concluídas (1)' }).click();
    await expect(page.getByText('Separar copos reutilizáveis')).toBeVisible();

    await page.getByRole('button', { name: 'Remover tarefa Separar copos reutilizáveis' }).click();
    await expect(page.getByText('Separar copos reutilizáveis')).toHaveCount(0);

    for (const vp of [
      { width: 390, height: 844 },
      { width: 1280, height: 800 },
    ]) {
      await page.setViewportSize(vp);
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(overflow, `Overflow em Tarefas (${vp.width}px)`).toBeLessThanOrEqual(1);
    }

    const taskAxe = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
      .analyze();
    expect(
      taskAxe.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical'),
    ).toEqual([]);

    // Histórico na recepção (modo anfitrião)
    await page.goto(`/recepcao?eventId=${evId}`);
    await page.getByRole('button', { name: 'Histórico' }).click();
    await expect(page.getByRole('dialog')).toContainText('Entrada autorizada');
    await expect(page.getByRole('dialog')).toContainText('Organizador');

    const histAxe = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
      .analyze();
    expect(
      histAxe.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical'),
    ).toEqual([]);
  });

  test('R10 UI/UX: wizard único sem wizard aninhado, sem recorte na prévia do convite e sem overflow', async ({
    page,
  }) => {
    const evId = '77777777-7777-4777-8777-777777777777';
    const createdEvent = {
      id: evId,
      kind: 'party',
      title: 'Festa Limpa R10',
      eventType: 'Aniversário',
      eventDate: '2027-07-20',
      rsvpDeadline: '2027-07-10',
      timezone: 'America/Sao_Paulo',
      location: 'Terraço Festi',
      estimatedAdults: 20,
      estimatedKids: 5,
      accessControlEnabled: false,
      status: 'active',
      version: 1,
      createdAt: '2026-12-27T12:00:00Z',
      updatedAt: '2026-12-27T12:00:00Z',
      hasPlan: false,
      planVersion: null,
    };

    await page.route('**/api/v1/auth/me', (r) =>
      r.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          authenticated: true,
          ssoConfigured: true,
          user: {
            id: '11111111-1111-4111-8111-111111111111',
            email: 'ana@example.com',
            displayName: 'Ana',
            emailVerified: true,
          },
        }),
      }),
    );
    await page.route('**/api/v1/participations', (r) =>
      r.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ participations: [] }),
      }),
    );
    await page.route('**/api/v1/events', (r) => {
      if (r.request().method() === 'POST') {
        return r.fulfill({
          status: 201,
          contentType: 'application/json',
          body: JSON.stringify({ event: createdEvent, duplicate: false }),
        });
      }
      return r.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ events: [createdEvent] }),
      });
    });
    await page.route(`**/api/v1/events/${evId}`, (r) =>
      r.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          event: createdEvent,
          plan: null,
          planVersion: null,
          countSource: 'estimated',
        }),
      }),
    );
    await page.route(`**/api/v1/events/${evId}/invite`, (r) => {
      if (r.request().method() === 'PUT') {
        return r.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            invite: {
              eventId: evId,
              publicToken: 'festi_e2e_r10_invite_token_123456',
              title: createdEvent.title,
              message: 'Venha celebrar!',
              location: createdEvent.location,
              eventDate: createdEvent.eventDate,
              rsvpDeadline: createdEvent.rsvpDeadline,
              rsvpClosed: false,
              theme: 'party',
              maxGuestsPerGroup: 6,
              version: 1,
              createdAt: '2026-12-27T12:00:00Z',
              updatedAt: '2026-12-27T12:00:00Z',
            },
            sharePath: '/convite?t=festi_e2e_r10_invite_token_123456',
          }),
        });
      }
      return r.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          invite: null,
          sharePath: null,
          eventDefaults: {
            title: createdEvent.title,
            eventDate: createdEvent.eventDate,
            rsvpDeadline: createdEvent.rsvpDeadline,
            location: createdEvent.location,
            timezone: createdEvent.timezone,
            eventType: createdEvent.eventType,
          },
        }),
      });
    });
    await page.route(`**/api/v1/events/${evId}/guests`, (r) =>
      r.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          guests: [],
          summary: {
            total: 0,
            confirmed: 0,
            confirmedAdults: 0,
            confirmedKids: 0,
            confirmedUnknown: 0,
            pending: 0,
            declined: 0,
          },
        }),
      }),
    );
    await page.route(`**/api/v1/events/${evId}/tasks`, (r) =>
      r.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ tasks: [], summary: { total: 0, pending: 0, done: 0 } }),
      }),
    );

    await page.route(`**/api/v1/events/${evId}/plan`, (r) =>
      r.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          plan: JSON.parse(r.request().postData() ?? '{}').plan,
          planVersion: 1,
          countSource: 'estimated',
        }),
      }),
    );

    const assertCleanTopWizard = async (stepLabel: string) => {
      await expect(page.locator('.r10-wizard-footer'), stepLabel).toHaveCount(0);
      await expect(page.locator('.wizard-foot'), stepLabel).toHaveCount(0);
      await expect(page.locator('.mod-progress'), stepLabel).toHaveCount(0);
      await expect(page.locator('.r10-wizard details'), stepLabel).toHaveCount(0);
      await expect(page.getByRole('button', { name: 'Pular esta etapa' }), stepLabel).toHaveCount(
        0,
      );
      await expect(
        page.getByRole('button', { name: 'Reaplicar sugestões' }),
        stepLabel,
      ).toHaveCount(0);
      await expect(page.locator('.r10-top-nav-actions'), stepLabel).toHaveCount(1);
      const axe = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
        .analyze();
      expect(
        axe.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical'),
        `axe em ${stepLabel}`,
      ).toEqual([]);
    };

    await page.setViewportSize({ width: 1280, height: 860 });
    await page.goto('/eventos?novo=1');
    await page.getByLabel('Nome do evento').fill('Festa Limpa R10');
    await assertCleanTopWizard('Etapa 1 - O evento');
    await page.getByRole('button', { name: 'Criar evento e continuar' }).click();

    await expect(
      page.getByRole('heading', { level: 1, name: 'Escolha os itens do cardápio' }),
    ).toBeVisible();
    await page.getByLabel(/Buscar no catálogo/).fill('coxinha');
    await page.getByRole('button', { name: 'Adicionar Coxinha' }).click();
    await page.getByLabel(/Buscar no catálogo/).fill('risoles');
    await page.getByRole('button', { name: 'Adicionar Risoles' }).click();
    await assertCleanTopWizard('Etapa 2 - Cardápio');
    await page.getByRole('button', { name: 'Continuar' }).click();

    await expect(
      page.getByRole('heading', { level: 1, name: 'Itens personalizados' }),
    ).toBeVisible();
    await page.getByLabel('Nome do item').fill('Lembrancinha especial');
    await page.getByRole('button', { name: 'Adicionar item' }).click();
    await expect(page.getByText('Lembrancinha especial')).toBeVisible();
    await assertCleanTopWizard('Etapa 3 - Personalizados');
    await page.getByRole('button', { name: 'Continuar' }).click();

    await expect(
      page.getByRole('heading', { level: 1, name: 'Ajustar quantidades' }),
    ).toBeVisible();
    // Sugestão distribuída automaticamente (2 salgados => 8/adulto × 20 + 4/criança × 5 = 180 un cada)
    await expect(page.locator('article', { hasText: 'Coxinha' })).toContainText('180 un');
    await expect(page.locator('article', { hasText: 'Risoles' })).toContainText('180 un');
    // CollapsibleSection estilizado (zero <details> nativo)
    await page.getByRole('button', { name: 'Ajustes de cálculo' }).first().click();
    await expect(page.getByLabel('Modo de cálculo').first()).toBeVisible();
    await assertCleanTopWizard('Etapa 4 - Quantidades');
    await page.getByRole('button', { name: 'Continuar' }).click();

    await expect(
      page.getByRole('heading', { level: 1, name: 'Compras e orçamento' }),
    ).toBeVisible();
    await assertCleanTopWizard('Etapa 5 - Compras');
    await page.getByRole('button', { name: 'Continuar' }).click();

    await expect(
      page.getByRole('heading', { level: 1, name: 'Personalize seu convite digital' }),
    ).toBeVisible();
    await assertCleanTopWizard('Etapa 6 - Convite');

    // Confere zero recorte na prévia do convite e zero overflow em 1280px e 390px
    for (const vp of [
      { width: 1280, height: 860 },
      { width: 390, height: 844 },
    ]) {
      await page.setViewportSize(vp);
      const check = await page.evaluate(() => {
        const card = document.querySelector('.invite-card');
        return {
          pageOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
          cardOverflow: card ? card.scrollWidth - card.clientWidth : 0,
        };
      });
      expect(check.pageOverflow, `page overflow ${vp.width}px`).toBeLessThanOrEqual(1);
      expect(check.cardOverflow, `invite preview overflow ${vp.width}px`).toBeLessThanOrEqual(1);
    }

    await page.setViewportSize({ width: 1280, height: 860 });
    await page.getByRole('button', { name: 'Continuar' }).click();

    await expect(
      page.getByRole('heading', { level: 1, name: 'Recursos extras (opcionais)' }),
    ).toBeVisible();
    await assertCleanTopWizard('Etapa 7 - Extras');
  });

  test('HeaderAuthSlot (Entrar -> Minha conta / Sair), gate /planejamento e FeedbackPopover (ADR R40)', async ({
    page,
  }) => {
    let authenticated = false;
    let ratingCount = 9;

    await page.route('**/api/v1/auth/me', (r) =>
      r.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(
          authenticated
            ? {
                authenticated: true,
                ssoConfigured: true,
                user: {
                  id: '11111111-1111-4111-8111-111111111111',
                  email: 'ana@example.com',
                  displayName: 'Ana',
                  emailVerified: true,
                },
              }
            : { authenticated: false, ssoConfigured: true, user: null },
        ),
      }),
    );
    await page.route('**/api/v1/auth/logout', (r) => {
      authenticated = false;
      return r.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ ok: true }),
      });
    });
    await page.route('**/api/v1/ratings**', (r) => {
      if (r.request().method() === 'POST') {
        ratingCount = 10;
        return r.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            ok: true,
            summary: { toolId: 'calculadora', count: 10, average: 4.6, minPublicCount: 10 },
          }),
        });
      }
      return r.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          toolId: 'calculadora',
          count: ratingCount,
          average: ratingCount >= 10 ? 4.6 : null,
          minPublicCount: 10,
        }),
      });
    });

    // Gate obrigatório em /planejamento sem login
    await page.goto('/planejamento');
    await expect(page.getByRole('link', { name: 'Entrar com conta Satortenet' })).toBeVisible();
    await expect(page.locator('header').getByRole('link', { name: 'Entrar' })).toBeVisible();

    // Header autenticado em calculadora + FeedbackPopover
    authenticated = true;
    await page.goto('/calculadora-de-festa');
    await expect(page.locator('header').getByRole('link', { name: 'Minha conta' })).toHaveAttribute(
      'href',
      'https://account.satortenet.com/',
    );
    await expect(page.locator('header').getByRole('button', { name: 'Sair' })).toBeVisible();

    // Abre popover de avaliação, confere média oculta com 9 votos, envia 10º voto
    await page.getByRole('button', { name: 'Avaliar' }).click();
    const popover = page.getByRole('dialog', { name: 'Esta ferramenta foi útil?' });
    await expect(popover).toBeVisible();
    await expect(popover.locator('.fb-popover__public')).toHaveCount(0);

    await popover.getByRole('button', { name: '5: Muito útil' }).click();
    await popover.getByLabel(/Comentário privado/).fill('Excelente para planejar o aniversário.');
    await popover.getByRole('button', { name: 'Enviar avaliação' }).click();

    await expect(popover.getByRole('status')).toContainText('Obrigado');
    await expect(popover.locator('.fb-popover__public')).toContainText('4,6/5 (10 avaliações)');

    // A11y & zero overflow no popover em mobile 360px
    await page.setViewportSize({ width: 360, height: 800 });
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(1);
    const axeRes = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
      .analyze();
    expect(
      axeRes.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical'),
    ).toEqual([]);

    // Fecha via Escape
    await page.keyboard.press('Escape');
    await expect(popover).toBeHidden();
  });
});
