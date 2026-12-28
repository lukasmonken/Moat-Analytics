import { parseLatestResults } from '@moat/data-contracts';
import latestResultsUrl from '../../../../../data/public/cvm-latest-results.json?url&no-inline';

export async function loadLatestResults(signal: AbortSignal) {
  const response = await fetch(latestResultsUrl, { signal });
  if (!response.ok) throw new Error('Falha ao carregar os últimos balanços.');
  return parseLatestResults(await response.json());
}
