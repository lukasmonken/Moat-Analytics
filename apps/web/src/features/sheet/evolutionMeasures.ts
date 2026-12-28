import {
  appliesTo,
  type EvolutionMeasure,
  type EvolutionPeriod,
  type EvolutionRow,
} from '../../shared/analytics/evolutionRows';
import { isRate, type Measure } from '../../shared/analytics/quarterlyRows';
import {
  currencyPoints,
  missing,
  type ChartImage,
  type GroupedImage,
} from '../../shared/export/chartImage';
import { formatPoints, formatRate } from '../company/QualityHistory';
import { formatCompactCurrency } from '../company/financialPresentation';
import { formatDate } from '../screener/presentation';

export interface MeasureOption {
  key: EvolutionMeasure;
  label: string;
  /** Aparece só depois de "Outros". */
  other?: boolean;
  /** Só existe por ano. Na ficha, tem um quadro próprio. */
  annual?: boolean;
}
export const measures: readonly MeasureOption[] = [
  { key: 'revenueBrl', label: 'Receita' },
  { key: 'ebitBrl', label: 'EBIT' },
  { key: 'operatingMargin', label: 'Margem EBIT' },
  { key: 'netIncomeBrl', label: 'Lucro' },
  { key: 'grossMargin', label: 'Margem bruta', other: true },
  { key: 'netMargin', label: 'Margem líquida', other: true },
  { key: 'netDebtBrl', label: 'Dívida líquida', other: true },
  { key: 'grossDebtBrl', label: 'Dívida bruta', other: true },
  { key: 'operatingCashBrl', label: 'Geração de caixa', other: true },
];

export const cashShare: MeasureOption = {
  key: 'ebitdaCashShare',
  label: 'Parte do EBITDA que vira caixa',
};
export const ebitdaCashMeasure: MeasureOption = {
  key: 'ebitdaCashBrl',
  label: 'Caixa a partir do EBITDA',
};
export const dividendsMeasure: MeasureOption = {
  key: 'dividendsJcpBrl',
  label: 'Dividendos e JCP pagos',
};
export const payoutMeasure: MeasureOption = {
  key: 'payoutShare',
  label: 'Parte do lucro paga em dividendos',
};
const annualMeasures: readonly MeasureOption[] = [
  { key: 'ebitdaBrl' as const, label: 'EBITDA' },
  ebitdaCashMeasure,
  cashShare,
  dividendsMeasure,
  payoutMeasure,
].map((measure) => ({ ...measure, other: true, annual: true }));

export const measuresFor = (metric: 'ROIC' | 'ROE', withOthers: boolean) =>
  measures.filter(({ key, other }) => appliesTo(metric, key) && (withOthers || !other));

/** As contas da comparação. As que só existem por ano entram com a série anual aberta. */
export const comparedMeasures = (
  metric: 'ROIC' | 'ROE',
  withHistory: boolean,
  period: EvolutionPeriod,
) => [
  ...measuresFor(metric, withHistory),
  ...(withHistory && period === 'year' ? annualMeasures : []).filter(({ key }) =>
    appliesTo(metric, key),
  ),
];

const variation = new Intl.NumberFormat('pt-BR', {
  style: 'percent',
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
  signDisplay: 'exceptZero',
});

export function measureText<Key extends EvolutionMeasure>(
  { measures: values }: { measures: Record<Key, Measure> },
  key: Key,
) {
  const { value, reason, change } = values[key];
  let text = reason?.startsWith('Não se aplica') ? 'Não se aplica' : 'Indisponível';
  if (value !== null) text = isRate(key) ? formatRate(value) : formatCompactCurrency(value);
  let difference = null;
  if (change !== null)
    difference = isRate(key) ? formatPoints(change * 100, true) : variation.format(change);
  return { text, reason: reason?.replace(/^Não se aplica: /, '') ?? null, change: difference };
}

/** O que a conta reúne, para a página e a imagem. */
const definitions: Partial<Record<EvolutionMeasure, string>> = {
  netIncomeBrl: 'Lucro dos controladores.',
  netMargin: 'Margem líquida: lucro total, com a parte dos não controladores, sobre a receita.',
  netDebtBrl:
    'Dívida líquida: empréstimos menos caixa, sem descontar aplicações financeiras. Negativa indica mais caixa que dívida.',
  grossDebtBrl: 'Dívida bruta: empréstimos e financiamentos do balanço.',
  operatingCashBrl: 'Geração de caixa: caixa das operações, antes dos investimentos.',
  ebitdaBrl: 'EBITDA: EBIT mais depreciação e amortização.',
  ebitdaCashBrl:
    'EBITDA menos imposto de 34% do EBIT e aumento do capital de giro. Antes de juros e investimentos.',
  ebitdaCashShare:
    'Caixa: EBITDA menos imposto de 34% do EBIT e aumento do capital de giro. Antes de juros e investimentos.',
  dividendsJcpBrl: 'Dividendos e JCP pagos no ano pela controladora.',
  payoutShare: 'Dividendos e JCP pagos no ano sobre o lucro dos controladores do mesmo ano.',
};
export const definitionOf = (key: EvolutionMeasure) => definitions[key] ?? null;

