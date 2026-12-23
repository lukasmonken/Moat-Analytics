export const lowCapexShare = 0.35;

// O corte só aciona um aviso na tela. Nenhum cálculo usa este resultado.
export function isLowCapexCoverage(capexBrl: number, depreciationBrl: number): boolean {
  return depreciationBrl > 0 && capexBrl < lowCapexShare * depreciationBrl;
}
