export const valuationCompanyParam = 'empresa';

export function companyValuationPath(name: string) {
  const query = new URLSearchParams({ [valuationCompanyParam]: name });
  return `/valuation?${query}`;
}
