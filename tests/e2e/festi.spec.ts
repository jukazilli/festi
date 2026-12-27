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
    const routes = ['/', '/calculadora-de-festa', '/planejamento', '/blog'];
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
