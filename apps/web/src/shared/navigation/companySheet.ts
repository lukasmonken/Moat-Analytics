import { valuationCompanyParam } from './valuation';

export const sheetCompanyParam = valuationCompanyParam;

export function companySheetPath(name: string) {
  return `/ficha?${new URLSearchParams({ [sheetCompanyParam]: name })}`;
}
