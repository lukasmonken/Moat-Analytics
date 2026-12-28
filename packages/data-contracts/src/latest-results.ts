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

export const latestFields = ['netIncomeBrl', 'returnRate', 'leverage'] as const;
export type LatestField = (typeof latestFields)[number];

/** Um balanço, com os três indicadores de 12 meses até a data dele. */
export interface LatestBalance extends Record<LatestField, number | null> {
  form: 'ITR' | 'DFP';
  startDate: string;
  referenceDate: string;
  /** Primeira versão entregue. A reapresentação muda só `receivedAt` e `version`. */
  firstReceivedAt: string;
  receivedAt: string;
  version: number;
  filingUrl: string;
  /** A companhia mudou depois os números do mesmo período do ano anterior. */
  restated: boolean;
  gaps: Partial<Record<LatestField, string>>;
}

export interface LatestCompany {
  name: string;
  metric: 'ROIC' | 'ROE';
  current: LatestBalance | null;
  /** Balanço anterior ao atual. Null na primeira leitura da companhia. */
  previous: LatestBalance | null;
  gap: string | null;
}

export interface LatestResultsSnapshot {
  manifest: {
    schemaVersion: '1.0.0';
    methodologyVersion: 'latest-results.v1';
    asOf: string;
    baseYear: number;
    cutoffDate: string;
    generatedAt: string;
  };
  companies: LatestCompany[];
}

function isBalance(input: unknown, cutoff: string): input is LatestBalance {
  if (
    !isObject(input) ||
    !isDate(input.startDate) ||
    !isDate(input.referenceDate) ||
    !isDate(input.firstReceivedAt) ||
    !isDate(input.receivedAt) ||
    input.form !== (input.referenceDate.endsWith('12-31') ? 'DFP' : 'ITR') ||
    input.startDate >= input.referenceDate ||
    input.referenceDate >= input.firstReceivedAt ||
    input.firstReceivedAt > input.receivedAt ||
    input.receivedAt > cutoff ||
    !isPositiveInteger(input.version) ||
    !isCvmUrl(input.filingUrl) ||
    typeof input.restated !== 'boolean' ||
    !isObject(input.gaps)
  )
    return false;
  const { gaps } = input;
  // Todo indicador ausente traz o motivo, e só ele.
  return latestFields.every((field) => {
    const value = input[field];
    if (value === null) return isText(gaps[field]);
    return typeof value === 'number' && Number.isFinite(value) && !(field in gaps);
  });
}

function isCompany(input: unknown, cutoff: string): input is LatestCompany {
  if (
    !isObject(input) ||
    !isText(input.name) ||
    (input.metric !== 'ROIC' && input.metric !== 'ROE')
  )
    return false;
  const { current, previous, gap } = input;
  if (current === null) return previous === null && isText(gap);
  return (
    gap === null &&
    isBalance(current, cutoff) &&
    (previous === null ||
      (isBalance(previous, cutoff) && previous.referenceDate < current.referenceDate))
  );
}

export function parseLatestResults(input: unknown): LatestResultsSnapshot {
  if (isObject(input) && isObject(input.manifest)) {
    const { manifest, companies } = input;
    const { cutoffDate } = manifest;
    if (
      manifest.schemaVersion === '1.0.0' &&
      manifest.methodologyVersion === 'latest-results.v1' &&
      isDate(manifest.asOf) &&
      isPositiveInteger(manifest.baseYear) &&
      isDate(cutoffDate) &&
      isTimestamp(manifest.generatedAt) &&
      isCvmSource(manifest.source) &&
      isListOf(companies, (company): company is LatestCompany => isCompany(company, cutoffDate)) &&
      companies.length > 0 &&
      unique(companies, ({ name }) => name)
    )
      return { manifest: manifest as unknown as LatestResultsSnapshot['manifest'], companies };
  }
  throw new Error('Lote dos últimos balanços inválido.');
}
