import { adjustedDebtLabel } from '../../shared/analytics/debtNotes';
import { sectorGroup } from '../../shared/analytics/sectorMedians';
import type { ListImage } from '../../shared/export/chartImage';
import { groupedNotes, netCashNote } from '../../shared/export/imageNotes';
import { formatCompactCurrency } from '../company/financialPresentation';
import { formatDate } from '../screener/presentation';
import { parseDecimal } from '../valuation/scenario';
import {
  accountingColumns,
  capitalColumns,
  formatMeasure,
  multipleColumns,
  type MeasureKey,
  type MeasureKind,
  type MultiplesRow,
} from './multiplesRows';

export type FilterKey = MeasureKey | 'marketCap';
export interface FilterRule {
  key: FilterKey;
  bound: 'min' | 'max';
  /** Número como a pessoa digitou. */
  text: string;
}
interface FilterColumn {
  key: FilterKey;
  label: string;
  unit: string;
  /** Converte o número digitado para a unidade dos dados. */
  scale: number;
  kind: MeasureKind;
  /** Casas da unidade digitada que a tabela mostra. */
  digits: number;
}

const units = { rate: '%', ratio: '×', points: ' p.p.', number: '', currency: '' } as const;

export const filterColumns: readonly FilterColumn[] = [
  ...[...accountingColumns, ...multipleColumns, ...capitalColumns]
    // Lucro e patrimônio por ação dependem da quantidade de ações e não servem para comparar empresas.
    .filter(({ kind }) => kind !== 'currency')
    .map(({ key, label, kind }) => ({
      key,
      label,
      unit: units[kind],
      kind,
      scale: kind === 'rate' || kind === 'points' ? 0.01 : 1,
      digits: 2,
    })),
  {
    key: 'marketCap',
    label: 'Valor de mercado',
    unit: 'R$ bi',
    kind: 'currency',
    scale: 1e9,
    digits: 2,
  },
];

export const filterColumn = (key: FilterKey) =>
  filterColumns.find((column) => column.key === key) as FilterColumn;

export const boundLabels = { min: 'no mínimo', max: 'no máximo' } as const;

export const exampleRules: FilterRule[] = [
  { key: 'returnRate', bound: 'min', text: '15' },
  { key: 'priceEarnings', bound: 'max', text: '10' },
  { key: 'leverage', bound: 'max', text: '2' },
];

/** Quem rende mais do que custa o dinheiro. */
export const capitalRules: FilterRule[] = [{ key: 'excessReturn', bound: 'min', text: '0' }];

/** As condições ficam no endereço, para salvar ou enviar a busca. */
export const writeRules = (rules: FilterRule[]) =>
  rules.length > 0 ? rules.map(({ key, bound, text }) => `${key}:${bound}:${text}`) : [''];

export function readRules(saved: string[]): FilterRule[] {
  if (saved.length === 0) return exampleRules;
  return saved.flatMap((entry) => {
    const [key, bound, ...rest] = entry.split(':');
    const column = filterColumns.find((candidate) => candidate.key === key);
    return column && (bound === 'min' || bound === 'max')
      ? [{ key: column.key, bound, text: rest.join(':') }]
      : [];
  });
}

/** Aceita a vírgula no fim enquanto a pessoa ainda digita "2,5". */
const trimmed = (text: string) => text.trim().replace(/[.,]$/, '');
export const ruleNumber = (text: string) => parseDecimal(trimmed(text));

export const activeRules = (rules: FilterRule[]) =>
  rules.filter(({ text }) => ruleNumber(text) !== null);

/** Colunas da lista. A diferença para o custo do capital aparece com os dois lados da conta. */
export function shownKeys(rules: FilterRule[]) {
  return [
    ...new Set(
      activeRules(rules).flatMap(({ key }): FilterKey[] =>
        key === 'excessReturn' ? ['returnRate', 'costOfCapital', key] : [key],
      ),
    ),
  ];
}

export const ruleText = ({ key, bound, text }: FilterRule) => {
  const { label, unit } = filterColumn(key);
  const value = trimmed(text).replace('.', ',');
  return `${label} ${boundLabels[bound]} ${unit === 'R$ bi' ? `R$ ${value} bi` : `${value}${unit}`}`;
};

const measureOf = (row: MultiplesRow, key: FilterKey) =>
  key === 'marketCap'
    ? {
        value: row.marketCap,
        status: row.marketCap === null ? 'unavailable' : 'ok',
        reason: row.marketCap === null ? 'Valor de mercado indisponível.' : null,
      }
    : row.measures[key];

export function filterValue(row: MultiplesRow, key: FilterKey) {
  if (key !== 'marketCap') return formatMeasure(row.measures[key], filterColumn(key).kind);
  return row.marketCap === null ? 'Indisponível' : formatCompactCurrency(row.marketCap);
}

/** Contas que somam a dívida da empresa. */
const debtKeys = new Set<FilterKey>([
  'leverage',
  'evEbitda',
  'evEbit',
  'evSales',
  'returnRate',
  'costOfCapital',
  'excessReturn',
]);

/** Compara com as casas mostradas na tabela: 15,00% cumpre "no mínimo 15". */
function passes(value: number, { key, bound, text }: FilterRule) {
  const { scale, digits } = filterColumn(key);
  const shown = Number((value / scale).toFixed(digits));
  const limit = ruleNumber(text) ?? 0;
  return bound === 'min' ? shown >= limit : shown <= limit;
}

/**
 * Empresas que cumprem todas as condições. Quem só não entrou por falta de dado sai à parte, com o
 * motivo. Um múltiplo que não se aplica, como o P/L de quem tem prejuízo, não cumpre a condição.
 */
