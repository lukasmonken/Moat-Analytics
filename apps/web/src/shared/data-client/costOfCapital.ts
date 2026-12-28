import { parseCostOfCapital } from '@moat/data-contracts';
import costOfCapitalUrl from '../../../../../data/public/cost-of-capital.json?url&no-inline';

export async function loadCostOfCapital(signal: AbortSignal) {
  const response = await fetch(costOfCapitalUrl, { signal });
  if (!response.ok) throw new Error('Falha ao carregar o custo do capital.');
  return parseCostOfCapital(await response.json());
}
