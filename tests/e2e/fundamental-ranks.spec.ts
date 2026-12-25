import { expect, test } from '@playwright/test';
import { ipcaRateUrl } from '../../apps/web/src/shared/data-client/inflationRate';
import { cdiRateUrl } from '../../apps/web/src/shared/data-client/riskFreeRate';
import { parseCompanyDirectory } from '../../packages/data-contracts/src/company-directory';
import { readCvm2025, trailingFrom2025 } from '../fixtures/annual-cvm-2025';
import { serveCvm2025 } from './annual-fixtures';

test.beforeEach(async ({ page }) => {
  await page.route(ipcaRateUrl, (route) =>
    route.fulfill({ json: [{ data: '01/10/2025', valor: '4.63' }] }),
  );
  await page.route(cdiRateUrl, (route) =>
    route.fulfill({ json: [{ data: '26/11/2025', valor: '14.15' }] }),
  );
});

test('compara crescimento por grupo e permite ligar e desligar os dois filtros de dados', async ({
  page,
}) => {
  await serveCvm2025(page);
  await page.goto('./#/screener?ranking=fundamentos');
  const region = page.getByRole('region', { name: 'Rankings de fundamentos' });
  const ranking = region.getByLabel('Ranking', { exact: true });
  const company = region.getByLabel('Buscar companhia', { exact: true });
  const history = region.getByRole('checkbox', { name: /5 anos de histórico/ });
  const availability = region.getByRole('checkbox', { name: /indicadores indisponíveis/ });

  await expect(region.getByText(/calculada para [1-9]\d* empresas/)).toBeVisible();
  await expect(history).not.toBeChecked();
  await expect(availability).not.toBeChecked();
  await ranking.selectOption('leverage');
  await company.fill('Unipar');
  const unipar = region.getByRole('row', { name: /UNIPAR/ });
  await expect(unipar).toContainText('Indisponível');
  await history.check();
  await expect(unipar).toBeVisible();
  await availability.check();
  await expect(unipar).toHaveCount(0);
  await availability.uncheck();
  await expect(unipar).toBeVisible();
  await history.uncheck();
  await company.fill('Camil');
  const camil = region.getByRole('row', { name: /CAMIL/ });
  await expect(camil).toContainText('0/5');
  await history.check();
  await expect(camil).toHaveCount(0);
  await history.uncheck();

  await ranking.selectOption('growth');
  await company.fill('WEG');
  await expect(region.getByRole('columnheader', { name: 'NOPAT em 2021' })).toBeVisible();
  await expect(region.getByRole('columnheader', { name: 'NOPAT em 2025' })).toBeVisible();
  await expect(region.getByRole('row', { name: /WEG/ })).toContainText(/17,7\d%/);
  await company.fill('Itaú Unibanco');
  await region.getByLabel('Grupo do indicador').selectOption('ROE');
  await expect(
    region.getByRole('columnheader', { name: 'Lucro atribuível em 2025' }),
  ).toBeVisible();
  await expect(ranking.locator('option[value="accountingScore"]')).toHaveCount(0);
  await expect(region.getByRole('columnheader', { name: 'Z-score do fator' })).toBeVisible();
  await expect(region.getByRole('row', { name: /ITAU UNIBANCO/ })).toContainText('5/5');
  // Sem lote de mercado, Preço e Pontuação final ficam desativados com o motivo na opção.
  for (const value of ['price', 'score']) {
    const option = ranking.locator(`option[value="${value}"]`);
    await expect(option).toBeDisabled();
    await expect(option).toContainText('sem lote de mercado');
  }
  await expect(region.getByText(/Aguardando valor de mercado/)).toBeVisible();
  await expect(region.getByText(/calculada para 0 empresas/)).toHaveCount(0);
});

