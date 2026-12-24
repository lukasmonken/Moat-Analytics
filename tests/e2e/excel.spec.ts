import { expect, test, type Locator, type Page } from '@playwright/test';
import { fromArrayBuffer, loadWorkbook } from '@office-kit/xlsx/io';
import { getSheet, sheetNames } from '@office-kit/xlsx/workbook';
import { getAutoFilter, getCell } from '@office-kit/xlsx/worksheet';
import { readFile } from 'node:fs/promises';
import { ipcaRateUrl } from '../../apps/web/src/shared/data-client/inflationRate';
import { cdiRateUrl } from '../../apps/web/src/shared/data-client/riskFreeRate';
import { serveCvm2025 } from './annual-fixtures';

async function workbookDownload(
  page: Page,
  label: string,
  filename: string,
  scope: Page | Locator = page,
) {
  const result = page.waitForEvent('download');
  await scope.getByRole('button', { name: label, exact: true }).click();
  const download = await result;
  expect(download.suggestedFilename()).toBe(filename);
  const path = await download.path();
  if (path === null) throw new Error('O navegador não salvou o download.');
  const workbook = await loadWorkbook(fromArrayBuffer(await readFile(path)));
  expect(sheetNames(workbook)).toContain('Metodologia e fontes');
  return workbook;
}

test('exporta o screener filtrado e completo sem afiliações de índices', async ({ page }) => {
  await serveCvm2025(page);
  await page.goto('./#/screener?visao=companhias');
  await page.getByRole('searchbox', { name: 'Companhia' }).fill('WEG S.A.');
  const filtered = await workbookDownload(page, 'Exportar Excel', 'moat-companhias.xlsx');
  expect(sheetNames(filtered)).toEqual(['Companhias', 'Metodologia e fontes']);
  const rows = getSheet(filtered, 'Companhias');
  if (!rows) throw new Error('Aba ausente.');
  expect(getAutoFilter(rows)?.ref).toBe('A1:A2');
  expect(getCell(rows, 2, 1)?.value).toBe('WEG S.A.');
  await page.getByRole('combobox', { name: 'Linhas para exportar' }).selectOption('all');
  const all = await workbookDownload(page, 'Exportar Excel', 'moat-companhias.xlsx');
  const allRows = getSheet(all, 'Companhias');
  if (!allRows) throw new Error('Aba ausente.');
  expect(getAutoFilter(allRows)?.ref).toBe('A1:A145');
});

test('exporta as quatro consultas contábeis de Empresas', async ({ page }) => {
  await page.route(cdiRateUrl, (route) =>
    route.fulfill({ json: [{ data: '15/12/2025', valor: '13.65' }] }),
  );
  await page.goto('./#/empresas');
  await page.getByText('Dados complementares', { exact: true }).click();
  await page.getByRole('combobox', { name: 'Companhia' }).selectOption('cvm:5410');
  await page.getByText('Histórico de qualidade', { exact: true }).click();
  const reports = [
    ['Exportar contas em Excel', 'moat-contas-cvm-5410.xlsx', 'Contas anuais'],
    ['Exportar série em Excel', 'moat-qualidade-cvm-5410.xlsx', 'Série anual'],
    ['Exportar comparação em Excel', 'moat-roe-bancos.xlsx', 'Comparação entre bancos'],
    ['Exportar fundamentos em Excel', 'moat-fundamentos-cvm-5410.xlsx', 'Resultado de 12 meses'],
  ] as const;
  for (const [label, name, sheet] of reports) {
    expect(sheetNames(await workbookDownload(page, label, name))).toContain(sheet);
  }
});

