import type { SectorMultiplesCompany, TrailingCompany } from '@moat/data-contracts';
// O build também usa este arquivo fora do Vite, que exige as extensões.
import { roicTaxRate } from '../../../../../packages/data-contracts/src/sector-comparison.ts';
import {
  accountingMeasures,
  unavailable,
  type AccountingKey,
  type Measure,
} from '../../shared/analytics/multiples.ts';
import { trailingFactors } from '../ranking/trailingFactors.ts';

/**
 * Indicadores sem preço. ROIC ou ROE, margem e dívida usam 12 meses, com a mesma rentabilidade do
 * ranking. Os valores por ação ficam no exercício, assim como a empresa sem balanço posterior a ele.
 */
export function currentMeasures(
  company: SectorMultiplesCompany,
  accounts: TrailingCompany,
): Record<AccountingKey, Measure> {
  const annual = accountingMeasures(company);
  const profitability = trailingFactors(accounts, roicTaxRate, null)?.profitability;
  if (!profitability) return annual;
  const { operatingMargin, leverage } = accountingMeasures({
    ...accounts,
    returnRate: null,
    shares: null,
  });
  const { value, gap } = profitability;
  const returnRate: Measure =
    value === null ? unavailable(gap?.reason) : { status: 'ok', value, reason: null };
  return { ...annual, returnRate, operatingMargin, leverage };
}
