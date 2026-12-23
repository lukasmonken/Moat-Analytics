/** Fração da D&A abaixo da qual o CAPEX publicado pode estar incompleto. */
export const lowCapexShare = 0.35;

export function isLowCapexCoverage(capexBrl: number, depreciationBrl: number) {
  return depreciationBrl > 0 && capexBrl < lowCapexShare * depreciationBrl;
}
