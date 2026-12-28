import { readFileSync } from 'node:fs';
import {
  parseCompanyHistory,
  parseQuarterlyResults,
  type CompanyHistorySnapshot,
} from '@moat/data-contracts';
import { describe, expect, it } from 'vitest';
import {
  comparedPeriods,
  evolutionImage,
  measures,
  measuresFor,
} from '../apps/web/src/features/sheet/evolutionMeasures';
import {
  evolutionRows,
  type EvolutionMeasure,
  type EvolutionPeriod,
} from '../apps/web/src/shared/analytics/evolutionRows';

const read = (path: string): unknown => JSON.parse(readFileSync(path, 'utf8'));
const fixture = () => read('tests/fixtures/company-history-2026-09.json') as CompanyHistorySnapshot;
const quarterly = parseQuarterlyResults(read('tests/fixtures/quarterly-results-2026-09.json'));

function rowsOf(name: string, period: EvolutionPeriod, restatedYear: number | null = null) {
  const find = <T extends { name: string }>(companies: T[]) => {
    const found = companies.find((entry) => entry.name.startsWith(name));
    if (!found) throw new Error(name);
    return found;
  };
  return evolutionRows(
    find(quarterly.companies),
    find(parseCompanyHistory(fixture()).companies),
    period,
    restatedYear,
  );
}

describe('Histórico dos gráficos', () => {
  it('aceita o lote publicado e repete as contas dos outros lotes', () => {
    const batch = parseCompanyHistory(read('data/public/cvm-company-history.json'));
    const other = (name: string) =>
      read(`data/public/${name}.json`) as {
        manifest: { asOf: string; year: number };
        companies: {
          name: string;
          netDebtBrl: number | null;
          revenueBrl: number | null;
          netMargin: number | null;
          grossMargin: number | null;
        }[];
      };
    const multiples = other('cvm-sector-multiples');
    const margins = other('cvm-sector-margins');
    expect(batch.manifest.asOf).toBe(multiples.manifest.asOf);
    expect(batch.companies.map(({ name }) => name)).toEqual(
      multiples.companies.map(({ name }) => name),
    );
    for (const { name, years } of batch.companies) {
      const year = years.find(({ endDate }) => endDate.startsWith(`${multiples.manifest.year}`));
      const base = multiples.companies.find((entry) => entry.name === name);
      const margin = margins.companies.find((entry) => entry.name === name);
      if (!year || !base) continue;
      expect([name, year.revenueBrl, year.netDebtBrl]).toEqual([
        name,
        base.revenueBrl,
        base.netDebtBrl,
      ]);
      const [row] = evolutionRows(null, { years: [year], quarters: [] }, 'year', null);
      if (margin && margin.netMargin !== null && margin.grossMargin !== null) {
        expect(row?.measures.netMargin.value, name).toBeCloseTo(margin.netMargin, 9);
        expect(row?.measures.grossMargin.value, name).toBeCloseTo(margin.grossMargin, 9);
      }
    }
  });

  it('mostra cinco anos, comparados com o ano anterior', () => {
    const rows = rowsOf('WEG', 'year');
    expect(rows.map(({ label }) => label)).toEqual(['2021', '2022', '2023', '2024', '2025']);
    const [before, last] = rows.slice(-2);
    const change =
      (last?.measures.revenueBrl.value ?? 0) / (before?.measures.revenueBrl.value ?? 1) - 1;
    expect(last?.measures.revenueBrl.change).toBeCloseTo(change, 9);
    expect(rows[0]?.measures.revenueBrl.change).toBeNull();
    const debt = measures.find(({ key }) => key === 'netDebtBrl');
    if (!debt) throw new Error('Dívida ausente.');
    const image = evolutionImage('WEG', rows, debt, 'year', null);
    expect(image.subtitle).toBe('Dívida líquida no fim de cada ano, em R$ bilhões');
    // Dívida negativa não tem variação percentual, e saldo não leva a nota do 4º trimestre.
    expect(image.highlight).not.toContain('sobre');
    expect(image.notes.join(' ')).not.toContain('4º trimestre');
  });

  it('compara o ano com o anterior no destaque da imagem', () => {
    const revenue = measures[0];
    if (!revenue) throw new Error('Receita ausente.');
    const { highlight } = evolutionImage('WEG', rowsOf('WEG', 'year'), revenue, 'year', null);
    expect(highlight).toMatch(/^2025: .+ sobre 2024\)$/);
  });

  it('junta as contas novas ao trimestre e explica o que falta', () => {
    const [row] = rowsOf('WEG', 'quarter').slice(-1);
    const { revenueBrl, grossMargin, netDebtBrl, operatingCashBrl } = row?.measures ?? {};
    expect(revenueBrl?.value).toBe(10_860_809_000);
    expect(grossMargin?.value).toBeGreaterThan(0.2);
    expect(netDebtBrl?.value).toBeLessThan(0);
    expect(operatingCashBrl?.value).not.toBeNull();
    const company = quarterly.companies.find(({ name }) => name.startsWith('WEG'));
    const alone = evolutionRows(company ?? null, null, 'quarter', null).at(-1);
    expect(alone?.measures.netDebtBrl).toMatchObject({
      value: null,
      reason: 'Ainda não coletado para este trimestre.',
    });
  });

  it('oferece aos bancos só o lucro', () => {
    expect(measuresFor('ROE', true).map(({ key }) => key)).toEqual(['netIncomeBrl']);
    expect(measuresFor('ROIC', false)).toHaveLength(4);
    const keys: EvolutionMeasure[] = measuresFor('ROIC', true).map(({ key }) => key);
    expect(keys).toHaveLength(9);
  });

  it('alinha os períodos de empresas com datas diferentes', () => {
    const rows = rowsOf('WEG', 'year');
    const entry = { name: 'A', color: 0, restatedYear: null };
    const periods = comparedPeriods(
      [
        { ...entry, rows: rows.slice(2) },
        { ...entry, rows: rows.slice(0, 3) },
      ],
      'year',
    );
    expect(periods.map(({ label }) => label)).toEqual(['2021', '2022', '2023', '2024', '2025']);
  });

  it('recusa ano pulado, lacuna sem motivo e dívida em banco', () => {
    const change = (
      name: string,
      edit: (company: CompanyHistorySnapshot['companies'][0]) => void,
    ) => {
      const batch = fixture();
      const company = batch.companies.find((entry) => entry.name.startsWith(name));
      if (!company) throw new Error(name);
      edit(company);
      return () => parseCompanyHistory(batch);
    };
    expect(change('WEG', ({ years }) => years.splice(2, 1))).toThrow();
    expect(
      change('WEG', ({ years }) => Object.assign(years[0] ?? {}, { ebitBrl: null })),
    ).toThrow();
    expect(
      change('ITAU', ({ years }) => Object.assign(years[0] ?? {}, { netDebtBrl: 1 })),
    ).toThrow();
  });
});
