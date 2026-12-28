import { expect, test } from '@playwright/test';
import { serveCvm2025 } from './annual-fixtures';

test.beforeEach(async ({ page }) => {
  await serveCvm2025(page);
});

test('mostra os últimos balanços, antes e depois, e copia a lista', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.goto('./');
  await page
    .getByRole('navigation', { name: 'Navegação principal' })
    .getByRole('link', { name: 'Balanços' })
    .click();
  const table = page.getByRole('table', { name: 'Últimos balanços, antes e depois' });
  await expect(table.getByRole('row')).toHaveCount(6);
  const weg = table.getByRole('row', { name: /WEG S\.A\./ });
  await expect(weg).toContainText('21/10/2026');
  await expect(weg).toContainText('25,70%');
  await expect(weg).toContainText('2T26: 27,05% · -1,34 p.p.');
  await expect(weg.getByRole('link', { name: '3T26 na CVM' })).toHaveAttribute(
    'href',
    /^https:\/\/www\.rad\.cvm\.gov\.br\//,
  );
  await expect(table.getByRole('row', { name: /^B3/ })).toContainText('Reapresentado em');
  await expect(page.getByText('Sem balanço para comparar: 1')).toBeVisible();

  await page.getByRole('combobox', { name: 'Entrega' }).selectOption('7');
  await expect(page.getByText('Nenhum balanço encontrado')).toBeVisible();
  await page.getByRole('combobox', { name: 'Entrega' }).selectOption('');
  await page.getByRole('combobox', { name: 'Grupo' }).selectOption('ROE');
  await expect(table.getByRole('row')).toHaveCount(2);
  await page.getByRole('button', { name: 'Copiar lista' }).click();
  await expect(page.getByText('Lista copiada.')).toBeVisible();
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  expect(copied).toContain('ITAU UNIBANCO HOLDING S.A.: 3T26, entregue em 03/11/2026');
  expect(copied).toContain('- ROE de 12 meses: 21,50% (2T26: 21,97%, -0,47 p.p.)');

  await table.getByRole('link', { name: 'ITAU UNIBANCO HOLDING S.A.' }).click();
  await expect(page.getByRole('heading', { level: 2, name: /ITAU UNIBANCO/ })).toBeVisible();
});

test('mantém os 12 meses sem a série trimestral e permite tentar de novo após falha', async ({
  page,
}) => {
  await page.route('**/cvm-quarterly-results-*.json', (route) => route.fulfill({ status: 500 }));
  await page.route('**/cvm-latest-results-*.json', (route) => route.fulfill({ status: 500 }), {
    times: 1,
  });
  await page.goto('./#/balancos');
  await expect(page.getByText('Balanços indisponíveis')).toBeVisible();
  await page.getByRole('button', { name: 'Tentar novamente' }).click();
  await expect(page.getByText(/O lucro do trimestre não pôde ser carregado/)).toBeVisible();
  const weg = page.getByRole('row', { name: /WEG S\.A\./ });
  await expect(weg).toContainText('Indisponível');
  await expect(weg).toContainText('25,70%');
});

test('publica os últimos balanços em endereço fixo', async ({ page }) => {
  await page.goto('./#/balancos');
  const href = await page
    .getByRole('link', { name: 'JSON' })
    .evaluate((node: HTMLAnchorElement) => node.href);
  expect(new URL(href).pathname).toMatch(/\/dados\/balancos\.json$/);
  const dataset = (await (await page.request.get(href)).json()) as { empresas: unknown[] };
  expect(dataset.empresas.length).toBeGreaterThan(100);
  const csv = await page.request.get(href.replace(/json$/, 'csv'));
  expect((await csv.text()).split('\n')[0]).toMatch(/^empresa,codigo,entregue_em,trimestre,/);
});
