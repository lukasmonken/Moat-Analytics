import { readFileSync } from 'node:fs';
import { parseQuarterlyResults } from '@moat/data-contracts';
import { describe, expect, it } from 'vitest';
import {
  quarterlyImage,
  quarterlyMeasures,
} from '../apps/web/src/features/sheet/QuarterlyEvolution';
import {
  quarterlyRows,
  type QuarterlyMeasure,
} from '../apps/web/src/shared/analytics/quarterlyRows';
import {
  chartFilename,
  columnScale,
  currencyPoints,
} from '../apps/web/src/shared/export/chartImage';

const { companies } = parseQuarterlyResults(
  JSON.parse(readFileSync('tests/fixtures/quarterly-results-2026-09.json', 'utf8')),
);

function image(name: string, key: QuarterlyMeasure, restatedYear: number | null = null) {
  const company = companies.find((entry) => entry.name.startsWith(name));
  const measure = quarterlyMeasures('ROIC').find((entry) => entry.key === key);
  if (!company || !measure) throw new Error(name);
  return quarterlyImage(company.name, quarterlyRows(company, restatedYear), measure, restatedYear);
}
const plain = (text: string) => text.replace(/[\u00a0\u202f]/g, ' ');

describe('Gráfico para vídeo', () => {
  it('mantém o zero na escala, com ou sem prejuízo', () => {
    const profit = columnScale([8, 10, null], 100, 500);
    expect([profit(0), profit(10), profit(5)]).toEqual([500, 100, 300]);
    const mixed = columnScale([10, -30], 100, 500);
    expect([mixed(10), mixed(0), mixed(-30)]).toEqual([100, 200, 500]);
    const loss = columnScale([-5, -10], 100, 500);
    expect([loss(0), loss(-10)]).toEqual([100, 500]);
  });

  it('usa uma só unidade em todas as colunas', () => {
    const point = (value: number | null) => ({ label: '1T26', value });
    const billions = currencyPoints([point(1_000_000_000), point(95_000_000), point(null)]);
    expect(billions.unit).toBe('em R$ bilhões');
    expect(billions.points.map(({ text }) => text)).toEqual(['1,00', '0,10', 'sem dado']);
    const millions = currencyPoints([point(-381_350_000), point(-10_000)]);
    expect(millions.unit).toBe('em R$ milhões');
    expect(millions.points.map(({ text }) => text)).toEqual(['-381,4', '0,0']);
  });

  it('leva o último trimestre, a fonte e as ressalvas', () => {
    const revenue = image('WEG', 'revenueBrl');
    expect(revenue.subtitle).toBe('Receita por trimestre, em R$ bilhões');
    expect(plain(revenue.highlight)).toBe('3T26: R$ 10,86 bi (+5,7% sobre o 3T25)');
    expect(revenue.points.at(-1)?.text).toBe('10,86');
    expect(revenue.notes).toEqual([
      'Fonte: CVM. Dados até 30/09/2026.',
      '4º trimestre calculado: ano menos nove meses.',
    ]);

    const margin = image('MOTIVA', 'operatingMargin', 2025);
    expect(margin.highlight).toBe('3T26: 33,98%');
    expect(margin.points.find(({ label }) => label === '4T25')?.text).toBe('sem dado');
    // Sem nenhum 4º trimestre no gráfico, a nota do cálculo não aparece.
    expect(margin.notes).toEqual([
      'Fonte: CVM. Dados até 30/09/2026.',
      'A empresa mudou depois os números de 2025.',
    ]);
  });

  it('gera um nome de arquivo sem acento nem espaço', () => {
    expect(chartFilename('AÇÃO & CIA S.A. (ACAO3)', 'Margem EBIT', '3T26')).toBe(
      'moat-acao-cia-s-a-acao3-margem-ebit-3t26.png',
    );
  });
});