test('compara ROE e ROIC na mesma lista e exporta toda a seleção', async ({ page }) => {
  await serveCvm2025(page);
  await page.route(cdiRateUrl, (route) =>
    route.fulfill({ json: [{ data: '15/12/2025', valor: '13.65' }] }),
  );
  await page.goto('./#/empresas');
  const region = page.getByRole('region', { name: 'Comparar empresas' });
  const table = region.getByRole('table', { name: 'Indicadores das empresas' });
  const search = region.getByLabel('Buscar empresa');
  await expect(region.getByText('144 de 144 companhias')).toBeVisible();
  await search.fill('ITAU UNIBANCO');
  const bank = table.getByRole('row', { name: /ITAU UNIBANCO HOLDING/ });
  await expect(bank.getByRole('cell', { name: 'ROE', exact: true })).toBeVisible();
  await expect(bank).toContainText(/21,59\s*%/);
  await expect(bank).toContainText(/\+7,94\s*p\.p\./);
  await bank.getByRole('button', { name: 'Ver cálculo de ITAU UNIBANCO HOLDING S.A.' }).click();
  const details = region.getByRole('region', { name: 'ITAU UNIBANCO HOLDING S.A. · 2025' });
  await expect(
    details.getByText('Patrimônio médio da controladora', { exact: true }),
  ).toBeVisible();
  await expect(details.getByRole('link', { name: 'Formulário DFP na CVM' })).toBeVisible();

  const exportComparison = () =>
    workbookDownload(page, 'Exportar Excel', 'moat-comparativo-empresas.xlsx', region);
  const workbook = await exportComparison();
  const rows = getSheet(workbook, 'Comparativo');
  const accounts = getSheet(workbook, 'Contas e saldos');
  if (!rows || !accounts) throw new Error('Aba ausente.');
  expect(getCell(rows, 2, 1)?.value).toBe('ITAU UNIBANCO HOLDING S.A.');
  expect(getCell(rows, 2, 3)?.value).toBe('ROE');
  expect(getCell(rows, 2, 5)?.value).toBeCloseTo(0.215870892296, 9);
  expect(getCell(rows, 2, 6)?.value).toBeCloseTo(7.9370892296, 9);
  expect(getCell(accounts, 2, 6)?.value).toBe(44_857_000_000);

  await search.fill('VALE S.A.');
  const miner = table.getByRole('row', { name: /^VALE S\.A\./ });
  await expect(miner.getByRole('cell', { name: /ROIC/ })).toBeVisible();
  await expect(miner).toContainText(/7,95\s*%/);
  await miner.getByRole('button', { name: 'Ver cálculo de VALE S.A.' }).click();
  const roic = region.getByRole('region', { name: 'VALE S.A. · 2025' });
  await expect(roic.getByText(/31\.969\.000\.000/)).toBeVisible();
  await expect(roic.getByText(/Capital investido = patrimônio líquido/)).toBeVisible();
  await expect(roic.getByRole('row', { name: /Caixa e equivalentes/ })).toBeVisible();
  await expect(roic.getByRole('link', { name: 'Formulário DFP na CVM' })).toBeVisible();
  const roicReport = getSheet(await exportComparison(), 'Comparativo');
  if (!roicReport) throw new Error('Aba ausente.');
  expect(getCell(roicReport, 2, 5)?.value).toBeCloseTo(0.07948877432, 9);

  await search.fill('AMBEV S.A.');
  const ambev = table.getByRole('row', { name: /^AMBEV S\.A\./ });
  await expect(ambev).toContainText(/20,90\s*%/);
  await ambev.getByRole('button', { name: 'Ver cálculo de AMBEV S.A.' }).click();
  const ambevDetails = region.getByRole('region', { name: 'AMBEV S.A. · 2025' });
  await expect(
    ambevDetails.getByRole('row', { name: /Empréstimos e financiamentos/ }),
  ).toContainText(/3\.452\.728\.000.*3\.386\.924\.000/s);
  await expect(ambevDetails.getByRole('row', { name: /Arrendamentos/ })).toHaveCount(0);
  const ambevAccounts = getSheet(await exportComparison(), 'Contas e saldos');
  if (!ambevAccounts) throw new Error('Aba ausente.');
  expect(getCell(ambevAccounts, 3, 6)?.value).toBe(74_437_576_000);
  const exportedAccounts = Array.from({ length: 12 }, (_, index) => [
    getCell(ambevAccounts, index + 2, 4)?.value,
    getCell(ambevAccounts, index + 2, 6)?.value,
  ]);
  expect(exportedAccounts).toContainEqual(['BPP 2.01.04', 1_276_391_000]);
  expect(exportedAccounts).toContainEqual(['BPP 2.02.01', 2_176_337_000]);
  expect(getCell(ambevAccounts, 14, 1)?.value).toBeUndefined();

  await region.getByLabel('Exercício').selectOption('2024');
  await expect(table.getByRole('columnheader', { name: 'Diferença para o CDI atual' })).toHaveCount(
    0,
  );
  await region.getByLabel('Linhas para exportar').selectOption('all');
  const all = getSheet(await exportComparison(), 'Comparativo');
  if (!all) throw new Error('Aba ausente.');
  expect(getAutoFilter(all)?.ref?.split(':')[1]).toMatch(/^[A-Z]+145$/);
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
});

