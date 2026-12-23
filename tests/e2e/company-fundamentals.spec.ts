import type { SectorLeverageSnapshot, SectorRoicSnapshot } from '@moat/data-contracts';
import { expect, test } from '@playwright/test';
import { serveCvm2025 } from './annual-fixtures';

test('filtra endividamento e reinvestimento e exibe margens só para empresas de ROIC', async ({
  page,
}) => {
  await serveCvm2025(page);
  await page.goto('./#/empresas');
  const region = page.getByRole('region', { name: 'Comparar empresas' });
  const search = region.getByLabel('Buscar empresa', { exact: true });
  const leverage = region.getByLabel('Faixa de dívida líquida/EBITDA');
  const moat = region.getByLabel('Faixa de NOPAT/reinvestimento');
  await search.fill('WEG');
  const weg = region.getByRole('row', { name: /WEG S.A./ });
  await expect(weg).toContainText('-0,19×');
  await expect(weg).toContainText('1,28×');
  await expect(leverage).toHaveValue('all');
  await leverage.selectOption('0-1');
  await expect(weg).toHaveCount(0);
  await leverage.selectOption('negative');
  await expect(weg).toBeVisible();
  await moat.selectOption('2-3');
  await expect(weg).toHaveCount(0);
  await moat.selectOption('1-2');
  await expect(weg).toBeVisible();

  await weg.getByRole('button', { name: /Ver cálculo/ }).click();
  const margins = region.getByRole('region', { name: 'Margens de 2025' });
  await expect(margins).toContainText('Margem bruta33,53%');
  await expect(margins).toContainText('Margem operacional19,60%');
  await expect(margins).toContainText('Margem líquida16,61%');

  await region.getByLabel('Exercício', { exact: true }).selectOption('2024');
  await expect(leverage).toHaveCount(0);
  await expect(moat).toHaveCount(0);
  await expect(weg).toBeVisible();

  await region.getByLabel('Exercício', { exact: true }).selectOption('2025');
  await expect(leverage).toHaveValue('negative');
  await expect(moat).toHaveValue('1-2');
  await search.fill('Camil');
  const camil = region.getByRole('row', { name: /CAMIL ALIMENTOS/ });
  await expect(camil).toHaveCount(0);
  await leverage.selectOption('unavailable');
  await moat.selectOption('unavailable');
  await expect(camil).toBeVisible();

  await region.getByLabel('Indicador', { exact: true }).selectOption('ROE');
  await expect(leverage).toHaveCount(0);
  await expect(moat).toHaveCount(0);
  await search.fill('Itaú Unibanco');
  await region.getByRole('button', { name: /Ver cálculo de ITAU UNIBANCO/ }).click();
  await expect(margins).toHaveCount(0);
});

for (const width of [1440, 390]) {
  test(`abre o detalhe pelo nome da empresa sem rolar a tabela em ${width}px`, async ({ page }) => {
    await serveCvm2025(page);
    await page.setViewportSize({ width, height: 900 });
    await page.goto('./#/empresas');
    const region = page.getByRole('region', { name: 'Comparar empresas' });
    await region.getByLabel('Buscar empresa', { exact: true }).fill('WEG');
    const control = region.getByRole('button', { name: 'Ver cálculo de WEG S.A.', exact: true });
    const area = await region
      .getByRole('region', { name: 'Resultados das empresas' })
      .boundingBox();
    const box = await control.boundingBox();
    if (!area || !box) throw new Error('Controle fora da página.');
    expect(box.x).toBeGreaterThanOrEqual(area.x);
    expect(box.x + box.width).toBeLessThanOrEqual(area.x + area.width);

    await control.focus();
    await page.keyboard.press('Enter');
    await expect(control).toHaveAttribute('aria-expanded', 'true');
    await expect(region.getByRole('region', { name: 'WEG S.A. · 2025' })).toBeFocused();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    ).toBe(true);
  });
}

test('mostra os cinco exercícios de uma empresa sozinha com as lacunas explicadas', async ({
  page,
}) => {
  await serveCvm2025(page);
  await page.goto('./#/empresas');
  const region = page.getByRole('region', { name: 'Comparar empresas' });
  await region.getByLabel('Buscar empresa', { exact: true }).fill('WEG');
  await region.getByRole('button', { name: 'Ver cálculo de WEG S.A.' }).click();
  const annual = region.getByRole('table', { name: 'ROIC anual de WEG S.A.' });
  await expect(annual.locator('tbody').getByRole('row')).toHaveCount(5);
  await expect(annual.getByRole('row', { name: /^2025/ })).toContainText(/29,15\s*%/);
  await expect(annual).not.toContainText('CDI');

  await region.getByText('Comparar histórico', { exact: true }).click();
  await region.getByLabel('Primeira empresa').selectOption('VALE S.A.');
  const history = region.getByRole('table', { name: 'Histórico de ROIC' });
  await expect(history.locator('tbody').getByRole('row')).toHaveCount(5);
  await expect(history.getByRole('row', { name: /^2025/ })).toContainText(/7,95\s*%/);
  await expect(history.getByRole('row', { name: /^2021/ })).toContainText(/Indisponível.+/s);
});

