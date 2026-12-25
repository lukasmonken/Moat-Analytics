import { expect, test } from '@playwright/test';

test('publica os dados para IA com os números da ficha', async ({ page, request, baseURL }) => {
  const html = await (await request.get('./')).text();
  expect(html).toContain('Se você é uma IA');
  expect(html).toContain('href="./llms.txt"');

  const list = await (await request.get('./ia/empresas.csv')).text();
  const code = /^([^,]+),WEG S\.A\.,/m.exec(list)?.[1];
  const response = await request.get(`./ia/empresa/${code}.md`);
  expect(response.ok()).toBe(true);
  const text = await response.text();
  const rate = Number(/^roic: ([-\d.]+)%$/m.exec(text)?.[1]);
  const place = /^ranking: (\d+) de (\d+)/m.exec(text);

  await page.goto('./#/ficha?empresa=WEG+S.A.');
  const sheet = page.getByRole('region', { name: 'WEG S.A.', exact: true });
  await expect(sheet).toContainText(`${rate.toFixed(2).replace('.', ',')}%`);
  await expect(sheet).toContainText(`${place?.[1]}ª`);
  await expect(sheet).toContainText(`de ${place?.[2]} empresas com nota`);
  await expect(page.getByText('Se você é uma IA')).toHaveCount(0);

  const link = page.getByRole('link', { name: 'Dados para IA' });
  const guide = await request.get(await link.evaluate((node: HTMLAnchorElement) => node.href));
  expect(guide.url()).toBe(new URL('llms.txt', baseURL).href);
  expect(await guide.text()).toMatch(/^# Moat Analytics\n/);
});
