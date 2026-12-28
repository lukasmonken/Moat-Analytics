import { parseQuarterlyResults } from '@moat/data-contracts';
import quarterlyResultsUrl from '../../../../../data/public/cvm-quarterly-results.json?url&no-inline';

export async function loadQuarterlyResults(signal: AbortSignal) {
  const response = await fetch(quarterlyResultsUrl, { signal });
  if (!response.ok) throw new Error('Falha ao carregar os resultados trimestrais.');
  return parseQuarterlyResults(await response.json());
}
