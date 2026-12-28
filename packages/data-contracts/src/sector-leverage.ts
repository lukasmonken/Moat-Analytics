import { isCvmSource, isCvmUrl, type CvmSource } from './cvm.ts';
import { isDfpAccountReview, type DfpAccountReview } from './dfp-review.ts';
import { isSectorRoicFiling, type SectorRoicObservation } from './sector-comparison.ts';
import { isDate, isObject, isPositiveInteger, isText, isTimestamp, unique } from './validation.ts';

export interface SectorDfpArchive {
  kind: 'dfp';
  year: number;
  url: string;
  sha256: string;
  retrievedAt: string;
}

interface DepreciationAccount {
  statement: 'DFC_MI' | 'DFC_MD';
  code: string;
  label: string;
  referenceDate: string;
}

interface DvaAccount<Code extends string> {
  statement: 'DVA';
  code: Code;
  label: string;
  referenceDate: string;
  amountBrl: number;
}

interface InvestmentsAccount {
  statement: 'BPA';
  code: '1.01.02';
  label: string;
  referenceDate: string;
  amountBrl: number;
}

interface DepreciationImpairmentReconciliation {
  combinedDfcAmountBrl: number;
  impairmentDvaAccount: DvaAccount<'7.02.03'>;
}

type LeverageInputs = {
  ebitBrl: number;
  depreciationBrl: number;
  ebitdaBrl: number;
  netDebtBrl: number;
  /** Fora da dívida líquida. Serve só para exibição. */
  shortTermInvestments?: InvestmentsAccount;
} & (
  | {
      depreciationAccount: DepreciationAccount;
      depreciationAccounts?: never;
      depreciationDvaAccounts?: never;
      depreciationDvaAccount?: DvaAccount<'7.04.01'>;
      depreciationImpairmentReconciliation?: DepreciationImpairmentReconciliation;
      depreciationReview?: DfpAccountReview;
    }
  | {
      depreciationAccount?: never;
      depreciationAccounts: (DepreciationAccount & { amountBrl: number })[];
      /** DVA que confirma a soma das linhas, com até 1% de diferença. */
      depreciationDvaAccounts?: DvaAccount<'7.04.01' | '7.04.02'>[];
      depreciationDvaAccount?: never;
      depreciationImpairmentReconciliation?: never;
      depreciationReview?: never;
    }
);

export interface SectorLeverageCompany {
  name: string;
  value: number | null;
  reason: string | null;
  filing: SectorRoicObservation['filing'];
  inputs: LeverageInputs | null;
}

export interface SectorLeverageSnapshot {
  manifest: {
    schemaVersion: '1.0.0';
    methodologyVersion: 'net-debt-ebitda-dfp.v1' | 'net-debt-ebitda-dfp.v2';
    asOf: string;
    year: number;
    generatedAt: string;
    source: CvmSource;
    archive: SectorDfpArchive;
  };
  companies: SectorLeverageCompany[];
}

export function isSectorDfpArchive(input: unknown): input is SectorDfpArchive {
  return (
    isObject(input) &&
    input.kind === 'dfp' &&
    isPositiveInteger(input.year) &&
    isCvmUrl(input.url) &&
    typeof input.sha256 === 'string' &&
    /^[a-f0-9]{64}$/.test(input.sha256) &&
    isTimestamp(input.retrievedAt)
  );
}

function isManifest(input: unknown): input is SectorLeverageSnapshot['manifest'] {
  return (
    isObject(input) &&
    input.schemaVersion === '1.0.0' &&
    (input.methodologyVersion === 'net-debt-ebitda-dfp.v1' ||
      input.methodologyVersion === 'net-debt-ebitda-dfp.v2') &&
    isDate(input.asOf) &&
    isPositiveInteger(input.year) &&
    isTimestamp(input.generatedAt) &&
    isCvmSource(input.source) &&
    isSectorDfpArchive(input.archive) &&
    input.archive.year === input.year &&
    Date.parse(input.archive.retrievedAt) <= Date.parse(input.generatedAt)
  );
}

