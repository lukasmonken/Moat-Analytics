import { expect, test } from '@playwright/test';

test('lista quem mais distribuiu o lucro e quem pagou mais do que gerou', async ({ page }) => {
  await page.goto('./#/screener');
  await page.getByRole('link', { name: 'Dividendos', exact: true }).click();
  const region = page.getByRole('region', { name: 'Dividendos em cinco anos' });
  const payout = region.getByRole('table', { name: 'Quem mais distribuiu o lucro' });
  await expect(payout.getByRole('row').nth(1)).toContainText(/^1ª.*%/);
  await expect(payout.getByText(/^Prejuízo em \d anos?$/).first()).toBeVisible();
  await expect(region.getByText(/^Sem a conta completa: \d+$/)).toBeVisible();

  await region.getByLabel('Frequência').selectOption('steady');
  await expect(payout.getByText('4 de 5')).toHaveCount(0);
  await region.getByRole('combobox', { name: 'Buscar empresa' }).fill('PETR4');
  await expect(payout.getByRole('row')).toHaveCount(2);
  await expect(payout.getByRole('row').nth(1)).toContainText('90,01%');
  await region.getByRole('combobox', { name: 'Buscar empresa' }).fill('');

  await region.getByLabel('Mostrar').selectOption('cash');
  const cash = region.getByRole('table', { name: 'Quem pagou mais do que gerou de caixa' });
  await expect(cash.getByRole('row').nth(1)).toContainText('R$');
  const [image] = await Promise.all([
    page.waitForEvent('download'),
    region.getByRole('button', { name: /^Baixar imagem para vídeo/ }).click(),
  ]);
  expect(image.suggestedFilename()).toMatch(/^moat-quem-pagou-mais-do-que-gerou-de-caixa-/);
  const [workbook] = await Promise.all([
    page.waitForEvent('download'),
    region.getByRole('button', { name: 'Exportar Excel' }).click(),
  ]);
  expect(workbook.suggestedFilename()).toBe('moat-dividendos.xlsx');
});
