import type {
  QuarterlyCompany,
  QuarterlyField,
} from '../../../../../packages/data-contracts/src/quarterly-results.ts';

export type QuarterlyMeasure = QuarterlyField | 'operatingMargin';

export interface Measure {
  value: number | null;
  reason: string | null;
  /** Sobre o mesmo trimestre do ano anterior: fração nos valores em reais e diferença na margem. */
  change: number | null;
}
export interface PeriodRow<Key extends string> {
  label: string;
  endDate: string;
  form: 'ITR' | 'DFP';
  filingUrl: string | null;
  measures: Record<Key, Measure>;
}
export type QuarterlyRow = PeriodRow<QuarterlyMeasure>;
export interface Period<Key extends string> extends Omit<PeriodRow<Key>, 'measures'> {
  values: Record<Key, number | null>;
  reasons: Partial<Record<Key, string | undefined>>;
}

/** 2026-09-30 vira 3T26. */
export const quarterLabel = (endDate: string) =>
  `${Number(endDate.slice(5, 7)) / 3}T${endDate.slice(2, 4)}`;

/** Parte sobre a receita, com o motivo quando falta uma das contas. */
export function marginOf(
  part: number | null,
  revenue: number | null,
  partGap: string | undefined,
  revenueGap: string | undefined,
) {
  if (part !== null && revenue !== null && revenue > 0) return { value: part / revenue };
  return { value: null, reason: revenueGap ?? partGap ?? 'Receita negativa ou zero.' };
}

/** Margem ou parte de outra conta: aparece em percentual e varia em pontos. */
export const isRate = (key: string) => /(Margin|Share)$/.test(key);

/**
 * Variação sobre o mesmo período do ano anterior, `lag` posições antes. Quando a empresa muda depois
 * os números do ano-base, os dois períodos têm critérios diferentes e a variação fica vazia.
 */
export function comparePeriods<Key extends string>(
  periods: Period<Key>[],
  lag: number,
  restatedYear: number | null,
): PeriodRow<Key>[] {
  return periods.map(({ values, reasons, ...period }, index) => {
    const comparable = Number(period.endDate.slice(0, 4)) - 1 !== restatedYear;
    const before = comparable ? periods[index - lag]?.values : undefined;
    const measure = (key: Key): Measure => {
      const value = values[key];
      const past = before?.[key] ?? null;
      let change = null;
      if (value !== null && past !== null) {
        if (isRate(key)) change = value - past;
        // Com prejuízo em um dos lados, o percentual não tem leitura.
        else if (past > 0 && value > 0) change = value / past - 1;
      }
      return { value, reason: value === null ? (reasons[key] ?? null) : null, change };
    };
    const measures = Object.fromEntries(
      (Object.keys(values) as Key[]).map((key) => [key, measure(key)]),
    ) as Record<Key, Measure>;
    return { ...period, measures };
  });
}

/** Trimestres com a margem e a variação anual. */
export function quarterlyRows(
  { quarters }: Pick<QuarterlyCompany, 'quarters'>,
  restatedYear: number | null,
): QuarterlyRow[] {
  return comparePeriods(
    quarters.map(({ revenueBrl, ebitBrl, netIncomeBrl, gaps, endDate, form, filingUrl }) => {
      const margin = marginOf(ebitBrl, revenueBrl, gaps.ebitBrl, gaps.revenueBrl);
      return {
        label: quarterLabel(endDate),
        endDate,
        form,
        filingUrl,
        values: { revenueBrl, ebitBrl, netIncomeBrl, operatingMargin: margin.value },
        reasons: { ...gaps, operatingMargin: margin.reason },
      };
    }),
    4,
    restatedYear,
  );
}
