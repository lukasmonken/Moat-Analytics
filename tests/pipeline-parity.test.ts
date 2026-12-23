import { readFileSync } from 'node:fs';
import { parseSectorRoicComparison } from '@moat/data-contracts';
import { describe, expect, it } from 'vitest';
import { readCvm2025 } from './fixtures/annual-cvm-2025';

const read = (path: string) => readFileSync(path, 'utf8');
const pipeline = (name: string) => read(`apps/pipeline/src/moat_cvm/${name}.py`);
const contract = read('packages/data-contracts/src/sector-comparison.ts');

/** Endereços de um trecho em Python, com as strings adjacentes unidas. */
function urls(source: string) {
  return [...source.replaceAll(/"\s*\n\s*"/g, '').matchAll(/"(https:[^"]+)"/g)].map(
    ([, url]) => url,
  );
}

describe('Paridade entre o pipeline e o site', () => {
  it('usa a mesma alíquota no cálculo e na validação do lote', () => {
    const rate = Number(/^ROIC_TAX = Decimal\("([\d.]+)"\)$/m.exec(pipeline('quality'))?.[1]);
    const batch = readCvm2025('cvm-sector-roic') as { manifest: object };
    const withRate = (taxRate: number) => ({ ...batch, manifest: { ...batch.manifest, taxRate } });
    expect(() => parseSectorRoicComparison(withRate(rate))).not.toThrow();
    expect(() => parseSectorRoicComparison(withRate(rate + 0.01))).toThrow();
  });

  it('aceita no site os mesmos documentos revisados no pipeline', () => {
    const individual =
      /^INDIVIDUAL_FILINGS = \{[\s\S]*?^\}/m.exec(pipeline('sector_roic'))?.[0] ?? '';
    const listed = /const individualFilingDocuments = new Map\([\s\S]*?^\]\);/m.exec(contract)?.[0];
    const accepted = [...(listed ?? '').matchAll(/'(https:[^']+)'/g)]
      .map(([, url]) => url)
      .filter((url) => !url?.includes('frmDownloadDocumento'));
    expect(urls(individual)).not.toHaveLength(0);
    expect(accepted).toEqual(urls(individual));
    const debt = [...pipeline('sector_debt_notes').matchAll(/"\d{4}-12-31", "(\d+)"/g)];
    const debtDocuments = /const reviewedDebtDocuments = \[([^\]]+)\]/.exec(contract)?.[1];
    expect(debt).not.toHaveLength(0);
    expect(debtDocuments?.match(/\d+/g)).toEqual(debt.map(([, document]) => document));
    const roe = urls(pipeline('sector_roe_notes'));
    expect(roe).toHaveLength(1);
    expect(/const abcAuditedStatement =\s*'([^']+)'/.exec(contract)?.[1]).toBe(roe[0]);
  });
});