test('mantém empresas sem ROIC na lista e pagina o setor inteiro', async ({ page }) => {
  await serveCvm2025(page);
  await page.route(cdiRateUrl, (route) => route.fulfill({ json: [] }));
  await page.goto('./#/empresas');
  const region = page.getByRole('region', { name: 'Comparar empresas' });
  const rows = region.getByRole('table', { name: 'Indicadores das empresas' }).getByRole('row');
  await region
    .getByLabel('Setor', { exact: true })
    .selectOption({ label: 'Serviços Transporte e Logística' });
  await region.getByLabel('Linhas por página').selectOption('5');
  await expect(rows).toHaveCount(6);
  const pagination = region.getByRole('navigation', { name: 'Paginação das empresas' });
  await pagination.getByRole('button', { name: 'Próxima página' }).click();
  await expect(pagination).toContainText('Página 2 de 2');
  await expect(rows).toHaveCount(6);
  const workbook = await workbookDownload(
    page,
    'Exportar Excel',
    'moat-comparativo-empresas.xlsx',
    region,
  );
  const report = getSheet(workbook, 'Comparativo');
  if (!report) throw new Error('Aba ausente.');
  expect(getCell(report, 11, 2)?.value).toBe('Serviços Transporte e Logística');
  expect(getCell(report, 12, 1)?.value).toBeUndefined();

  await region.getByLabel('Setor', { exact: true }).selectOption({ label: 'Papel e Celulose' });
  await expect(rows.nth(1)).toContainText(/KLABIN S\.A\..*7,16\s*%/s);
  await expect(rows.nth(2)).toContainText(/SUZANO S\.A\..*5,66\s*%/s);
  await region.getByLabel('Exercício').selectOption('2024');
  await expect(rows.nth(1)).toContainText(/KLABIN S\.A\..*7,70\s*%/s);

  await region.getByLabel('Setor', { exact: true }).selectOption({ label: 'Alimentos' });
  const camil = region.getByRole('row', { name: /^CAMIL ALIMENTOS S\.A\./ });
  await expect(camil).toContainText('Indisponível');
  await camil.getByRole('button', { name: 'Ver cálculo de CAMIL ALIMENTOS S.A.' }).click();
  const reason = /Encerramento fiscal diferente de 31\/12/;
  await expect(camil.getByText(reason)).toBeVisible();
  const details = region.getByRole('region', { name: 'CAMIL ALIMENTOS S.A. · 2024' });
  await expect(details.getByRole('paragraph').filter({ hasText: reason })).toBeVisible();
});

