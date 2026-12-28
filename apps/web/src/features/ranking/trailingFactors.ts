import type { MarketYieldsSnapshot, TrailingCompany } from '@moat/data-contracts';
// O build também usa este arquivo fora do Vite, que exige as extensões.
import { hasRecentFiling } from '../../../../../packages/data-contracts/src/trailing-accounts.ts';
import type { FactorGap } from './fundamentalRanks';

interface Factor {
  value: number | null;
  gap?: FactorGap;
}

const missing = (reason: string | undefined): Factor => ({
  value: null,
  gap: { status: 'unavailable', reason: reason ?? 'Valor indisponível.' },
});
const notApplicable = (reason: string): Factor => ({
  value: null,
  gap: { status: 'not-applicable', reason },
});

/** Rentabilidade, dívida e preço com os últimos 12 meses. Sem balanço posterior ao da base, vale o exercício. */
export function trailingFactors(
  company: TrailingCompany | undefined,
  taxRate: number,
  market: MarketYieldsSnapshot | null,
) {
  if (!company || !hasRecentFiling(company)) return null;
  const { capital, gaps, filing } = company;
  const isRoic = company.metric === 'ROIC';
  const earnings = isRoic
    ? company.ebitBrl === null
      ? null
      : company.ebitBrl * (1 - taxRate)
    : company.netIncomeBrl;
  const earningsGap = isRoic ? gaps.ebitBrl : gaps.netIncomeBrl;

  let profitability: Factor;
  if (earnings === null) profitability = missing(earningsGap);
  else if (!capital) profitability = missing(company.capitalGap ?? undefined);
  else if (capital.openingBrl <= 0 || capital.closingBrl <= 0)
    profitability = missing('A base de abertura e a de encerramento precisam ser positivas.');
  else profitability = { value: earnings / ((capital.openingBrl + capital.closingBrl) / 2) };

  let leverage: Factor | null = null;
  if (isRoic) {
    const { ebitdaBrl, netDebtBrl } = company;
    if (ebitdaBrl === null || netDebtBrl === null)
      leverage = missing(ebitdaBrl === null ? gaps.ebitdaBrl : gaps.netDebtBrl);
    else if (ebitdaBrl <= 0) leverage = notApplicable('EBITDA estimado não positivo.');
    else leverage = { value: netDebtBrl / ebitdaBrl };
  }

  // Lote antigo sem valor de mercado, ou anterior ao balanço, mantém o rendimento que já traz.
  const quote = market?.companies.find(({ name }) => name === company.name);
  let price: Factor | null = null;
  if (market && quote?.marketCapBrl !== undefined && filing.receivedAt <= market.tradeDate) {
    const cap = quote.marketCapBrl;
    const debt = isRoic ? company.netDebtBrl : 0;
    if (cap === null)
      price = missing(quote.valuation.reason ?? 'Valor de mercado indisponível no pregão.');
    else if (earnings === null) price = missing(earningsGap);
    else if (debt === null) price = missing(gaps.netDebtBrl);
    else if (cap + debt <= 0)
      price = notApplicable('Valor da firma não positivo, com mais caixa do que valor de mercado.');
    else price = { value: earnings / (cap + debt) };
  }
  return { referenceDate: filing.referenceDate, profitability, leverage, price };
}
