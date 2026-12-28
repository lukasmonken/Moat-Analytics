import { expect, test } from '@playwright/test';
import { serveCvm2025 } from './annual-fixtures';

test('mostra o WACC na ficha com a conta aberta', async ({ page }) => {
  await serveCvm2025(page);
  await page.goto('./#/ficha?empresa=WEG+S.A.');
  const panel = page.getByRole('region', { name: 'Custo do capital' });
  await expect(panel).toContainText('A empresa rende mais do que o custo do capital.');
  await expect(panel).toContainText('16,30%');
  await panel.getByText('Ver a conta').click();
  const account = panel.getByRole('table', { name: 'Custo do capital de WEG S.A.' });
  await expect(account.getByRole('row')).toHaveCount(6);
  await expect(account.getByRole('row', { name: /^Custo do capital próprio/ })).toContainText(
    '11,78% + 0,62 × 7,47%',
  );

  // Em bancos, a conta para no custo do capital próprio.
  await page.goto('./#/ficha?empresa=ITAU+UNIBANCO+HOLDING+S.A.');
  await expect(panel).toContainText('19,79%');
  await expect(panel).not.toContainText('WACC');

  await page.goto('./#/ficha?empresa=NATURA+COSM%C3%89TICOS+S.A.');
  await expect(panel).toContainText('Menos de 104 semanas de negociação para medir o beta.');
  await expect(panel.getByText('Ver a conta')).toHaveCount(0);
});

test('filtra quem rende mais do que o custo do capital', async ({ page }) => {
  await serveCvm2025(page);
  await page.goto('./#/multiplos?visao=filtro');
  await page.getByRole('link', { name: 'Ver quem rende mais do que o custo do capital' }).click();
  await expect(page).toHaveURL(/condicao=excessReturn/);
  const table = page.getByRole('table', { name: 'Empresas que cumprem as condições' });
  await expect(table.getByRole('row', { name: /WEG S\.A\./ })).toContainText('+12,8');
  await expect(table.getByRole('row', { name: /VALE S\.A\./ })).toHaveCount(0);
  await expect(page.getByLabel('Valor (p.p.)')).toHaveValue('0');
});

test('mantém a ficha e o filtro sem o lote do custo do capital', async ({ page }) => {
  await serveCvm2025(page);
  await page.route('**/cost-of-capital-*.json', (route) => route.fulfill({ status: 500 }));
  await page.goto('./#/ficha?empresa=WEG+S.A.');
  await expect(page.getByRole('heading', { name: 'Contas', exact: true })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Custo do capital' })).toHaveCount(0);
  await page.goto('./#/multiplos?visao=filtro&condicao=beta:max:1');
  await expect(page.getByText('Nenhuma empresa cumpre todas as condições')).toBeVisible();
});
