import type {
  MultiplesAccount,
  MultiplesAccounts,
  SectorMultiplesCompany,
} from '@moat/data-contracts';

// As regras repetem as de apps/pipeline/src/moat_multiples.py. Os dois lados usam os casos de
// tests/fixtures/multiples-cases.json.
const ratios = [
  ['priceEarnings', false, 'netIncomeBrl', 'Lucro negativo ou zero.'],
  ['priceBook', false, 'equityBrl', 'Patrimônio negativo ou zero.'],
  ['priceSales', false, 'revenueBrl', 'Receita negativa ou zero.'],
  ['evEbitda', true, 'ebitdaBrl', 'EBITDA negativo ou zero.'],
  ['evEbit', true, 'ebitBrl', 'EBIT negativo ou zero.'],
  ['evSales', true, 'revenueBrl', 'Receita negativa ou zero.'],
] as const satisfies readonly (readonly [string, boolean, MultiplesAccount, string])[];

export type MultipleKey = (typeof ratios)[number][0] | 'dividendYield';

export type Measure =
  | { status: 'ok'; value: number; reason: null }
  | { status: 'notApplicable' | 'unavailable'; value: null; reason: string };

export const financialGap = 'Sem uso em bancos e seguradoras.';
export const withoutCap = 'Valor de mercado indisponível.';

const ok = (value: number): Measure => ({ status: 'ok', value, reason: null });
const notApplicable = (reason: string): Measure => ({
  status: 'notApplicable',
  value: null,
  reason,
});
export const unavailable = (reason: string | undefined): Measure => ({
  status: 'unavailable',
  value: null,
  reason: reason ?? 'Dado indisponível.',
});

/** Calcula os sete múltiplos. Cada lacuna traz o motivo. */
export function priceMultiples(
  base: MultiplesAccounts,
  marketCap: number | null,
): Record<MultipleKey, Measure> {
  const results = {} as Record<MultipleKey, Measure>;
  for (const [key, usesFirmValue, field, negative] of ratios) {
    const denominator = base[field];
    const debt = usesFirmValue ? base.netDebtBrl : 0;
    if (base.metric === 'ROE' && (usesFirmValue || field === 'revenueBrl'))
      results[key] = notApplicable(financialGap);
    else if (denominator === null) results[key] = unavailable(base.gaps[field]);
    else if (denominator <= 0) results[key] = notApplicable(negative);
    else if (debt === null) results[key] = unavailable(base.gaps.netDebtBrl);
    else if (marketCap === null) results[key] = unavailable(withoutCap);
    else {
      const numerator = marketCap + debt;
      results[key] =
        numerator > 0
          ? ok(numerator / denominator)
          : notApplicable('Valor da firma negativo ou zero.');
    }
  }
  const paid = base.dividendsJcpBrl;
  if (paid === null) results.dividendYield = unavailable(base.gaps.dividendsJcpBrl);
  else if (marketCap === null) results.dividendYield = unavailable(withoutCap);
  else results.dividendYield = ok(paid / marketCap);
  return results;
}

export function outstandingShares({ shares }: Pick<SectorMultiplesCompany, 'shares'>) {
  return shares && shares.common + shares.preferred;
}

export type AccountingKey =
  'returnRate' | 'operatingMargin' | 'leverage' | 'earningsPerShare' | 'bookPerShare';

/** Indicadores que dispensam preço. */
export function accountingMeasures(
  company: MultiplesAccounts & Pick<SectorMultiplesCompany, 'returnRate' | 'shares'>,
): Record<AccountingKey, Measure> {
  const { gaps, metric, revenueBrl, ebitBrl, ebitdaBrl, netDebtBrl } = company;
  const shares = outstandingShares(company);
  const perShare = (field: 'netIncomeBrl' | 'equityBrl') => {
    const value = company[field];
    if (value === null) return unavailable(gaps[field]);
    return shares === null ? unavailable(gaps.shares) : ok(value / shares);
  };
  const operating = (measure: () => Measure) =>
    metric === 'ROE' ? notApplicable(financialGap) : measure();
  return {
    returnRate: company.returnRate === null ? unavailable(gaps.returnRate) : ok(company.returnRate),
    operatingMargin: operating(() => {
      if (revenueBrl === null || ebitBrl === null)
        return unavailable(gaps.revenueBrl ?? gaps.ebitBrl);
      return revenueBrl > 0 ? ok(ebitBrl / revenueBrl) : notApplicable('Receita negativa ou zero.');
    }),
    leverage: operating(() => {
      if (ebitdaBrl === null || netDebtBrl === null)
        return unavailable(gaps.ebitdaBrl ?? gaps.netDebtBrl);
      return ebitdaBrl > 0 ? ok(netDebtBrl / ebitdaBrl) : notApplicable('EBITDA negativo ou zero.');
    }),
    earningsPerShare: perShare('netIncomeBrl'),
    bookPerShare: perShare('equityBrl'),
  };
}
