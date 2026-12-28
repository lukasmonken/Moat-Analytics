import { readFileSync } from 'node:fs';
import {
  parseTrailingAccounts,
  type SectorComparisonSnapshot,
  type SectorLeverageSnapshot,
  type SectorRoicSnapshot,
} from '@moat/data-contracts';
import { describe, expect, it } from 'vitest';
import { combineSnapshots } from '../apps/web/src/features/company/companyQualityData';
import { comparisonReport } from '../apps/web/src/features/company/companyQualityReport';
import {
  companyRate,
  recentAccounts,
  resultParts,
} from '../apps/web/src/features/company/recentAccounts';
import { accountsAlerts } from '../apps/web/src/features/multiples/accountsAlerts';
import { buildFundamentalRanks } from '../apps/web/src/features/ranking/fundamentalRanks';
import { readCvm2025, trailingWithNewAnnual, trailingWithWeg } from './fixtures/annual-cvm-2025';
import { sheetText } from '../apps/web/src/features/sheet/sheetText';

const read = (name: string): unknown =>
  JSON.parse(readFileSync(`data/public/${name}.json`, 'utf8'));
const data = combineSnapshots(
  read('cvm-sector-comparison') as SectorComparisonSnapshot,
  read('cvm-sector-roic') as SectorRoicSnapshot,
);
const trailing = parseTrailingAccounts(read('cvm-trailing-accounts'));
const leverage = read('cvm-sector-leverage') as SectorLeverageSnapshot;
const year = data.roic.years.at(-1) ?? 0;
const recent = recentAccounts(data, trailing, null);

describe('Empresas com os últimos 12 meses', () => {
  it('mostra a mesma rentabilidade e o mesmo motivo de lacuna do ranking', () => {
    const { rows } = buildFundamentalRanks(data, leverage, null, null, trailing);
    expect(rows.length).toBeGreaterThan(100);
    for (const row of rows) {
      const company = data.companies.find(({ name }) => name === row.name);
      if (!company) throw new Error(row.name);
      const entry = recent.get(row.name);
      const { value, reason } = companyRate(company, year, entry);
      expect(value, row.name).toBe(row.profitability);
      if (value === null) expect(reason, row.name).toBe(row.gaps.profitability?.reason);
      if (entry?.factors.leverage)
        expect(entry.factors.leverage.value, row.name).toBe(row.leverage);
    }
  });

  it('usa o exercício sem ITR e recusa contas de outra seleção', () => {
    const [company] = data.companies.filter(({ name }) => name === 'WEG S.A.');
    if (!company) throw new Error('WEG ausente.');
    expect(companyRate(company, year, undefined).value).toBe(
      company.observations
        .map((entry) => ('roic' in entry && entry.year === year ? entry.roic : null))
        .find((value) => value !== null),
    );
    const other = { ...trailing, manifest: { ...trailing.manifest, asOf: '2020-01-01' } };
    expect(recentAccounts(data, other, null).size).toBe(0);
  });

  it('usa a DFP nova antes de a base mudar de ano', () => {
    const fixed = combineSnapshots(
      readCvm2025('cvm-sector-comparison') as SectorComparisonSnapshot,
      readCvm2025('cvm-sector-roic') as SectorRoicSnapshot,
    );
    const batch = trailingWithNewAnnual();
    const accounts = parseTrailingAccounts(batch);
    const entries = recentAccounts(fixed, accounts, null);
    // Só a WEG entregou. As outras continuam no exercício da base.
    expect([...entries.keys()]).toEqual(['WEG S.A.']);
    const weg = entries.get('WEG S.A.');
    if (!weg) throw new Error('WEG ausente.');
    expect(weg.factors.referenceDate).toBe('2026-12-31');
    // O ano fechado não tem parcelas para somar.
    expect(resultParts(weg).parts).toEqual([]);
    const lev = readCvm2025('cvm-sector-leverage') as SectorLeverageSnapshot;
    const { rows } = buildFundamentalRanks(fixed, lev, null, null, accounts);
    const row = rows.find(({ name }) => name === 'WEG S.A.');
    expect(row?.accountsDate).toBe('2026-12-31');
    expect(row?.profitability).toBe(weg.factors.profitability.value);

    const change = (values: object) => ({
      ...batch,
      companies: batch.companies.map((company) =>
        company.name === 'WEG S.A.' ? { ...company, ...values } : company,
      ),
    });
    const { capital } = weg.accounts;
    expect(() => parseTrailingAccounts(change({ capital: null }))).toThrow();
    expect(() => parseTrailingAccounts(change({ capitalGap: 'Motivo.' }))).toThrow();
    expect(() =>
      parseTrailingAccounts(change({ capital: { ...capital, openingDate: '2025-09-30' } })),
    ).toThrow();
    expect(() =>
      parseTrailingAccounts(change({ capital: null, capitalGap: 'Motivo.' })),
    ).not.toThrow();
  });

  it('explica a mudança dos números antigos conforme o balanço usado', () => {
    const text = (batch: ReturnType<typeof trailingWithWeg>) => {
      const weg = batch.companies.find(({ name }) => name === 'WEG S.A.');
      return accountsAlerts(10, { restated: true, filing: weg?.filing ?? null })[0]?.text;
    };
    expect(text(trailingWithWeg())).toContain('soma de 12 meses');
    expect(text(trailingWithNewAnnual())).not.toContain('soma de 12 meses');
  });

  it('exporta parcelas e bases que refazem o retorno publicado', () => {
    const fixed = combineSnapshots(
      readCvm2025('cvm-sector-comparison') as SectorComparisonSnapshot,
      readCvm2025('cvm-sector-roic') as SectorRoicSnapshot,
    );
    const quarterly = recentAccounts(fixed, parseTrailingAccounts(trailingWithWeg()), null);
    const report = comparisonReport(
      fixed,
      fixed.companies,
      2025,
      2025,
      null,
      { metric: '', order: 'name' },
      quarterly,
    );
    const [main, accounts] = report.sheets;
    expect(main?.columns[3]?.label).toBe('Período');
    const row = main?.rows.find(([name]) => name === 'WEG S.A.');
    expect(row?.[3]).toBe('12 meses até 30/09/2026');
    const amounts = new Map(
      accounts?.rows
        .filter(([name]) => name === 'WEG S.A.')
        .map((entry) => [String(entry[2]), Number(entry[5])]),
    );
    const amount = (label: string) => amounts.get(label) ?? NaN;
    const entry = quarterly.get('WEG S.A.');
    if (!entry) throw new Error('WEG sem 12 meses.');
    const [annual, current, prior] = resultParts(entry).parts.map((part) => part.amount);
    expect((annual ?? 0) + (current ?? 0) - (prior ?? 0)).toBe(amount('EBIT de 12 meses'));
    expect(
      (amount('EBIT de 12 meses') * (1 - fixed.roic.taxRate)) /
        ((amount('Capital investido na abertura') + amount('Capital investido no fechamento')) / 2),
    ).toBeCloseTo(Number(row?.[4]), 12);
  });
});

