import { isCvmSource, isCvmUrl } from './cvm.ts';
import {
  isDate,
  isListOf,
  isObject,
  isPositiveInteger,
  isText,
  isTimestamp,
  unique,
} from './validation.ts';

/** Contas que o lote trimestral não guarda. */
export const historyFields = [
  'grossProfitBrl',
  'totalIncomeBrl',
  'operatingCashBrl',
  'grossDebtBrl',
  'netDebtBrl',
] as const;
export type HistoryField = (typeof historyFields)[number];
/** Só por ano. O aumento do capital de giro consome caixa. */
export const cashFields = ['ebitdaBrl', 'workingCapitalChangeBrl', 'dividendsJcpBrl'] as const;
export const annualFields = [
  'revenueBrl',
  'ebitBrl',
  'netIncomeBrl',
  ...historyFields,
  ...cashFields,
] as const;
export type AnnualField = (typeof annualFields)[number];

export interface HistoryQuarter extends Record<HistoryField, number | null> {
  endDate: string;
  gaps: Partial<Record<HistoryField, string>>;
}
export interface HistoryYear extends Record<AnnualField, number | null> {
  endDate: string;
  form: 'DFP';
  filingUrl: string | null;
  gaps: Partial<Record<AnnualField, string>>;
}
export interface CompanyHistory {
  name: string;
  metric: 'ROIC' | 'ROE';
  /** Do mais antigo ao mais recente, cada ano como foi entregue. */
  years: HistoryYear[];
  /** Vazio em bancos e seguradoras, que só têm o lucro. */
  quarters: HistoryQuarter[];
  gap: string | null;
}
export interface CompanyHistorySnapshot {
  manifest: {
    schemaVersion: '1.0.0';
    methodologyVersion: 'company-history.v2';
    asOf: string;
    baseYear: number;
    cutoffDate: string;
    generatedAt: string;
  };
  companies: CompanyHistory[];
}

const ends = ['03-31', '06-30', '09-30', '12-31'];
const bankFields = new Set(['netIncomeBrl', 'dividendsJcpBrl']);
/** A Natura informa centavos em algumas contas. */
const isAmount = (value: unknown) =>
  typeof value === 'number' && Math.abs(value) < Number.MAX_SAFE_INTEGER;
const order = (date: string) => Number(date.slice(0, 4)) * 4 + ends.indexOf(date.slice(5));

function hasValues(input: Record<string, unknown>, fields: readonly string[], metric: unknown) {
  const { gaps } = input;
  return (
    isObject(gaps) &&
    fields.every((field) => {
      const value = input[field];
      if (metric === 'ROE' && !bankFields.has(field)) return value === null && !(field in gaps);
      return value === null ? isText(gaps[field]) : isAmount(value) && !(field in gaps);
    })
  );
}

const isSeries = (rows: { endDate: string }[], step: number) =>
  rows.every(
    ({ endDate }, index) => order(endDate) === order(rows[0]?.endDate ?? '') + index * step,
  );

function isCompany(input: unknown): input is CompanyHistory {
  if (
    !isObject(input) ||
    !isText(input.name) ||
    (input.metric !== 'ROIC' && input.metric !== 'ROE')
  )
    return false;
  const { years, quarters, metric, gap } = input;
  return (
    isListOf(
      years,
      (row): row is HistoryYear =>
        isObject(row) &&
        isDate(row.endDate) &&
        row.endDate.endsWith('12-31') &&
        row.form === 'DFP' &&
        (row.filingUrl === null || isCvmUrl(row.filingUrl)) &&
        hasValues(row, annualFields, metric),
    ) &&
    isListOf(
      quarters,
      (row): row is HistoryQuarter =>
        isObject(row) &&
        isDate(row.endDate) &&
        ends.includes(row.endDate.slice(5)) &&
        hasValues(row, historyFields, metric),
    ) &&
    isSeries(years, 4) &&
    isSeries(quarters, 1) &&
    (metric === 'ROIC' || quarters.length === 0) &&
    (years.length > 0 ? gap === null : isText(gap))
  );
}

export function parseCompanyHistory(input: unknown): CompanyHistorySnapshot {
  if (isObject(input) && isObject(input.manifest)) {
    const { manifest, companies } = input;
    if (
      manifest.schemaVersion === '1.0.0' &&
      manifest.methodologyVersion === 'company-history.v2' &&
      isDate(manifest.asOf) &&
      isPositiveInteger(manifest.baseYear) &&
      isDate(manifest.cutoffDate) &&
      isTimestamp(manifest.generatedAt) &&
      isCvmSource(manifest.source) &&
      isListOf(companies, isCompany) &&
      companies.length > 0 &&
      unique(companies, ({ name }) => name)
    )
      return { manifest: manifest as unknown as CompanyHistorySnapshot['manifest'], companies };
  }
  throw new Error('Lote do histórico das empresas inválido.');
}
