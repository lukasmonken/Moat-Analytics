import type { CompanyCostOfCapital, CostOfCapitalSnapshot } from '@moat/data-contracts';
import { capitalLabel } from '../../shared/analytics/capitalMeasures';
import type { RiskFreeRate } from '../../shared/data-client/riskFreeRate';

export type DiscountChoice = 'cdi' | 'wacc';

/** Taxa que desconta os fluxos, com a origem. */
export type Discount =
  | { kind: 'cdi'; name: 'CDI'; value: number; rate: RiskFreeRate }
  | {
      kind: 'wacc';
      name: string;
      value: number;
      company: CompanyCostOfCapital;
      parameters: CostOfCapitalSnapshot['manifest'];
    };

export type DiscountState = Discount | { value: null; name: string; reason: string };

export function cdiDiscount(rate: RiskFreeRate | null): DiscountState {
  return rate
    ? { kind: 'cdi', name: 'CDI', value: rate.value, rate }
    : { name: 'CDI', value: null, reason: 'O cálculo aguarda o CDI do Banco Central.' };
}

/** WACC da empresa. Em bancos e seguradoras, o custo do capital próprio. */
export function capitalDiscount(
  { name, metric }: { name: string; metric: 'ROIC' | 'ROE' },
  costs: CostOfCapitalSnapshot | null,
  asOf: string,
): DiscountState {
  const label = capitalLabel(metric);
  const company =
    costs?.manifest.asOf === asOf ? costs.companies.find((item) => item.name === name) : undefined;
  if (!costs || !company || company.metric !== metric)
    return { name: label, value: null, reason: 'Custo do capital indisponível.' };
  if (company.costOfCapital === null)
    return {
      name: label,
      value: null,
      reason: company.gap ?? 'Custo do capital indisponível.',
    };
  return {
    kind: 'wacc',
    name: label,
    value: company.costOfCapital,
    company,
    parameters: costs.manifest,
  };
}
