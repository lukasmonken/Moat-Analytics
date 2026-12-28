import { expect, test, type Page } from '@playwright/test';

const weg = 'WEG S.A.';
const options = (page: Page) =>
  page.getByRole('listbox', { name: /^Sugestões/ }).getByRole('option');

/** Todas as telas com busca de empresa que filtra uma tabela. */
const filters = [
  ['Ranking', './#/screener', 'Buscar companhia', 'Rankings de fundamentos'],
  ['Queda do ROIC', './#/screener?ranking=drawdown-roic', 'Buscar companhia no ranking', null],
  ['Lista de empresas', './#/screener?visao=companhias', 'Companhia', 'Filtros do diretório'],
  ['Múltiplos', './#/multiplos', 'Buscar empresa', null],
  ['Balanços', './#/balancos', 'Buscar empresa', null],
  ['Empresas', './#/empresas', 'Buscar empresa', null],
] as const;

for (const [title, path, label, region] of filters)
  test(`sugere empresas ao digitar: ${title}`, async ({ page }) => {
    await page.goto(path);
    const scope = region ? page.getByRole('region', { name: region }) : page;
    const search = scope.getByRole('combobox', { name: label, exact: true });
    await search.fill('veg');
    const option = options(page).filter({ hasText: /WEG S\.A\./ });
    await expect(option).toContainText('WEGE3');
    await option.click();
    await expect(search).toHaveValue(weg);
    await expect(page.getByRole('listbox', { name: /^Sugestões/ })).toHaveCount(0);
    await expect(page.getByRole('rowheader', { name: /WEG S\.A\./ }).first()).toBeVisible();

    await search.fill('vivo');
    await expect(options(page)).toHaveText([/TELEFÔNICA BRASIL.*VIVT3/]);
    await search.press('Escape');
    await expect(page.getByRole('listbox', { name: /^Sugestões/ })).toHaveCount(0);
    await expect(search).toHaveValue('vivo');
  });

test('no Valuation, a busca já escolhe a empresa', async ({ page }) => {
  await page.goto('./#/valuation');
  const search = page.getByRole('combobox', { name: 'Buscar companhia' });
  const select = page.getByRole('combobox', { name: 'Companhia', exact: true });
  await search.fill('veg');
  await search.press('Enter');
  await expect(select).toHaveValue(weg);
  await expect(page.getByRole('heading', { name: 'WEG S.A. · DCF' })).toBeVisible();

  // Com várias opções, as setas escolhem.
  await search.fill('gerdau');
  await search.press('Enter');
  await expect(select).toHaveValue('');
  await search.press('ArrowDown');
  await search.press('ArrowDown');
  await search.press('Enter');
  await expect(select).toHaveValue('METALURGICA GERDAU S.A.');
});

test('em Carteiras, a busca já adiciona a empresa', async ({ page }) => {
  await page.goto('./#/carteiras');
  const search = page.getByRole('combobox', { name: 'Buscar companhia' });
  await search.fill('vivo');
  await options(page)
    .filter({ hasText: /TELEFÔNICA/ })
    .click();
  await expect(search).toHaveValue('');
  const positions = page.getByRole('table', { name: 'Composição e pesos' });
  await expect(positions.locator('tbody').getByRole('rowheader')).toHaveText([
    'TELEFÔNICA BRASIL S.A',
  ]);
  await search.fill('vivo');
  await expect(options(page)).toHaveCount(0);
});

test('na Ficha, a busca abre e compara empresas', async ({ page }) => {
  await page.goto('./#/ficha');
  await page.getByLabel('Nome ou código da ação').fill('track field');
  await options(page).click();
  const sheet = page.getByRole('region', { name: 'TRACK & FIELD CO S.A.', exact: true });
  await expect(sheet).toContainText('TFCO4');
  await expect(sheet).toContainText('R$');
  await page.getByLabel('Comparar com').fill('veg');
  await options(page).click();
  await expect(page.getByRole('heading', { name: 'TFCO4 x WEGE3' })).toBeVisible();
});
