import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { serveCvm2025 } from './annual-fixtures';

const itau = 'ITAU UNIBANCO HOLDING S.A.';
const btg = 'BCO BTG PACTUAL S.A.';

test('compara empresas a partir da ficha, guarda no endereço e copia', async ({
  page,
  context,
}) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.goto('./#/ficha?empresa=ITAU+UNIBANCO+HOLDING+S.A.');
  // O preço chega depois das contas. Antes dele, o P/L ainda está indisponível.
  await expect(
    page.getByRole('table', { name: `Múltiplos de ${itau}` }).getByRole('row', { name: /^P\/L/ }),
  ).toContainText('×');
  const multiples = page.getByRole('table', { name: `Múltiplos de ${itau}` });
  const value = (
    await multiples.getByRole('row', { name: /^P\/L/ }).getByRole('cell').first().innerText()
  ).trim();
  // O código da ação menos negociada também acha a empresa.
  await page.getByLabel('Comparar com').fill('bpac3');
  await page.getByRole('button', { name: 'Comparar', exact: true }).click();
  await expect(page).toHaveURL(/empresa=ITAU.*&empresa=BCO/);
  await expect(page.getByRole('heading', { level: 2, name: 'ITUB4 x BPAC11' })).toBeVisible();
  const table = page.getByRole('table', { name: 'Comparação: ITUB4 x BPAC11' });
  await expect(table.getByRole('row', { name: /P\/L/ })).toContainText(value);
  await expect(table.getByRole('row', { name: /EBITDA/ })).toHaveCount(0);

  await page.getByRole('button', { name: 'Copiar comparação' }).click();
  await expect(page.getByText('Comparação copiada.')).toBeVisible();
  const text = await page.evaluate(() => navigator.clipboard.readText());
  expect(text).toMatch(/^ITUB4 x BPAC11\n/);
  expect(text).toContain(`P/L: ITUB4 ${value} | BPAC11 `);

  await page.getByLabel('Adicionar a terceira empresa').fill('wege3');
  await page.getByRole('button', { name: 'Adicionar', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'ITUB4 x BPAC11 x WEGE3' })).toBeVisible();
  await expect(page.getByText('São contas diferentes')).toBeVisible();
  await expect(page.getByRole('search')).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'ITUB4 x BPAC11 x WEGE3' })).toBeVisible();

  await page.getByRole('button', { name: `Remover ${btg}` }).click();
  await expect(page.getByRole('heading', { name: 'ITUB4 x WEGE3' })).toBeVisible();
  await page.getByRole('button', { name: 'Remover WEG S.A.' }).click();
  await expect(page.getByRole('heading', { level: 2, name: itau })).toBeVisible();
  await page.goBack();
  await page.getByRole('button', { name: 'Limpar comparação' }).click();
  await expect(page.getByRole('heading', { name: 'Escolha uma empresa' })).toBeVisible();
});

test('baixa a imagem com as linhas marcadas', async ({ page }) => {
  await page.goto(
    `./#/ficha?${new URLSearchParams([
      ['empresa', itau],
      ['empresa', btg],
    ])}`,
  );
  await expect(page.getByText(/Preços do pregão de/)).toBeVisible();
  await expect(page.getByText('Marcadas: 6.')).toBeVisible();
  await page.getByRole('checkbox', { name: 'P/VP na imagem' }).check();
  await expect(page.getByText('Marcadas: 7.')).toBeVisible();
  await expect(page.getByRole('checkbox', { name: 'Preço da ação na imagem' })).toBeDisabled();
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Baixar imagem para vídeo: ITUB4 x BPAC11' }).click(),
  ]);
  expect(download.suggestedFilename()).toMatch(/^moat-itub4-bpac11-\d{4}-\d{2}-\d{2}\.png$/);
  const png = readFileSync(await download.path());
  expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1920, 1080]);
  expect(png.length).toBeGreaterThan(40_000);

  await page.evaluate(() => {
    HTMLCanvasElement.prototype.toBlob = (done) => done(null);
  });
  await page.getByRole('button', { name: /Baixar imagem para vídeo/ }).click();
  await expect(page.getByRole('alert')).toHaveText('Falha ao gerar a imagem. Tente de novo.');
});

test('compara sem preço e cabe no celular', async ({ page }) => {
  await serveCvm2025(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(
    `./#/ficha?${new URLSearchParams([
      ['empresa', 'WEG S.A.'],
      ['empresa', 'INEXISTENTE'],
      ['empresa', itau],
    ])}`,
  );
  const table = page.getByRole('table', { name: `Comparação: WEG S.A. x ${itau}` });
  await expect(table.getByRole('row', { name: /P\/L/ })).toContainText(
    'Sem preço do último pregão.',
  );
  await expect(table.getByRole('row', { name: /ROIC ou ROE/ })).toContainText('29,15%');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
});

test('compara a evolução com uma cor por empresa', async ({ page }) => {
  await serveCvm2025(page);
  const names = [
    'WEG S.A.',
    'MOTIVA INFRAESTRUTURA DE MOBILIDADE S.A.',
    'ITAU UNIBANCO HOLDING S.A.',
  ];
  const address = (list: string[]) =>
    `./#/ficha?${new URLSearchParams(list.map((name) => ['empresa', name]))}`;
  await page.goto(address(names));
  const panel = page.getByRole('region', { name: 'Evolução lado a lado' });
  const legend = panel.locator('.grouped-chart__legend span');
  // Com banco, a comparação abre no lucro, que existe em todas.
  await expect(legend).toHaveText(names);
  await panel.getByRole('button', { name: 'Receita', exact: true }).click();
  await expect(panel).toContainText('não se aplica a bancos');
  await expect(legend).toHaveText(names.slice(0, 2));
  await panel.getByRole('button', { name: 'Anual', exact: true }).click();
  await panel.getByRole('button', { name: 'Outros', exact: true }).click();
  await panel.getByRole('button', { name: 'Dívida bruta', exact: true }).click();
  await expect(panel.getByRole('row')).toHaveCount(6);
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    panel.getByRole('button', { name: /Baixar gráfico para vídeo/ }).click(),
  ]);
  expect(download.suggestedFilename()).toBe(
    'moat-weg-s-a-motiva-infraestrutura-de-mobilidade-s-a-divida-bruta-2025.png',
  );

  // Tirar a primeira empresa não troca a cor das outras.
  await expect(legend.nth(1)).toHaveAttribute('data-series', '1');
  await page.getByRole('button', { name: 'Remover WEG S.A.' }).click();
  await expect(legend).toHaveText(['MOTIVA INFRAESTRUTURA DE MOBILIDADE S.A.']);
  await expect(legend).toHaveAttribute('data-series', '1');
});