test('ordena os retornos de um indicador e exporta todo o recorte em ordem', async ({ page }) => {
  await serveCvm2025(page);
  await page.route(cdiRateUrl, (route) => route.fulfill({ json: [] }));
  await page.goto('./#/empresas');
  const region = page.getByRole('region', { name: 'Comparar empresas' });
  const indicator = region.getByRole('combobox', { name: 'Indicador', exact: true });
  const ordering = region.getByRole('combobox', { name: 'Ordenação', exact: true });
  const rows = region.getByRole('table', { name: 'Indicadores das empresas' }).getByRole('row');
  const pagination = region.getByRole('navigation', { name: 'Paginação das empresas' });
  const exportComparison = () =>
    workbookDownload(page, 'Exportar Excel', 'moat-comparativo-empresas.xlsx', region);

  await expect(ordering.locator('option[value="return"]')).toBeDisabled();
  await expect(
    region.getByRole('columnheader', { name: 'ROIC ou ROE em 2025', exact: true }),
  ).toBeVisible();
  await indicator.selectOption('ROE');
  await ordering.selectOption('return');
  await expect(
    region.getByRole('columnheader', { name: 'ROE em 2025', exact: true }),
  ).toHaveAttribute('aria-sort', 'descending');
  await expect(rows.nth(1)).toContainText('BB SEGURIDADE PARTICIPAÇÕES S.A.');
  await expect(rows.nth(2)).toContainText('BRADSAÚDE S.A.');
  await pagination.getByRole('button', { name: 'Próxima página' }).click();
  await expect(pagination).toContainText('Página 2 de 2');

  const filteredWorkbook = await exportComparison();
  const filtered = getSheet(filteredWorkbook, 'Comparativo');
  const notes = getSheet(filteredWorkbook, 'Metodologia e fontes');
  if (!filtered || !notes) throw new Error('Aba ausente.');
  expect(getCell(filtered, 2, 1)?.value).toBe('BB SEGURIDADE PARTICIPAÇÕES S.A.');
  expect(getCell(filtered, 11, 1)?.value).toBe('BCO ABC BRASIL S.A.');
  expect(getCell(filtered, 11, 3)?.value).toBe('ROE');
  expect(getCell(filtered, 11, 5)?.value).toBeCloseTo(0.15254733496608713, 9);
  expect(getCell(filtered, 16, 1)?.value).toBe('BCO BRASIL S.A.');
  expect(getCell(filtered, 17, 1)?.value).toBeUndefined();
  const noteEntries = Array.from({ length: 25 }, (_, index) => [
    getCell(notes, index + 2, 1)?.value,
    getCell(notes, index + 2, 2)?.value,
  ]);
  expect(noteEntries).toContainEqual(['Filtro de indicador', 'ROE']);
  expect(noteEntries).toContainEqual(['Ordenação', 'Maior retorno do exercício']);

  await region.getByRole('combobox', { name: 'Linhas para exportar' }).selectOption('all');
  const all = getSheet(await exportComparison(), 'Comparativo');
  if (!all) throw new Error('Aba ausente.');
  expect(getAutoFilter(all)?.ref?.split(':')[1]).toMatch(/^[A-Z]+145$/);
  expect(getCell(all, 2, 1)?.value).toBe('ALLOS S.A.');

  await region.getByRole('combobox', { name: 'Exercício', exact: true }).selectOption('2024');
  await expect(pagination).toContainText('Página 1 de 2');
  await expect(
    region.getByRole('columnheader', { name: 'ROE em 2024', exact: true }),
  ).toBeVisible();
  await expect(rows.nth(3)).toContainText('CAIXA SEGURIDADE PARTICIPAÇÕES S.A.');

  await indicator.selectOption('ROIC');
  await expect(
    region.getByRole('columnheader', { name: 'ROIC em 2024', exact: true }),
  ).toBeVisible();
  await region
    .getByRole('combobox', { name: 'Setor', exact: true })
    .selectOption({ label: 'Serviços Transporte e Logística' });
  await expect(rows.nth(1)).toContainText('TEGMA GESTAO LOGISTICA S.A.');
  await expect(rows.nth(2)).toContainText('MILLS LOCAÇÃO, SERVIÇOS E LOGÍSTICA S.A.');
  await expect(rows.last()).toContainText(/HIDROVIAS DO BRASIL S\.A\..*[-−]4,83\s*%/s);

  await indicator.selectOption('');
  await expect(ordering).toHaveValue('name');
  await expect(ordering.locator('option[value="return"]')).toBeDisabled();
});

