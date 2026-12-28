import type {
  AnnualField,
  CompanyHistory,
  HistoryField,
} from '../../../../../packages/data-contracts/src/company-history.ts';
import type {
  QuarterlyCompany,
  QuarterlyField,
} from '../../../../../packages/data-contracts/src/quarterly-results.ts';
import { roicTaxRate } from '../../../../../packages/data-contracts/src/sector-comparison.ts';
import {
  comparePeriods,
  marginOf,
  quarterLabel,
  type Period,
  type PeriodRow,
} from './quarterlyRows.ts';

export type EvolutionPeriod = 'quarter' | 'year';
/** Contas que só existem por ano. */
export type AnnualMeasure =
  | 'ebitdaBrl'
  | 'estimatedTaxBrl'
  | 'workingCapitalChangeBrl'
  | 'ebitdaCashBrl'
  | 'ebitdaCashShare'
  | 'dividendsJcpBrl'
  | 'payoutShare';
export type EvolutionMeasure =
  | QuarterlyField
  | Exclude<HistoryField, 'totalIncomeBrl' | 'grossProfitBrl'>
  | 'operatingMargin'
  | 'grossMargin'
  | 'netMargin'
  | AnnualMeasure;
export type EvolutionRow = PeriodRow<EvolutionMeasure>;

const bankMeasures = new Set<EvolutionMeasure>(['netIncomeBrl', 'dividendsJcpBrl', 'payoutShare']);

/** Bancos e seguradoras só têm lucro e dividendos: as outras contas não têm o mesmo sentido neles. */
export const appliesTo = (metric: 'ROIC' | 'ROE', key: EvolutionMeasure) =>
  metric === 'ROIC' || bankMeasures.has(key);

type Field = QuarterlyField | HistoryField | AnnualField;
interface Accounts extends Partial<Record<Field, number | null>> {
  gaps: Partial<Record<Field, string>>;
}

export const noProfit = 'Não se aplica: a empresa não teve lucro.';
export const noEbitda = 'Não se aplica: o EBITDA foi negativo ou zero.';

/** Parte de um total que só tem leitura quando ele é positivo. */
export function shareOf(part: number | null, total: number | null, negative: string) {
  if (part === null || total === null) return { value: null };
  return total > 0 ? { value: part / total } : { value: null, reason: negative };
}

/**
 * Caixa a partir do EBITDA: tira o imposto estimado sobre o EBIT e o dinheiro que ficou em clientes
 * e estoques, já descontados os fornecedores. EBIT negativo não gera imposto nem crédito.
 */
export function ebitdaCash({
  ebitBrl,
  ebitdaBrl,
  workingCapitalChangeBrl,
}: Partial<Record<AnnualField, number | null>>) {
  const estimatedTaxBrl = ebitBrl == null ? null : Math.max(ebitBrl, 0) * roicTaxRate;
  const cash =
    ebitdaBrl == null || estimatedTaxBrl === null || workingCapitalChangeBrl == null
      ? null
      : ebitdaBrl - estimatedTaxBrl - workingCapitalChangeBrl;
  return { estimatedTaxBrl, cash };
}

/** A margem líquida usa o lucro com a parte dos não controladores, como nas margens anuais do site. */
function complete(
  period: Omit<Period<EvolutionMeasure>, 'values' | 'reasons'>,
  accounts: Accounts,
): Period<EvolutionMeasure> {
  const { gaps } = accounts;
  const value = (field: Field) => accounts[field] ?? null;
  const margin = (field: Field) =>
    marginOf(value(field), value('revenueBrl'), gaps[field], gaps.revenueBrl);
  const operating = margin('ebitBrl');
  const gross = margin('grossProfitBrl');
  const net = margin('totalIncomeBrl');
  const { estimatedTaxBrl, cash } = ebitdaCash(accounts);
  const cashGap = gaps.ebitdaBrl ?? gaps.ebitBrl ?? gaps.workingCapitalChangeBrl;
  const cashShare = shareOf(cash, value('ebitdaBrl'), noEbitda);
  const payout = shareOf(value('dividendsJcpBrl'), value('netIncomeBrl'), noProfit);
  return {
    ...period,
    values: {
      revenueBrl: value('revenueBrl'),
      ebitBrl: value('ebitBrl'),
      operatingMargin: operating.value,
      netIncomeBrl: value('netIncomeBrl'),
      grossMargin: gross.value,
      netMargin: net.value,
      netDebtBrl: value('netDebtBrl'),
      grossDebtBrl: value('grossDebtBrl'),
      operatingCashBrl: value('operatingCashBrl'),
      ebitdaBrl: value('ebitdaBrl'),
      estimatedTaxBrl,
      workingCapitalChangeBrl: value('workingCapitalChangeBrl'),
      ebitdaCashBrl: cash,
      ebitdaCashShare: cashShare.value,
      dividendsJcpBrl: value('dividendsJcpBrl'),
      payoutShare: payout.value,
    },
    reasons: {
      ...gaps,
      operatingMargin: operating.reason,
      grossMargin: gross.reason,
      netMargin: net.reason,
      estimatedTaxBrl: gaps.ebitBrl,
      ebitdaCashBrl: cashGap,
      ebitdaCashShare: cashShare.reason ?? cashGap,
      payoutShare: payout.reason ?? gaps.dividendsJcpBrl ?? gaps.netIncomeBrl,
    },
  };
}

const waiting = 'Ainda não coletado para este trimestre.';
const notCollected: Accounts['gaps'] = {
  grossProfitBrl: waiting,
  totalIncomeBrl: waiting,
  operatingCashBrl: waiting,
  grossDebtBrl: waiting,
  netDebtBrl: waiting,
};

/** Trimestres ou anos de uma empresa, com as contas dos dois lotes da CVM. */
export function evolutionRows(
  quarterly: Pick<QuarterlyCompany, 'quarters'> | null,
  history: Pick<CompanyHistory, 'years' | 'quarters'> | null,
  period: EvolutionPeriod,
  restatedYear: number | null,
): EvolutionRow[] {
  if (period === 'year')
    return comparePeriods(
      (history?.years ?? []).map((year) => {
        const { endDate, form, filingUrl } = year;
        return complete({ label: endDate.slice(0, 4), endDate, form, filingUrl }, year);
      }),
      1,
      restatedYear,
    );
  const extras = new Map(history?.quarters.map((quarter) => [quarter.endDate, quarter]));
  return comparePeriods(
    (quarterly?.quarters ?? []).map((quarter) => {
      const { endDate, form, filingUrl } = quarter;
      const extra = extras.get(endDate);
      return complete(
        { label: quarterLabel(endDate), endDate, form, filingUrl },
        { ...extra, ...quarter, gaps: { ...(extra?.gaps ?? notCollected), ...quarter.gaps } },
      );
    }),
    4,
    restatedYear,
  );
}
