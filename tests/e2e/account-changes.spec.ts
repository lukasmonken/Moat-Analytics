import { expect, test } from '@playwright/test';
import { serveCvm2025 } from './annual-fixtures';

test('lista quem melhorou e piorou, com imagem, Excel e motivos', async ({ page }) => {
  await page.goto('./#/screener');
  await page.getByRole('link', { name: 'Melhoras e pioras' }).click();
  const region = page.getByRole('region', { name: 'Quem mais melhorou e quem mais piorou' });
  await expect(region.getByRole('table', { name: 'Maior alta da margem EBIT' })).toBeVisible();
  await expect(region.getByLabel('Comparar em')).toBeDisabled();

  await region.getByLabel('Conta', { exact: true }).selectOption('netDebtBrl');
  await region.getByLabel('Período').selectOption('years');
  const table = region.getByRole('table', { name: 'Maior queda da dívida líquida' });
  await expect(table.getByRole('row').nth(1)).toContainText('1ª');
  await expect(table.getByRole('row').nth(1)).toContainText(/-\d+,\d%/);
  await expect(region.getByText(/^Sem comparação: \d+$/)).toBeVisible();
  await region.getByLabel('Comparar em').selectOption('amount');
  await expect(table.getByRole('row').nth(1)).toContainText(/-R\$/);
  const [image] = await Promise.all([
    page.waitForEvent('download'),
    region.getByRole('button', { name: /^Baixar imagem para vídeo/ }).click(),
  ]);
  expect(image.suggestedFilename()).toMatch(
    /^moat-maior-queda-da-divida-liquida-\d{4}-a-\d{4}-reais-top-10\.png$/,
  );
  const [workbook] = await Promise.all([
    page.waitForEvent('download'),
    region.getByRole('button', { name: 'Exportar Excel' }).click(),
  ]);
  expect(workbook.suggestedFilename()).toBe('moat-melhoras-e-pioras.xlsx');

  await region.getByLabel('Mostrar').selectOption('worse');
  await expect(region.getByRole('table', { name: 'Maior alta da dívida líquida' })).toBeVisible();
  await region.getByLabel('Buscar empresa').fill('nenhuma com este nome');
  await expect(region.getByText('Nenhuma empresa nesta lista')).toBeVisible();
  await expect(region.getByLabel('Empresas na imagem')).toHaveCount(0);
});

test('mostra a variação da WEG e permite tentar de novo quando a carga falha', async ({ page }) => {
  await serveCvm2025(page);
  let fail = true;
  await page.route('**/cvm-company-history-*.json', (route) =>
    fail
      ? route.fulfill({ status: 503 })
      : route.fulfill({ path: 'tests/fixtures/company-history-2026-09.json' }),
  );
  await page.goto('./#/screener?ranking=melhoras');
  await expect(page.getByText('Comparação indisponível')).toBeVisible();
  fail = false;
  await page.getByRole('button', { name: 'Tentar novamente' }).click();
  await page.getByLabel('Período').selectOption('years');
  const row = page.getByRole('row', { name: /WEG S\.A\./ });
  await expect(row).toContainText('17,65%');
  await expect(row).toContainText('19,60%');
  await expect(row).toContainText('+1,96 p.p.');
});
