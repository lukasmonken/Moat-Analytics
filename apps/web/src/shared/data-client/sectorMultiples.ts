import { parseSectorMultiples } from '@moat/data-contracts';
import sectorMultiplesUrl from '../../../../../data/public/cvm-sector-multiples.json?url&no-inline';

export async function loadSectorMultiples(signal: AbortSignal) {
  const response = await fetch(sectorMultiplesUrl, { signal });
  if (!response.ok) throw new Error('Falha ao carregar as contas dos múltiplos.');
  return parseSectorMultiples(await response.json());
}