test('classifica Bradsaúde e Porto Seguro no mesmo grupo de ROE', async ({ page }) => {
  await serveCvm2025(page);
  await page.route(cdiRateUrl, (route) => route.fulfill({ json: [] }));
  await page.goto('./#/empresas');
  const region = page.getByRole('region', { name: 'Comparar empresas' });
  await region.getByLabel('Setor', { exact: true }).selectOption('Seguros e Resseguros');
  const table = region.getByRole('table', { name: 'Indicadores das empresas' });
  await expect(table.getByRole('row')).toHaveCount(6);
  await expect(table.getByRole('columnheader', { name: 'ROE em 2025', exact: true })).toBeVisible();
  await expect(table.getByRole('row', { name: /PORTO SEGURO/ })).toContainText('ROE');
  const bradsaude = table.getByRole('row', { name: /BRADSAÚDE/ });
  await expect(bradsaude.getByRole('cell', { name: 'ROE', exact: true })).toBeVisible();
  await expect(bradsaude).toContainText(/46,43\s*%/);
  await bradsaude.getByRole('button', { name: 'Ver cálculo de BRADSAÚDE S.A.' }).click();
  const details = region.getByRole('region', { name: 'BRADSAÚDE S.A. · 2025' });
  await expect(details.getByText(/Setor cadastral na CVM.*Serviços médicos/)).toBeVisible();
  await expect(details.getByText(/reflete a Odontoprev/)).toBeVisible();
  await expect(details.getByRole('link', { name: 'Fato relevante na CVM' })).toBeVisible();

  const workbook = await workbookDownload(
    page,
    'Exportar Excel',
    'moat-comparativo-empresas.xlsx',
    region,
  );
  const report = getSheet(workbook, 'Comparativo');
  if (!report) throw new Error('Aba ausente.');
  expect(getCell(report, 3, 1)?.value).toBe('BRADSAÚDE S.A.');
  expect(getCell(report, 3, 2)?.value).toBe('Serviços médicos');
  expect(getCell(report, 3, 14)?.value).toBe('Seguros e Resseguros');
  expect(getCell(report, 3, 15)?.value).toContain('Odontoprev');
});

test('compara cinco exercícios de duas empresas com o mesmo indicador', async ({ page }) => {
  await serveCvm2025(page);
  await page.goto('./#/empresas');
  const region = page.getByRole('region', { name: 'Comparar empresas' });
  await region.getByText('Comparar histórico', { exact: true }).click();
  const first = region.getByLabel('Primeira empresa');
  const second = region.getByLabel('Segunda empresa');
  await first.selectOption('KLABIN S.A.');
  await expect(second.getByRole('option', { name: /ITAU UNIBANCO/ })).toHaveCount(0);
  await second.selectOption('SUZANO S.A.');
  const history = region.getByRole('table', { name: 'Histórico de ROIC' });
  await expect(history.getByRole('row')).toHaveCount(6);
  await expect(history.getByRole('row', { name: /2024/ })).toContainText(/7,70\s*%.*8,69\s*%/s);
  await expect(history.getByRole('row', { name: /2025/ })).toContainText(/7,16\s*%.*5,66\s*%/s);

  await first.selectOption('ITAU UNIBANCO HOLDING S.A.');
  await expect(second).toHaveValue('');
  await second.selectOption('BB SEGURIDADE PARTICIPAÇÕES S.A.');
  await expect(region.getByRole('table', { name: 'Histórico de ROE' })).toBeVisible();
});