function isAmount(value: unknown): value is number {
  return typeof value === 'number' && Math.abs(value) < 2 ** 53;
}

function isDepreciationAccount(
  account: unknown,
  referenceDate: string,
): account is DepreciationAccount {
  return (
    isObject(account) &&
    (account.statement === 'DFC_MI' || account.statement === 'DFC_MD') &&
    typeof account.code === 'string' &&
    /^6\.01(?:\.\d{2})+$/.test(account.code) &&
    isText(account.label) &&
    account.referenceDate === referenceDate
  );
}

function confirmsDepreciation(account: unknown, referenceDate: string, depreciationBrl: number) {
  return (
    isObject(account) &&
    account.statement === 'DVA' &&
    account.code === '7.04.01' &&
    isText(account.label) &&
    account.referenceDate === referenceDate &&
    account.amountBrl === -depreciationBrl
  );
}

function reconcilesImpairment(value: unknown, referenceDate: string, depreciationBrl: number) {
  if (!isObject(value) || !isAmount(value.combinedDfcAmountBrl) || depreciationBrl <= 0) {
    return false;
  }
  const loss = value.impairmentDvaAccount;
  return (
    isObject(loss) &&
    loss.statement === 'DVA' &&
    loss.code === '7.02.03' &&
    isText(loss.label) &&
    loss.referenceDate === referenceDate &&
    isAmount(loss.amountBrl) &&
    loss.amountBrl < 0 &&
    Math.abs(value.combinedDfcAmountBrl - (depreciationBrl - loss.amountBrl)) < 0.005
  );
}

function confirmsLines(accounts: unknown, referenceDate: string, amounts: number[]) {
  const codes = ['7.04.01', '7.04.02'];
  if (!Array.isArray(accounts) || accounts.length === 0 || accounts.length > 2) return false;
  let published = 0;
  for (const [index, account] of (accounts as unknown[]).entries()) {
    if (
      !isObject(account) ||
      account.statement !== 'DVA' ||
      account.code !== codes[index] ||
      !isText(account.label) ||
      account.referenceDate !== referenceDate ||
      !isAmount(account.amountBrl)
    ) {
      return false;
    }
    published -= account.amountBrl;
  }
  const gap = Math.abs(amounts.reduce((sum, value) => sum + value, 0) - published);
  return published > 0 && gap <= published * 0.01 + 0.005 && gap < Math.min(...amounts);
}

function isInvestmentsAccount(account: unknown, referenceDate: string) {
  return (
    isObject(account) &&
    account.statement === 'BPA' &&
    account.code === '1.01.02' &&
    isText(account.label) &&
    account.referenceDate === referenceDate &&
    isAmount(account.amountBrl) &&
    account.amountBrl >= 0
  );
}

