import type {
  CompanyCostOfCapital,
  CostOfCapitalSnapshot,
  MarketYieldsSnapshot,
  SectorMultiplesCompany,
  SectorMultiplesSnapshot,
  TrailingAccountsSnapshot,
  TrailingCompany,
} from '@moat/data-contracts';
import { hasRecentFiling } from '@moat/data-contracts';
import { capitalMeasures, type CapitalKey } from '../../shared/analytics/capitalMeasures';
import { debtNotice } from '../../shared/analytics/debtNotes';
import {
  outstandingShares,
  priceMultiples,
  withoutCap,
  type AccountingKey,
  type Measure,
  type MultipleKey,
} from '../../shared/analytics/multiples';
import { sectorGroup, solidPeers, type SectorSummary } from '../../shared/analytics/sectorMedians';
import { formatNumber, formatRatio } from '../../shared/analytics/ratios';
import type { ReportFormat } from '../../shared/export/report';
import { formatCurrency } from '../company/financialPresentation';
import { formatPoints, formatRate } from '../company/QualityHistory';
import { compareNames, formatDate } from '../screener/presentation';
import { parseDecimal } from '../valuation/scenario';
import { accountsAlerts } from './accountsAlerts';
import { currentMeasures } from './currentMeasures';

export type MeasureKey = MultipleKey | AccountingKey | CapitalKey;
export type MeasureKind = 'ratio' | 'rate' | 'currency' | 'number' | 'points';
export type MeasureColumn = { key: MeasureKey; label: string; hint: string; kind: MeasureKind };

export const multipleColumns: readonly (MeasureColumn & { key: MultipleKey })[] = [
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
    hint: 'Dividendos e JCP pagos em 12 meses ÷ valor de mercado',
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

/** Custo do capital, com lote e data próprios. */
export const capitalColumns: readonly (MeasureColumn & { key: CapitalKey })[] = [
  {
    key: 'beta',
    label: 'Beta',
    hint: 'Quanto a ação costuma acompanhar o Ibovespa, com ajuste',
    kind: 'number',
  },
  {
    key: 'costOfCapital',
    label: 'Custo do capital',
    hint: 'WACC. Em bancos e seguradoras, o custo do capital próprio',
    kind: 'rate',
  },
  {
    key: 'excessReturn',
    label: 'Retorno menos custo',
    hint: 'ROIC ou ROE de 12 meses menos o custo do capital',
    kind: 'points',
  },
];

/** Múltiplos que valem também para bancos e seguradoras. */
export const financialMultiples: ReadonlySet<string> = new Set([
  'priceEarnings',
  'priceBook',
  'dividendYield',
]);

/** Usam as ações confirmadas de 31/12 e por isso ficam no exercício. */
const perShare = new Set<MeasureKey>(['earningsPerShare', 'bookPerShare']);

/** Nome do indicador sem preço com o período das contas. */
export function accountingPeriod({ key }: MeasureColumn, year: number, trailing: boolean) {
  return trailing && !perShare.has(key) ? '12 meses' : `${year}`;
}

/** Há balanço posterior ao da base anual em pelo menos uma empresa. */
export function hasTrailing({ companies }: TrailingAccountsSnapshot) {
  return companies.some(hasRecentFiling);
}

export const reportFormats: Record<MeasureKind, ReportFormat> = {
  ratio: 'number',
  rate: 'percent',
  currency: 'currency',
  number: 'number',
  points: 'percent',
};

/** O visitante informa o preço da ação ou o valor de mercado em milhões. */
export type EntryUnit = 'price' | 'cap';
export type Entries = Record<string, Partial<Record<EntryUnit, string>>>;

/** Contas do balanço anual e dos últimos 12 meses da mesma seleção. */
export interface AccountsBatch {
  annual: SectorMultiplesSnapshot;
  trailing: TrailingAccountsSnapshot;
  costs?: CostOfCapitalSnapshot | null;
}

export interface MultiplesRow {
  /** Exercício anual, usado no lucro e no patrimônio por ação. */
  company: SectorMultiplesCompany;
  /** Últimos 12 meses, usados nos demais indicadores. */
  accounts: TrailingCompany;
  name: string;
  marketCap: number | null;
  /** Código e fechamento, quando o lote traz o preço. */
  quote: { ticker: string; closePriceBrl: number } | null;
  /** Null quando o valor vem do lote ou quando não há conta para dividir. */
  entryUnit: EntryUnit | null;
  entry: string;
  invalidEntry: boolean;
  notice: string | null;
  /** Ressalvas sobre as contas de 12 meses. */
  alerts: { short: string | null; text: string }[];
  /** Null quando o lote do custo do capital não carregou ou é de outra seleção. */
  capital: CompanyCostOfCapital | null;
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
  { annual, trailing, costs }: AccountsBatch,
  source: MarketSource,
  entries: Entries,
): MultiplesRow[] {
  const caps =
    source.mode === 'automatic'
      ? new Map(source.batch.companies.map((entry) => [entry.name, entry]))
      : null;
  const trailingByName = new Map(trailing.companies.map((entry) => [entry.name, entry]));
  const costsByName = new Map(
    costs?.manifest.asOf === annual.manifest.asOf
      ? costs.companies.map((entry) => [entry.name, entry])
      : [],
  );
  return annual.companies.map((company) => {
    const { name } = company;
    const accounts = trailingByName.get(name);
    if (!accounts) throw new Error(`Contas de 12 meses ausentes: ${name}.`);
    const { filing } = accounts;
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
    } else if (accounts.netIncomeBrl !== null || accounts.equityBrl !== null) {
      entryUnit = source.unit === 'price' && shares !== null ? 'price' : 'cap';
      entry = entries[name]?.[entryUnit] ?? '';
      const value = parseDecimal(entry);
      if (value !== null && value > 0)
        marketCap = value * (entryUnit === 'price' ? (shares ?? 0) : 1_000_000);
      else invalidEntry = entry.trim() !== '';
    }
    const multiples = priceMultiples(accounts, marketCap);
    const current = currentMeasures(company, accounts);
    const capital = costsByName.get(name);
    return {
      company,
      accounts,
      name,
      marketCap,
      quote,
      entryUnit,
      entry,
      invalidEntry,
      notice: debtNotice(name),
      alerts: accountsAlerts(multiples.priceEarnings.value, accounts),
      capital: capital ?? null,
      measures: { ...multiples, ...current, ...capitalMeasures(capital, current.returnRate) },
    };
  });
}

