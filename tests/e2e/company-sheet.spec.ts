import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { trailingWithNewAnnual, trailingWithWeg } from '../fixtures/annual-cvm-2025';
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
  await page.getByRole('combobox', { name: 'Buscar empresa' }).fill('weg');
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

test('repete em Empresas o ROIC de 12 meses da ficha e copia os números', async ({
  page,
  context,
}) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await serveCvm2025(page);
  await page.route('**/cvm-trailing-accounts-*.json', (route) =>
    route.fulfill({ json: trailingWithWeg() }),
  );
  await page.goto('./#/ficha?empresa=WEG+S.A.');
  const sheet = page.getByRole('region', { name: 'WEG S.A.', exact: true });
  await sheet.getByRole('button', { name: 'Copiar números' }).click();
  await expect(sheet.getByText('Números copiados.')).toBeVisible();
  const text = await page.evaluate(() => navigator.clipboard.readText());
  expect(text).toMatch(/^WEG S\.A\.\n/);
  expect(text).toContain('Preço da ação: Indisponível (Sem preço do último pregão.)');
  expect(text).not.toContain('Yahoo');
  const [, rate = '', date = ''] = /^ROIC: ([-\d,]+%) \(12 meses até ([\d/]+)\)$/m.exec(text) ?? [];
  expect(rate).not.toBe('');
  await expect(sheet).toContainText(rate);

  await page.goto('./#/empresas');
  const region = page.getByRole('region', { name: 'Comparar empresas' });
  await expect(region.getByLabel('Período', { exact: true })).toHaveValue('recent');
  await region.getByLabel('Buscar empresa', { exact: true }).fill('WEG');
  const weg = region.getByRole('row', { name: /WEG S\.A\./ });
  await expect(weg).toContainText(rate);
  await expect(weg).toContainText(`Até ${date}`);
  await weg.getByRole('button', { name: /Ver cálculo/ }).click();
  const detail = region.getByRole('region', { name: `WEG S.A. · 12 meses até ${date}` });
  await expect(detail).toContainText(`ROIC de 12 meses: ${rate}`);
  await expect(detail.getByRole('link', { name: 'Formulário ITR na CVM' })).toBeVisible();
  await region.getByLabel('Período', { exact: true }).selectOption('2025');
  await expect(weg).toContainText('29,15%');
  await weg.getByRole('button', { name: /Ver cálculo/ }).click();
  await expect(region.getByRole('region', { name: 'WEG S.A. · 2025' })).toBeVisible();
});

test('mostra o balanço anual novo antes de a base mudar de ano', async ({ page }) => {
  await serveCvm2025(page);
  await page.route('**/cvm-trailing-accounts-*.json', (route) =>
    route.fulfill({ json: trailingWithNewAnnual() }),
  );
  await page.goto('./#/ficha?empresa=WEG+S.A.');
  const accounts = page.getByRole('table', { name: 'Contas de WEG S.A.' });
  await expect(
    accounts.getByRole('columnheader', { name: '12 meses até 31/12/2026' }),
  ).toBeVisible();
  await expect(accounts.getByRole('columnheader', { name: '2025', exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: 'DFP de 31/12/2026 na CVM' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'DFP de 2025 na CVM' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'WEG S.A.', exact: true })).toContainText(
    '12 meses até 31/12/2026',
  );

  await page.goto('./#/multiplos?visao=contabil');
  await expect(
    page.getByText('Contas de 12 meses até 31/12/2025 na maioria das empresas.'),
  ).toBeVisible();
  await page.getByRole('combobox', { name: 'Buscar empresa' }).fill('weg');
  await expect(page.getByRole('row', { name: /WEG S\.A\./ })).not.toContainText('Contas de 2025');
  await page.getByRole('combobox', { name: 'Buscar empresa' }).fill('gerdau');
  await expect(page.getByRole('row', { name: /METALURGICA GERDAU/ })).toContainText(
    'Contas de 2025',
  );

  await page.goto('./#/multiplos');
  await page.getByRole('combobox', { name: 'Buscar empresa' }).fill('weg');
  await expect(page.getByRole('row', { name: /WEG S\.A\./ })).toContainText(
    'Contas até 31/12/2026',
  );

  await page.goto('./#/empresas');
  const region = page.getByRole('region', { name: 'Comparar empresas' });
  await region.getByLabel('Buscar empresa', { exact: true }).fill('WEG');
  await region
    .getByRole('row', { name: /WEG S\.A\./ })
    .getByRole('button', { name: /Ver cálculo/ })
    .click();
  const detail = region.getByRole('region', { name: 'WEG S.A. · 12 meses até 31/12/2026' });
  await expect(detail.getByRole('link', { name: 'Formulário DFP na CVM' })).toHaveCount(2);
});

