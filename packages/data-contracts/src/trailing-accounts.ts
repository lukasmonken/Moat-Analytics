import { isCvmSource, isCvmUrl } from './cvm.ts';
import { accountFields, operatingFields, type MultiplesAccounts } from './sector-multiples.ts';
import {
  isDate,
  isListOf,
  isObject,
  isPositiveInteger,
  isText,
  isTimestamp,
  unique,
} from './validation.ts';

const flowFields: readonly string[] = [
  'revenueBrl',
  'ebitBrl',
  'ebitdaBrl',
  'netIncomeBrl',
  'dividendsJcpBrl',
];

/** Ano da DFP, período do ano corrente no ITR e o mesmo período do ano da DFP. */
export interface TrailingPart {
  annual: number;
  current: number;
  prior: number;
}

/** Resultados dos últimos 12 meses e saldos do balanço mais recente. */
export interface TrailingCompany extends MultiplesAccounts {
  name: string;
  startDate: string | null;
  filing: {
    form: 'ITR' | 'DFP';
    referenceDate: string;
    receivedAt: string;
    version: number;
    filingUrl: string;
  } | null;
  parts: Partial<Record<string, TrailingPart>>;
  /** A companhia mudou depois os números do mesmo período do ano anterior. */
  restated: boolean;
  /** Capital investido ou patrimônio no balanço e na mesma data do ano anterior. Só depois da base. */
  capital: {
    openingDate: string;
    openingBrl: number;
    closingBrl: number;
    openingFilingUrl: string;
  } | null;
  capitalGap: string | null;
}

export interface TrailingAccountsSnapshot {
  manifest: {
    schemaVersion: '1.0.0';
    methodologyVersion: 'multiples-base-ltm.v1';
    asOf: string;
    baseYear: number;
    cutoffDate: string;
    generatedAt: string;
  };
  companies: TrailingCompany[];
}

const isAmount = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value) && Math.abs(value) < 2 ** 53;

function isFiling(input: unknown, cutoff: string) {
  return (
    isObject(input) &&
    (input.form === 'ITR' || input.form === 'DFP') &&
    isDate(input.referenceDate) &&
    isDate(input.receivedAt) &&
    input.referenceDate < input.receivedAt &&
    input.receivedAt <= cutoff &&
    isPositiveInteger(input.version) &&
    isCvmUrl(input.filingUrl)
  );
}

type Filing = NonNullable<TrailingCompany['filing']>;

/** Contas de um formulário posterior à DFP da base anual: o ITR ou a DFP do ano seguinte. */
export function hasRecentFiling<T extends TrailingCompany>(
  company: T,
): company is T & { filing: Filing } {
  return company.filing !== null && (company.capital !== null || company.capitalGap !== null);
}

function isCapital({ capital, capitalGap, filing }: Record<string, unknown>, baseYear: number) {
  // A DFP da base usa a rentabilidade anual já publicada e não repete o capital.
  if (capital === null && capitalGap === null)
    return (
      !isObject(filing) ||
      (filing.form === 'DFP' && String(filing.referenceDate) <= `${baseYear}-12-31`)
    );
  if (!isObject(filing)) return false;
  if (capital === null) return isText(capitalGap);
  return (
    capitalGap === null &&
    isObject(capital) &&
    isDate(capital.openingDate) &&
    isDate(filing.referenceDate) &&
    capital.openingDate ===
      `${Number(filing.referenceDate.slice(0, 4)) - 1}${filing.referenceDate.slice(4)}` &&
    isAmount(capital.openingBrl) &&
    isAmount(capital.closingBrl) &&
    isCvmUrl(capital.openingFilingUrl)
  );
}

function isCompany(input: unknown, cutoff: string, baseYear: number): input is TrailingCompany {
  if (
    !isObject(input) ||
    !isText(input.name) ||
    (input.metric !== 'ROIC' && input.metric !== 'ROE') ||
    typeof input.restated !== 'boolean' ||
    !isObject(input.parts) ||
    !isObject(input.gaps) ||
    (input.filing === null
      ? input.startDate !== null
      : !isFiling(input.filing, cutoff) || !isDate(input.startDate)) ||
    !isCapital(input, baseYear)
  )
    return false;
  const { gaps, parts, filing, metric } = input;
  const expected = accountFields.filter(
    (field) => metric === 'ROIC' || !operatingFields.includes(field),
  );
  return (
    accountFields.every((field) => {
      const value = input[field];
      return value === null || (isAmount(value) && filing !== null && expected.includes(field));
    }) &&
    // Todo campo ausente traz o motivo, e só ele.
    expected.every((field) => (input[field] === null ? isText(gaps[field]) : !(field in gaps))) &&
    Object.keys(gaps).every((field) => expected.some((name) => name === field)) &&
    // As três parcelas precisam somar o valor usado, com a tolerância de arredondamento da CVM.
    Object.entries(parts).every(
      ([field, part]) =>
        flowFields.includes(field) &&
        isObject(part) &&
        isAmount(part.annual) &&
        isAmount(part.current) &&
        isAmount(part.prior) &&
        isAmount(input[field]) &&
        Math.abs(part.annual + part.current - part.prior - input[field]) <= 2000,
    )
  );
}

export function parseTrailingAccounts(input: unknown): TrailingAccountsSnapshot {
  if (isObject(input) && isObject(input.manifest)) {
    const { manifest, companies } = input;
    const { cutoffDate, baseYear } = manifest;
    if (
      manifest.schemaVersion === '1.0.0' &&
      manifest.methodologyVersion === 'multiples-base-ltm.v1' &&
      isDate(manifest.asOf) &&
      isPositiveInteger(baseYear) &&
      isDate(cutoffDate) &&
      isTimestamp(manifest.generatedAt) &&
      isCvmSource(manifest.source) &&
      isListOf(companies, (company): company is TrailingCompany =>
        isCompany(company, cutoffDate, baseYear),
      ) &&
      companies.length > 0 &&
      unique(companies, ({ name }) => name)
    )
      return {
        manifest: manifest as unknown as TrailingAccountsSnapshot['manifest'],
        companies,
      };
  }
  throw new Error('Lote de contas de 12 meses inválido.');
}
