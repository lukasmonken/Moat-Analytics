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

export const quarterlyFields = ['revenueBrl', 'ebitBrl', 'netIncomeBrl'] as const;
export type QuarterlyField = (typeof quarterlyFields)[number];

export interface QuarterlyResult extends Record<QuarterlyField, number | null> {
  endDate: string;
  /** O 4º trimestre é o ano da DFP menos os nove meses do ITR. */
  form: 'ITR' | 'DFP';
  filingUrl: string | null;
  gaps: Partial<Record<QuarterlyField, string>>;
}

export interface QuarterlyCompany {
  name: string;
  metric: 'ROIC' | 'ROE';
  /** Do mais antigo ao mais recente, sem pular trimestre. */
  quarters: QuarterlyResult[];
  /** Motivo da empresa sem nenhum trimestre. */
  gap: string | null;
}

export interface QuarterlyResultsSnapshot {
  manifest: {
    schemaVersion: '1.0.0';
    methodologyVersion: 'quarterly-results.v1';
    asOf: string;
    baseYear: number;
    cutoffDate: string;
    generatedAt: string;
  };
  companies: QuarterlyCompany[];
}

const ends = ['03-31', '06-30', '09-30', '12-31'];

function isQuarter(input: unknown, metric: unknown): input is QuarterlyResult {
  if (
    !isObject(input) ||
    !isDate(input.endDate) ||
    !ends.includes(input.endDate.slice(5)) ||
    input.form !== (input.endDate.endsWith('12-31') ? 'DFP' : 'ITR') ||
    !(input.filingUrl === null || isCvmUrl(input.filingUrl)) ||
    !isObject(input.gaps)
  )
    return false;
  const { gaps, filingUrl } = input;
  return quarterlyFields.every((field) => {
    const value = input[field];
    if (metric === 'ROE' && field !== 'netIncomeBrl') return value === null && !(field in gaps);
    if (value === null) return isText(gaps[field]);
    return Number.isSafeInteger(value) && filingUrl !== null && !(field in gaps);
  });
}

function isCompany(input: unknown): input is QuarterlyCompany {
  if (
    !isObject(input) ||
    !isText(input.name) ||
    (input.metric !== 'ROIC' && input.metric !== 'ROE')
  )
    return false;
  const { quarters, metric, gap } = input;
  const order = (date: string) => Number(date.slice(0, 4)) * 4 + ends.indexOf(date.slice(5));
  return (
    isListOf(quarters, (entry): entry is QuarterlyResult => isQuarter(entry, metric)) &&
    (quarters.length > 0 ? gap === null : isText(gap)) &&
    quarters.every(
      ({ endDate }, index) => order(endDate) === order(quarters[0]?.endDate ?? endDate) + index,
    )
  );
}

export function parseQuarterlyResults(input: unknown): QuarterlyResultsSnapshot {
  if (isObject(input) && isObject(input.manifest)) {
    const { manifest, companies } = input;
    if (
      manifest.schemaVersion === '1.0.0' &&
      manifest.methodologyVersion === 'quarterly-results.v1' &&
      isDate(manifest.asOf) &&
      isPositiveInteger(manifest.baseYear) &&
      isDate(manifest.cutoffDate) &&
      isTimestamp(manifest.generatedAt) &&
      isCvmSource(manifest.source) &&
      isListOf(companies, isCompany) &&
      companies.length > 0 &&
      unique(companies, ({ name }) => name)
    )
      return { manifest: manifest as unknown as QuarterlyResultsSnapshot['manifest'], companies };
  }
  throw new Error('Lote de resultados trimestrais inválido.');
}
