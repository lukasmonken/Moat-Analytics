import type { LatestField } from '@moat/data-contracts';
import { matchCompanies } from '../../shared/search/companySearch';
import type { LatestRow } from '../../shared/analytics/latestRows';
import { formatRatio } from '../../shared/analytics/ratios';
import { formatPoints, formatRate } from '../company/QualityHistory';
import { formatCompactCurrency } from '../company/financialPresentation';
import { compareNames, formatDate } from '../screener/presentation';

const change = new Intl.NumberFormat('pt-BR', {
  style: 'percent',
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
  signDisplay: 'exceptZero',
});
const signedRatio = new Intl.NumberFormat('pt-BR', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
  signDisplay: 'exceptZero',
});

export const orders = [
  { key: 'recent', label: 'Entregues por último' },
  { key: 'quarterUp', label: 'Maior alta do lucro no trimestre' },
  { key: 'quarterDown', label: 'Maior queda do lucro no trimestre' },
  { key: 'returnUp', label: 'Maior alta do ROIC ou ROE' },
  { key: 'returnDown', label: 'Maior queda do ROIC ou ROE' },
  { key: 'leverageUp', label: 'Maior alta da dívida/EBITDA' },
  { key: 'leverageDown', label: 'Maior queda da dívida/EBITDA' },
] as const;
export type Order = (typeof orders)[number]['key'];

/** Janelas contadas até a data de corte do lote, e não até hoje. */
export const windows = ['7', '15', '30', '90'] as const;

export interface Filters {
  search: string;
  metric: string;
  days: string;
  order: Order;
}

const sortValue = (row: LatestRow, order: Order) => {
  if (order.startsWith('quarter')) return row.quarter.change;
  return row.measures[order.startsWith('return') ? 'returnRate' : 'leverage'].change;
};

/** Sem comparação, a empresa vai para o fim nas duas direções. */
export function selectRows(rows: LatestRow[], filters: Filters, cutoffDate: string) {
  const found = matchCompanies(
    rows.map(({ name }) => name),
    filters.search,
  );
  const start = new Date(`${cutoffDate}T00:00:00Z`);
  start.setUTCDate(start.getUTCDate() - Number(filters.days || 0));
  const since = filters.days ? start.toISOString().slice(0, 10) : '';
  const selected = rows.filter(
    ({ name, metric, current }) =>
      found.has(name) &&
      (!filters.metric || metric === filters.metric) &&
      current.firstReceivedAt >= since,
  );
  if (filters.order === 'recent') return selected;
  const sign = filters.order.endsWith('Up') ? -1 : 1;
  return selected.sort((left, right) => {
    const [a, b] = [sortValue(left, filters.order), sortValue(right, filters.order)];
    if (a === null || b === null)
      return Number(a === null) - Number(b === null) || compareNames(left.name, right.name);
    return sign * (a - b) || compareNames(left.name, right.name);
  });
}

export function quarterText({ quarter }: LatestRow) {
  return {
    after: quarter.after === null ? 'Indisponível' : formatCompactCurrency(quarter.after),
    before:
      quarter.before === null
        ? null
        : `${quarter.beforeLabel}: ${formatCompactCurrency(quarter.before)}`,
    change: quarter.change === null ? null : change.format(quarter.change),
    reason: quarter.after === null ? quarter.reason : null,
  };
}

/** Valor depois, valor antes e a diferença, já na unidade de cada indicador. */
export function measureText({ measures, metric, previousLabel }: LatestRow, field: LatestField) {
  const { before, after, change: difference, reason } = measures[field];
  if (field === 'leverage' && metric === 'ROE')
    return { after: 'Não se aplica', before: null, change: null, reason: null };
  const format = {
    netIncomeBrl: formatCompactCurrency,
    returnRate: formatRate,
    leverage: (value: number) => formatRatio(value),
  }[field];
  let signed = null;
  if (difference !== null)
    signed = {
      netIncomeBrl: change.format(difference),
      returnRate: formatPoints(difference * 100, true),
      leverage: `${signedRatio.format(difference)}×`,
    }[field];
  return {
    after: after === null ? 'Indisponível' : format(after),
    before: before === null ? null : `${previousLabel}: ${format(before)}`,
    change: signed,
    reason: after === null || before === null ? reason : null,
  };
}

export function rowNotes({ current }: LatestRow) {
  return [
    ...(current.version > 1 ? [`Reapresentado em ${formatDate(current.receivedAt)}`] : []),
    ...(current.restated ? ['A empresa mudou os números do ano anterior'] : []),
  ];
}

const joined = ({ after, before, change: difference }: ReturnType<typeof measureText>) => {
  const details = [before, difference].filter(Boolean).join(', ');
  return `${after}${details && ` (${details})`}`;
};

/** Lista em texto simples, com antes e depois de cada empresa. */
export function filingsText(rows: LatestRow[], cutoffDate: string, url: string) {
  return [
    `Balanços entregues à CVM, com dados até ${formatDate(cutoffDate)}`,
    ...rows.map((row) =>
      [
        `${row.name}: ${row.label}, entregue em ${formatDate(row.current.firstReceivedAt)}`,
        `- Lucro do trimestre: ${joined(quarterText(row))}`,
        `- Lucro de 12 meses: ${joined(measureText(row, 'netIncomeBrl'))}`,
        `- ${row.metric} de 12 meses: ${joined(measureText(row, 'returnRate'))}`,
        ...(row.metric === 'ROIC'
          ? [`- Dívida líquida/EBITDA: ${joined(measureText(row, 'leverage'))}`]
          : []),
        ...rowNotes(row).map((note) => `- ${note}`),
      ].join('\n'),
    ),
    `Fonte: CVM. Cálculos do Moat Analytics.\n${url}`,
  ]
    .join('\n\n')
    .replace(/[\u00a0\u202f]/g, ' ');
}