test('oferece o texto quando o navegador recusa a cópia', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: () => Promise.reject(new Error('recusado')) },
    });
  });
  await page.goto('./#/ficha?empresa=BRADSA%C3%9ADE+S.A.');
  await page.getByRole('button', { name: 'Copiar números' }).click();
  await expect(page.getByLabel(/O navegador não deixou copiar/)).toHaveValue(/^BRADSAÚDE S\.A\./);
});

test('mostra a evolução trimestral com variação, lacunas e fonte', async ({ page }) => {
  await serveCvm2025(page);
  await page.goto('./#/ficha?empresa=WEG+S.A.');
  const panel = page.getByRole('region', { name: 'Evolução trimestral', exact: true });
  const table = panel.getByRole('table', { name: 'Resultados trimestrais de WEG S.A.' });
  await expect(table.getByRole('row')).toHaveCount(12);
  const latest = table.getByRole('row', { name: /^3T26/ });
  await expect(latest).toContainText(/10,86\sbi/);
  await expect(latest).toContainText('+5,7%');
  await expect(latest).toContainText('19,17%');
  await expect(latest.getByRole('link', { name: 'ITR do 3T26 na CVM' })).toBeVisible();
  await expect(table.getByRole('link', { name: 'DFP do 4T25 na CVM' })).toBeVisible();
  const chart = panel.locator('.quarterly__chart');
  await expect(chart).toContainText(/10,86\sbi/);
  await panel.getByRole('button', { name: 'Margem EBIT', exact: true }).click();
  await expect(panel.getByRole('button', { name: 'Margem EBIT', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(chart).toContainText('19,17%');

  await page.goto('./#/ficha?empresa=HAPVIDA+PARTICIPA%C3%87%C3%95ES+E+INVESTIMENTOS+S.A.');
  await expect(panel.getByRole('row', { name: /^2T26/ })).toContainText('não somam os nove meses');
  await expect(chart).toContainText('sem dado');

  await page.goto('./#/ficha?empresa=ITAU+UNIBANCO+HOLDING+S.A.');
  const bank = page.getByRole('region', { name: 'Lucro por trimestre', exact: true });
  await expect(bank.getByRole('columnheader')).toHaveText(['Trimestre', 'Lucro', 'Fonte']);
  await expect(bank.getByRole('group', { name: 'Conta do gráfico' })).toHaveCount(0);
  await expect(bank.getByRole('button')).toHaveText([
    'Trimestral',
    'Anual',
    'Baixar gráfico para vídeo',
  ]);

  await page.goto('./#/ficha?empresa=BRADSA%C3%9ADE+S.A.');
  await expect(bank).toContainText('Odontoprev');
  await expect(bank.getByRole('table')).toHaveCount(0);

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('./#/ficha?empresa=WEG+S.A.');
  await expect(panel).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
});

test('mostra margens, dívida e caixa por trimestre e por ano', async ({ page }) => {
  await serveCvm2025(page);
  await page.goto('./#/ficha?empresa=WEG+S.A.');
  // A ficha tem outros gráficos por ano logo abaixo.
  const panel = page.locator('[aria-labelledby="company-sheet-quarters"]');
  const chart = panel.locator('.quarterly__chart');
  await expect(panel.getByRole('button', { name: 'Margem bruta', exact: true })).toHaveCount(0);
  await panel.getByRole('button', { name: 'Outros', exact: true }).click();
  await panel.getByRole('button', { name: 'Margem bruta', exact: true }).click();
  await expect(chart).toContainText('32,88%');
  await expect(panel.getByRole('columnheader')).toHaveCount(11);

  await panel.getByRole('button', { name: 'Anual', exact: true }).click();
  await panel.getByRole('button', { name: 'Dívida líquida', exact: true }).click();
  await expect(panel.getByRole('heading', { name: 'Evolução anual' })).toBeVisible();
  await expect(chart).toContainText(/2021.*2025/);
  await expect(chart).toContainText(/-R\$\s1,71\sbi/);
  const table = panel.getByRole('table', { name: 'Resultados anuais de WEG S.A.' });
  await expect(table.getByRole('row')).toHaveCount(6);
  await expect(table.getByRole('link', { name: 'DFP de 2025 na CVM' })).toBeVisible();
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    panel.getByRole('button', { name: /Baixar gráfico para vídeo/ }).click(),
  ]);
  expect(download.suggestedFilename()).toBe('moat-weg-s-a-divida-liquida-2025.png');

  // Fechar "Outros" volta para uma conta que continua à vista.
  await panel.getByRole('button', { name: 'Menos', exact: true }).click();
  await expect(panel.getByRole('button', { name: 'Receita', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
});

test('continua com os trimestres sem o lote do histórico', async ({ page }) => {
  await serveCvm2025(page);
  await page.route('**/cvm-company-history-*.json', (route) => route.fulfill({ status: 404 }));
  await page.goto('./#/ficha?empresa=WEG+S.A.');
  const panel = page.getByRole('region', { name: 'Evolução trimestral', exact: true });
  await expect(panel.getByRole('button')).toHaveText([
    'Receita',
    'EBIT',
    'Margem EBIT',
    'Lucro',
    'Baixar gráfico para vídeo',
  ]);
});

test('mantém busca e botão na mesma linha', async ({ page }) => {
  await serveCvm2025(page);
  for (const width of [390, 768, 1000, 1280, 1600]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('./#/ficha?empresa=WEG+S.A.');
    for (const [field, action] of [
      ['Nome ou código da ação', 'Abrir ficha'],
      ['Comparar com', 'Comparar'],
    ] as const) {
      const input = await page.getByLabel(field, { exact: true }).boundingBox();
      const button = await page.getByRole('button', { name: action, exact: true }).boundingBox();
      expect(Math.abs((input?.y ?? 0) - (button?.y ?? 99)), `${field} em ${width}`).toBeLessThan(3);
    }
  }
});

test('abre a ficha sem o lote trimestral', async ({ page }) => {
  await serveCvm2025(page);
  await page.route('**/cvm-quarterly-results-*.json', (route) => route.fulfill({ status: 404 }));
  await page.goto('./#/ficha?empresa=WEG+S.A.');
  await expect(page.getByRole('table', { name: 'Contas de WEG S.A.' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Evolução trimestral' })).toHaveCount(0);
});

test('baixa o gráfico em tamanho de vídeo e avisa se falhar', async ({ page }) => {
  await serveCvm2025(page);
  await page.goto('./#/ficha?empresa=WEG+S.A.');
  await page.getByRole('button', { name: 'Margem EBIT', exact: true }).click();
  for (const [subject, filename] of [
    ['Margem EBIT por trimestre', 'moat-weg-s-a-margem-ebit-3t26.png'],
    ['ROIC por exercício', 'moat-weg-s-a-roic-2025.png'],
  ]) {
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: `Baixar gráfico para vídeo: ${subject}` }).click(),
    ]);
    expect(download.suggestedFilename()).toBe(filename);
    const png = readFileSync(await download.path());
    expect(png.subarray(1, 4).toString()).toBe('PNG');
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1920, 1080]);
    // Uma imagem em branco nesse tamanho fica bem abaixo disso.
    expect(png.length).toBeGreaterThan(20_000);
  }

  await page.evaluate(() => {
    HTMLCanvasElement.prototype.toBlob = (done) => done(null);
  });
  await page.getByRole('button', { name: /Baixar gráfico para vídeo: ROIC/ }).click();
  await expect(page.getByRole('alert')).toHaveText('Falha ao gerar a imagem. Tente de novo.');
});

test('mostra a conta do EBITDA ao caixa e os dividendos por ano', async ({ page }) => {
  await page.goto('./#/ficha?empresa=WEG%20S.A.');
  const cash = page.getByRole('region', { name: 'Quanto do EBITDA vira caixa', exact: true });
  const row = cash.getByRole('row', { name: /^2025/ });
  await expect(row).toContainText('R$ 9,00 bi');
  await expect(row).toContainText('R$ 2,72 bi');
  await expect(row).toContainText('R$ 1,44 bi');
  await expect(row).toContainText('R$ 4,84 bi');
  await expect(row).toContainText('53,80%');
  await expect(cash.getByText(/^Soma de 2021 a 2025/)).toBeVisible();
  await cash.getByRole('button', { name: 'Reais', exact: true }).click();
  const [image] = await Promise.all([
    page.waitForEvent('download'),
    cash.getByRole('button', { name: /^Baixar gráfico/ }).click(),
  ]);
  expect(image.suggestedFilename()).toContain('caixa-a-partir-do-ebitda');
  const dividends = page.getByRole('region', { name: 'Dividendos por ano', exact: true });
  await expect(dividends.getByRole('row', { name: /^2025/ })).toContainText('84,32%');

  // Banco tem dividendos, mas não EBITDA.
  await page.goto('./#/ficha?empresa=ITAU%20UNIBANCO%20HOLDING%20S.A.');
  await expect(dividends.getByRole('row', { name: /^2025/ })).toContainText('%');
  await expect(cash).toHaveCount(0);
});
