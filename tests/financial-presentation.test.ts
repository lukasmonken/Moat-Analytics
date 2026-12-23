import { describe, expect, it } from 'vitest';
import {
  formatAmount,
  formatCurrency,
} from '../apps/web/src/features/company/financialPresentation';
import { unsignedZero } from '../apps/web/src/shared/analytics/unsignedZero';
import { formatPoints, formatRate } from '../apps/web/src/features/company/QualityHistory';
import { formatRatio } from '../apps/web/src/shared/analytics/ratios';

describe('Formatação de valores', () => {
  it.each([
    [362_523_865.5, 'R$ 362.523.865,50'],
    [68_073_480_000, 'R$ 68.073.480.000,00'],
    [-0.005, '-R$ 0,01'],
    [-0.004, 'R$ 0,00'],
    [-0, 'R$ 0,00'],
  ])('mostra %d em reais com duas casas e sem zero negativo', (value, text) => {
    expect(formatCurrency(value).replace(/\s/g, ' ')).toBe(text);
  });

  it('tira o sinal só do que arredonda para zero na precisão exibida', () => {
    expect(formatAmount(-0.001)).toBe('0');
    expect(formatAmount(-1234.5)).toBe('-1.234,5');
    expect(Object.is(unsignedZero(-0.00004, 0.0001), 0)).toBe(true);
    expect(unsignedZero(-0.00005, 0.0001)).toBe(-0.00005);
  });

  it('não mostra zero negativo em taxas, pontos e múltiplos', () => {
    expect([formatRate(-0.00004), formatPoints(-0.004), formatRatio(-0.004)]).toEqual([
      '0,00%',
      '0,00 p.p.',
      '0,00×',
    ]);
    expect(formatRate(-0.0001)).toBe('-0,01%');
  });
});
