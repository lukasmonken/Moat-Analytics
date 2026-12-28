import {
  isMargin,
  orderChanges,
  weakBaseShare,
  type AccountChange,
  type ChangeDirection,
  type ChangeSpan,
  type ChangeUnit,
  type RankedChange,
  type SpanDates,
} from '../../shared/analytics/accountChanges';
import { adjustedDebtLabel, debtNotice } from '../../shared/analytics/debtNotes';
import type { ListImage } from '../../shared/export/chartImage';
import type { ReportValue, WorkbookReport } from '../../shared/export/report';
import { formatPoints, formatRate } from '../company/QualityHistory';
import { formatCompactCurrency } from '../company/financialPresentation';
import { formatDate } from '../screener/presentation';
import type { ScreenerExportScope } from '../screener/ScreenerExport';
import { definitionOf, type MeasureOption } from '../sheet/evolutionMeasures';

const variation = new Intl.NumberFormat('pt-BR', {
  style: 'percent',
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
  signDisplay: 'exceptZero',
});

export const isDebtMeasure = ({ key }: MeasureOption) => key.endsWith('DebtBrl');

export const formatValue = ({ key }: MeasureOption, value: number) =>
  isMargin(key) ? formatRate(value) : formatCompactCurrency(value);

export function formatChange({ key }: MeasureOption, unit: ChangeUnit, change: number) {
  if (isMargin(key)) return formatPoints(change * 100, true);
  if (unit === 'percent') return variation.format(change);
  return `${change > 0 ? '+' : ''}${formatCompactCurrency(change)}`;
}

/** "Maior queda da dívida líquida". O verbo segue a conta, e não o juízo. */
export function changeTitle(measure: MeasureOption, direction: ChangeDirection) {
  const rises = (direction === 'better') !== isDebtMeasure(measure);
  const name = measure.key === 'ebitBrl' ? measure.label : measure.label.toLowerCase();
  const article = measure.key === 'ebitBrl' || measure.key === 'netIncomeBrl' ? 'do' : 'da';
  return `Maior ${rises ? 'alta' : 'queda'} ${article} ${name.replace('ebit', 'EBIT')}`;
}

export const spanText = ({ startLabel, endLabel }: SpanDates) => `${startLabel} a ${endLabel}`;

export function spanNote(span: ChangeSpan) {
  if (span === 'quarter')
    return 'Compara o trimestre com o mesmo trimestre do ano anterior, para não misturar épocas do ano.';
  return 'Cada ano aparece como foi entregue na época. Compra, venda ou fusão de negócios também muda os números.';
}

interface ChangesImageOptions {
  /** Linhas da tabela, na ordem e com a posição dela. */
  rows: readonly RankedChange[];
  /** Empresas com comparação no recorte. */
  compared: number;
  measure: MeasureOption;
  direction: ChangeDirection;
  unit: ChangeUnit;
  span: ChangeSpan;
  dates: SpanDates;
  sector: string;
  tickers: ReadonlyMap<string, string>;
  size: number;
}

export function changesImage({
  rows,
  compared,
  measure,
  direction,
  unit,
  span,
  dates,
  sector,
  tickers,
  size,
}: ChangesImageOptions): ListImage {
  const shown = rows.slice(0, size);
  const definition = definitionOf(measure.key);
  const adjusted = isDebtMeasure(measure)
    ? shown.filter(({ name }) => debtNotice(name) !== null)
    : [];
  const margin = isMargin(measure.key);
  return {
    title: changeTitle(measure, direction),
    subtitle: `${sector || 'Todos os setores'} · ${spanText(dates)}${margin ? '' : unit === 'percent' ? ', em percentual' : ', em reais'}`,
    rows: shown.map(({ name, place, before, after, change }) => ({
      place,
      label: tickers.get(name) ?? name,
      detail: `${formatValue(measure, before ?? 0)} → ${formatValue(measure, after ?? 0)}`,
      text: formatChange(measure, unit, change ?? 0),
    })),
    notes: [
      `Posição entre ${compared} ${compared === 1 ? 'empresa' : 'empresas'} com comparação.`,
      ...(margin || unit === 'amount'
        ? []
        : ['Fora: valor negativo ou menor que 2% da receita no início.']),
      ...(definition ? [definition] : []),
      ...(span === 'quarter' ? [] : ['Cada ano como foi entregue na época.']),
      ...(adjusted.length > 0
        ? [
            `${adjustedDebtLabel}: ${adjusted.map(({ name }) => tickers.get(name) ?? name).join(', ')}.`,
          ]
        : []),
      `Fonte: CVM. Dados até ${formatDate(dates.endDate)}. Cálculos do Moat Analytics.`,
    ],
  };
}

export function changesReport(
  {
    ranked,
    all,
    measure,
    direction,
    unit,
    dates,
    span,
  }: {
    ranked: readonly RankedChange[];
    all: readonly AccountChange[];
    measure: MeasureOption;
    direction: ChangeDirection;
    unit: ChangeUnit;
    dates: SpanDates;
    span: ChangeSpan;
  },
  scope: ScreenerExportScope,
  filters: readonly (readonly [string, string])[],
): WorkbookReport {
  const margin = isMargin(measure.key);
  const format = margin ? 'percent' : 'currency';
  const scale = margin ? 100 : 1;
  const everyone = [
    ...orderChanges(all, measure.key, 'better'),
    ...all.filter(({ change }) => change === 0),
    ...orderChanges(all, measure.key, 'worse').reverse(),
    ...all.filter(({ change }) => change === null),
  ];
  const definition = definitionOf(measure.key);
  return {
    sheets: [
      {
        name: 'Melhoras e pioras',
        columns: [
          { label: 'Companhia', width: 52 },
          { label: 'Setor', width: 43 },
          { label: `${measure.label} em ${dates.startLabel}`, format, width: 24 },
          { label: `${measure.label} em ${dates.endLabel}`, format, width: 24 },
          margin
            ? { label: 'Variação (p.p.)', format: 'number', width: 20 }
            : { label: 'Variação', format: unit === 'percent' ? 'percent' : 'currency', width: 20 },
          { label: 'Motivo da falta', width: 70 },
        ],
        rows: (scope === 'filtered' ? ranked : everyone).map((row): ReportValue[] => [
          row.name,
          row.sector,
          row.before,
          row.after,
          row.change === null ? null : row.change * scale,
          row.reason,
        ]),
      },
    ],
    notes: [
      ['Fonte', 'CVM: DFP e ITR. Licença ODbL 1.0.'],
      ['Conta', measure.label],
      ...(definition ? [['Definição', definition] as const] : []),
      ['Período', spanText(dates)],
      ['Comparação', spanNote(span)],
      ...(scope === 'filtered'
        ? [['Lista', changeTitle(measure, direction)] as const, ...filters]
        : [['Ordem', 'Da maior melhora à maior piora. Sem comparação no fim.'] as const]),
      ...(margin || unit === 'amount'
        ? []
        : [
            [
              'Percentual',
              `Sem percentual quando um dos lados é negativo ou zero, ou quando o valor inicial é menor que ${weakBaseShare * 100}% da receita.`,
            ] as const,
          ]),
    ],
  };
}