/** Período dos resultados usados nos múltiplos de uma empresa. */
export function accountsPeriod({ startDate, filing }: TrailingCompany) {
  return filing && startDate
    ? `${formatDate(startDate)} a ${formatDate(filing.referenceDate)}`
    : null;
}

/** Fim de período mais comum entre as empresas, para o texto da página. */
export function commonAccountsDate({ companies }: TrailingAccountsSnapshot) {
  const counts = new Map<string, number>();
  for (const { filing } of companies)
    if (filing) counts.set(filing.referenceDate, (counts.get(filing.referenceDate) ?? 0) + 1);
  return [...counts].sort((left, right) => right[1] - left[1])[0]?.[0] ?? null;
}

export function formatMeasure(measure: Measure, kind: MeasureKind) {
  if (measure.value === null)
    return measure.status === 'notApplicable' ? 'Não se aplica' : 'Indisponível';
  return formatValue(measure.value, kind);
}

export function formatValue(value: number, kind: MeasureKind) {
  if (kind === 'ratio') return formatRatio(value);
  if (kind === 'number') return formatNumber(value);
  if (kind === 'points') return formatPoints(value * 100, true);
  return kind === 'rate' ? formatRate(value) : formatCurrency(value);
}

/** Mediana do setor da empresa. Null nos indicadores sem preço ou com poucas empresas. */
export function peerMedian(
  medians: Map<string, SectorSummary> | null,
  { company, measures }: MultiplesRow,
  { key, kind }: MeasureColumn,
) {
  const peers = medians?.get(sectorGroup(company.sector))?.medians;
  if (!peers || !(key in peers) || measures[key].status === 'unavailable') return null;
  const { value, count } = peers[key as MultipleKey];
  return value === null
    ? null
    : { text: formatValue(value, kind), count, solid: count >= solidPeers };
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
