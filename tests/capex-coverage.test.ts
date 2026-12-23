import { describe, expect, it } from 'vitest';
import { isLowCapexCoverage, lowCapexShare } from '../apps/web/src/shared/analytics/capexCoverage';

describe('Cobertura do CAPEX', () => {
  it('destaca só o CAPEX abaixo de 35% da depreciação e amortização', () => {
    expect(lowCapexShare).toBe(0.35);
    expect(isLowCapexCoverage(34.9, 100)).toBe(true);
    expect(isLowCapexCoverage(0, 100)).toBe(true);
    expect(isLowCapexCoverage(35, 100)).toBe(false);
    expect(isLowCapexCoverage(128, 100)).toBe(false);
  });

  it('não destaca sem depreciação positiva', () => {
    expect(isLowCapexCoverage(0, 0)).toBe(false);
    expect(isLowCapexCoverage(-10, 0)).toBe(false);
    expect(isLowCapexCoverage(-10, -5)).toBe(false);
  });
});
