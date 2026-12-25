import { parseSectorMultiples, parseTrailingAccounts } from '@moat/data-contracts';
import sectorMultiplesUrl from '../../../../../data/public/cvm-sector-multiples.json?url&no-inline';
import trailingAccountsUrl from '../../../../../data/public/cvm-trailing-accounts.json?url&no-inline';

export async function loadTrailingAccounts(signal: AbortSignal) {
  const response = await fetch(trailingAccountsUrl, { signal });
  if (!response.ok) throw new Error('Falha ao carregar as contas de 12 meses.');
  return parseTrailingAccounts(await response.json());
}

export async function loadSectorMultiples(signal: AbortSignal) {
  const [annual, trailing] = await Promise.all(
    [sectorMultiplesUrl, trailingAccountsUrl].map(async (url): Promise<unknown> => {
      const response = await fetch(url, { signal });
      if (!response.ok) throw new Error('Falha ao carregar as contas dos múltiplos.');
      return response.json();
    }),
  );
  const accounts = {
    annual: parseSectorMultiples(annual),
    trailing: parseTrailingAccounts(trailing),
  };
  if (accounts.annual.manifest.asOf !== accounts.trailing.manifest.asOf)
    throw new Error('As contas anuais e de 12 meses têm seleções diferentes.');
  return accounts;
}