const isBalance = (key: EvolutionMeasure) => key === 'netDebtBrl' || key === 'grossDebtBrl';
export const derivesFourth = (
  rows: EvolutionRow[],
  key: EvolutionMeasure,
  period: EvolutionPeriod,
) =>
  period === 'quarter' &&
  !isBalance(key) &&
  rows.some(({ form, measures: values }) => form === 'DFP' && values[key].value !== null);

export const periodName = (key: EvolutionMeasure, period: EvolutionPeriod) =>
  isBalance(key)
    ? `no fim de cada ${period === 'quarter' ? 'trimestre' : 'ano'}`
    : `por ${period === 'quarter' ? 'trimestre' : 'ano'}`;

function chartPoints(key: EvolutionMeasure, points: { label: string; value: number | null }[]) {
  if (!isRate(key)) return currencyPoints(points);
  return {
    unit: key.endsWith('Share') ? 'em percentual' : 'sobre a receita',
    points: points.map((point) => ({
      ...point,
      text: point.value === null ? missing : formatRate(point.value),
    })),
  };
}

const notesFor = (
  rows: EvolutionRow[],
  { key }: MeasureOption,
  period: EvolutionPeriod,
  end: string | undefined,
) => {
  const definition = definitionOf(key);
  return [
    `Fonte: CVM. Dados até ${end ? formatDate(end) : ''}.`,
    ...(definition ? [definition] : []),
    ...(derivesFourth(rows, key, period) ? ['4º trimestre calculado: ano menos nove meses.'] : []),
  ];
};

/** Conteúdo da imagem para vídeo, com os mesmos valores da tabela. */
export function evolutionImage(
  title: string,
  rows: EvolutionRow[],
  measure: MeasureOption,
  period: EvolutionPeriod,
  restatedYear: number | null,
): ChartImage {
  const { key, label } = measure;
  const { unit, points } = chartPoints(
    key,
    rows.map((row) => ({ label: row.label, value: row.measures[key].value })),
  );
  const last = rows.at(-1);
  const latest = last && last.measures[key].value !== null ? measureText(last, key) : null;
  const past = last && Number(last.endDate.slice(0, 4)) - 1;
  const before = period === 'year' ? `${past}` : `${last?.label.slice(0, 2)}${`${past}`.slice(2)}`;
  return {
    title,
    subtitle: `${label} ${periodName(key, period)}, ${unit}`,
    highlight: latest
      ? `${last?.label}: ${latest.text}${latest.change ? ` (${latest.change} sobre ${period === 'year' ? '' : 'o '}${before})` : ''}`
      : '',
    points,
    notes: [
      ...notesFor(rows, measure, period, last?.endDate),
      ...(restatedYear === null ? [] : [`A empresa mudou depois os números de ${restatedYear}.`]),
    ],
  };
}

export interface ComparedSeries {
  name: string;
  /** Posição da cor. Acompanha a empresa enquanto ela estiver na comparação. */
  color: number;
  rows: EvolutionRow[];
  restatedYear: number | null;
}
/** Mais que isso deixa os números pequenos demais para vídeo. Cinco ainda trazem o mesmo trimestre do ano anterior. */
const comparedQuarters = (companies: number) => (companies > 2 ? 5 : 8);

/** Os períodos de todas as empresas, em ordem. Quem não tem um deles fica sem dado nele. */
export function comparedPeriods(series: ComparedSeries[], period: EvolutionPeriod) {
  const periods = new Map(
    series.flatMap(({ rows }) => rows.map(({ endDate, label }) => [endDate, label] as const)),
  );
  return [...periods]
    .map(([endDate, label]) => ({ endDate, label }))
    .sort((left, right) => left.endDate.localeCompare(right.endDate))
    .slice(period === 'quarter' ? -comparedQuarters(series.length) : undefined);
}

export function comparisonChart(
  series: ComparedSeries[],
  measure: MeasureOption,
  period: EvolutionPeriod,
): GroupedImage {
  const { key, label } = measure;
  const periods = comparedPeriods(series, period);
  const { unit, points } = chartPoints(
    key,
    periods.flatMap(({ endDate, label: name }) =>
      series.map(({ rows }) => ({
        label: name,
        value: rows.find((row) => row.endDate === endDate)?.measures[key].value ?? null,
      })),
    ),
  );
  const shown = series.map(({ rows, ...entry }) => ({
    ...entry,
    rows: rows.filter(({ endDate }) => periods.some((row) => row.endDate === endDate)),
  }));
  return {
    title: series.map(({ name }) => name).join(' x '),
    subtitle: `${label} ${periodName(key, period)}, ${unit}`,
    series: shown.map(({ name, color, rows }) => {
      const last = rows.at(-1);
      return {
        name,
        color,
        latest:
          last && last.measures[key].value !== null
            ? `${last.label}: ${measureText(last, key).text}`
            : missing,
      };
    }),
    groups: periods.map(({ label: name }, index) => ({
      label: name,
      values: points.slice(index * series.length, (index + 1) * series.length),
    })),
    notes: [
      ...notesFor(
        shown.flatMap(({ rows }) => rows),
        measure,
        period,
        periods.at(-1)?.endDate,
      ),
      ...series.flatMap(({ name, restatedYear }) =>
        restatedYear === null ? [] : [`${name} mudou depois os números de ${restatedYear}.`],
      ),
    ],
  };
}
