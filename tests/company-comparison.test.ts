import { readFileSync } from 'node:fs';
import {
  parseTrailingAccounts,
  type CostOfCapitalSnapshot,
  type MarketYieldsSnapshot,
  type QuarterlyResultsSnapshot,
  type SectorComparisonSnapshot,
  type SectorLeverageSnapshot,
  type SectorMultiplesSnapshot,
  type SectorReinvestmentSnapshot,
  type SectorRoicSnapshot,
} from '@moat/data-contracts';
import { describe, expect, it } from 'vitest';
import { combineSnapshots } from '../apps/web/src/features/company/companyQualityData';
import { buildMultiplesRows } from '../apps/web/src/features/multiples/multiplesRows';
import { buildFundamentalRanks } from '../apps/web/src/features/ranking/fundamentalRanks';
import { formatRankingValue } from '../apps/web/src/features/ranking/rankingPresentation';
import {
  comparisonGroups,
  comparisonImage,
  comparisonNotices,
  comparisonText,
  defaultImageLines,
  type ComparedCompany,
} from '../apps/web/src/features/sheet/companyComparison';
import { buildGrowthRows, formatGrowth } from '../apps/web/src/features/valuation/impliedGrowth';
import { maxImageRows } from '../apps/web/src/shared/export/chartImage';

import { readCvm2025, trailingWithWeg } from './fixtures/annual-cvm-2025';

const fixture = (name: string): unknown =>
  JSON.parse(readFileSync(`tests/fixtures/${name}.json`, 'utf8'));
const comparison = combineSnapshots(
  readCvm2025('cvm-sector-comparison') as SectorComparisonSnapshot,
  readCvm2025('cvm-sector-roic') as SectorRoicSnapshot,
);
const annual = readCvm2025('cvm-sector-multiples') as SectorMultiplesSnapshot;
const leverage = readCvm2025('cvm-sector-leverage') as SectorLeverageSnapshot;
const reinvestment = readCvm2025('cvm-sector-reinvestment') as SectorReinvestmentSnapshot;
const costs = fixture('cost-of-capital-2026-12') as CostOfCapitalSnapshot;
const quarterly = fixture('quarterly-results-2026-09') as QuarterlyResultsSnapshot;
const trailing = parseTrailingAccounts(trailingWithWeg());

const itau = 'ITAU UNIBANCO HOLDING S.A.';
const btg = 'BCO BTG PACTUAL S.A.';
const weg = 'WEG S.A.';
/** Valores inventados: um pregão com três empresas e a Vale sem valor de mercado. */
const caps: Record<string, [string, number, number]> = {
  [itau]: ['ITUB4', 40, 400e9],
  [btg]: ['BPAC3', 20, 200e9],
  [weg]: ['WEGE3', 45, 190e9],
};
const market = {
  selectionAsOf: annual.manifest.asOf,
  tradeDate: '2026-12-23',
  companies: comparison.companies.map(({ name, metric }) => ({
    name,
    metric,
    value: null,
    reason: 'Sem valor.',
    marketCapBrl: caps[name]?.[2] ?? null,
    ticker: caps[name]?.[0] ?? null,
    closePriceBrl: caps[name]?.[1] ?? null,
    valuation: { reason: caps[name] ? null : 'Sem preço no pregão.' },
  })),
} as unknown as MarketYieldsSnapshot;

function build(...names: string[]) {
  const rows = buildMultiplesRows(
    { annual, trailing, costs },
    { mode: 'automatic', batch: market },
    {},
  );
  const ranks = buildFundamentalRanks(comparison, leverage, reinvestment, market, trailing);
  const growth = buildGrowthRows({ comparison, leverage, reinvestment, costs }, market, null);
  const companies = names.map((name): ComparedCompany => {
    const row = rows.find((entry) => entry.name === name);
    const company = comparison.companies.find((entry) => entry.name === name);
    if (!row || !company) throw new Error(name);
    return {
      row,
      company,
      quarterly: quarterly.companies.find((entry) => entry.name === name) ?? null,
      history: null,
      marketGap: row.marketCap === null ? 'Sem preço no pregão.' : null,
    };
  });
  const groups = comparisonGroups(companies, { ranks, growth });
  const line = (key: string) => {
    const found = groups.flatMap(({ lines }) => lines).find((entry) => entry.key === key);
    if (!found) throw new Error(key);
    return found;
  };
  return { companies, groups, line, ranks, growth };
}