describe('Texto copiado da ficha', () => {
  it('leva a data de cada número e o motivo do que falta', () => {
    const text = sheetText({
      title: 'EMPRESA TESTE (TSTE3)',
      sector: 'Bancos',
      figures: [{ label: 'Preço da ação', value: 'R$\u00a010,00', note: 'Pregão de 23/12/2026' }],
      notices: [],
      multiples: [
        { label: 'P/L', value: '9,00×', reason: null, peers: { text: '6,00×', count: 10 } },
        { label: 'P/VP', value: 'Indisponível', reason: 'Sem patrimônio.', peers: null },
      ],
      accounts: [
        {
          label: 'Lucro',
          recent: { text: 'R$ 2 bi', reason: null },
          annual: { text: 'Indisponível', reason: 'Sem DFP.' },
        },
      ],
      recentDate: '30/09/2026',
      quarters: [
        {
          label: '3T26',
          values: [
            { label: 'EBIT', text: 'Indisponível', reason: 'Sem conta.', change: null },
            { label: 'Lucro', text: 'R$ 1 bi', reason: null, change: '+8,1%' },
          ],
        },
      ],
      capital: {
        verdict: 'A empresa rende mais do que o custo do capital.',
        figures: [{ label: 'Beta', value: '1,07', note: '260 semanas até 18/12/2026' }],
      },
      metric: 'ROE',
      returns: [{ year: 2025, value: '21,59%', reason: null }],
      growth: null,
      sources: ['Preço: fonte de teste'],
    });
    expect(text).toBe(
      [
        'EMPRESA TESTE (TSTE3)\nBancos',
        'Preço da ação: R$ 10,00 (Pregão de 23/12/2026)',
        'Múltiplos\nP/L: 9,00× (mediana do setor: 6,00×, 10 empresas)\nP/VP: Indisponível (Sem patrimônio.)',
        'Contas de 12 meses até 30/09/2026\nLucro: R$ 2 bi | em 2025: Indisponível (Sem DFP.)',
        'Custo do capital\nBeta: 1,07 (260 semanas até 18/12/2026)\nA empresa rende mais do que o custo do capital.',
        'Trimestres, com a variação sobre o mesmo trimestre do ano anterior\n3T26: EBIT Indisponível (Sem conta.) | Lucro R$ 1 bi (+8,1%)',
        'ROE por exercício\n2025: 21,59%',
        'Fontes\nPreço: fonte de teste',
      ].join('\n\n'),
    );
  });
});