test('exporta resultados de valuation e mantém a origem da taxa aplicada enquanto ela é usada', async ({
  page,
}) => {
  await page.route(cdiRateUrl, (route) =>
    route.fulfill({ json: [{ data: '15/12/2025', valor: '10' }] }),
  );
  await page.goto('./#/valuation');
  await page.getByText('Premissas manuais', { exact: true }).click();
  await page.getByRole('combobox', { name: 'Modelo' }).selectOption('ddm');
  await page.getByRole('button', { name: 'Aplicar CDI como desconto' }).click();
  await page.getByLabel('Crescimento na perpetuidade (% a.a.)').fill('0');
  await page.getByLabel('Ações em circulação (milhões)').fill('100');
  for (let year = 1; year <= 10; year++) {
    await page.getByLabel(`Lucro líquido do ano ${year} (R$ mi)`, { exact: true }).fill('200');
    await page.getByLabel(`Payout do ano ${year} (%)`, { exact: true }).fill('50');
  }

  const save = () =>
    workbookDownload(page, 'Exportar valuation em Excel', 'moat-valuation-ddm-base.xlsx');
  const workbook = await save();
  const result = getSheet(workbook, 'Resultado');
  const sensitivity = getSheet(workbook, 'Sensibilidade');
  if (!result || !sensitivity) throw new Error('Aba de resultado ausente.');
  expect(getCell(result, 2, 2)?.value).toBeCloseTo(10, 10);
  expect(getAutoFilter(sensitivity)?.ref).toBe('A1:C10');
  const sourceLabels = (report: typeof workbook) => {
    const notes = getSheet(report, 'Metodologia e fontes');
    if (!notes) throw new Error('Aba de fontes ausente.');
    return Array.from({ length: 25 }, (_, index) => getCell(notes, index + 2, 1)?.value);
  };
  expect(sourceLabels(workbook)).toContain('Taxa de desconto · data-base');

  await page.getByLabel('Taxa de desconto (% a.a.)').fill('12');
  const manualLabels = sourceLabels(await save());
  expect(manualLabels).not.toContain('Taxa de desconto · data-base');
  expect(manualLabels).toContain('Data-base do CDI');
});

test('exporta o valuation automático com os números da tela, as taxas e os avisos', async ({
  page,
}) => {
  await serveCvm2025(page);
  await page.route(ipcaRateUrl, (route) =>
    route.fulfill({ json: [{ data: '01/10/2025', valor: '4.63' }] }),
  );
  await page.route(cdiRateUrl, (route) =>
    route.fulfill({ json: [{ data: '26/11/2025', valor: '14.15' }] }),
  );
  await page.goto('./#/valuation?empresa=DIAGNOSTICOS+DA+AMERICA+S.A.');
  const panel = page.getByRole('region', { name: 'Valuation automático' });
  await expect(panel.getByText('Valor estimado do patrimônio')).toBeVisible();
  const shown = await panel.locator('.ui-measures').first().locator('dt, dd').allInnerTexts();
  const dcf = await workbookDownload(
    page,
    'Exportar estimativa em Excel',
    'moat-valuation-automatico-dcf.xlsx',
  );
  const result = getSheet(dcf, 'Resultado');
  const rates = getSheet(dcf, 'Taxas');
  const notes = getSheet(dcf, 'Metodologia e fontes');
  if (!result || !rates || !notes) throw new Error('Aba ausente.');
  const rows = shown.length / 2;
  expect(rows).toBe(7);
  for (let index = 0; index < rows; index++) {
    expect(getCell(result, index + 2, 1)?.value).toBe(shown[index * 2]);
    // O número completo fica na última linha, abaixo do valor resumido.
    const text = shown[index * 2 + 1]?.split('\n').at(-1) ?? '';
    const percent = text.endsWith('%');
    const value = getCell(result, index + 2, percent ? 3 : 2)?.value;
    expect(typeof value).toBe('number');
    const number = Number(text.replace(/[^\d,-]/g, '').replace(',', '.'));
    expect(Number(value) * (percent ? 100 : 1)).toBeCloseTo(number, 1);
  }
  expect(getCell(rates, 2, 2)?.value).toBeCloseTo(0.0463, 12);
  expect(getCell(rates, 3, 2)?.value).toBeCloseTo(0.1415, 12);
  const texts = Array.from({ length: 20 }, (_, index) => getCell(notes, index + 2, 2)?.value);
  expect(texts).toContainEqual(expect.stringMatching(/^Capital de giro com peso alto/));
  expect(texts).toContainEqual(expect.stringMatching(/^CAPEX baixo/));

  await panel
    .getByRole('combobox', { name: 'Companhia', exact: true })
    .selectOption('ITAU UNIBANCO HOLDING S.A.');
  await expect(panel.getByRole('heading', { name: /· DDM$/ })).toBeVisible();
  const ddm = await workbookDownload(
    page,
    'Exportar estimativa em Excel',
    'moat-valuation-automatico-ddm.xlsx',
  );
  expect(sheetNames(ddm)).toEqual([
    'Resultado',
    'Projeções anuais',
    'Taxas',
    'Metodologia e fontes',
  ]);
});