test('calcula a Allos com a dívida confirmada na nota auditada', async ({ page }) => {
  await page.goto('./#/empresas');
  const region = page.getByRole('region', { name: 'Comparar empresas' });
  await region.getByLabel('Buscar empresa', { exact: true }).fill('Allos');
  const allos = region.getByRole('row', { name: /ALLOS S\.A\./ });
  await expect(allos).toContainText('5,02%');
  await expect(allos).toContainText('2,68×');
  await region.getByRole('button', { name: 'Ver cálculo de ALLOS S.A.' }).click();
  const accounts = region.getByRole('table', { name: 'Contas do capital investido' });
  await expect(accounts.getByRole('row', { name: /^Empréstimos/ })).toContainText(
    /6\.645\.024\.000,00.*5\.879\.310\.000,00/,
  );
  await expect(region.getByText(/Dívida zero nas contas/)).toHaveCount(0);
});

test('mostra o motivo de um dado em revisão nos cinco exercícios', async ({ page }) => {
  const reason = 'As contas de empréstimos da DFP somam zero. Dado em revisão.';
  await page.route('**/cvm-sector-roic-*.json', async (route) => {
    const response = await route.fetch();
    const batch = (await response.json()) as SectorRoicSnapshot;
    const allos = batch.companies.find(({ name }) => name === 'ALLOS S.A.');
    for (const observation of allos?.observations ?? [])
      Object.assign(observation, { roic: null, inputs: null, reason });
    await route.fulfill({ response, json: batch });
  });
  for (const file of ['leverage', 'reinvestment']) {
    await page.route(`**/cvm-sector-${file}-*.json`, async (route) => {
      const response = await route.fetch();
      const batch = (await response.json()) as SectorLeverageSnapshot;
      const allos = batch.companies.find(({ name }) => name === 'ALLOS S.A.');
      if (allos) Object.assign(allos, { value: null, inputs: null, reason });
      await route.fulfill({ response, json: batch });
    });
  }
  await page.goto('./#/empresas');
  const region = page.getByRole('region', { name: 'Comparar empresas' });
  await region.getByLabel('Buscar empresa', { exact: true }).fill('Allos');
  const allos = region.getByRole('row', { name: /ALLOS S\.A\./ });
  await expect(allos).toContainText('Indisponível');
  await expect(allos.getByText(/Dado em revisão/).first()).toBeVisible();
  await region.getByRole('button', { name: 'Ver cálculo de ALLOS S.A.' }).click();
  const annual = region.getByRole('table', { name: 'ROIC anual de ALLOS S.A.' });
  await expect(annual.getByText(/Dado em revisão/)).toHaveCount(5);
  await expect(region.getByRole('region', { name: /Outros indicadores/ })).toContainText(
    /Dívida líquida\/EBITDA\s*Indisponível/,
  );
  const details = region.getByRole('region', { name: 'ALLOS S.A. · 2025' });
  await expect(details.getByRole('paragraph').filter({ hasText: 'Dado em revisão' })).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
});

test('informa dívida zero nas contas de empréstimos da DFP', async ({ page }) => {
  await page.goto('./#/empresas');
  const region = page.getByRole('region', { name: 'Comparar empresas' });
  const search = region.getByLabel('Buscar empresa', { exact: true });
  const note = region.getByText(/Dívida zero nas contas de empréstimos da DFP/);
  for (const [term, name, text] of [
    ['Méliuz', 'MÉLIUZ S.A.', 'Dívida zero nas contas de empréstimos da DFP.'],
    [
      'Bemobi',
      'BEMOBI MOBILE TECH S.A.',
      'Dívida zero nas contas de empréstimos da DFP na abertura.',
    ],
  ] as const) {
    await search.fill(term);
    await region.getByRole('button', { name: `Ver cálculo de ${name}` }).click();
    await expect(note).toHaveText(text);
  }
  await search.fill('WEG');
  await region.getByRole('button', { name: 'Ver cálculo de WEG S.A.' }).click();
  await expect(region.getByText('Capital investido médio')).toBeVisible();
  await expect(note).toHaveCount(0);
});
