import { describe, expect, it } from 'vitest';
import {
  isHighCapex,
  isLowCapexCoverage,
  lowCapexShare,
  ownedDepreciation,
  separateCapex,
} from '../apps/web/src/shared/analytics/capexCoverage';

describe('Cobertura do CAPEX', () => {
  it('destaca CAPEX acima de 150% da depreciação e soma as compras de cada classe', () => {
    expect(isHighCapex(150, 100)).toBe(false);
    expect(isHighCapex(151, 100)).toBe(true);
    expect(isHighCapex(10, 0)).toBe(false);
    expect(
      separateCapex([
        { key: 'capex', amountBrl: -9 },
        { key: 'capexBiological', amountBrl: 0 },
        { key: 'fleetPurchases', amountBrl: -30 },
        { key: 'fleetDisposals', amountBrl: 21 },
      ]),
    ).toEqual([{ label: expect.stringContaining('frota'), amountBrl: 9 }]);
  });

  it('separa os aluguéis publicados em linha própria da depreciação do fluxo', () => {
    expect(ownedDepreciation({ depreciationBrl: 100 })).toBe(100);
    expect(
      ownedDepreciation({
        depreciationBrl: 100,
        depreciationAccounts: [
          { label: 'Depreciação e amortização', amountBrl: 50 },
          { label: 'Depreciação de direito de uso', amountBrl: 30 },
          { label: 'Amortização de intangível e de ativo de direito de uso', amountBrl: 20 },
        ],
      }),
    ).toBe(70);
  });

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
