import { describe, expect, it } from 'vitest';
import type { FundamentalRow } from '../apps/web/src/features/ranking/fundamentalRanks';
import { rankingImage } from '../apps/web/src/features/ranking/rankingImage';
import {
  exampleRules,
  filterImage,
  type FilterRule,
} from '../apps/web/src/features/multiples/multiplesFilter';
import type { MultiplesRow } from '../apps/web/src/features/multiples/multiplesRows';
import { groupedNotes } from '../apps/web/src/shared/export/imageNotes';

/** Linhas inventadas, só com os campos que a imagem usa. */
const company = (name: string, values: Partial<FundamentalRow> = {}) =>
  ({
    name,
    metric: 'ROIC',
    sector: 'Teste',
    profitability: null,
    leverage: null,
    growth: null,
    risk: null,
    price: null,
    score: null,
    accountsDate: '2026-09-30',
    priceReferenceDate: '2026-09-30',
    growthHistory: { lowBase: false },
    gaps: {},
    debtNotice: null,
    lowCapex: false,
    worksOutsideCapex: false,
    ...values,
  }) as unknown as FundamentalRow;

function image(
  rows: FundamentalRow[],
  factor: 'profitability' | 'leverage' | 'risk' | 'growth' | 'score' | 'moat',
  options: Partial<Parameters<typeof rankingImage>[0]> = {},
) {
  return rankingImage({
    ranked: rows,
    matches: rows,
    factor,
    metric: 'ROIC',
    sector: '',
    filters: [],
    years: [2021, 2022, 2023, 2024, 2025],
    trailing: true,
    tradeDate: '2026-12-23',
    tickers: new Map([['ALFA S.A.', 'ALFA3']]),
    priceOrigin: 'Yahoo Finance',
    size: 10,
    ...options,
  });
}

describe('Imagem do ranking', () => {
  it('ordena, repete a posição no empate e deixa fora quem não tem o dado', () => {
    const rows = [
      company('BETA S.A.', { profitability: 0.2 }),
      company('GAMA S.A.'),
      company('ALFA S.A.', { profitability: 0.2 }),
      company('DELTA S.A.', { profitability: 0.1, accountsDate: '2026-06-30' }),
    ];
    const result = image(rows, 'profitability');
    expect(result.title).toBe('Maior ROIC');
    expect(result.rows).toEqual([
      { place: 1, label: 'ALFA3', detail: 'ALFA S.A.', text: '20,00%' },
      { place: 1, label: 'BETA S.A.', detail: null, text: '20,00%' },
      { place: 3, label: 'DELTA S.A.', detail: null, text: '10,00%' },
    ]);
    expect(result.notes).toEqual([
      'Posição entre 3 empresas com dados.',
      'Contas: 12 meses até 30/09/2026; DELTA S.A., 12 meses até 30/06/2026.',
      'Fonte: CVM. Cálculos do Moat Analytics.',
    ]);
    expect(image(rows, 'profitability', { size: 1 }).rows).toHaveLength(1);
  });

  it('mantém a posição do ranking quando a busca mostra uma empresa', () => {
    const rows = [
      company('ALFA S.A.', { profitability: 0.3 }),
      company('BETA S.A.', { profitability: 0.1 }),
    ];
    const result = image(rows, 'profitability', { matches: rows.slice(1), filters: ['busca'] });
    expect(result.rows.map(({ place, label }) => [place, label])).toEqual([[2, 'BETA S.A.']]);
    expect(result.notes[1]).toBe('Filtros: busca.');
  });

  it('não chama de menor queda quem não caiu', () => {
    const result = image(
      [company('ALFA S.A.', { risk: 0 }), company('BETA S.A.', { risk: 0.01 })],
      'risk',
    );
    expect(result.rows.map(({ place, label }) => [place, label])).toEqual([[1, 'BETA S.A.']]);
    expect(result.notes[0]).toBe('Posição entre 1 empresa com queda no período.');
  });

  it('leva as ressalvas das empresas mostradas', () => {
    const debt = image([company('ALFA S.A.', { leverage: -1, debtNotice: 'Soma.' })], 'leverage');
    expect(debt.notes).toContain('Número negativo: o caixa é maior que a dívida.');
    expect(debt.notes).toContain('Dívida ajustada: ALFA3.');

    const weak = { lowBase: true } as FundamentalRow['growthHistory'];
    const growth = image(
      [
        company('ALFA S.A.', { growth: 0.5, growthHistory: weak }),
        company('BETA S.A.', { growth: 0.1, growthHistory: weak }),
      ],
      'growth',
      { size: 1 },
    );
    expect(growth.notes).toContain('Ano inicial fraco, o que infla o número: ALFA3.');

    const score = image([company('ALFA S.A.', { score: 1, worksOutsideCapex: true })], 'score');
    expect(score.subtitle).toContain('pregão de 23/12/2026');
    expect(score.notes.join(' ')).toContain('Média de seis fatores');
    expect(score.notes.join(' ')).toContain('fora do CAPEX, o que infla o número: ALFA3.');
    expect(score.notes.at(-1)).toContain('CVM e Yahoo Finance');
  });

  it('agrupa as datas iguais e nomeia as exceções', () => {
    expect(groupedNotes('Contas', [{ name: 'A', text: null }])).toEqual([]);
    expect(
      groupedNotes('Contas', [
        { name: 'A', text: 'até junho' },
        { name: 'B', text: 'até setembro' },
        { name: 'C', text: 'até setembro' },
      ]),
    ).toEqual(['Contas até setembro; A, até junho.']);
  });
});

describe('Imagem do filtro', () => {
  const row = (name: string, priceEarnings: number, extra: Partial<MultiplesRow> = {}) =>
    ({
      name,
      quote: { ticker: name.slice(0, 4) },
      measures: { priceEarnings: { status: 'ok', value: priceEarnings, reason: null } },
      accounts: { filing: { referenceDate: '2026-09-30' } },
      alerts: [],
      notice: null,
      ...extra,
    }) as unknown as MultiplesRow;
  const options = {
    key: 'priceEarnings',
    ascending: true,
    sector: '',
    tradeDate: '2026-12-23',
    capitalDate: null,
    source: 'Fonte: teste.',
    size: 5,
  } as const;

  it('usa a ordem da tabela, as condições e a dívida só quando ela entra na conta', () => {
    const rows = [row('ALFA S.A.', 4, { notice: 'Soma.' }), row('BETA S.A.', 8)];
    const price: FilterRule[] = [{ key: 'priceEarnings', bound: 'max', text: '10' }];
    const result = filterImage(rows, price, options);
    expect(result.title).toBe('Menor P/L');
    expect(result.rows[0]).toEqual({ place: 1, label: 'ALFA', detail: 'ALFA S.A.', text: '4,00×' });
    expect(result.notes).toEqual([
      'Condições: P/L no máximo 10×.',
      '2 empresas cumprem.',
      'Contas até 30/09/2026.',
      'Fonte: teste.',
    ]);
    expect(filterImage(rows, exampleRules, options).notes).toContain('Dívida ajustada: ALFA.');
  });

  it('só diminui a primeira letra quando o nome não é sigla', () => {
    const title = (key: 'dividendYield' | 'returnRate') =>
      filterImage([], [], { ...options, key, ascending: false }).title;
    expect(title('dividendYield')).toBe('Maior dividend yield');
    expect(title('returnRate')).toBe('Maior ROIC ou ROE');
  });
});