test('carrega um lote privado e calcula a pontuação final no site', async ({ page }) => {
  await serveCvm2025(page);
  await page.clock.setFixedTime(new Date('2026-12-03T14:00:00Z'));
  await page.goto('./#/screener?ranking=fundamentos');
  const region = page.getByRole('region', { name: 'Rankings de fundamentos' });
  const ranking = region.getByLabel('Ranking', { exact: true });
  const group = region.getByLabel('Grupo do indicador');
  const company = region.getByLabel('Buscar companhia', { exact: true });
  const file = region.getByLabel('Carregar lote de mercado', { exact: true });
  const directory = parseCompanyDirectory(readCvm2025('cvm-company-selection'));
  const marketYields = [
    ['WEG S.A.', 'operatingYield', 0.08],
    ['VALE S.A.', 'operatingYield', 0.04],
    ['BRADESPAR S.A.', 'operatingYield', 0.06],
    ['ITAU UNIBANCO HOLDING S.A.', 'earningsYield', 0.12],
    ['BB SEGURIDADE PARTICIPAÇÕES S.A.', 'earningsYield', 0.06],
  ] as const;

  await expect(ranking.locator('option[value="price"]')).toBeDisabled();
  await expect(region.getByText(/Aguardando valor de mercado/)).toBeVisible();
  await file.setInputFiles({
    name: 'latest.json',
    mimeType: 'application/json',
    buffer: Buffer.from(
      JSON.stringify({
        manifest: {
          schemaVersion: '1.0.0',
          valuationMethodologyVersion: 'market-yields-dfp.v1',
          selectionAsOf: directory.asOf,
          tradeDate: '2026-12-02',
          generatedAt: '2026-12-03T00:00:00Z',
        },
        companies: directory.companies.map((name) => {
          const sample = marketYields.find(([companyName]) => name === companyName);
          return {
            name,
            valuation: {
              metric: sample?.[1] ?? null,
              value: sample?.[2] ?? null,
              accounting: sample
                ? { referenceDate: name === 'BRADESPAR S.A.' ? '2023-12-31' : '2025-12-31' }
                : null,
              reason: sample ? null : 'Sem preço na amostra de teste.',
            },
          };
        }),
      }),
    ),
  });

  for (const example of [
    {
      group: 'ROIC',
      name: 'WEG S.A.',
      header: 'NOPAT/EV',
      price: '8,00%',
      zScore: '1,22',
      count: '6/6',
    },
    {
      group: 'ROE',
      name: 'ITAU UNIBANCO HOLDING S.A.',
      header: 'Earnings yield',
      price: '12,00%',
      zScore: '1,00',
      count: '3/3',
    },
  ]) {
    await group.selectOption(example.group);
    await company.fill(example.name);
    await ranking.selectOption('price');
    await expect(region.getByRole('columnheader', { name: example.header })).toBeVisible();
    await expect(region.locator('time[datetime="2026-12-02"]').first()).toHaveText('02/12/2026');
    const companyRow = region.getByRole('row', { name: example.name });
    await expect(companyRow.getByRole('cell').nth(1)).toHaveText(example.price);
    await expect(companyRow.getByRole('cell').nth(2)).toHaveText(example.zScore);
    await ranking.selectOption('score');
    await expect(region.getByRole('columnheader', { name: 'Pontuação final' })).toBeVisible();
    await expect(companyRow.getByRole('cell').nth(1)).toHaveText(/^-?\d+,\d{2}$/);
    await expect(companyRow.getByRole('cell').nth(2)).toHaveText(example.count);
  }

  await group.selectOption('ROIC');
  await ranking.selectOption('price');
  await company.fill('Bradespar');
  await expect(region.getByRole('row', { name: /BRADESPAR/ })).toContainText(
    'Preço com balanço de 2023. O ano comum é 2025.',
  );
  await company.fill('WEG S.A.');
  await expect(region.getByRole('row', { name: /WEG S\.A\./ })).not.toContainText(
    'Preço com balanço',
  );
  await region.getByRole('button', { name: 'Ver fatores de WEG S.A.' }).click();
  const factors = region.getByRole('table', { name: 'Fatores de WEG S.A.' });
  await expect(factors.getByRole('row', { name: /^NOPAT\/EV/ })).toContainText('8,00%');
  await expect(factors.getByRole('row', { name: /^Pontuação final/ })).toContainText(/\d,\d{2}/);
  await group.selectOption('ROE');
  await company.fill('ITAU UNIBANCO HOLDING S.A.');
  await ranking.selectOption('score');

  await file.setInputFiles({
    name: 'invalido.json',
    mimeType: 'application/json',
    buffer: Buffer.from('{'),
  });
  await expect(region.getByRole('alert')).toBeVisible();
  await expect(region.getByRole('row', { name: /ITAU UNIBANCO/ })).toContainText('3/3');
  await page.reload();
  await ranking.selectOption('score');
  await company.fill('WEG S.A.');
  await expect(region.getByRole('row', { name: /WEG S\.A\./ })).toContainText('6/6');
  await expect(region.locator('time[datetime="2026-12-02"]').first()).toHaveText('02/12/2026');
});

