import { expect, test } from '@playwright/test';
import { serveCvm2025 } from './annual-fixtures';

test.beforeEach(async ({ page }) => {
  await serveCvm2025(page);
});

test('calcula os múltiplos com o preço digitado e compara até quatro empresas', async ({
  page,
}) => {
  await page.goto('./#/multiplos');
  await expect(page.getByRole('heading', { level: 1, name: 'Múltiplos' })).toBeVisible();
  const table = page.getByRole('table', { name: 'Múltiplos por empresa' });
  await expect(table.getByRole('row')).toHaveCount(21);
  await expect(table.getByText(/\d×/)).toHaveCount(0);

  await page.getByRole('searchbox', { name: 'Buscar empresa' }).fill('weg');
  await page.getByRole('textbox', { name: 'Preço da ação de WEG S.A.' }).fill('40,00');
  const weg = table.getByRole('row', { name: /WEG S\.A\./ });
  await expect(weg).toContainText('26,32×');
  await expect(weg).toContainText('9,64×');
  await expect(weg).toContainText(/3,20\s*%/);
  await weg.getByRole('checkbox', { name: 'Comparar WEG S.A.' }).check();

  const add = page.getByRole('combobox', { name: 'Adicionar empresa' });
  await add.selectOption('BCO BRADESCO S.A.');
  await add.selectOption('BRADSAÚDE S.A.');
  await add.selectOption('LOJAS QUERO QUERO S.A.');
  await expect(page.getByRole('combobox', { name: 'Limite de quatro empresas' })).toBeDisabled();
  const comparison = page.getByRole('table', { name: 'Múltiplos lado a lado' });
  await expect(comparison.getByRole('columnheader')).toHaveCount(5);
  await expect(comparison.getByRole('row', { name: /^EV\/EBITDA/ })).toContainText(
    'Sem uso em bancos e seguradoras.',
  );
  await expect(comparison.getByRole('row', { name: /^P\/L/ })).toContainText('Odontoprev');
  await expect(comparison.getByRole('row', { name: /^P\/L/ })).toContainText('Lucro negativo');
  await expect(page.getByText(/cotas seniores do FIDC Verdecard/)).toBeVisible();

  await page.reload();
  await expect(page.getByRole('textbox', { name: 'Preço da ação de WEG S.A.' })).toHaveCount(0);
  await page.getByRole('searchbox', { name: 'Buscar empresa' }).fill('weg');
  await expect(page.getByRole('textbox', { name: 'Preço da ação de WEG S.A.' })).toHaveValue(
    '40,00',
  );
  await page.getByRole('button', { name: 'Apagar valores digitados' }).click();
  await expect(weg).not.toContainText('26,32×');
});

test('mostra os indicadores sem preço, filtra e ordena', async ({ page }) => {
  await page.goto('./#/multiplos');
  await page.getByRole('link', { name: 'Indicadores sem preço' }).click();
  const table = page.getByRole('table', { name: 'Indicadores sem preço por empresa' });
  await page.getByRole('combobox', { name: 'Grupo' }).selectOption('ROE');
  await expect(page.getByText('15 de 144 companhias')).toBeVisible();
  await table.getByRole('button', { name: /ROIC ou ROE/ }).click();
  await table.getByRole('button', { name: /ROIC ou ROE/ }).click();
  await expect(table.getByRole('columnheader', { name: /ROIC ou ROE/ })).toHaveAttribute(
    'aria-sort',
    'descending',
  );
  await expect(table.getByRole('row').nth(1)).toContainText('BB SEGURIDADE');
  await expect(table.getByRole('row').last()).toContainText('BRADSAÚDE');
});

test('publica os dados por empresa em endereço fixo, sem preço', async ({ page }) => {
  await page.goto('./#/multiplos');
  const href = await page
    .getByRole('link', { name: 'JSON' })
    .evaluate((node: HTMLAnchorElement) => node.href);
  expect(new URL(href).pathname).toMatch(/\/dados\/empresas\.json$/);
  const response = await page.request.get(href);
  expect(response.ok()).toBe(true);
  const dataset = (await response.json()) as { empresas: { empresa: string }[] };
  expect(dataset.empresas.length).toBeGreaterThan(100);
  const csv = await page.request.get(href.replace(/json$/, 'csv'));
  expect((await csv.text()).split('\n')[0]).toMatch(/^empresa,grupo,setor,/);
});
