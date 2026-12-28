import type {
  MarketYieldsSnapshot,
  TrailingAccountsSnapshot,
  TrailingCompany,
} from '@moat/data-contracts';
import { trailingFactors } from '../ranking/trailingFactors';
import {
  annualObservation,
  annualRate,
  type Company,
  type ComparisonData,
} from './companyQualityData';

type Filing = NonNullable<TrailingCompany['filing']>;

/** Contas e indicadores dos últimos 12 meses de uma empresa, iguais aos do ranking. */
export interface RecentAccounts {
  accounts: TrailingCompany & { filing: Filing };
  factors: NonNullable<ReturnType<typeof trailingFactors>>;
}
export type RecentByName = ReadonlyMap<string, RecentAccounts>;

export function recentAccounts(
  { roic }: ComparisonData,
  trailing: TrailingAccountsSnapshot | null,
  market: MarketYieldsSnapshot | null,
): RecentByName {
  const recent = new Map<string, RecentAccounts>();
  if (trailing?.manifest.asOf !== roic.asOf) return recent;
  for (const accounts of trailing.companies) {
    const factors = trailingFactors(accounts, roic.taxRate, market);
    const { filing } = accounts;
    if (factors && filing)
      recent.set(accounts.name, { accounts: { ...accounts, filing }, factors });
  }
  return recent;
}

/** Retorno de 12 meses quando a empresa tem balanço posterior ao da base. Sem ele, vale o exercício. */
export function companyRate(company: Company, year: number, recent: RecentAccounts | undefined) {
  if (recent) {
    const { value, gap } = recent.factors.profitability;
    return { value, reason: gap?.reason ?? null };
  }
  const observation = annualObservation(company, year);
  const value = annualRate(observation);
  return {
    value,
    reason:
      observation?.reason ??
      (value === null ? 'Demonstrativo indisponível para este exercício.' : null),
  };
}

/** As três parcelas que somam o resultado de 12 meses. */
export function resultParts({ accounts }: RecentAccounts) {
  const isRoic = accounts.metric === 'ROIC';
  const part = accounts.parts[isRoic ? 'ebitBrl' : 'netIncomeBrl'];
  const closingYear = Number(accounts.filing.referenceDate.slice(0, 4));
  return {
    label: isRoic ? 'EBIT' : 'Lucro líquido da controladora',
    total: isRoic ? accounts.ebitBrl : accounts.netIncomeBrl,
    parts: part
      ? [
          { label: `Exercício de ${closingYear - 1}`, amount: part.annual },
          { label: `Mais o acumulado de ${closingYear}`, amount: part.current },
          { label: `Menos o mesmo período de ${closingYear - 1}`, amount: part.prior },
        ]
      : [],
  };
}
