import { parseIpcaRate } from '@moat/data-contracts';
import { loadSgsRate } from './sgsRate';

export type { InflationRate } from '@moat/data-contracts';

export const ipcaRateUrl =
  'https://api.bcb.gov.br/dados/serie/bcdata.sgs.13522/dados/ultimos/1?formato=json';

export function loadInflationRate(signal: AbortSignal) {
  return loadSgsRate(ipcaRateUrl, signal, parseIpcaRate);
}
