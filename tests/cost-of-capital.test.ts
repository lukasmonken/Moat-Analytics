// @vitest-environment node
import { readFileSync } from 'node:fs';
import {
  parseCostOfCapital,
  parseTrailingAccounts,
  type CompanyCostOfCapital,
  type CostOfCapitalSnapshot,
  type SectorMultiplesSnapshot,
} from '@moat/data-contracts';
import { describe, expect, it } from 'vitest';
import {
  capitalRules,
  filterCompanies,
  filterText,
  filterValue,
  ruleText,
} from '../apps/web/src/features/multiples/multiplesFilter';
import { multiplesReport } from '../apps/web/src/features/multiples/multiplesReport';
import { buildMultiplesRows } from '../apps/web/src/features/multiples/multiplesRows';
import { capitalFigures, capitalVerdict } from '../apps/web/src/features/sheet/CostOfCapital';
import { capitalMeasures } from '../apps/web/src/shared/analytics/capitalMeasures';
import type { Measure } from '../apps/web/src/shared/analytics/multiples';
import { readCvm2025, trailingWithWeg } from './fixtures/annual-cvm-2025';

const fixture = () =>
  JSON.parse(
    readFileSync('tests/fixtures/cost-of-capital-2026-12.json', 'utf8'),
  ) as CostOfCapitalSnapshot;
const costs = parseCostOfCapital(fixture());
const company = (name: string) => {
  const found = costs.companies.find((entry) => entry.name === name);
  if (!found) throw new Error(`Empresa ausente: ${name}.`);
  return found;
};
const ok = (value: number): Measure => ({ status: 'ok', value, reason: null });
const accounts = {
  annual: readCvm2025('cvm-sector-multiples') as SectorMultiplesSnapshot,
  trailing: parseTrailingAccounts(trailingWithWeg()),
  costs,
};
const rows = buildMultiplesRows(accounts, { mode: 'manual', unit: 'price' }, {});
const row = (name: string) => {
  const found = rows.find((entry) => entry.name === name);
  if (!found) throw new Error(`Linha ausente: ${name}.`);
  return found;
};

