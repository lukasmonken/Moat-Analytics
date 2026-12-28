import { expect, test } from '@playwright/test';
import { readCvm2025, trailingWithWeg } from '../fixtures/annual-cvm-2025';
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
  const note = page.getByText(/cotas seniores do FIDC Verdecard/).first();
  await expect(note).toBeHidden();
  await comparison.getByRole('button', { name: 'Dívida ajustada: LOJAS QUERO QUERO S.A.' }).click();
  await expect(note).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(note).toBeHidden();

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

test('usa 12 meses nos indicadores sem preço quando há ITR', async ({ page }) => {
  await page.route('**/cvm-trailing-accounts-*.json', (route) =>
    route.fulfill({ json: trailingWithWeg() }),
  );
  await page.goto('./#/multiplos?visao=contabil');
  const table = page.getByRole('table', { name: 'Indicadores sem preço por empresa' });
  await expect(table.getByRole('columnheader', { name: /ROIC ou ROE \(12 meses\)/ })).toBeVisible();
  await expect(table.getByRole('columnheader', { name: /Lucro por ação \(2025\)/ })).toBeVisible();
  await page.getByRole('searchbox', { name: 'Buscar empresa' }).fill('weg');
  const weg = table.getByRole('row', { name: /WEG S\.A\./ });
  await expect(weg).toContainText('25,70%');
  await expect(weg).toContainText('19,36%');
  await expect(weg).toContainText('-0,19×');
  await expect(weg).toContainText(/1,52/);
  await expect(weg).not.toContainText('Contas de 2025');
  await page.getByRole('searchbox', { name: 'Buscar empresa' }).fill('vale s.a.');
  await expect(table.getByRole('row', { name: /VALE S\.A\./ }).first()).toContainText(
    'Contas de 2025',
  );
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

test('mostra o preço do dia sem digitação e usa o fator Preço no ranking', async ({ page }) => {
  const { manifest, companies } = readCvm2025('cvm-sector-multiples') as {
    manifest: { asOf: string };
    companies: { name: string; metric: string }[];
  };
  await page.route('**/market-prices-*.json', (route) =>
    route.fulfill({
      json: {
        manifest: {
          schemaVersion: '1.0.0',
          valuationMethodologyVersion: 'market-yields-dfp.v1',
          tradeDate: '2026-12-23',
          selectionAsOf: manifest.asOf,
        },
        companies: companies.map(({ name, metric }) => ({
          name,
          ticker: name === 'WEG S.A.' ? 'WEGE3' : null,
          closePriceBrl: name === 'WEG S.A.' ? 40 : null,
          marketCapBrl: 63_762_190_000,
          valuation: {
            metric: metric === 'ROIC' ? 'operatingYield' : 'earningsYield',
            value: name === 'WEG S.A.' ? 0.09 : 0.05,
            accounting: { referenceDate: '2025-12-31' },
            reason: null,
          },
        })),
      },
    }),
  );
  await page.goto('./#/multiplos');
  await expect(page.getByText('Valor de mercado do pregão de 23/12/2026')).toBeVisible();
  await expect(page.getByRole('textbox', { name: /^Preço da ação/ })).toHaveCount(0);
  await page.getByRole('searchbox', { name: 'Buscar empresa' }).fill('weg');
  const weg = page
    .getByRole('table', { name: 'Múltiplos por empresa' })
    .getByRole('row', { name: /WEG S\.A\./ });
  await expect(weg).toContainText(/WEGE3 a R\$\s*40,00/);
  await expect(weg).toContainText('10,00×');
  await expect(page.getByText(/^Preços do Yahoo Finance/)).toBeVisible();

  await expect(weg).toContainText(/Setor \d+,\d\d×/);
  await page.getByRole('link', { name: 'Medianas por setor' }).click();
  const sectors = page.getByRole('table', { name: 'Mediana dos múltiplos por setor' });
  await expect(sectors.getByRole('row', { name: /^Bancos/ })).toContainText('nenhuma');
  await sectors.getByRole('link', { name: /^Máquinas/ }).click();
  await expect(page.getByRole('combobox', { name: 'Setor' })).toHaveValue(/^Máquinas/);
  await expect(weg).toBeVisible();

  await page.goto('./#/screener');
  const ranking = page.getByRole('region', { name: 'Rankings de fundamentos' });
  await ranking.getByLabel('Ranking', { exact: true }).selectOption('price');
  await expect(ranking.getByText(/no pregão de/)).toContainText('23/12/2026');
  await expect(ranking.getByLabel('Carregar lote de mercado')).toHaveCount(0);
  await expect(ranking.getByRole('row', { name: /WEG S\.A\./ })).toContainText(/9,00\s*%/);
});

test('combina condições, guarda no endereço e copia a lista', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.goto('./#/multiplos');
  await page.getByRole('link', { name: 'Filtro combinado' }).click();
  await expect(page.getByText(/Os preços do último pregão não estão disponíveis/)).toBeVisible();
  await page.getByRole('button', { name: 'Remover a condição P/L' }).click();

  const table = page.getByRole('table', { name: 'Empresas que cumprem as condições' });
  const weg = table.getByRole('row', { name: /WEG S\.A\./ });
  await expect(weg).toBeVisible();
  await expect(table.getByRole('columnheader', { name: /ROIC ou ROE/ })).toHaveAttribute(
    'aria-sort',
    'descending',
  );
  await expect(page.getByText(/^Bancos e seguradoras ficam fora/)).toBeVisible();
  await expect(page.getByText(/^Sem dado para conferir/)).toBeVisible();

  await page.getByRole('button', { name: 'Copiar lista' }).click();
  await expect(page.getByText('Lista copiada.')).toBeVisible();
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  expect(copied).toContain('- Dívida líquida/EBITDA no máximo 2×');
  expect(copied).toMatch(/WEG S\.A\.: ROIC ou ROE \d+,\d\d% \| Dívida líquida\/EBITDA -?\d+,\d\d×/);

  const minimum = page.getByRole('textbox', { name: 'Valor (%)' });
  await minimum.fill('abc');
  await expect(page.getByRole('alert')).toContainText('Digite um número');
  await minimum.fill('500');
  await expect(page.getByText('Nenhuma empresa cumpre todas as condições')).toBeVisible();
  await page.reload();
  await expect(minimum).toHaveValue('500');

  await page.goto(copied.trim().split('\n').at(-1) ?? '');
  await expect(minimum).toHaveValue('15');
  await expect(weg).toBeVisible();
});
