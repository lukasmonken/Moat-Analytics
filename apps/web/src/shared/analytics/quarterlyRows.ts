import type {
  QuarterlyCompany,
  QuarterlyField,
} from '../../../../../packages/data-contracts/src/quarterly-results.ts';

export type QuarterlyMeasure = QuarterlyField | 'operatingMargin';

interface Measure {
  value: number | null;
  reason: string | null;
  /** Sobre o mesmo trimestre do ano anterior: fração nos valores em reais e diferença na margem. */
  change: number | null;
}
export interface QuarterlyRow {
  label: string;
  endDate: string;
  form: 'ITR' | 'DFP';
  filingUrl: string | null;
  measures: Record<QuarterlyMeasure, Measure>;
}

/** 2026-09-30 vira 3T26. */
export const quarterLabel = (endDate: string) =>
  `${Number(endDate.slice(5, 7)) / 3}T${endDate.slice(2, 4)}`;

/**
 * Trimestres com a margem e a variação anual. Quando a empresa muda depois os números do ano-base,
 * o trimestre novo e o publicado na época têm critérios diferentes e a variação fica vazia.
 */
export function quarterlyRows(
  { quarters }: Pick<QuarterlyCompany, 'quarters'>,
  restatedYear: number | null,
): QuarterlyRow[] {
  const known = quarters.map((quarter) => {
    const { revenueBrl, ebitBrl, gaps } = quarter;
    const margin = revenueBrl !== null && revenueBrl > 0 && ebitBrl !== null;
    return {
      quarter,
      values: {
        revenueBrl,
        ebitBrl,
        netIncomeBrl: quarter.netIncomeBrl,
        operatingMargin: margin ? ebitBrl / revenueBrl : null,
      },
      reasons: {
        ...gaps,
        operatingMargin: margin
          ? undefined
          : (gaps.revenueBrl ?? gaps.ebitBrl ?? 'Receita negativa ou zero.'),
      } as Partial<Record<QuarterlyMeasure, string>>,
    };
  });
  return known.map(({ quarter, values, reasons }, index) => {
    const { endDate, form, filingUrl } = quarter;
    const comparable = Number(endDate.slice(0, 4)) - 1 !== restatedYear;
    const before = comparable ? known[index - 4]?.values : undefined;
    const measure = (key: QuarterlyMeasure): Measure => {
      const value = values[key];
      const past = before?.[key] ?? null;
      let change = null;
      if (value !== null && past !== null) {
        if (key === 'operatingMargin') change = value - past;
        // Com prejuízo em um dos lados, o percentual não tem leitura.
        else if (past > 0 && value > 0) change = value / past - 1;
      }
      return { value, reason: value === null ? (reasons[key] ?? null) : null, change };
    };
    return {
      label: quarterLabel(endDate),
      endDate,
      form,
      filingUrl,
      measures: {
        revenueBrl: measure('revenueBrl'),
        ebitBrl: measure('ebitBrl'),
        netIncomeBrl: measure('netIncomeBrl'),
        operatingMargin: measure('operatingMargin'),
      },
    };
  });
}
