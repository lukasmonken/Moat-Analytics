import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { serveCvm2025 } from './annual-fixtures';

test('reúne os números da empresa com o preço do pregão e abre pela busca', async ({ page }) => {
  await page.goto('./#/ficha');
  await expect(page.getByRole('heading', { level: 1, name: 'Ficha da empresa' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Escolha uma empresa' })).toBeVisible();
  const search = page.getByLabel('Nome ou código da ação');
  const open = page.getByRole('search').getByRole('button', { name: 'Abrir ficha' });
  const prices = JSON.parse(readFileSync('data/public/market-prices.json', 'utf8')) as {
    companies: { name: string; closePriceBrl: number | null }[];
  };
  const close = prices.companies.find(({ name }) => name === 'WEG S.A.')?.closePriceBrl ?? 0;

  // O código só existe no lote de preços, que carrega depois das contas.
  await expect(page.locator('datalist option', { hasText: 'WEGE3' })).toHaveCount(1);
  await search.fill('wege3');
  await open.click();
  await expect(page).toHaveURL(/#\/ficha\?empresa=WEG\+S\.A\.$/);
  await expect(page.getByRole('heading', { level: 2, name: 'WEG S.A.' })).toBeVisible();
  const sheet = page.getByRole('region', { name: 'WEG S.A.', exact: true });
  await expect(sheet).toContainText(close.toFixed(2).replace('.', ','));
  await expect(sheet).toContainText(/\d+ª/);
  const multiples = page.getByRole('table', { name: 'Múltiplos de WEG S.A.' });
  await expect(multiples.getByRole('row', { name: /^P\/L/ })).toContainText(/\d×.*\d×/);
  const value = (
    await multiples.getByRole('row', { name: /^P\/L/ }).getByRole('cell').first().innerText()
  ).trim();

  await search.fill('gerdau');
  await open.click();
  await expect(page.getByText('2 empresas encontradas.')).toBeVisible();
  await page.getByRole('button', { name: 'METALURGICA GERDAU S.A.' }).click();
  await expect(
    page.getByRole('heading', { level: 2, name: 'METALURGICA GERDAU S.A.' }),
  ).toBeVisible();
  await page.goBack();
  await expect(page.getByRole('heading', { level: 2, name: 'WEG S.A.' })).toBeVisible();

  // O mesmo número da página Múltiplos, que leva de volta à ficha.
  await page.goto('./#/multiplos');
  await page.getByRole('searchbox', { name: 'Buscar empresa' }).fill('weg');
  const row = page.getByRole('row', { name: /WEG S\.A\./ });
  await expect(row).toContainText(value);
  await row.getByRole('link', { name: 'WEG S.A.' }).click();
  await expect(page.getByRole('heading', { level: 2, name: 'WEG S.A.' })).toBeVisible();
});

test('mostra as lacunas com motivo sem preço, em bancos e fora da seleção', async ({ page }) => {
  await serveCvm2025(page);
  await page.goto('./#/ficha?empresa=BRADSA%C3%9ADE+S.A.');
  await expect(page.getByText('Esta empresa está fora dos rankings.')).toBeVisible();
  await expect(page.getByText('Sem preço do último pregão.').first()).toBeVisible();
  await expect(page.getByRole('link', { name: 'Fato relevante na CVM' })).toBeVisible();

  await page.goto('./#/ficha?empresa=ITAU+UNIBANCO+HOLDING+S.A.');
  const accounts = page.getByRole('table', { name: 'Contas de ITAU UNIBANCO HOLDING S.A.' });
  await expect(accounts.getByRole('row')).toHaveCount(4);
  await expect(page.getByRole('heading', { name: 'ROE por exercício' })).toBeVisible();

  await page.goto('./#/ficha?empresa=INEXISTENTE');
  await expect(page.getByRole('heading', { name: 'Empresa fora da seleção' })).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('./#/ficha?empresa=WEG+S.A.');
  await expect(page.getByRole('heading', { level: 2, name: 'WEG S.A.' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
});