test('exporta premissas, carteira válida e retrospectiva calculada no navegador', async ({
  page,
}) => {
  await page.route(cdiRateUrl, (route) => route.fulfill({ json: [] }));
  await page.goto('./#/valuation');
  await page.getByText('Premissas manuais', { exact: true }).click();
  const valuation = await workbookDownload(
    page,
    'Exportar valuation em Excel',
    'moat-valuation-dcf-base.xlsx',
  );
  expect(sheetNames(valuation)).toContain('Premissas');
  await page.goto('./#/carteiras');
  await page.getByRole('combobox', { name: 'Quantidade de companhias' }).selectOption('custom');
  await page.getByLabel('Quantidade personalizada (1 a 50)').fill('2');
  for (const company of ['WEG S.A.', 'LOJAS RENNER S.A.']) {
    await page.getByRole('combobox', { name: 'Companhia para adicionar' }).selectOption(company);
    await page.getByRole('button', { name: 'Adicionar companhia' }).click();
  }
  await page.getByLabel('Capital inicial (R$)').fill('1000');
  await expect(page.getByRole('table', { name: 'Peso por setor cadastral' })).toBeVisible();
  const portfolio = await workbookDownload(
    page,
    'Exportar carteira em Excel',
    'moat-carteira.xlsx',
  );
  expect(sheetNames(portfolio)).toContain('Composição');
  const sectors = getSheet(portfolio, 'Setores');
  if (!sectors) throw new Error('Aba ausente.');
  expect(getCell(sectors, 2, 2)?.value).toBe(1);
  expect(getCell(sectors, 2, 3)?.value).toBe(0.5);
  await page.getByRole('button', { name: 'Salvar carteira' }).click();
  await page.getByRole('link', { name: 'Abrir simulador' }).click();
  await page.getByLabel('Arquivo de séries diárias ou mensais (JSON)').setInputFiles({
    name: 'teste.json',
    mimeType: 'application/json',
    buffer: Buffer.from(
      JSON.stringify({
        schemaVersion: '1.0.0',
        basis: 'total-return-brl',
        source: {
          name: '=1+1',
          retrievedAt: '2024-04-01T12:00:00-03:00',
          methodology: 'Dados de teste.',
        },
        assets: [
          {
            company: 'WEG S.A.',
            instrument: 'WEGE3',
            observations: [
              { date: '2023-12-28', level: 100 },
              { date: '2024-01-31', level: 125 },
              { date: '2024-02-29', level: 187.5 },
              { date: '2024-03-28', level: 93.75 },
            ],
          },
          {
            company: 'LOJAS RENNER S.A.',
            instrument: 'LREN3',
            observations: [
              { date: '2023-12-28', level: 100 },
              { date: '2024-01-31', level: 75 },
              { date: '2024-02-29', level: 37.5 },
              { date: '2024-03-28', level: 56.25 },
            ],
          },
        ],
      }),
    ),
  });
  await page.getByRole('button', { name: 'Calcular retrospectiva' }).click();
  const positions = page.getByRole('table', { name: 'Contribuição e pesos por ativo' });
  await expect(positions.getByRole('row', { name: /^WEG S\.A\./ })).toContainText('62,50%');
  await page.getByText('Correlação dos retornos mensais', { exact: true }).click();
  const matrix = page.getByRole('table', { name: 'Matriz de correlação' });
  await expect(matrix.getByRole('row', { name: /^WEGE3/ })).toContainText('-1,00');
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  const backtest = await workbookDownload(
    page,
    'Exportar retrospectiva em Excel',
    'moat-retrospectiva.xlsx',
  );
  expect(sheetNames(backtest)).toContain('Histórico mensal');
  const notes = getSheet(backtest, 'Metodologia e fontes');
  const allocation = getSheet(backtest, 'Composição');
  const correlations = getSheet(backtest, 'Correlações');
  if (!notes || !allocation || !correlations) throw new Error('Aba ausente.');
  expect(getCell(allocation, 2, 4)?.value).toBe(0.625);
  expect(getCell(allocation, 2, 7)?.value).toBe(-31.25);
  expect(getCell(correlations, 2, 3)?.value).toBeCloseTo(-1);
  expect(Array.from({ length: 25 }, (_, index) => getCell(notes, index + 2, 2)?.value)).toContain(
    '=1+1',
  );
});

