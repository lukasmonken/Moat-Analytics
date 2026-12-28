import type {
  CompanyHistory,
  HistoryField,
} from '../../../../../packages/data-contracts/src/company-history.ts';
import type {
  QuarterlyCompany,
  QuarterlyField,
} from '../../../../../packages/data-contracts/src/quarterly-results.ts';
import {
  comparePeriods,
  marginOf,
  quarterLabel,
  type Period,
  type PeriodRow,
} from './quarterlyRows.ts';

export type EvolutionPeriod = 'quarter' | 'year';
export type EvolutionMeasure =
  | QuarterlyField
  | Exclude<HistoryField, 'totalIncomeBrl' | 'grossProfitBrl'>
  | 'operatingMargin'
  | 'grossMargin'
  | 'netMargin';
export type EvolutionRow = PeriodRow<EvolutionMeasure>;

type Field = QuarterlyField | HistoryField;
interface Accounts extends Partial<Record<Field, number | null>> {
  gaps: Partial<Record<Field, string>>;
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
    },
    reasons: {
      ...gaps,
      operatingMargin: operating.reason,
      grossMargin: gross.reason,
      netMargin: net.reason,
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
