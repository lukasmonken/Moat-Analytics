import type { CompanyHistory } from '@moat/data-contracts';
import { describe, expect, it } from 'vitest';
import { cashImage, cashReport } from '../apps/web/src/features/ranking/cashPresentation';
import { cashConversions, orderConversions } from '../apps/web/src/shared/analytics/cashConversion';

/** Empresa inventada. EBIT zero deixa o caixa igual ao EBITDA menos o giro. */
function company(name: string, changes: (number | null)[], ebitda = 100) {
  const years = changes.map((change, index) => ({
    endDate: `${2026 - changes.length + index}-12-31`,
    form: 'DFP',
    filingUrl: null,
    ebitBrl: 0,
    ebitdaBrl: ebitda,
    workingCapitalChangeBrl: change,
    gaps: change === null ? { workingCapitalChangeBrl: 'Balanço sem estoques.' } : {},
  }));
  return {
    name,
    sector: 'Teste',
    history: { name, metric: 'ROIC', years, quarters: [], gap: null } as unknown as CompanyHistory,
  };
}
const companies = [
  company('ALFA', [0, 0, 0, 0, 50]),
  company('BETA', [150, 150, 150, 150, 0]),
  company('IGUAL', [0, 0, 0, 0, 50]),
  company('FALTA', [0, null, 0, 0, 20]),
  company('NOVA', [0, 0]),
  company('PREJUIZO', [0, 0, 0, 0, 0], -10),
];

describe('Caixa do EBITDA', () => {
  const all = cashConversions(companies, 2025, 'years');

  it('soma os cinco anos antes de dividir e repete a posição no empate', () => {
    expect(
      orderConversions(all, 'least').map(({ name, share, place }) => [name, share, place]),
    ).toEqual([
      ['BETA', -0.2, 1],
      ['ALFA', 0.9, 2],
      ['IGUAL', 0.9, 2],
    ]);
    expect(orderConversions(all, 'most').map(({ place }) => place)).toEqual([1, 1, 3]);
  });

  it('deixa de fora quem não tem os cinco anos ou o EBITDA positivo, com o motivo', () => {
    const reasons = new Map(all.map(({ name, reason }) => [name, reason]));
    expect(reasons.get('ALFA')).toBeNull();
    expect(reasons.get('FALTA')).toBe('2022: Balanço sem estoques.');
    expect(reasons.get('NOVA')).toMatch(/todos os anos/);
    expect(reasons.get('PREJUIZO')).toMatch(/negativo ou zero/);
    // No último ano, só ele precisa estar completo.
    const last = cashConversions(companies, 2025, 'year');
    expect(last.find(({ name }) => name === 'FALTA')?.share).toBe(0.8);
    expect(last.find(({ name }) => name === 'BETA')?.share).toBe(1);
  });

  it('leva os mesmos números para a imagem e o Excel', () => {
    const ranked = orderConversions(all, 'least');
    const image = cashImage({
      rows: ranked,
      compared: ranked.length,
      order: 'least',
      period: '2021 a 2025 somados',
      sector: '',
      tickers: new Map([['BETA', 'BETA3']]),
      size: 5,
    });
    expect(image.rows[0]).toMatchObject({ place: 1, label: 'BETA3', text: '-20,00%' });
    const report = { ranked, all, order: 'least', period: '2025' } as const;
    const [sheet] = cashReport(report, 'all', []).sheets;
    expect(sheet?.rows).toHaveLength(6);
    expect(sheet?.rows[0]).toEqual(['BETA', 'Teste', 500, -100, -0.2, null]);
  });
});
