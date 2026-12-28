import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import type { SectorMultiplesSnapshot, TrailingCompany } from '@moat/data-contracts';

const assets = JSON.parse(
  gunzipSync(readFileSync('tests/fixtures/annual-cvm-2025.json.gz')).toString('utf8'),
) as Record<string, unknown>;

/** Contas de 12 meses iguais às do exercício, como antes do primeiro ITR do ano seguinte. */
export function trailingFrom2025() {
  const { manifest, companies } = readCvm2025('cvm-sector-multiples') as SectorMultiplesSnapshot;
  return {
    manifest: {
      schemaVersion: '1.0.0',
      methodologyVersion: 'multiples-base-ltm.v1',
      asOf: manifest.asOf,
      baseYear: manifest.year,
      cutoffDate: '2026-12-31',
      generatedAt: manifest.generatedAt,
      source: manifest.source,
      archives: [],
    },
    companies: companies.map(({ filing, gaps, ...company }) => ({
      name: company.name,
      metric: company.metric,
      revenueBrl: company.revenueBrl,
      ebitBrl: company.ebitBrl,
      ebitdaBrl: company.ebitdaBrl,
      netIncomeBrl: company.netIncomeBrl,
      equityBrl: company.equityBrl,
      netDebtBrl: company.netDebtBrl,
      dividendsJcpBrl: company.dividendsJcpBrl,
      startDate: filing && `${manifest.year}-01-01`,
      filing: filing && {
        form: 'DFP' as const,
        referenceDate: filing.referenceDate,
        receivedAt: filing.receivedAt,
        version: filing.version,
        filingUrl: filing.filingUrl,
      },
      parts: {},
      restated: false,
      capital: null,
      capitalGap: null,
      gaps: Object.fromEntries(
        Object.entries(gaps).filter(([field]) => field !== 'returnRate' && field !== 'shares'),
      ),
    })),
  };
}

/** Contas de 2025 com o ITR de 30/09/2026 da WEG, copiado do lote público. */
export function trailingWithWeg() {
  const batch = trailingFrom2025();
  const weg = JSON.parse(
    readFileSync('tests/fixtures/weg-trailing-2026-09.json', 'utf8'),
  ) as TrailingCompany;
  return {
    ...batch,
    companies: batch.companies.map((company) => (company.name === weg.name ? weg : company)),
  };
}

/**
 * WEG com uma DFP de 2026 inventada para o teste: os valores são os de 30/09/2026 com outra data.
 * Representa quem entregou o balanço anual antes de a base inteira mudar de ano.
 */
export function trailingWithNewAnnual() {
  const batch = trailingWithWeg();
  return {
    ...batch,
    manifest: { ...batch.manifest, cutoffDate: '2027-02-26' },
    companies: batch.companies.map((company) =>
      company.filing?.form === 'ITR'
        ? {
            ...company,
            startDate: '2026-01-01',
            parts: {},
            filing: {
              ...company.filing,
              form: 'DFP' as const,
              referenceDate: '2026-12-31',
              receivedAt: '2027-02-24',
            },
            capital: company.capital && { ...company.capital, openingDate: '2025-12-31' },
          }
        : company,
    ),
  };
}

export function readCvm2025(name: string): unknown {
  if (!Object.hasOwn(assets, name)) throw new Error(`Fixture CVM ausente: ${name}.`);
  return structuredClone(assets[name]);
}
