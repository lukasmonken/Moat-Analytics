import type {
  MarketYieldsSnapshot,
  SectorMultiplesCompany,
  SectorMultiplesSnapshot,
} from '@moat/data-contracts';
import { debtNotice } from '../../shared/analytics/debtNotes';
import {
  accountingMeasures,
  outstandingShares,
  priceMultiples,
  withoutCap,
  type AccountingKey,
  type Measure,
  type MultipleKey,
} from '../../shared/analytics/multiples';
import { formatRatio } from '../../shared/analytics/ratios';
import type { ReportFormat } from '../../shared/export/report';
import { formatCurrency } from '../company/financialPresentation';
import { formatRate } from '../company/QualityHistory';
import { compareNames } from '../screener/presentation';
import { parseDecimal } from '../valuation/scenario';

export type MeasureKey = MultipleKey | AccountingKey;
type MeasureKind = 'ratio' | 'rate' | 'currency';
export type MeasureColumn = { key: MeasureKey; label: string; hint: string; kind: MeasureKind };

export const multipleColumns: readonly MeasureColumn[] = [
  {
    key: 'priceEarnings',
    label: 'P/L',
    hint: 'Valor de mercado ÷ lucro dos controladores',
    kind: 'ratio',
  },
  {
    key: 'priceBook',
    label: 'P/VP',
    hint: 'Valor de mercado ÷ patrimônio dos controladores',
    kind: 'ratio',
  },
  {
    key: 'priceSales',
    label: 'P/Receita',
    hint: 'Valor de mercado ÷ receita líquida',
    kind: 'ratio',
  },
  { key: 'evEbitda', label: 'EV/EBITDA', hint: 'Valor da firma ÷ EBITDA', kind: 'ratio' },
  { key: 'evEbit', label: 'EV/EBIT', hint: 'Valor da firma ÷ EBIT', kind: 'ratio' },
  { key: 'evSales', label: 'EV/Receita', hint: 'Valor da firma ÷ receita líquida', kind: 'ratio' },
  {
    key: 'dividendYield',
    label: 'Dividend yield',
    hint: 'Dividendos e JCP pagos no ano ÷ valor de mercado',
    kind: 'rate',
  },
];

export const accountingColumns: readonly MeasureColumn[] = [
  { key: 'returnRate', label: 'ROIC ou ROE', hint: 'ROE para bancos e seguradoras', kind: 'rate' },
  { key: 'operatingMargin', label: 'Margem EBIT', hint: 'EBIT ÷ receita líquida', kind: 'rate' },
  {
    key: 'leverage',
    label: 'Dívida líquida/EBITDA',
    hint: 'Empréstimos menos caixa ÷ EBITDA',
    kind: 'ratio',
  },
  {
    key: 'earningsPerShare',
    label: 'Lucro por ação',
    hint: 'Lucro dos controladores ÷ ações em circulação',
    kind: 'currency',
  },
  {
    key: 'bookPerShare',
    label: 'Patrimônio por ação',
    hint: 'Patrimônio dos controladores ÷ ações em circulação',
    kind: 'currency',
  },
];

export const reportFormats: Record<MeasureKind, ReportFormat> = {
  ratio: 'number',
  rate: 'percent',
  currency: 'currency',
};

/** O visitante informa o preço da ação ou o valor de mercado em milhões. */
export type EntryUnit = 'price' | 'cap';
export type Entries = Record<string, Partial<Record<EntryUnit, string>>>;

export interface MultiplesRow {
  company: SectorMultiplesCompany;
  name: string;
  marketCap: number | null;
  /** Código e fechamento, quando o lote traz o preço. */
  quote: { ticker: string; closePriceBrl: number } | null;
  /** Null quando o valor vem do lote ou quando não há conta para dividir. */
  entryUnit: EntryUnit | null;
  entry: string;
  invalidEntry: boolean;
  notice: string | null;
  measures: Record<MeasureKey, Measure>;
}

export type MarketSource =
  { mode: 'automatic'; batch: MarketYieldsSnapshot } | { mode: 'manual'; unit: EntryUnit };

/** Lotes antigos e o servidor privado ainda não atualizado não trazem o valor de mercado. */
export function hasMarketCaps(batch: MarketYieldsSnapshot | null, asOf: string) {
  return (
    batch?.selectionAsOf === asOf &&
    batch.companies.some(({ marketCapBrl }) => marketCapBrl != null)
  );
}

