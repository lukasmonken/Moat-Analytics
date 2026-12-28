import { readFileSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { readCvm2025, trailingFrom2025 } from '../fixtures/annual-cvm-2025';

const assets = [
  'cvm-company-selection',
  'cvm-sector-comparison',
  'cvm-sector-roic',
  'cvm-sector-leverage',
  'cvm-sector-reinvestment',
  'cvm-sector-margins',
  'cvm-sector-multiples',
];

interface CompanyBatch {
  companies: { name: string }[];
}

const allosRecords = JSON.parse(readFileSync('tests/fixtures/allos-2025.json', 'utf8')) as Record<
  string,
  CompanyBatch['companies'][number]
>;

/** Referência de 2025 com os registros revisados da Allos, que `change` pode alterar. */
export async function serveAllos2025(
  page: Page,
  change: (company: object, asset: string) => void = () => undefined,
) {
  await serveCvm2025(page);
  for (const [name, record] of Object.entries(allosRecords)) {
    const allos = structuredClone(record);
    change(allos, name);
    const batch = readCvm2025(name) as CompanyBatch;
    batch.companies = batch.companies.map((entry) => (entry.name === allos.name ? allos : entry));
    await page.route(`**/${name}-*.json`, (route) => route.fulfill({ json: batch }));
  }
}

export async function serveCvm2025(page: Page) {
  // Os preços mudam todo dia. Sem o lote, a página pede o preço a quem visita.
  await page.route('**/market-prices-*.json', (route) => route.fulfill({ status: 404 }));
  await page.route('**/cvm-trailing-accounts-*.json', (route) =>
    route.fulfill({ json: trailingFrom2025() }),
  );
  await page.route('**/cvm-quarterly-results-*.json', (route) =>
    route.fulfill({ path: 'tests/fixtures/quarterly-results-2026-09.json' }),
  );
  await page.route('**/cvm-company-history-*.json', (route) =>
    route.fulfill({ path: 'tests/fixtures/company-history-2026-09.json' }),
  );
  await page.route('**/cvm-latest-results-*.json', (route) =>
    route.fulfill({ path: 'tests/fixtures/latest-results-2026-09.json' }),
  );
  await page.route('**/cost-of-capital-*.json', (route) =>
    route.fulfill({ path: 'tests/fixtures/cost-of-capital-2026-12.json' }),
  );
  for (const name of assets) {
    await page.route(`**/${name}-*.json`, (route) => route.fulfill({ json: readCvm2025(name) }));
  }
}
