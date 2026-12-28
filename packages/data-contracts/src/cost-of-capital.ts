import {
  isDate,
  isListOf,
  isObject,
  isPositiveInteger,
  isText,
  isTimestamp,
  unique,
} from './validation.ts';

interface Source {
  name: string;
  url: string;
}

export interface CompanyBeta {
  /** Inclinação da regressão, antes do ajuste. */
  raw: number;
  /** Dois terços do beta medido mais um terço. */
  adjusted: number;
  standardError: number;
  weeks: number;
}

export interface CompanyCostOfCapital {
  name: string;
  metric: 'ROIC' | 'ROE';
  ticker: string | null;
  beta: CompanyBeta | null;
  betaGap: string | null;
  costOfEquity: number | null;
  /** WACC. Em bancos e seguradoras, o custo do capital próprio. */
  costOfCapital: number | null;
  gap: string | null;
  marketCapBrl: number | null;
  grossDebtBrl: number | null;
  debtDate: string | null;
  equityWeight: number | null;
}

export interface CostOfCapitalSnapshot {
  manifest: {
    schemaVersion: '1.0.0';
    methodologyVersion: 'cost-of-capital.v1';
    asOf: string;
    tradeDate: string;
    generatedAt: string;
    riskFree: {
      /** Taxa do título menos o risco do país, que já está no prêmio. */
      rate: number;
      bondRate: number;
      bondMaturity: string;
      defaultSpread: number;
      date: string;
      source: Source;
    };
    equityRiskPremium: { rate: number; date: string; source: Source };
    debt: {
      /** Custo depois do imposto. */
      rate: number;
      cdi: number;
      spread: number;
      taxRate: number;
      date: string;
      source: Source;
    };
    beta: { index: string; weeks: number; minimumWeeks: number; through: string; source: Source };
  };
  companies: CompanyCostOfCapital[];
}

const isNumber = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value);
const isRate = (value: unknown): value is number => isNumber(value) && value > 0 && value < 1;
const near = (left: number, right: number) => Math.abs(left - right) <= 5e-6;

function isSource(value: unknown): value is Source {
  return (
    isObject(value) &&
    isText(value.name) &&
    typeof value.url === 'string' &&
    value.url.startsWith('https://')
  );
}

function isManifest(input: unknown): input is CostOfCapitalSnapshot['manifest'] {
  if (!isObject(input)) return false;
  const { riskFree, equityRiskPremium, debt, beta } = input;
  return (
    input.schemaVersion === '1.0.0' &&
    input.methodologyVersion === 'cost-of-capital.v1' &&
    isDate(input.asOf) &&
    isDate(input.tradeDate) &&
    isTimestamp(input.generatedAt) &&
    isObject(riskFree) &&
    isRate(riskFree.rate) &&
    isRate(riskFree.bondRate) &&
    isRate(riskFree.defaultSpread) &&
    near(riskFree.rate, riskFree.bondRate - riskFree.defaultSpread) &&
    isDate(riskFree.date) &&
    isDate(riskFree.bondMaturity) &&
    isSource(riskFree.source) &&
    isObject(equityRiskPremium) &&
    isRate(equityRiskPremium.rate) &&
    isDate(equityRiskPremium.date) &&
    isSource(equityRiskPremium.source) &&
    isObject(debt) &&
    isRate(debt.rate) &&
    isRate(debt.cdi) &&
    isRate(debt.spread) &&
    isRate(debt.taxRate) &&
    near(debt.rate, (debt.cdi + debt.spread) * (1 - debt.taxRate)) &&
    isDate(debt.date) &&
    isSource(debt.source) &&
    isObject(beta) &&
    isText(beta.index) &&
    isPositiveInteger(beta.weeks) &&
    isPositiveInteger(beta.minimumWeeks) &&
    isDate(beta.through) &&
    beta.through <= input.tradeDate &&
    isSource(beta.source)
  );
}

function isBeta(
  input: unknown,
  { weeks, minimumWeeks }: { weeks: number; minimumWeeks: number },
): input is CompanyBeta {
  return (
    isObject(input) &&
    isNumber(input.raw) &&
    isNumber(input.adjusted) &&
    near(input.adjusted, (input.raw * 2 + 1) / 3) &&
    isNumber(input.standardError) &&
    input.standardError >= 0 &&
    isPositiveInteger(input.weeks) &&
    input.weeks >= minimumWeeks &&
    input.weeks <= weeks
  );
}

/** Refaz as contas com os parâmetros do lote. Um número que não fecha invalida o arquivo. */
function isCompany(
  input: unknown,
  { riskFree, equityRiskPremium, debt, beta: window }: CostOfCapitalSnapshot['manifest'],
): input is CompanyCostOfCapital {
  if (
    !isObject(input) ||
    !isText(input.name) ||
    (input.metric !== 'ROIC' && input.metric !== 'ROE') ||
    !(input.ticker === null || isText(input.ticker))
  )
    return false;
  const { beta, betaGap, costOfEquity, costOfCapital, gap } = input;
  const { marketCapBrl, grossDebtBrl, debtDate, equityWeight } = input;
  const withoutWeights = [marketCapBrl, grossDebtBrl, debtDate, equityWeight].every(
    (value) => value === null,
  );
  if (beta === null)
    return (
      isText(betaGap) &&
      isText(gap) &&
      costOfEquity === null &&
      costOfCapital === null &&
      withoutWeights
    );
  if (
    !isBeta(beta, window) ||
    betaGap !== null ||
    input.ticker === null ||
    !isNumber(costOfEquity) ||
    !near(costOfEquity, riskFree.rate + beta.adjusted * equityRiskPremium.rate)
  )
    return false;
  if (costOfCapital === null) return input.metric === 'ROIC' && isText(gap) && withoutWeights;
  if (gap !== null) return false;
  if (input.metric === 'ROE') return costOfCapital === costOfEquity && withoutWeights;
  return (
    isNumber(costOfCapital) &&
    isNumber(marketCapBrl) &&
    marketCapBrl > 0 &&
    isNumber(grossDebtBrl) &&
    grossDebtBrl >= 0 &&
    isDate(debtDate) &&
    isNumber(equityWeight) &&
    near(equityWeight, marketCapBrl / (marketCapBrl + grossDebtBrl)) &&
    near(costOfCapital, equityWeight * costOfEquity + (1 - equityWeight) * debt.rate)
  );
}

export function parseCostOfCapital(input: unknown): CostOfCapitalSnapshot {
  if (isObject(input) && isManifest(input.manifest)) {
    const { manifest, companies } = input;
    if (
      isListOf(companies, (company): company is CompanyCostOfCapital =>
        isCompany(company, manifest),
      ) &&
      companies.length > 0 &&
      unique(companies, ({ name }) => name)
    )
      return { manifest, companies };
  }
  throw new Error('Lote do custo do capital inválido.');
}
