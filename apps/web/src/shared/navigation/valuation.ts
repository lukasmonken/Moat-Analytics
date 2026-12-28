export const valuationCompanyParam = 'empresa';
export const valuationDiscountParam = 'desconto';

export function companyValuationPath(name: string) {
  const query = new URLSearchParams({ [valuationCompanyParam]: name });
  return `/valuation?${query}`;
}