export function buildMultiplesRows(
  { companies }: SectorMultiplesSnapshot,
  source: MarketSource,
  entries: Entries,
): MultiplesRow[] {
  const caps =
    source.mode === 'automatic'
      ? new Map(source.batch.companies.map((entry) => [entry.name, entry]))
      : null;
  return companies.map((company) => {
    const { name, filing } = company;
    const shares = outstandingShares(company);
    let marketCap: number | null = null;
    let quote: MultiplesRow['quote'] = null;
    let entryUnit: EntryUnit | null = null;
    let entry = '';
    let invalidEntry = false;
    if (source.mode === 'automatic') {
      // O balanço só vale depois de chegar à CVM.
      if (filing && filing.receivedAt <= source.batch.tradeDate) {
        const listed = caps?.get(name);
        marketCap = listed?.marketCapBrl ?? null;
        if (listed?.ticker && listed.closePriceBrl)
          quote = { ticker: listed.ticker, closePriceBrl: listed.closePriceBrl };
      }
    } else if (company.netIncomeBrl !== null || company.equityBrl !== null) {
      entryUnit = source.unit === 'price' && shares !== null ? 'price' : 'cap';
      entry = entries[name]?.[entryUnit] ?? '';
      const value = parseDecimal(entry);
      if (value !== null && value > 0)
        marketCap = value * (entryUnit === 'price' ? (shares ?? 0) : 1_000_000);
      else invalidEntry = entry.trim() !== '';
    }
    return {
      company,
      name,
      marketCap,
      quote,
      entryUnit,
      entry,
      invalidEntry,
      notice: debtNotice(filing?.filingUrl),
      measures: { ...priceMultiples(company, marketCap), ...accountingMeasures(company) },
    };
  });
}

export function formatMeasure(measure: Measure, kind: MeasureKind) {
  if (measure.value === null)
    return measure.status === 'notApplicable' ? 'Não se aplica' : 'Indisponível';
  if (kind === 'ratio') return formatRatio(measure.value);
  return kind === 'rate' ? formatRate(measure.value) : formatCurrency(measure.value);
}

/** Falta só o visitante informar o preço. A lacuna contábil continua com nome e motivo. */
export function awaitsEntry({ entryUnit }: MultiplesRow, measure: Measure) {
  return entryUnit !== null && measure.reason === withoutCap;
}

export type MultiplesSort = {
  column: 'name' | 'marketCap' | MeasureKey;
  direction: 'ascending' | 'descending';
};

/** Quem não tem valor fica no fim nas duas direções. */
export function sortMultiplesRows(rows: MultiplesRow[], { column, direction }: MultiplesSort) {
  const sign = direction === 'ascending' ? 1 : -1;
  if (column === 'name')
    return [...rows].sort((left, right) => sign * compareNames(left.name, right.name));
  const value = (row: MultiplesRow) =>
    column === 'marketCap' ? row.marketCap : row.measures[column].value;
  return [...rows].sort((left, right) => {
    const [a, b] = [value(left), value(right)];
    if (a === null || b === null)
      return Number(a === null) - Number(b === null) || compareNames(left.name, right.name);
    return sign * (a - b) || compareNames(left.name, right.name);
  });
}

const storageKey = 'moat-multiples-entries-v1';

export function readEntries(): Entries {
  try {
    const saved: unknown = JSON.parse(window.localStorage.getItem(storageKey) ?? '{}');
    if (typeof saved !== 'object' || saved === null) return {};
    return Object.fromEntries(
      Object.entries(saved).flatMap(([name, entry]: [string, unknown]) => {
        if (typeof entry !== 'object' || entry === null) return [];
        const texts = Object.entries(entry).filter(
          ([unit, text]) => (unit === 'price' || unit === 'cap') && typeof text === 'string',
        );
        return [[name, Object.fromEntries(texts)]];
      }),
    );
  } catch {
    return {};
  }
}

export function storeEntries(entries: Entries) {
  try {
    window.localStorage.setItem(storageKey, JSON.stringify(entries));
  } catch {
    // Sem armazenamento, os valores valem só enquanto a página estiver aberta.
  }
}