export function filterCompanies(rows: MultiplesRow[], rules: FilterRule[], sector: string) {
  const active = activeRules(rules);
  const matches: MultiplesRow[] = [];
  const unknown: { name: string; reason: string }[] = [];
  for (const row of rows) {
    if (sector && sectorGroup(row.company.sector) !== sector) continue;
    const missing: string[] = [];
    const failed = active.some((rule) => {
      const { value, status, reason } = measureOf(row, rule.key);
      if (value !== null) return !passes(value, rule);
      if (status !== 'unavailable') return true;
      missing.push(`${filterColumn(rule.key).label}: ${reason ?? 'Dado indisponível.'}`);
      return false;
    });
    if (failed) continue;
    if (missing.length === 0) matches.push(row);
    else unknown.push({ name: row.name, reason: [...new Set(missing)].join(' ') });
  }
  return { matches, unknown };
}

/** Data das contas da empresa, quando ela difere da maioria. */
export function accountsDateNotes({ accounts }: MultiplesRow, accountsDate: string | null) {
  const date = accounts.filing?.referenceDate;
  return date && date !== accountsDate ? [`Contas até ${formatDate(date)}`] : [];
}

/** Ressalvas da linha, com a data das contas. */
export function filterNotes(row: MultiplesRow, accountsDate: string | null) {
  return [
    ...accountsDateNotes(row, accountsDate),
    ...row.alerts.flatMap(({ short }) => short ?? []),
  ];
}

/** Lista em texto simples, com as condições, as datas e os números de cada empresa. */
export function filterText(
  matches: MultiplesRow[],
  rules: FilterRule[],
  {
    sector,
    accountsDate,
    dates,
    source,
    url,
  }: { sector: string; accountsDate: string | null; dates: string; source: string; url: string },
) {
  const keys = shownKeys(rules);
  return [
    [
      'Empresas que cumprem todas as condições',
      ...activeRules(rules).map((rule) => `- ${ruleText(rule)}`),
      ...(sector ? [`- Setor: ${sector}`] : []),
    ],
    matches.map((row) => {
      const notes = [...(row.notice ? ['Dívida ajustada'] : []), ...filterNotes(row, accountsDate)];
      const values = keys.map((key) => `${filterColumn(key).label} ${filterValue(row, key)}`);
      const name = `${row.name}${row.quote ? ` (${row.quote.ticker})` : ''}`;
      return `${name}${values.length > 0 ? `: ${values.join(' | ')}` : ''}${notes.length > 0 ? ` [${notes.join('; ')}]` : ''}`;
    }),
    [`${matches.length} ${matches.length === 1 ? 'empresa' : 'empresas'}. ${dates}`, source, url],
  ]
    .map((lines) => lines.join('\n'))
    .join('\n\n')
    .replace(/[\u00a0\u202f]/g, ' ');
}

/** As primeiras empresas do filtro pela coluna em ordem, com as posições e os valores da tabela. */
export function filterImage(
  sorted: readonly MultiplesRow[],
  rules: FilterRule[],
  {
    key,
    ascending,
    sector,
    tradeDate,
    capitalDate,
    source,
    size,
  }: {
    key: FilterKey;
    ascending: boolean;
    sector: string;
    /** Nulo quando nenhuma condição usa preço. */
    tradeDate: string | null;
    /** Pregão do custo do capital, quando ele está nas condições. */
    capitalDate: string | null;
    source: string;
    size: number;
  },
): ListImage {
  const { label } = filterColumn(key);
  const conditions = activeRules(rules).map(ruleText);
  const valueOf = (row: MultiplesRow) => measureOf(row, key).value;
  const rows = sorted.slice(0, size);
  const nameOf = (row: MultiplesRow) => row.quote?.ticker ?? row.name;
  const adjusted = rows.filter(({ notice }) => notice).map(nameOf);
  const usesDebt = shownKeys(rules).some((shown) => debtKeys.has(shown));
  return {
    title: `${ascending ? 'Menor' : 'Maior'} ${/^[A-ZÀ-Ú][a-zà-ú]/.test(label) ? label.charAt(0).toLowerCase() + label.slice(1) : label}`,
    subtitle: [
      sector || 'Empresas que cumprem as condições',
      ...(tradeDate ? [`pregão de ${formatDate(tradeDate)}`] : []),
    ].join(' · '),
    rows: rows.map((row) => ({
      place: sorted.findIndex((other) => valueOf(other) === valueOf(row)) + 1,
      label: nameOf(row),
      detail: row.quote ? row.name : null,
      text: filterValue(row, key),
    })),
    notes: [
      `Condições: ${conditions.join('; ')}.`,
      `${sorted.length} ${sorted.length === 1 ? 'empresa cumpre' : 'empresas cumprem'}.`,
      ...groupedNotes(
        'Contas',
        rows.map((row) => {
          const { filing } = row.accounts;
          return {
            name: nameOf(row),
            text: filing ? `até ${formatDate(filing.referenceDate)}` : null,
          };
        }),
      ),
      ...(capitalDate ? [`Custo do capital com dados até ${formatDate(capitalDate)}.`] : []),
      ...rows.flatMap((row) =>
        row.alerts.flatMap(({ short }) =>
          short ? [`${nameOf(row)}: ${short.toLowerCase()}.`] : [],
        ),
      ),
      ...(key === 'leverage' && rows.some((row) => (valueOf(row) ?? 0) < 0) ? [netCashNote] : []),
      ...(usesDebt && adjusted.length > 0 ? [`${adjustedDebtLabel}: ${adjusted.join(', ')}.`] : []),
      source,
    ],
  };
}
