import { isCvmSource } from './cvm.ts';
import {
  isSectorRoeFiling,
  isSectorRoicFiling,
  type SectorRoicObservation,
} from './sector-comparison.ts';
import { isSectorDfpArchive, type SectorLeverageSnapshot } from './sector-leverage.ts';
import {
  isDate,
  isListOf,
  isObject,
  isPositiveInteger,
  isText,
  isTimestamp,
  unique,
} from './validation.ts';

export const accountFields = [
  'revenueBrl',
  'ebitBrl',
  'ebitdaBrl',
  'netIncomeBrl',
  'equityBrl',
  'netDebtBrl',
  'dividendsJcpBrl',
] as const;
/** Contas que um banco ou seguradora não tem na base dos múltiplos. */
export const operatingFields: readonly string[] = [
  'revenueBrl',
  'ebitBrl',
  'ebitdaBrl',
  'netDebtBrl',
];

export type MultiplesAccount = (typeof accountFields)[number];

/** Contas e lacunas que a conta dos múltiplos usa. */
export type MultiplesAccounts = Record<MultiplesAccount, number | null> & {
  metric: 'ROIC' | 'ROE';
  /** Motivo de cada campo ausente. */
  gaps: Partial<Record<MultiplesAccount | 'returnRate' | 'shares', string>>;
};

export interface SectorMultiplesCompany extends MultiplesAccounts {
  name: string;
  sector: string;
  filing: SectorRoicObservation['filing'];
  /** ROIC ou ROE do exercício, conforme `metric`. */
  returnRate: number | null;
  /** Ações em circulação no fim do exercício, sem as da tesouraria. */
  shares: { common: number; preferred: number; reportedScale: 1 | 1000 } | null;
}

export interface SectorMultiplesSnapshot {
  manifest: Omit<SectorLeverageSnapshot['manifest'], 'methodologyVersion'> & {
    methodologyVersion: 'multiples-base-dfp.v1';
  };
  companies: SectorMultiplesCompany[];
}

function isShares(value: unknown) {
  return (
    isObject(value) &&
    [value.common, value.preferred].every(
      (count) => typeof count === 'number' && Number.isSafeInteger(count) && count >= 0,
    ) &&
    Number(value.common) + Number(value.preferred) > 0 &&
    (value.reportedScale === 1 || value.reportedScale === 1000)
  );
}

function isCompany(input: unknown, year: number): input is SectorMultiplesCompany {
  if (
    !isObject(input) ||
    !isText(input.name) ||
    !isText(input.sector) ||
    (input.metric !== 'ROIC' && input.metric !== 'ROE') ||
    (input.filing !== null &&
      !(input.metric === 'ROE' ? isSectorRoeFiling : isSectorRoicFiling)(input.filing, year)) ||
    !isObject(input.gaps) ||
    !(input.shares === null || isShares(input.shares))
  )
    return false;
  const { gaps, filing, metric } = input;
  const expected = [...accountFields, 'returnRate', 'shares'].filter(
    (field) => metric === 'ROIC' || !operatingFields.includes(field),
  );
  return (
    [...accountFields, 'returnRate'].every((field) => {
      const value = input[field];
      return (
        value === null ||
        (typeof value === 'number' &&
          Number.isFinite(value) &&
          Math.abs(value) < 2 ** 53 &&
          filing !== null &&
          expected.includes(field))
      );
    }) &&
    // Todo campo ausente traz o motivo, e só ele.
    expected.every((field) => (input[field] === null ? isText(gaps[field]) : !(field in gaps))) &&
    Object.keys(gaps).every((field) => expected.includes(field))
  );
}

export function parseSectorMultiples(input: unknown): SectorMultiplesSnapshot {
  if (!isObject(input) || !isObject(input.manifest)) throw new Error('Lote de múltiplos inválido.');
  const { manifest } = input;
  const { year } = manifest;
  if (
    manifest.schemaVersion !== '1.0.0' ||
    manifest.methodologyVersion !== 'multiples-base-dfp.v1' ||
    !isDate(manifest.asOf) ||
    !isPositiveInteger(year) ||
    !isTimestamp(manifest.generatedAt) ||
    !isCvmSource(manifest.source) ||
    !isSectorDfpArchive(manifest.archive) ||
    manifest.archive.year !== year ||
    Date.parse(manifest.archive.retrievedAt) > Date.parse(manifest.generatedAt) ||
    !isListOf(input.companies, (company): company is SectorMultiplesCompany =>
      isCompany(company, year),
    ) ||
    input.companies.length === 0 ||
    !unique(input.companies, ({ name }) => name)
  )
    throw new Error('Lote de múltiplos inválido.');
  return { manifest: manifest as SectorMultiplesSnapshot['manifest'], companies: input.companies };
}