function isLeverageInputs(input: unknown, referenceDate: string): input is LeverageInputs {
  if (
    !isObject(input) ||
    !isAmount(input.ebitBrl) ||
    !isAmount(input.depreciationBrl) ||
    input.depreciationBrl < 0 ||
    !isAmount(input.ebitdaBrl) ||
    !isAmount(input.netDebtBrl) ||
    (input.shortTermInvestments !== undefined &&
      !isInvestmentsAccount(input.shortTermInvestments, referenceDate)) ||
    Math.abs(input.ebitdaBrl - (input.ebitBrl + input.depreciationBrl)) >= 0.005
  ) {
    return false;
  }
  if (input.depreciationAccounts === undefined) {
    const {
      depreciationAccount,
      depreciationDvaAccount,
      depreciationImpairmentReconciliation,
      depreciationReview,
    } = input;
    return (
      isDepreciationAccount(depreciationAccount, referenceDate) &&
      (depreciationDvaAccount === undefined ||
        confirmsDepreciation(depreciationDvaAccount, referenceDate, input.depreciationBrl)) &&
      (depreciationImpairmentReconciliation === undefined ||
        (depreciationDvaAccount !== undefined &&
          reconcilesImpairment(
            depreciationImpairmentReconciliation,
            referenceDate,
            input.depreciationBrl,
          ))) &&
      (depreciationReview === undefined ||
        (depreciationDvaAccount === undefined &&
          isDfpAccountReview(depreciationReview, depreciationAccount.code)))
    );
  }
  if (
    input.depreciationAccount !== undefined ||
    input.depreciationDvaAccount !== undefined ||
    input.depreciationImpairmentReconciliation !== undefined ||
    input.depreciationReview !== undefined ||
    !Array.isArray(input.depreciationAccounts) ||
    input.depreciationAccounts.length < 2
  ) {
    return false;
  }
  const amounts: number[] = [];
  const codes: string[] = [];
  const statements = new Set<string>();
  for (const account of input.depreciationAccounts as unknown[]) {
    if (
      !isObject(account) ||
      !isAmount(account.amountBrl) ||
      account.amountBrl < 0 ||
      !isDepreciationAccount(account, referenceDate)
    ) {
      return false;
    }
    amounts.push(account.amountBrl);
    codes.push(account.code);
    statements.add(account.statement);
  }
  const total = amounts.reduce((sum, value) => sum + value, 0);
  return (
    statements.size === 1 &&
    new Set(codes).size === codes.length &&
    new Set(codes.map((code) => code.slice(0, -3))).size === 1 &&
    Math.abs(input.depreciationBrl - total) < 0.005 &&
    // Mais de duas linhas só valem com a confirmação da DVA.
    (input.depreciationDvaAccounts === undefined
      ? codes.length === 2
      : confirmsLines(input.depreciationDvaAccounts, referenceDate, amounts))
  );
}

function isCompany(
  input: unknown,
  manifest: SectorLeverageSnapshot['manifest'],
): input is SectorLeverageCompany {
  if (!isObject(input) || !isText(input.name)) return false;
  if (
    input.filing !== null &&
    (!isSectorRoicFiling(input.filing, manifest.year) ||
      input.filing.receivedAt > manifest.archive.retrievedAt.slice(0, 10))
  ) {
    return false;
  }
  if (input.inputs === null) return input.value === null && isText(input.reason);
  if (input.filing === null || !isLeverageInputs(input.inputs, input.filing.referenceDate))
    return false;
  const {
    depreciationAccounts,
    depreciationDvaAccount,
    depreciationReview,
    ebitdaBrl,
    netDebtBrl,
  } = input.inputs;
  if (
    manifest.methodologyVersion === 'net-debt-ebitda-dfp.v1' &&
    (depreciationAccounts || depreciationDvaAccount || depreciationReview || ebitdaBrl <= 0)
  )
    return false;
  if (ebitdaBrl <= 0) return input.value === null && isText(input.reason);
  if (typeof input.value !== 'number' || !Number.isFinite(input.value) || input.reason !== null) {
    return false;
  }
  const expected = netDebtBrl / ebitdaBrl;
  return Math.abs(input.value - expected) <= 1e-8 * Math.max(1, Math.abs(expected));
}

export function parseSectorLeverage(input: unknown): SectorLeverageSnapshot {
  if (!isObject(input) || !isManifest(input.manifest) || !Array.isArray(input.companies)) {
    throw new Error('Lote de dívida líquida/EBITDA da CVM inválido.');
  }
  const { manifest, companies } = input;
  if (
    companies.length === 0 ||
    !companies.every((entry: unknown) => isCompany(entry, manifest)) ||
    !unique(companies, ({ name }) => name)
  ) {
    throw new Error('Indicadores de dívida líquida/EBITDA inválidos ou duplicados.');
  }
  return { manifest, companies };
}
