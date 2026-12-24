import { parseCdiRate } from '@moat/data-contracts';
import { loadSgsRate } from './sgsRate';

export type { RiskFreeRate } from '@moat/data-contracts';

export const cdiRateUrl =
  'https://api.bcb.gov.br/dados/serie/bcdata.sgs.4389/dados/ultimos/1?formato=json';

export function loadRiskFreeRate(signal: AbortSignal) {
  return loadSgsRate(cdiRateUrl, signal, parseCdiRate);
}
