import { normalizeSearch } from '../screener/presentation';

export interface SheetCompany {
  name: string;
  ticker: string | null;
}

/** Nome oficial ou código exatos escolhem uma empresa. Um trecho do nome pode trazer várias. */
export function findCompanies(companies: readonly SheetCompany[], text: string): SheetCompany[] {
  const query = normalizeSearch(text);
  if (!query) return [];
  const exact = companies.filter(
    ({ name, ticker }) =>
      normalizeSearch(name) === query || (ticker !== null && normalizeSearch(ticker) === query),
  );
  return exact.length > 0
    ? exact
    : companies.filter(
        ({ name, ticker }) =>
          normalizeSearch(name).includes(query) ||
          (ticker !== null && normalizeSearch(ticker).startsWith(query)),
      );
}