const options = { tradeDate: '2026-12-23', source: 'Fonte: teste.' };

describe('Comparação de empresas', () => {
  it('repete os números das outras páginas, na ordem escolhida', () => {
    const { line, ranks, growth, companies } = build(weg, itau);
    const rank = ranks.rows.find(({ name }) => name === weg);
    const entry = growth.rows.find(({ name }) => name === weg);
    if (!rank || !entry) throw new Error('WEG sem ranking ou crescimento.');
    expect(line('growth').cells[0]?.text).toBe(formatRankingValue(rank, 'growth'));
    expect(line('impliedGrowth').cells[0]).toEqual({
      text: formatGrowth(entry.growth),
      note: 'CAPEX alto',
      known: true,
    });
    expect(line('returnRate').cells[0]?.text).toBe(
      `ROIC ${formatRankingValue(rank, 'profitability')}`,
    );
    // Valor de mercado ÷ lucro de 12 meses.
    const profit = companies[0]?.row.accounts.netIncomeBrl ?? NaN;
    expect(line('priceEarnings').cells[0]?.text).toBe(
      `${(190e9 / profit).toFixed(2).replace('.', ',')}×`,
    );
    expect(line('quarter').cells[0]?.note).toMatch(/no 3T26$/);
  });

  it('avisa quando ROIC e ROE dividem a mesma linha', () => {
    const { line, companies } = build(itau, weg);
    expect(line('returnRate').label).toBe('ROIC ou ROE');
    expect(line('returnRate').cells[0]?.text).toMatch(/^ROE /);
    expect(line('leverage').cells[0]).toMatchObject({ text: 'Não se aplica', known: false });
    expect(comparisonNotices(companies, 2025)[0]?.text).toContain('contas diferentes');
  });

  it('entre bancos, retira as linhas sem uso', () => {
    const { groups, companies, line } = build(itau, btg);
    const keys = groups.flatMap(({ lines }) => lines.map(({ key }) => key));
    for (const key of ['evEbitda', 'operatingMargin', 'leverage', 'revenueBrl'])
      expect(keys).not.toContain(key);
    expect(line('returnRate').label).toBe('ROE');
    expect(comparisonNotices(companies, 2025)).toEqual([]);
  });

  it('mantém a lacuna com motivo, sem inventar valor', () => {
    const { line, companies, groups } = build('VALE S.A.', weg);
    expect(line('price').cells[0]).toEqual({
      text: 'Indisponível',
      note: 'Sem preço no pregão.',
      known: false,
    });
    expect(line('priceEarnings').cells[0]?.note).toBe('Sem preço no pregão.');
    expect(line('impliedGrowth').cells[0]?.note).toBe('Valor de mercado indisponível.');
    const text = comparisonText(companies, groups, [], { ...options, url: 'https://exemplo' });
    expect(text).toContain('VALE S.A. x WEGE3');
    expect(text).toContain('P/L: VALE S.A. Indisponível (Sem preço no pregão) | WEGE3 ');
    expect(text).toContain('Preços do pregão de 23/12/2026.');
  });

  it('leva à imagem só as linhas marcadas, com datas e ressalvas', () => {
    const { companies, groups } = build(itau, weg);
    const image = comparisonImage(companies, groups, new Set(defaultImageLines), options);
    expect(image.title).toBe('ITUB4 x WEGE3');
    expect(image.columns.map(({ detail }) => detail)).toEqual([itau, weg]);
    expect(image.rows).toHaveLength(defaultImageLines.length);
    const notes = image.notes.join(' ');
    // As duas empresas têm contas de datas diferentes no lote de teste.
    expect(notes).toContain('ITUB4 até 31/12/2025, WEGE3 até 30/09/2026');
    expect(notes).toContain('ROIC e ROE são contas diferentes.');
    expect(notes).toContain('WEGE3: CAPEX alto');
    expect(notes).toContain('parte do dividendo');

    const every = new Set(groups.flatMap(({ lines }) => lines.map(({ key }) => key)));
    expect(comparisonImage(companies, groups, every, options).rows).toHaveLength(maxImageRows);
    const single = comparisonImage(companies, groups, new Set(['price']), options);
    expect(single.notes.join(' ')).not.toMatch(/CAPEX|dividendo|contas diferentes/);
  });
});
