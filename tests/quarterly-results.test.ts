import { readFileSync } from 'node:fs';
import { parseQuarterlyResults, type QuarterlyResultsSnapshot } from '@moat/data-contracts';
import { describe, expect, it } from 'vitest';
import { quarterlyRows } from '../apps/web/src/shared/analytics/quarterlyRows';

const read = (path: string) => JSON.parse(readFileSync(path, 'utf8')) as QuarterlyResultsSnapshot;
const fixture = () => read('tests/fixtures/quarterly-results-2026-09.json');
const rowsOf = (name: string, restatedYear: number | null = null) => {
  const company = parseQuarterlyResults(fixture()).companies.find((entry) =>
    entry.name.startsWith(name),
  );
  if (!company) throw new Error(`Empresa ausente: ${name}.`);
  return quarterlyRows(company, restatedYear);
};

describe('Resultados trimestrais', () => {
  it('aceita o lote publicado, da mesma seleção das contas de 12 meses', () => {
    const batch = parseQuarterlyResults(read('data/public/cvm-quarterly-results.json'));
    const trailing = JSON.parse(
      readFileSync('data/public/cvm-trailing-accounts.json', 'utf8'),
    ) as QuarterlyResultsSnapshot;
    expect(batch.manifest.asOf).toBe(trailing.manifest.asOf);
    expect(batch.companies.map(({ name }) => name)).toEqual(
      trailing.companies.map(({ name }) => name),
    );
    expect(batch.companies.filter(({ quarters }) => quarters.length > 0).length).toBeGreaterThan(
      batch.companies.length * 0.9,
    );
  });

  it('calcula a margem e a variação sobre o mesmo trimestre do ano anterior', () => {
    const rows = rowsOf('WEG');
    const last = rows.at(-1);
    expect(rows.map(({ label }) => label).slice(-5)).toEqual([
      '3T25',
      '4T25',
      '1T26',
      '2T26',
      '3T26',
    ]);
    expect(last?.measures.revenueBrl.change).toBeCloseTo(10_860_809 / 10_271_522 - 1, 6);
    expect(last?.measures.operatingMargin.value).toBeCloseTo(2_082_525 / 10_860_809, 6);
    expect(last?.measures.operatingMargin.change).toBeCloseTo(
      2_082_525 / 10_860_809 - 2_036_845 / 10_271_522,
      6,
    );
    // Sem o ano anterior no lote, não há comparação.
    expect(rows[0]?.measures.revenueBrl.change).toBeNull();
  });

  it('não compara com prejuízo, com lacuna nem com ano reapresentado', () => {
    const hapvida = rowsOf('HAPVIDA');
    const row = (label: string) => hapvida.find((entry) => entry.label === label)?.measures;
    expect(row('2T25')?.netIncomeBrl.value).toBeLessThan(0);
    expect(row('2T26')?.netIncomeBrl.change).toBeNull();
    expect(row('1T25')?.netIncomeBrl.value).toBeGreaterThan(0);
    expect(row('1T26')?.netIncomeBrl).toMatchObject({ value: -100976000, change: null });
    expect(row('2T26')?.revenueBrl).toMatchObject({ value: null, change: null });
    expect(row('2T26')?.revenueBrl.reason).toContain('não somam os nove meses');
    expect(row('2T26')?.operatingMargin.reason).toContain('não somam os nove meses');

    const motiva = rowsOf('MOTIVA', 2025);
    expect(motiva.find(({ label }) => label === '3T26')?.measures.revenueBrl.change).toBeNull();
    expect(motiva.find(({ label }) => label === '3T25')?.measures.revenueBrl.change).not.toBeNull();
  });

  it('recusa trimestre pulado, lacuna sem motivo e receita em banco', () => {
    const change = (edit: (batch: QuarterlyResultsSnapshot) => void) => {
      const batch = fixture();
      edit(batch);
      return () => parseQuarterlyResults(batch);
    };
    const company = (batch: QuarterlyResultsSnapshot, name: string) => {
      const found = batch.companies.find((entry) => entry.name.startsWith(name));
      if (!found) throw new Error(name);
      return found;
    };
    expect(change((batch) => company(batch, 'WEG').quarters.splice(2, 1))).toThrow();
    expect(
      change((batch) => Object.assign(company(batch, 'WEG').quarters[0] ?? {}, { ebitBrl: null })),
    ).toThrow();
    expect(
      change((batch) => Object.assign(company(batch, 'ITAU').quarters[0] ?? {}, { revenueBrl: 1 })),
    ).toThrow();
    expect(change((batch) => Object.assign(company(batch, 'BRADSA'), { gap: null }))).toThrow();
  });
});
