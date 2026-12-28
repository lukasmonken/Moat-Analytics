import type { CompanyHistory, QuarterlyCompany } from '@moat/data-contracts';
import { describe, expect, it } from 'vitest';
import {
  changesImage,
  changesReport,
  changeTitle,
} from '../apps/web/src/features/ranking/changesPresentation';
import { measures } from '../apps/web/src/features/sheet/evolutionMeasures';
import {
  accountChanges,
  orderChanges,
  spanDates,
  type ChangeSource,
} from '../apps/web/src/shared/analytics/accountChanges';

type Amounts = Partial<Omit<CompanyHistory['years'][number], 'gaps'>>;

/** Empresa inventada, com as contas do primeiro e do último ano. */
function company(
  name: string,
  first: Amounts,
  last: Amounts,
  metric: 'ROIC' | 'ROE' = 'ROIC',
): ChangeSource {
  const year = (endDate: string, amounts: Amounts) => ({
    endDate,
    form: 'DFP' as const,
    filingUrl: null,
    revenueBrl: 1000,
    ebitBrl: 100,
    netIncomeBrl: 50,
    grossProfitBrl: 300,
    totalIncomeBrl: 50,
    operatingCashBrl: 80,
    grossDebtBrl: 400,
    netDebtBrl: 200,
    ebitdaBrl: 150,
    workingCapitalChangeBrl: 20,
    dividendsJcpBrl: 25,
    gaps: amounts.netDebtBrl === null ? { netDebtBrl: 'Balanço sem dívida legível.' } : {},
    ...amounts,
  });
  return {
    name,
    sector: 'Teste',
    restatedYear: null,
    quarterly: null,
    history: {
      name,
      metric,
      gap: null,
      quarters: [],
      years: [year('2021-12-31', first), year('2025-12-31', last)],
    },
  };
}
const quarters = (name: string, ends: string[], restatedYear: number | null = null) =>
  ({
    name,
    sector: 'Teste',
    restatedYear,
    history: null,
    quarterly: {
      name,
      metric: 'ROIC',
      gap: null,
      quarters: ends.map((endDate, index) => ({
        endDate,
        form: 'ITR',
        filingUrl: null,
        revenueBrl: 100,
        ebitBrl: 10 + index,
        netIncomeBrl: 5,
        gaps: {},
      })),
    } as unknown as QuarterlyCompany,
  }) satisfies ChangeSource;

const years = spanDates([], 2025, 'years');
if (!years) throw new Error('Período ausente.');
const debt = measures.find(({ key }) => key === 'netDebtBrl');
if (!debt) throw new Error('Conta ausente.');

