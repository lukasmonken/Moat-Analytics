import { expect, test } from '@playwright/test';
import { ipcaRateUrl } from '../../apps/web/src/shared/data-client/inflationRate';
import { cdiRateUrl } from '../../apps/web/src/shared/data-client/riskFreeRate';
import { recentRateUrl } from '../../apps/web/src/shared/data-client/sgsRate';
import { readCvm2025 } from '../fixtures/annual-cvm-2025';
import { serveCvm2025 } from './annual-fixtures';

const ipca = [{ data: '01/10/2025', valor: '4.63' }];
const cdi = [{ data: '26/11/2025', valor: '14.15' }];

test.beforeEach(async ({ page }) => {
  await serveCvm2025(page);
});

test('abre o Valuation pela ficha e mantém a companhia ao reabrir o endereço', async ({ page }) => {
  await page.route(ipcaRateUrl, (route) => route.fulfill({ json: ipca }));
  await page.route(cdiRateUrl, (route) => route.fulfill({ json: cdi }));
  await page.goto('./#/empresas');

  const companies = page.getByRole('region', { name: 'Comparar empresas' });
  await companies.getByRole('searchbox', { name: 'Buscar empresa' }).fill('C&A MODAS');
  await companies.getByRole('button', { name: 'Ver cálculo de C&A MODAS S.A.' }).click();
  await companies.getByRole('link', { name: 'Abrir Valuation' }).click();

  const valuation = page.getByRole('region', { name: 'Valuation automático' });
  const picker = valuation.getByRole('combobox', { name: 'Companhia', exact: true });
  await expect(page).toHaveURL(/#\/valuation\?empresa=C%26A\+MODAS\+S\.A\.$/);
  await expect(picker).toHaveValue('C&A MODAS S.A.');
  await expect(valuation.getByRole('heading', { name: 'C&A MODAS S.A. · DCF' })).toBeVisible();
  await page.reload();
  await expect(picker).toHaveValue('C&A MODAS S.A.');

  await picker.selectOption('BRADSAÚDE S.A.');
  await expect(page).toHaveURL(/empresa=BRADSA%C3%9ADE\+S\.A\.$/);
  await page.goBack();
  await expect(page).toHaveURL(/#\/empresas$/);
  await page.goForward();
  await expect(picker).toHaveValue('BRADSAÚDE S.A.');

  await page.goto('./#/valuation?empresa=Companhia+fora+da+sele%C3%A7%C3%A3o');
  await expect(
    valuation.getByText('A companhia do link está fora da seleção atual.'),
  ).toBeVisible();
  await expect(picker).toHaveValue('');
  await picker.selectOption('C&A MODAS S.A.');
  await expect(valuation.getByText('A companhia do link está fora da seleção atual.')).toHaveCount(
    0,
  );
});

test('projeta DCF e DDM da DFP com taxas datadas e sem preencher premissas', async ({ page }) => {
  await page.route(ipcaRateUrl, (route) => route.fulfill({ json: ipca }));
  await page.route(cdiRateUrl, (route) => route.fulfill({ json: cdi }));
  await page.goto('./#/valuation');

  const panel = page.getByRole('region', { name: 'Valuation automático' });
  const select = panel.getByRole('combobox', { name: 'Companhia', exact: true });
  await expect(select).toHaveValue('');
  await expect(page.getByRole('button', { name: 'Calcular valuation' })).toBeHidden();
  await expect(page.locator('time[datetime="2025-10"]')).toHaveText('outubro de 2025');
  await expect(page.locator('time[datetime="2025-11-26"]')).toBeVisible();
  await panel.getByRole('searchbox', { name: 'Buscar companhia' }).fill('petroleo brasileiro');
  await select.selectOption('PETROLEO BRASILEIRO S.A. PETROBRAS');
  await expect(panel.getByRole('heading', { name: /PETROBRAS · DCF/ })).toBeVisible();
  await expect(panel.getByText(/R\$\s*69\.539\.080\.000/)).toBeVisible();
  await expect(panel.getByRole('link', { name: 'DFP na CVM' })).toBeVisible();
  await expect(panel.locator('time')).toHaveAttribute('datetime', '2025-12-31');
  await panel.getByText('Ver projeções anuais').click();
  const flows = panel.getByRole('table', { name: 'Fluxos da projeção automática' });
  await expect(flows.getByRole('row')).toHaveCount(11);
  await expect(flows.getByRole('row', { name: /^1 / })).toContainText(/72\.758\.739\.404/);

  await panel.getByRole('searchbox', { name: 'Buscar companhia' }).clear();
  await select.selectOption('AMBEV S.A.');
  await expect(panel.getByText(/D&A do fluxo separa a perda de valor/)).toBeVisible();
  await expect(panel.getByText(/R\$\s*17\.156\.177\.560/)).toBeVisible();
  await select.selectOption('TUPY S.A.');
  await expect(
    panel.getByRole('link', { name: 'CAPEX nas demonstrações auditadas · p. 23' }),
  ).toBeVisible();
  await select.selectOption('CYRELA BRAZIL REALTY S.A.EMPREEND E PART');
  await expect(
    panel.getByRole('link', { name: 'D&A nas demonstrações auditadas · p. 67' }),
  ).toBeVisible();
  await select.selectOption('C&A MODAS S.A.');
  await expect(panel.getByText(/D&A do fluxo exclui a parcela de direito de uso/)).toBeVisible();
  await select.selectOption('TUPY S.A.');
  await expect(
    panel.getByText('A perpetuidade exige um fluxo do exercício positivo.'),
  ).toBeVisible();
  await select.selectOption('ITAU UNIBANCO HOLDING S.A.');
  await expect(
    panel.getByRole('heading', { name: /ITAU UNIBANCO HOLDING S.A. · DDM/ }),
  ).toBeVisible();
  await expect(panel.getByText(/R\$\s*48\.299\.000\.000/)).toBeVisible();
  await expect(panel.getByText('Dívida líquida na DFP')).toHaveCount(0);
  await select.selectOption('BRADSAÚDE S.A.');
  await expect(panel.getByText(/Estimativa indisponível para o perímetro atual/)).toBeVisible();
  await expect(panel.getByText('Valor estimado do patrimônio')).toHaveCount(0);
});

test('recupera o IPCA e mantém a projeção sem perpetuidade quando CDI não supera IPCA', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.route(ipcaRateUrl, (route) => route.fulfill({ json: ipca }));
  await page.route(ipcaRateUrl, (route) => route.fulfill({ status: 503 }), { times: 1 });
  await page.route(recentRateUrl(ipcaRateUrl), (route) => route.fulfill({ status: 503 }));
  await page.route(cdiRateUrl, (route) =>
    route.fulfill({ json: [{ data: '26/11/2025', valor: '4.63' }] }),
  );
  await page.goto('./#/valuation');
  const panel = page.getByRole('region', { name: 'Valuation automático' });
  await panel
    .getByRole('combobox', { name: 'Companhia', exact: true })
    .selectOption('ITAU UNIBANCO HOLDING S.A.');
  await expect(panel.getByText('Valor estimado do patrimônio')).toHaveCount(0);
  await page.getByRole('button', { name: 'Atualizar IPCA' }).click();
  await expect(panel.getByText('A perpetuidade exige CDI superior ao IPCA.')).toBeVisible();
  await expect(panel.getByText('Valor presente dos dez anos')).toBeVisible();
  await expect(panel.getByText('Indisponível', { exact: true })).toHaveCount(2);
  await panel.getByText('Ver projeções anuais').click();
  await expect(panel.getByRole('table')).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});

test('avisa sobre CAPEX, capital de giro e patrimônio negativo sem esconder em painel', async ({
  page,
}) => {
  await page.route(ipcaRateUrl, (route) => route.fulfill({ json: ipca }));
  await page.route(cdiRateUrl, (route) => route.fulfill({ json: cdi }));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('./#/valuation');
  const panel = page.getByRole('region', { name: 'Valuation automático' });
  const select = panel.getByRole('combobox', { name: 'Companhia', exact: true });
  const open = async (company: string) => {
    await select.selectOption(company);
    await expect(panel.getByRole('heading', { name: company })).toBeVisible();
  };
  const coverage = panel.getByText(
    /^O CAPEX soma as compras de imobilizado, intangível, ativos de contrato/,
  );
  const lowCapex = panel.getByText(/^CAPEX baixo: .*A causa nesta empresa não foi confirmada\.$/);
  const workingCapital = panel.getByText(/^Capital de giro com peso alto/);

  for (const company of ['DIAGNOSTICOS DA AMERICA S.A.', 'JSL S.A.']) {
    await open(company);
    await expect(lowCapex).toBeVisible();
    await expect(coverage).toBeVisible();
  }
  await open('CPFL ENERGIA S.A.');
  await expect(panel.getByText(/^CAPEX alto: /)).toBeVisible();
  await expect(lowCapex).toHaveCount(0);
  await open('ISA ENERGIA BRASIL');
  await expect(panel.getByText(/^Obras de transmissão fora do CAPEX/)).toBeVisible();
  await expect(coverage).toBeVisible();
  await expect(lowCapex).toHaveCount(0);

  await open('PRINER SERVIÇOS INDUSTRIAIS S.A.');
  await expect(workingCapital).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  await open('WEG S.A.');
  await expect(workingCapital).toHaveCount(0);
  await expect(panel.getByText('Peso da perpetuidade no valor da firma')).toBeVisible();
  await expect(panel.getByText(/na data do balanço, 31\/12\/2025\..*minoritários/)).toBeVisible();

  await open('PRIO S.A.');
  await expect(
    panel.getByText(/^Patrimônio negativo: a dívida líquida supera o valor estimado da firma/),
  ).toBeVisible();
  await open('TUPY S.A.');
  await expect(panel.getByText('Peso da perpetuidade no valor da firma')).toHaveCount(0);
});

test('troca o CDI pelo custo do capital da companhia e volta', async ({ page }) => {
  await page.route(ipcaRateUrl, (route) => route.fulfill({ json: ipca }));
  await page.route(cdiRateUrl, (route) => route.fulfill({ json: cdi }));
  await page.goto('./#/valuation?empresa=WEG+S.A.');
  const panel = page.getByRole('region', { name: 'Valuation automático' });
  const rate = panel.getByRole('combobox', { name: 'Taxa de desconto' });
  const value = panel.locator('dt:text-is("Valor estimado do patrimônio") + dd');
  await expect(rate).toHaveValue('cdi');
  await expect(panel.getByText('CDI: 14,15% a.a.')).toBeVisible();
  const withCdi = (await value.textContent()) ?? '';
  await expect(panel.getByText(/^Com o WACC de 16,30%/)).toBeVisible();

  await rate.selectOption('wacc');
  await expect(page).toHaveURL(/empresa=WEG\+S\.A\.&desconto=wacc$/);
  await expect(panel.getByText('WACC: 16,30% a.a.')).toBeVisible();
  await expect(value).not.toHaveText(withCdi);
  await expect(panel.getByText(/^Com o CDI de 14,15%/)).toBeVisible();
  await expect(
    panel.getByRole('link', { name: 'Ver a conta do custo do capital' }),
  ).toHaveAttribute('href', /ficha\?empresa=WEG/);

  const company = panel.getByRole('combobox', { name: 'Companhia', exact: true });
  await company.selectOption('ITAU UNIBANCO HOLDING S.A.');
  await expect(panel.getByText('Custo do capital próprio: 19,79% a.a.')).toBeVisible();
  await company.selectOption('NATURA COSMÉTICOS S.A.');
  await expect(
    panel.getByText('Menos de 104 semanas de negociação para medir o beta.'),
  ).toBeVisible();
  await expect(panel.getByText('Valor estimado do patrimônio')).toHaveCount(0);

  await company.selectOption('WEG S.A.');
  await rate.selectOption('cdi');
  await expect(page).toHaveURL(/empresa=WEG\+S\.A\.$/);
  await expect(value).toHaveText(withCdi);
});

test('mantém o Valuation pelo CDI quando o custo do capital não carrega', async ({ page }) => {
  await page.route(ipcaRateUrl, (route) => route.fulfill({ json: ipca }));
  await page.route(cdiRateUrl, (route) => route.fulfill({ json: cdi }));
  await page.route('**/cost-of-capital-*.json', (route) => route.fulfill({ status: 500 }));
  await page.goto('./#/valuation?empresa=WEG+S.A.');
  const panel = page.getByRole('region', { name: 'Valuation automático' });
  await expect(panel.getByText('Valor estimado do patrimônio', { exact: true })).toBeVisible();
  await expect(panel.getByText('Com o WACC: Custo do capital indisponível.')).toBeVisible();
});

test('mostra o crescimento embutido no preço, da lista à companhia', async ({ page }) => {
  await page.route(ipcaRateUrl, (route) => route.fulfill({ json: ipca }));
  await page.route(cdiRateUrl, (route) => route.fulfill({ json: cdi }));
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
          marketCapBrl: 197_580_000_000,
          valuation: {
            metric: metric === 'ROIC' ? 'operatingYield' : 'earningsYield',
            value: 0.05,
            accounting: { referenceDate: '2025-12-31' },
            reason: null,
          },
        })),
      },
    }),
  );
  await page.goto('./#/valuation');
  const panel = page.getByRole('region', { name: 'Crescimento embutido no preço', exact: true });
  const table = panel.getByRole('table', { name: 'Crescimento embutido no preço' });
  await expect(table.getByRole('row', { name: /^WEG S\.A\./ })).toContainText('15,25%');
  await panel.getByText(/^Sem cálculo/).click();
  await expect(
    panel.getByText('O fluxo de caixa do exercício não é positivo.').first(),
  ).toBeVisible();

  await table.getByRole('link', { name: 'WEG S.A.' }).click();
  await expect(page).toHaveURL(/empresa=WEG\+S\.A\.$/);
  await expect(panel.getByText(/precisaria crescer 15,25% ao ano, para sempre/)).toBeVisible();
  await expect(panel.getByText(/^CAPEX alto\./)).toBeVisible();
  await expect(panel.getByText(/acima da inflação$/)).toBeVisible();
  await expect(table).toBeHidden();
});

test('mantém a estimativa quando faltam os valores de mercado', async ({ page }) => {
  await page.route(ipcaRateUrl, (route) => route.fulfill({ json: ipca }));
  await page.route(cdiRateUrl, (route) => route.fulfill({ json: cdi }));
  await page.goto('./#/valuation?empresa=WEG+S.A.');
  await expect(page.getByText('Os valores de mercado não estão disponíveis agora.')).toBeVisible();
  await expect(page.getByText('Valor estimado do patrimônio', { exact: true })).toBeVisible();
});