describe('custo do capital', () => {
  it('aceita o lote publicado', () => {
    const published: unknown = JSON.parse(readFileSync('data/public/cost-of-capital.json', 'utf8'));
    expect(parseCostOfCapital(published).companies.length).toBeGreaterThan(100);
  });

  it('recusa número que não fecha com as premissas e lacuna sem motivo', () => {
    const changes: ((weg: CompanyCostOfCapital, batch: CostOfCapitalSnapshot) => void)[] = [
      (weg) => (weg.costOfCapital = 0.2),
      (weg) => (weg.costOfEquity = 0.2),
      (weg) => (weg.equityWeight = 0.5),
      (weg) => (weg.beta = null),
      (weg) => (weg.gap = 'Sobra.'),
      (_, batch) => (batch.manifest.riskFree.rate = 0.1391),
      (_, batch) => (batch.manifest.debt.spread = 0.03),
    ];
    for (const change of changes) {
      const batch = fixture();
      const weg = batch.companies.find(({ name }) => name === 'WEG S.A.');
      if (!weg) throw new Error('WEG ausente.');
      change(weg, batch);
      expect(() => parseCostOfCapital(batch)).toThrow('Lote do custo do capital inválido.');
    }
  });

  it('refaz a conta da WEG a partir das premissas', () => {
    const beta = (0.4298 * 2 + 1) / 3;
    const equity = 0.1391 - 0.0213 + beta * 0.0747;
    const { marketCapBrl, grossDebtBrl, costOfCapital } = company('WEG S.A.');
    const cap = marketCapBrl ?? 0;
    const debt = grossDebtBrl ?? 0;
    const wacc = (cap * equity + debt * (0.1365 + 0.02) * 0.66) / (cap + debt);
    expect(costOfCapital).toBeCloseTo(wacc, 5);
    const { excessReturn, returnRate } = row('WEG S.A.').measures;
    expect(excessReturn.value).toBeCloseTo((returnRate.value ?? 0) - wacc, 5);
  });

  it('explica a ausência e não inventa a diferença', () => {
    const natura = capitalMeasures(company('NATURA COSMÉTICOS S.A.'), ok(0.2));
    expect(natura.excessReturn).toMatchObject({
      value: null,
      reason: 'Menos de 104 semanas de negociação para medir o beta.',
    });
    const withoutReturn = capitalMeasures(company('WEG S.A.'), {
      status: 'unavailable',
      value: null,
      reason: 'Sem EBIT.',
    });
    expect(withoutReturn.excessReturn.reason).toBe('Sem EBIT.');
    expect(withoutReturn.costOfCapital.value).not.toBeNull();
    expect(capitalMeasures(undefined, ok(0.2)).beta.reason).toBe('Custo do capital indisponível.');
  });

  it('ignora o lote de outra seleção', () => {
    const other = { ...costs, manifest: { ...costs.manifest, asOf: '2025-01-01' } };
    const [first] = buildMultiplesRows(
      { ...accounts, costs: other },
      { mode: 'manual', unit: 'price' },
      {},
    );
    expect(first?.capital).toBeNull();
  });

  it('mostra WACC nas empresas, custo do capital próprio nos bancos e avisa sobre o empate', () => {
    const labels = (name: string) =>
      capitalFigures(row(name), costs.manifest).map(({ label }) => label);
    expect(labels('WEG S.A.')).toEqual([
      'Beta',
      'Custo do capital próprio',
      'WACC',
      'ROIC de 12 meses',
      'ROIC menos o custo',
    ]);
    expect(labels('ITAU UNIBANCO HOLDING S.A.')).toEqual([
      'Beta',
      'Custo do capital próprio',
      'ROE de 12 meses',
      'ROE menos o custo',
    ]);
    const weg = row('WEG S.A.');
    const verdict = (value: number) =>
      capitalVerdict({ ...weg, measures: { ...weg.measures, excessReturn: ok(value) } });
    expect(verdict(0.05)).toBe('A empresa rende mais do que o custo do capital.');
    expect(verdict(-0.05)).toBe('A empresa rende menos do que o custo do capital.');
    expect(verdict(-0.0199)).toMatch(/^Empate/);
    expect(capitalVerdict(row('NATURA COSMÉTICOS S.A.'))).toBeNull();
  });

  it('filtra quem rende mais do que custa e mostra os dois lados da conta', () => {
    const { matches, unknown } = filterCompanies(rows, capitalRules, '');
    expect(matches.map(({ name }) => name)).toContain('WEG S.A.');
    expect(matches.map(({ name }) => name)).not.toContain('VALE S.A.');
    expect(unknown.map(({ name }) => name)).toContain('NATURA COSMÉTICOS S.A.');
    expect(ruleText({ key: 'excessReturn', bound: 'min', text: '2,5' })).toBe(
      'Retorno menos custo no mínimo 2,5 p.p.',
    );
    expect(ruleText({ key: 'beta', bound: 'max', text: '1' })).toBe('Beta no máximo 1');
    expect(filterValue(row('WEG S.A.'), 'excessReturn')).toBe('+9,41 p.p.');
    expect(filterValue(row('WEG S.A.'), 'beta')).toBe('0,62');
    const text = filterText([row('WEG S.A.')], capitalRules, {
      sector: '',
      accountsDate: null,
      dates: '',
      source: '',
      url: '',
    });
    expect(text).toContain(
      'ROIC ou ROE 25,70% | Custo do capital 16,30% | Retorno menos custo +9,41 p.p.',
    );
  });

  it('leva as colunas e as datas para o Excel', () => {
    const { sheets, notes } = multiplesReport(rows, accounts, null, 'Teste', []);
    const labels = sheets[0]?.columns.map(({ label }) => label);
    expect(labels).toEqual(
      expect.arrayContaining(['Beta', 'Custo do capital', 'Retorno menos custo']),
    );
    expect(notes).toContainEqual(['Data do custo do capital', new Date('2026-12-23')]);
  });
});