test('exporta os rankings com os números da tela, motivos e avisos', async ({ page }) => {
  await serveCvm2025(page);
  await page.goto('./#/screener');
  const region = page.getByRole('region', { name: 'Rankings de fundamentos' });
  const company = region.getByLabel('Buscar companhia', { exact: true });
  await region.getByLabel('Ranking', { exact: true }).selectOption('moat');
  await company.fill('CPFL');
  const shown = await region
    .getByRole('row', { name: /CPFL/ })
    .getByRole('cell')
    .nth(1)
    .innerText();
  const filtered = await workbookDownload(page, 'Exportar Excel', 'moat-ranking-roic.xlsx', region);
  const sheet = getSheet(filtered, 'Ranking');
  const notes = getSheet(filtered, 'Metodologia e fontes');
  if (!sheet || !notes) throw new Error('Aba ausente.');
  const labels = Array.from({ length: 24 }, (_, index) => getCell(sheet, 1, index + 1)?.value);
  const column = (label: string) => {
    expect(labels).toContain(label);
    return labels.indexOf(label) + 1;
  };
  expect(getCell(sheet, 2, 2)?.value).toBe('CPFL ENERGIA S.A.');
  const ratio = getCell(sheet, 2, column('NOPAT/reinvestimento'))?.value;
  if (typeof ratio !== 'number') throw new Error('Valor deveria ser numérico.');
  expect(`${ratio.toFixed(2).replace('.', ',')}×`).toBe(shown);
  expect(getCell(sheet, 2, column('Avisos'))?.value).toContain('CAPEX abaixo de 35%');
  const noteLabels = Array.from({ length: 25 }, (_, index) => getCell(notes, index + 2, 1)?.value);
  for (const label of ['Fonte', 'Data-base da seleção', 'Busca aplicada', 'Cobertura do CAPEX']) {
    expect(noteLabels).toContain(label);
  }

  await company.fill('Unipar');
  const unipar = getSheet(
    await workbookDownload(page, 'Exportar Excel', 'moat-ranking-roic.xlsx', region),
    'Ranking',
  );
  if (!unipar) throw new Error('Aba ausente.');
  expect(getCell(unipar, 2, column('Dívida líquida/EBITDA'))?.value).toBeUndefined();
  expect(getCell(unipar, 2, column('Motivos das lacunas'))?.value).toContain(
    'Dívida líquida/EBITDA',
  );

  await region.getByLabel('Grupo do indicador').selectOption('ROE');
  await region.getByLabel('Linhas para exportar').selectOption('all');
  const banks = getSheet(
    await workbookDownload(page, 'Exportar Excel', 'moat-ranking-roe.xlsx', region),
    'Ranking',
  );
  if (!banks) throw new Error('Aba ausente.');
  // Quatorze empresas: a Bradsaúde fica fora do ranking de ROE.
  expect(getAutoFilter(banks)?.ref).toMatch(/^A1:[A-Z]+15$/);

  await page.goto('./#/screener?ranking=drawdown-roic');
  const drawdown = page.getByRole('region', { name: 'Maiores quedas do ROIC' });
  await drawdown.getByLabel('Buscar companhia no ranking').fill('Unipar');
  const falls = getSheet(
    await workbookDownload(page, 'Exportar Excel', 'moat-ranking-drawdown-roic.xlsx', drawdown),
    'Drawdown do ROIC',
  );
  if (!falls) throw new Error('Aba ausente.');
  expect(getCell(falls, 2, 3)?.value).toBeCloseTo(66.77604, 5);
  expect(getCell(falls, 2, 4)?.value).toBe(2021);
});
