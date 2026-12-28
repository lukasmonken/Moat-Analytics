import { expect, test } from '@playwright/test';

test('lista quem menos e quem mais transforma EBITDA em caixa', async ({ page }) => {
  await page.goto('./#/screener');
  await page.getByRole('link', { name: 'Caixa do EBITDA' }).click();
  const region = page.getByRole('region', { name: 'Quanto do EBITDA vira caixa' });
  const least = region.getByRole('table', { name: 'Quem menos transforma EBITDA em caixa' });
  await expect(least.getByRole('row').nth(1)).toContainText(/^1ª.*%/);
  await expect(region.getByText(/^Sem a conta completa: \d+$/)).toBeVisible();

  await region.getByRole('combobox', { name: 'Buscar empresa' }).fill('WEGE3');
  await expect(least.getByRole('row')).toHaveCount(2);
  await expect(least.getByRole('row').nth(1)).toContainText('43,49%');
  await region.getByLabel('Período').selectOption('year');
  await expect(least.getByRole('row').nth(1)).toContainText('53,80%');
  await region.getByRole('combobox', { name: 'Buscar empresa' }).fill('');
  await region.getByLabel('Mostrar').selectOption('most');
  await expect(
    region.getByRole('table', { name: 'Quem mais transforma EBITDA em caixa' }),
  ).toBeVisible();

  const [image] = await Promise.all([
    page.waitForEvent('download'),
    region.getByRole('button', { name: /^Baixar imagem para vídeo/ }).click(),
  ]);
  expect(image.suggestedFilename()).toMatch(/^moat-quem-mais-transforma-ebitda-em-caixa-\d{4}/);
  const [workbook] = await Promise.all([
    page.waitForEvent('download'),
    region.getByRole('button', { name: 'Exportar Excel' }).click(),
  ]);
  expect(workbook.suggestedFilename()).toBe('moat-caixa-do-ebitda.xlsx');
});

test('avisa quando os balanços não carregam e permite tentar de novo', async ({ page }) => {
  let fail = true;
  await page.route('**/cvm-company-history-*.json', (route) =>
    fail ? route.fulfill({ status: 503 }) : route.continue(),
  );
  await page.goto('./#/screener?ranking=caixa');
  await expect(page.getByText('Lista indisponível')).toBeVisible();
  fail = false;
  await page.getByRole('button', { name: 'Tentar novamente' }).click();
  await expect(page.getByRole('table')).toBeVisible();
});
