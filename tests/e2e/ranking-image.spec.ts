import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';

async function download(page: Page, name: RegExp) {
  const [file] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name }).click(),
  ]);
  const png = readFileSync(await file.path());
  expect(png.length).toBeGreaterThan(30_000);
  return { name: file.suggestedFilename(), size: [png.readUInt32BE(16), png.readUInt32BE(20)] };
}

test('baixa a imagem do ranking deitada e em pé', async ({ page }) => {
  await page.goto('./#/screener?ranking=fundamentos');
  const region = page.getByRole('region', { name: 'Rankings de fundamentos' });
  await region.getByLabel('Ranking', { exact: true }).selectOption('profitability');
  expect(await download(page, /^Baixar imagem para vídeo: Maior ROIC$/)).toEqual({
    name: 'moat-ranking-roic-rentabilidade-top-10.png',
    size: [1920, 1080],
  });
  await region.getByLabel('Empresas na imagem').selectOption('5');
  expect(await download(page, /^Baixar imagem em pé: Maior ROIC$/)).toEqual({
    name: 'moat-ranking-roic-rentabilidade-top-5-em-pe.png',
    size: [1080, 1920],
  });
  await region.getByLabel('Buscar companhia').fill('nenhuma com este nome');
  await expect(region.getByLabel('Empresas na imagem')).toHaveCount(0);
});

test('baixa a imagem do filtro de Múltiplos', async ({ page }) => {
  await page.goto('./#/multiplos?visao=filtro&condicao=returnRate:min:10');
  expect(await download(page, /^Baixar imagem para vídeo: Maior ROIC ou ROE$/)).toEqual({
    name: 'moat-filtro-roic-ou-roe-top-10.png',
    size: [1920, 1080],
  });
  // Em ordem alfabética, a imagem continua pela primeira condição.
  await page.getByRole('button', { name: 'Companhia', exact: false }).first().click();
  await expect(page.getByRole('button', { name: /em pé: Maior ROIC ou ROE$/ })).toBeVisible();
  await page.getByRole('button', { name: /Remover a condição/ }).click();
  await expect(page.getByLabel('Empresas na imagem')).toHaveCount(0);
});