test('usa as contas de 12 meses e avisa quando elas não carregam', async ({ page }) => {
  await serveCvm2025(page);
  const trailing = trailingFrom2025();
  await page.route('**/cvm-trailing-accounts-*.json', (route) =>
    route.fulfill({
      json: {
        ...trailing,
        companies: trailing.companies.map((company) =>
          company.name === 'WEG S.A.' && company.filing
            ? {
                ...company,
                startDate: '2025-10-01',
                filing: {
                  ...company.filing,
                  form: 'ITR',
                  referenceDate: '2026-09-30',
                  receivedAt: '2026-10-21',
                },
                ebitBrl: 200,
                ebitdaBrl: 250,
                netDebtBrl: 500,
                capital: {
                  openingDate: '2025-09-30',
                  openingBrl: 900,
                  closingBrl: 1100,
                  openingFilingUrl: company.filing.filingUrl,
                },
              }
            : company,
        ),
      },
    }),
  );
  await page.goto('./#/screener?ranking=fundamentos');
  const region = page.getByRole('region', { name: 'Rankings de fundamentos' });
  const ranking = region.getByLabel('Ranking', { exact: true });
  const company = region.getByLabel('Buscar companhia', { exact: true });
  await expect(region.getByText(/usam os últimos 12 meses de cada empresa/)).toBeVisible();
  await ranking.selectOption('profitability');
  await expect(region.getByRole('columnheader', { name: 'ROIC de 12 meses' })).toBeVisible();
  await company.fill('WEG');
  const weg = region.getByRole('row', { name: /WEG/ });
  await expect(weg).toContainText('13,20%');
  await expect(weg).toContainText('12 meses até 30/09/2026');
  await company.fill('TOTVS');
  await expect(region.getByRole('row', { name: /TOTVS/ })).toContainText('Exercício de 2025');
  await ranking.selectOption('leverage');
  await company.fill('WEG');
  await expect(weg).toContainText('2,00×');

  await page.route('**/cvm-trailing-accounts-*.json', (route) => route.fulfill({ status: 500 }));
  await page.reload();
  await expect(region.getByText(/Todos os fatores usam o exercício de 2025/)).toBeVisible();
  await ranking.selectOption('profitability');
  await expect(region.getByRole('columnheader', { name: 'ROIC em 2025' })).toBeVisible();
});

