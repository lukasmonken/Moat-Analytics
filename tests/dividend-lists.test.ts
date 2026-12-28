import type { CompanyHistory } from '@moat/data-contracts';
import { describe, expect, it } from 'vitest';
import {
  dividendImage,
  dividendReport,
} from '../apps/web/src/features/ranking/dividendPresentation';
import { dividendRows, orderDividends } from '../apps/web/src/shared/analytics/dividendLists';

/** Empresa inventada: cinco anos de dividendos e lucro, com EBITDA de 100, EBIT de 100 e giro parado. */
function company(
  name: string,
  paid: (number | null)[],
  profit = [100, 100, 100, 100, 100],
  metric: 'ROIC' | 'ROE' = 'ROIC',
) {
  const years = paid.map((dividendsJcpBrl, index) => ({
    endDate: `${2026 - paid.length + index}-12-31`,
    form: 'DFP',
    filingUrl: null,
    ebitBrl: 100,
    ebitdaBrl: 100,
    workingCapitalChangeBrl: 0,
    netIncomeBrl: profit[index],
    dividendsJcpBrl,
    gaps: dividendsJcpBrl === null ? { dividendsJcpBrl: 'Pagamento sem conta clara.' } : {},
  }));
  return {
    name,
    sector: 'Teste',
    metric,
    history: { name, metric, years, quarters: [], gap: null } as unknown as CompanyHistory,
  };
}
const companies = [
  company('ALFA', [50, 50, 50, 50, 50]),
  company('PREJUIZO', [0, 100, 0, 0, 0], [100, 100, -100, -20, 0]),
  // 80 por ano passa do caixa com 34% de imposto, mas não do caixa antes do imposto.
  company('LIMITE', [80, 80, 80, 80, 80]),
  company('DEMAIS', [120, 120, 120, 120, 120]),
  company('SEMLUCRO', [10, 0, 0, 0, 0], [-1, -1, -1, -1, -1]),
  company('FALTA', [10, null, 10, 10, 10]),
  company('NOVA', [10, 10]),
  company('BANCO', [200, 200, 200, 200, 200], [400, 400, 400, 400, 400], 'ROE'),
];

describe('Listas de dividendos', () => {
  const payout = dividendRows(companies, 2025, 'payout');

  it('soma os cinco anos e guarda a frequência e os prejuízos', () => {
    expect(orderDividends(payout, 'payout').map(({ name, place }) => [name, place])).toEqual([
      ['PREJUIZO', 1],
      ['DEMAIS', 2],
      ['LIMITE', 3],
      ['ALFA', 4],
      ['BANCO', 4],
    ]);
    const row = payout.find(({ name }) => name === 'PREJUIZO');
    expect(row).toMatchObject({ paid: 100, base: 80, value: 1.25, paidYears: 1, lossYears: 2 });
  });

  it('explica quem fica fora', () => {
    const reasons = new Map(payout.map(({ name, reason }) => [name, reason]));
    expect(reasons.get('SEMLUCRO')).toMatch(/não teve lucro/);
    expect(reasons.get('FALTA')).toBe('2022: Pagamento sem conta clara.');
    expect(reasons.get('NOVA')).toMatch(/todos os anos/);
  });

  it('só acusa pagamento acima do caixa quando ele passa mesmo sem imposto', () => {
    const cash = dividendRows(companies, 2025, 'cash');
    expect(cash.some(({ name }) => name === 'BANCO')).toBe(false);
    expect(orderDividends(cash, 'cash')).toMatchObject([
      { name: 'DEMAIS', paid: 600, base: 500, value: 100 },
    ]);
    // Com caixa negativo, falta cobrir tudo o que foi pago, e não mais do que isso.
    const burning = company('QUEIMA', [1, 1, 1, 1, 1]);
    burning.history.years.forEach((year) => (year.workingCapitalChangeBrl = 300));
    const idle = company('PARADA', [0, 0, 0, 0, 0]);
    idle.history.years.forEach((year) => (year.workingCapitalChangeBrl = 300));
    expect(orderDividends(dividendRows([burning, idle], 2025, 'cash'), 'cash')).toMatchObject([
      { name: 'QUEIMA', paid: 5, base: -1000, value: 5 },
    ]);
  });

  it('marca o prejuízo na imagem e leva a seleção inteira para o Excel', () => {
    const ranked = orderDividends(payout, 'payout');
    const image = dividendImage({
      rows: ranked,
      compared: ranked.length,
      list: 'payout',
      steady: false,
      period: '2021 a 2025 somados',
      sector: '',
      tickers: new Map(),
      size: 5,
    });
    expect(image.rows[0]).toMatchObject({ label: 'PREJUIZO', text: '125,00%' });
    expect(image.rows[0]?.detail).toMatch(/\*$/);
    expect(image.notes.join(' ')).toContain('*Prejuízo em algum ano');
    const report = { ranked, all: payout, list: 'payout', period: '2025' } as const;
    const [sheet] = dividendReport(report, 'all', []).sheets;
    expect(sheet?.rows).toHaveLength(8);
    expect(sheet?.rows[0]).toEqual(['PREJUIZO', 'Teste', 100, 80, 1.25, 1, 2, null]);
  });
});