describe('Melhoras e pioras', () => {
  it('trata dívida menor como melhora e repete a posição no empate', () => {
    const rows = accountChanges(
      [
        company('ALFA', {}, { netDebtBrl: 100 }),
        company('BETA', {}, { netDebtBrl: 100 }),
        company('GAMA', {}, { netDebtBrl: 150 }),
        company('DELTA', {}, { netDebtBrl: 300 }),
        company('IGUAL', {}, {}),
      ],
      'netDebtBrl',
      'years',
      years,
      'percent',
    );
    expect(
      orderChanges(rows, 'netDebtBrl', 'better').map(({ name, place, change }) => [
        name,
        place,
        change,
      ]),
    ).toEqual([
      ['ALFA', 1, -0.5],
      ['BETA', 1, -0.5],
      ['GAMA', 3, -0.25],
    ]);
    expect(orderChanges(rows, 'netDebtBrl', 'worse').map(({ name }) => name)).toEqual(['DELTA']);
    expect(changeTitle(debt, 'better')).toBe('Maior queda da dívida líquida');
  });

  it('não calcula percentual sobre base negativa ou quase zero, mas compara em reais', () => {
    const sources = [
      company('SINAL', { netDebtBrl: 100 }, { netDebtBrl: -50 }),
      company('PEQUENA', { netDebtBrl: 19 }, { netDebtBrl: 500 }),
      company('LIMITE', { netDebtBrl: 20 }, { netDebtBrl: 40 }),
      company('VAZIA', {}, { netDebtBrl: null }),
    ];
    const run = (unit: 'percent' | 'amount') =>
      accountChanges(sources, 'netDebtBrl', 'years', years, unit);
    expect(run('percent').map(({ change }) => change)).toEqual([null, null, 1, null]);
    expect(run('percent')[1]?.reason).toMatch(/2% da receita/);
    expect(run('amount').map(({ change }) => change)).toEqual([-150, 481, 20, null]);
    expect(run('amount')[3]?.reason).toBe('2025: Balanço sem dívida legível.');
  });

  it('compara margem em pontos e deixa bancos só no lucro', () => {
    const sources = [
      company('ALFA', {}, { ebitBrl: 150 }),
      company('BANCO', { netIncomeBrl: 10 }, { netIncomeBrl: 20 }, 'ROE'),
    ];
    const margin = accountChanges(sources, 'operatingMargin', 'years', years, 'percent');
    expect(margin.map(({ name }) => name)).toEqual(['ALFA']);
    expect(margin[0]?.change).toBeCloseTo(0.05);
    expect(accountChanges(sources, 'netIncomeBrl', 'years', years, 'percent')).toHaveLength(2);
  });

  it('usa o trimestre que a metade já entregou e não mistura critérios', () => {
    const old = [
      '2025-06-30',
      '2025-09-30',
      '2025-12-31',
      '2026-03-31',
      '2026-06-30',
      '2026-09-30',
    ];
    const sources = [
      quarters('ADIANTADA', [...old, '2026-12-31']),
      quarters('ALFA', old),
      quarters('MUDOU', old, 2025),
      quarters('ATRASADA', old.slice(0, -1)),
    ];
    const dates = spanDates(sources, 2025, 'quarter');
    expect(dates).toMatchObject({ startLabel: '3T25', endLabel: '3T26' });
    if (!dates) return;
    const rows = accountChanges(sources, 'operatingMargin', 'quarter', dates, 'percent');
    expect(rows.map(({ change }) => change === null)).toEqual([false, false, true, true]);
    expect(rows[2]?.reason).toMatch(/mudou depois os números de 2025/);
    expect(rows[3]?.reason).toMatch(/^3T26: sem dado/);
  });

  it('leva os mesmos números e ressalvas para a imagem e o Excel', () => {
    const all = accountChanges(
      [
        company('LOJAS QUERO QUERO S.A.', {}, { netDebtBrl: 100 }),
        company('VAZIA', {}, { netDebtBrl: null }),
      ],
      'netDebtBrl',
      'years',
      years,
      'percent',
    );
    const ranked = orderChanges(all, 'netDebtBrl', 'better');
    const shared = {
      measure: debt,
      direction: 'better',
      unit: 'percent',
      span: 'years',
      dates: years,
    } as const;
    const image = changesImage({
      ...shared,
      rows: ranked,
      compared: 1,
      sector: '',
      tickers: new Map([['LOJAS QUERO QUERO S.A.', 'LJQQ3']]),
      size: 10,
    });
    expect(image.subtitle).toBe('Todos os setores · 2021 a 2025, em percentual');
    expect(image.rows[0]).toMatchObject({ place: 1, label: 'LJQQ3', text: '-50,0%' });
    expect(image.notes).toContain('Dívida ajustada: LJQQ3.');
    const [sheet] = changesReport({ ...shared, ranked, all }, 'all', []).sheets;
    expect(sheet?.rows).toEqual([
      ['LOJAS QUERO QUERO S.A.', 'Teste', 200, 100, -0.5, null],
      ['VAZIA', 'Teste', 200, null, null, '2025: Balanço sem dívida legível.'],
    ]);
  });
});