test('abre pelos atalhos, combina faixas e inspeciona a evolução anual', async ({ page }) => {
  await serveCvm2025(page);
  await page.goto('./#/screener');
  const region = page.getByRole('region', { name: 'Rankings de fundamentos' });
  const shortcuts = region.getByRole('group', { name: 'Destaques dos rankings' });
  const company = region.getByLabel('Buscar companhia', { exact: true });
  const leverage = region.getByLabel('Faixa de dívida líquida/EBITDA');
  const reinvestment = region.getByLabel('Faixa de NOPAT/reinvestimento');
  await expect(shortcuts.getByRole('button', { name: /Pontuação contábil/ })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await shortcuts.getByRole('button', { name: /Crescimento/ }).click();
  await expect(region.getByLabel('Ranking', { exact: true })).toHaveValue('growth');
  await company.fill('WEG');
  await leverage.selectOption('negative');
  await reinvestment.selectOption('1-2');
  const weg = region.getByRole('button', { name: /Ver crescimento de WEG/ });
  await expect(weg).toBeVisible();
  await reinvestment.selectOption('2-3');
  await expect(weg).toHaveCount(0);
  await region.getByRole('button', { name: 'Limpar filtros' }).click();
  await expect(leverage).toHaveValue('all');
  await expect(reinvestment).toHaveValue('all');
  await company.fill('WEG');
  await weg.click();
  const panel = region.getByRole('region', { name: 'Crescimento de WEG S.A.' });
  await expect(panel).toBeVisible();
  await expect(panel.getByRole('row', { name: /2022/ })).toContainText('589.541.040');
  await expect(panel.getByRole('row', { name: /2022/ })).toContainText('21,48%');
  await expect(panel.getByRole('row', { name: /2025/ })).toContainText('5.279.169.060');
  await panel.getByRole('button', { name: 'Fechar diagnóstico' }).click();
  await expect(panel).toHaveCount(0);
  await expect(weg).toBeFocused();

  await region.getByLabel('Grupo do indicador').selectOption('ROE');
  await company.fill('BB Seguridade');
  await region.getByRole('button', { name: /Ver crescimento de BB SEGURIDADE/ }).click();
  const financial = region.getByRole('region', { name: /Crescimento de BB SEGURIDADE/ });
  await expect(financial.getByRole('table')).toBeVisible();
  await expect(financial.getByText(/Base inicial baixa/)).toBeVisible();
  await expect(financial.getByRole('row', { name: /2025/ })).toContainText('9.017.329.000');
  await financial.getByRole('link', { name: 'Abrir Valuation' }).click();
  await expect(
    page.getByRole('heading', { name: 'BB SEGURIDADE PARTICIPAÇÕES S.A. · DDM', exact: true }),
  ).toBeVisible();
});

test('compara companhias do mesmo grupo mesmo quando os filtros do ranking mudam', async ({
  page,
}) => {
  await serveCvm2025(page);
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto('./#/screener?ranking=fundamentos');
  const region = page.getByRole('region', { name: 'Rankings de fundamentos' });
  const openComparison = region.getByText('Comparar fundamentos', { exact: true });
  const first = region.getByLabel('Primeira companhia', { exact: true });
  const second = region.getByLabel('Segunda companhia', { exact: true });
  const comparison = region.getByRole('table', { name: 'Comparação de fundamentos' });
  const financial = 'BB SEGURIDADE PARTICIPAÇÕES S.A.';

  await expect(first).toBeHidden();
  await openComparison.click();
  await expect(first).toBeVisible();
  await expect(second).toBeDisabled();
  await expect(first.locator('option').filter({ hasText: financial })).toHaveCount(0);
  await first.selectOption({ label: 'WEG S.A.' });
  await expect(second.locator('option').filter({ hasText: 'WEG S.A.' })).toHaveCount(0);
  await second.selectOption({ label: 'VALE S.A.' });
  await expect(
    comparison.getByRole('columnheader', { name: 'WEG S.A.', exact: true }),
  ).toBeVisible();
  await expect(
    comparison.getByRole('columnheader', { name: 'VALE S.A.', exact: true }),
  ).toBeVisible();
  await expect(
    comparison.getByRole('link', { name: 'Abrir Valuation de VALE S.A.', exact: true }),
  ).toHaveAttribute('href', /#\/valuation\?empresa=VALE\+S\.A\.$/);
  const roic = comparison.getByRole('row', { name: /^ROIC\b/ });
  await expect(roic.getByRole('cell').nth(0)).toContainText('29,15%');
  await expect(roic.getByRole('cell').nth(0)).toContainText('Z-score');
  await expect(roic.getByRole('cell').nth(1)).toContainText('7,95%');
  const annualSources = comparison.getByRole('row', { name: /Balanço anual da CVM/ });
  await expect(annualSources.getByRole('link', { name: 'DFP de 2025' })).toHaveCount(2);
  const corporateFactors = ['Dívida líquida/EBITDA', 'NOPAT/reinvestimento', 'Drawdown do ROIC'];
  for (const factor of corporateFactors) {
    await expect(comparison.getByRole('rowheader', { name: factor })).toBeVisible();
  }
  const enterpriseYield = comparison.getByRole('row', { name: /^NOPAT\/EV/ });
  await expect(enterpriseYield.getByText('Indisponível', { exact: true })).toHaveCount(2);
  await expect(comparison.getByRole('rowheader', { name: 'Pontuação final' })).toBeVisible();

  await region.getByLabel('Buscar companhia', { exact: true }).fill('Camil');
  await region.getByLabel('Ranking', { exact: true }).selectOption('growth');
  const results = region.getByRole('region', { name: 'Resultados de fundamentos' });
  await expect(results.getByRole('row', { name: /CAMIL/ })).toBeVisible();
  await expect(results.getByRole('row', { name: /WEG|VALE/ })).toHaveCount(0);
  await expect(
    comparison.getByRole('columnheader', { name: 'WEG S.A.', exact: true }),
  ).toBeVisible();
  await expect(
    comparison.getByRole('columnheader', { name: 'VALE S.A.', exact: true }),
  ).toBeVisible();

  await region.getByLabel('Grupo do indicador').selectOption('ROE');
  await expect(comparison).toHaveCount(0);
  await expect(first).toBeHidden();
  await openComparison.click();
  await expect(first).toHaveValue('');
  await expect(second).toHaveValue('');
  await expect(first.locator('option').filter({ hasText: 'WEG S.A.' })).toHaveCount(0);
  await first.selectOption({ label: financial });
  await second.selectOption({ label: 'ITAU UNIBANCO HOLDING S.A.' });
  await expect(
    comparison.getByRole('columnheader', { name: financial, exact: true }),
  ).toBeVisible();
  const roe = comparison.getByRole('row', { name: /^ROE\b/ });
  await expect(roe.getByRole('cell').nth(0)).toContainText('89,81%');
  await expect(roe.getByRole('cell').nth(1)).toContainText('21,59%');
  await expect(roe.getByRole('cell').nth(1)).toContainText('Z-score');
  const earningsYield = comparison.getByRole('row', { name: /^Earnings yield/ });
  await expect(earningsYield.getByText('Indisponível', { exact: true })).toHaveCount(2);
  for (const factor of corporateFactors) {
    await expect(comparison.getByRole('rowheader', { name: factor })).toHaveCount(0);
  }

  await page.getByRole('button', { name: 'Ativar tema escuro' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(comparison).toBeVisible();
  const scroll = region.getByRole('region', { name: 'Comparação lado a lado' });
  expect(await scroll.evaluate(({ scrollWidth, clientWidth }) => scrollWidth > clientWidth)).toBe(
    true,
  );
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
  await comparison
    .getByRole('link', { name: 'Abrir Valuation de ITAU UNIBANCO HOLDING S.A.' })
    .click();
  await expect(
    page.getByRole('heading', { name: 'ITAU UNIBANCO HOLDING S.A. · DDM', exact: true }),
  ).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
});

test('abre os fatores de uma empresa pelo teclado e mostra os motivos', async ({ page }) => {
  await serveCvm2025(page);
  await page.goto('./#/screener');
  const region = page.getByRole('region', { name: 'Rankings de fundamentos' });
  const company = region.getByLabel('Buscar companhia', { exact: true });
  const ranking = region.getByLabel('Ranking', { exact: true });
  await company.fill('C&A');
  const trigger = region.getByRole('button', { name: 'Ver fatores de C&A MODAS S.A.' });
  await trigger.focus();
  await page.keyboard.press('Enter');
  const panel = region.getByRole('region', { name: 'Fatores de C&A MODAS S.A.' });
  await expect(panel).toBeFocused();
  const factors = panel.getByRole('table');
  for (const factor of [
    'ROIC',
    'Crescimento anualizado do NOPAT',
    'NOPAT/reinvestimento',
    'Dívida líquida/EBITDA',
    'Drawdown do ROIC',
  ]) {
    await expect(
      factors
        .getByRole('row')
        .filter({ has: page.getByRole('rowheader', { name: factor }) })
        .getByRole('cell')
        .nth(1)
        .first(),
    ).toHaveText(/^-?\d+,\d{2}$/);
  }
  await panel.getByRole('button', { name: 'Fechar fatores' }).click();
  await expect(panel).toHaveCount(0);
  await expect(trigger).toBeFocused();

  await company.fill('Unipar');
  const unipar = region.getByRole('row', { name: /UNIPAR/ });
  await expect(unipar).toContainText('Falta: Dívida líquida/EBITDA.');
  await ranking.selectOption('leverage');
  await expect(unipar).toContainText(/Indisponível.*depreciação e amortização/);
  await region.getByRole('button', { name: /Ver fatores de UNIPAR/ }).click();
  await expect(
    region.getByRole('table', { name: /Fatores de UNIPAR/ }).getByRole('row', { name: /^Dívida/ }),
  ).toContainText(/Indisponível.*depreciação e amortização/);
  await company.fill('LWSA');
  await expect(region.getByRole('row', { name: /LWSA/ })).toContainText(
    /Não se aplica.*EBITDA estimado não positivo/,
  );
  await ranking.selectOption('risk');
  await company.fill('VALE S.A.');
  await expect(region.getByRole('row', { name: /^\S+ Ver fatores de VALE S\.A\./ })).toContainText(
    /Indisponível\s*4 de 5 exercícios\. 2021: A conta BPA 1 diverge/,
  );
  await region.getByLabel('Grupo do indicador').selectOption('ROE');
  await company.fill('Itaú Unibanco');
  await region.getByRole('button', { name: /Ver fatores de ITAU UNIBANCO/ }).click();
  await expect(
    region
      .getByRole('table', { name: /Fatores de ITAU UNIBANCO/ })
      .getByRole('row', { name: /^NOPAT\/reinvestimento/ }),
  ).toContainText('Não se aplica');
});

test('avisa sobre o CAPEX parcial e deixa a Bradsaúde fora do ranking', async ({ page }) => {
  await serveCvm2025(page);
  await page.goto('./#/screener');
  const region = page.getByRole('region', { name: 'Rankings de fundamentos' });
  const company = region.getByLabel('Buscar companhia', { exact: true });
  const flag = 'CAPEX abaixo de 35% da depreciação e amortização.';
  await region.getByLabel('Ranking', { exact: true }).selectOption('moat');
  await expect(region.getByText(/A causa em cada empresa não foi confirmada/)).toBeVisible();
  for (const name of ['DIAGNOSTICOS DA AMERICA S.A.', 'JSL S.A.']) {
    await company.fill(name);
    await expect(region.getByRole('row', { name })).toContainText(flag);
  }
  await company.fill('ISA Energia');
  await expect(region.getByRole('row', { name: /ISA ENERGIA/ })).toBeVisible();
  await expect(region.getByRole('row', { name: /ISA ENERGIA/ })).not.toContainText(flag);
  await expect(region.getByRole('row', { name: /ISA ENERGIA/ })).toContainText(
    'Obras de transmissão fora do CAPEX',
  );
  await expect(region.getByText(/^O CAPEX do fator NOPAT/)).toBeVisible();

  await region.getByLabel('Grupo do indicador').selectOption('ROE');
  await expect(region.getByText(/^O CAPEX do fator NOPAT/)).toHaveCount(0);
  await company.fill('');
  await expect(region.getByRole('row', { name: /BRADSAÚDE/ })).toHaveCount(0);
  await expect(region.getByText(/BRADSAÚDE S\.A\. fica fora dos rankings/)).toContainText(
    'reflete a Odontoprev',
  );
});

test('mantém a posição do ranking ao buscar por nome', async ({ page }) => {
  await serveCvm2025(page);
  await page.goto('./#/screener');
  const region = page.getByRole('region', { name: 'Rankings de fundamentos' });
  const company = region.getByLabel('Buscar companhia', { exact: true });
  const rows = region.getByRole('table', { name: /^Ranking de/ }).locator('tbody tr');
  await region.getByLabel('Ranking', { exact: true }).selectOption('profitability');
  const eighth = rows.nth(7);
  const name = await eighth.getByRole('button').innerText();
  const position = await eighth.locator('td, th').first().innerText();
  expect(position).toMatch(/^8/);
  await company.fill(name);
  await expect(rows).toHaveCount(1);
  await expect(rows.first().locator('td, th').first()).toHaveText(position);
});

test('explica as cotas do FIDC na dívida da Quero-Quero', async ({ page }) => {
  await serveCvm2025(page);
  await page.goto('./#/screener');
  const region = page.getByRole('region', { name: 'Rankings de fundamentos' });
  await region.getByLabel('Ranking', { exact: true }).selectOption('leverage');
  await region.getByLabel('Buscar companhia', { exact: true }).fill('Quero');
  const row = region.getByRole('row', { name: /QUERO QUERO/ });
  await expect(row).toContainText('0,95×');
  await row.getByRole('button', { name: /^Dívida ajustada/ }).click();
  await expect(row.getByText(/cotas seniores do FIDC Verdecard/)).toBeVisible();
  await page.keyboard.press('Escape');
  await row.getByRole('button', { name: /Ver fatores/ }).click();
  await expect(
    region.locator('.growth-detail__flag').getByText(/cotas seniores do FIDC Verdecard/),
  ).toBeVisible();
});

test('aponta o resultado da busca no outro grupo', async ({ page }) => {
  await serveCvm2025(page);
  await page.goto('./#/screener');
  const region = page.getByRole('region', { name: 'Rankings de fundamentos' });
  const company = region.getByLabel('Buscar companhia', { exact: true });
  await region.getByLabel('Grupo do indicador').selectOption('ROE');
  await company.fill('petrobras');
  await expect(region.getByText('Nenhuma companhia encontrada')).toBeVisible();
  await expect(region.getByText(/1 resultado no grupo de ROIC: PETROLEO BRASILEIRO/)).toBeVisible();
  await region.getByRole('checkbox', { name: /5 anos de histórico/ }).check();
  await region.getByRole('button', { name: 'Ver no grupo de ROIC' }).click();
  await expect(region.getByLabel('Grupo do indicador')).toHaveValue('ROIC');
  await expect(company).toHaveValue('petrobras');
  await expect(region.getByRole('row', { name: /PETROBRAS/ })).toBeVisible();
  await company.fill('Banco do Brasil');
  await expect(region.getByText(/1 resultado no grupo de ROE: BCO BRASIL/)).toBeVisible();
  await company.fill('Smart Fit');
  await expect(region.getByRole('row', { name: /SMARTFIT/ })).toBeVisible();
});

test('avisa quando o lote salvo pertence a outra seleção', async ({ page }) => {
  await serveCvm2025(page);
  await page.addInitScript(() => {
    window.localStorage.setItem(
      'moat-market-yields-v1',
      JSON.stringify({
        manifest: {
          schemaVersion: '1.0.0',
          valuationMethodologyVersion: 'market-yields-dfp.v1',
          tradeDate: '2026-01-16',
          selectionAsOf: '2026-01-15',
        },
        companies: [
          {
            name: 'WEG S.A.',
            valuation: { metric: null, value: null, accounting: null, reason: 'Teste.' },
          },
        ],
      }),
    );
  });
  await page.goto('./#/screener');
  const region = page.getByRole('region', { name: 'Rankings de fundamentos' });
  const notice = region.getByText(
    /lote de mercado é de outra seleção de empresas, de 15\/01\/2026/,
  );
  await expect(notice).toBeVisible();
  await region.getByRole('button', { name: 'Remover lote salvo' }).click();
  await expect(notice).toHaveCount(0);
});

test('não destaca empresa sem queda no menor drawdown do ROIC', async ({ page }) => {
  await serveCvm2025(page);
  await page.goto('./#/screener');
  const highlight = page
    .getByRole('group', { name: 'Destaques dos rankings' })
    .getByRole('button', { name: /Menor drawdown do ROIC/ });
  await expect(highlight).toContainText('com queda no período');
  await expect(highlight).toContainText(/\d p\.p\./);
  await expect(highlight.getByText(/^0,00/)).toHaveCount(0);
});
