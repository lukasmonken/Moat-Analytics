import { parseCompanyHistory } from '@moat/data-contracts';
import companyHistoryUrl from '../../../../../data/public/cvm-company-history.json?url&no-inline';

export async function loadCompanyHistory(signal: AbortSignal) {
  const response = await fetch(companyHistoryUrl, { signal });
  if (!response.ok) throw new Error('Falha ao carregar o histórico das empresas.');
  return parseCompanyHistory(await response.json());
}
