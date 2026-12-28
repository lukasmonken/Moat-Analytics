import type {
  MarketYieldsSnapshot,
  SectorLeverageSnapshot,
  SectorReinvestmentSnapshot,
  TrailingAccountsSnapshot,
} from '@moat/data-contracts';
import { isLowCapexCoverage, ownedDepreciation } from '../../shared/analytics/capexCoverage';
import { debtNotice, investmentsBesideDebt } from '../../shared/analytics/debtNotes';
import {
  annualComparisonContext,
  annualObservation,
  annualRate,
  comparisonSector,
  type Company,
  type ComparisonData,
} from '../company/companyQualityData';
import { compareNames } from '../screener/presentation';
import { buildGrowthHistory, type GrowthHistory } from './growthHistory';
import { describeHistoryGap, rankRoicDrawdown, type HistoryGap } from './roicDrawdown';
import { trailingFactors } from './trailingFactors';

export const accountingFactors = ['profitability', 'moat', 'leverage', 'risk', 'growth'] as const;
const corporateFactors = [...accountingFactors, 'price'] as const;
const financialFactors = ['profitability', 'growth', 'price'] as const;
export type ScoreFactor = (typeof corporateFactors)[number];
export type FundamentalFactor = ScoreFactor | 'accountingScore' | 'score';

export interface FactorGap {
  status: 'not-applicable' | 'unavailable' | 'incomplete';
  reason: string;
}

export interface FundamentalRow extends Record<FundamentalFactor, number | null> {
  name: string;
  sector: string;
  metric: Company['metric'];
  validYears: number;
  growthBaseBrl: number | null;
  growthFinalBrl: number | null;
  growthReason: string | null;
  growthHistory: GrowthHistory;
  zScores: Partial<Record<ScoreFactor, number>>;
  gaps: Partial<Record<ScoreFactor, FactorGap>>;
  historyGap: HistoryGap | null;
  priceReferenceDate: string | null;
  /** Fim dos 12 meses usados em rentabilidade, dívida e preço. Nulo quando vale o exercício. */
  accountsDate: string | null;
  lowCapex: boolean;
  worksOutsideCapex: boolean;
  debtNotice: string | null;
  investments: (NonNullable<ReturnType<typeof investmentsBesideDebt>> & { year?: number }) | null;
}

function isNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

const nonPositiveGrowth = 'Base inicial ou final não positiva.';

function growthIn(company: Company, years: number[], sourceYears: number[]) {
  const series = years.map((year) => {
    const observation = sourceYears.includes(year) ? annualObservation(company, year) : undefined;
    const inputs = observation?.inputs;
    const earnings = inputs && ('nopatBrl' in inputs ? inputs.nopatBrl : inputs.netIncomeBrl);
    const valueBrl = isNumber(earnings) ? earnings : null;
    return {
      year,
      valueBrl,
      filingUrl: observation?.filing?.filingUrl ?? null,
      reason: valueBrl === null ? (observation?.reason ?? 'Valor indisponível.') : null,
    };
  });
  const points = series.map(({ valueBrl }) => valueBrl);
  const base = points[0] ?? null;
  const final = points.at(-1) ?? null;
  const coverage = {
    growthBaseBrl: base,
    growthFinalBrl: final,
    growthHistory: buildGrowthHistory(series),
  };
  if (years.length !== 5 || !points.every(isNumber) || base === null || final === null) {
    return { ...coverage, growth: null, growthReason: 'Histórico contábil incompleto.' };
  }
  if (base <= 0 || final <= 0) {
    return { ...coverage, growth: null, growthReason: nonPositiveGrowth };
  }
  const growth = (final / base) ** (1 / (years.length - 1)) - 1;
  return isNumber(growth)
    ? { ...coverage, growth, growthReason: null }
    : {
        ...coverage,
        growth: null,
        growthReason: 'Crescimento anualizado fora do intervalo numérico.',
      };
}

function matchingCompanies<Snapshot extends SectorLeverageSnapshot | SectorReinvestmentSnapshot>(
  snapshot: Snapshot | null,
  asOf: string,
  year: number | undefined,
) {
  if (!snapshot || snapshot.manifest.asOf !== asOf || snapshot.manifest.year !== year) {
    return new Map<string, Snapshot['companies'][number]>();
  }
  return new Map(
    snapshot.companies.map((company): [string, Snapshot['companies'][number]] => [
      company.name,
      company,
    ]),
  );
}

// Com as contas presentes e sem resultado, a razão não tem sentido econômico.
export function ratioGap(
  company: { value: number | null; reason: string | null; inputs: unknown } | undefined,
): FactorGap | undefined {
  if (!company) return { status: 'unavailable', reason: 'Dado ausente no lote desta seleção.' };
  if (company.value !== null) return undefined;
  return {
    status: company.inputs ? 'not-applicable' : 'unavailable',
    reason: company.reason ?? 'Valor indisponível.',
  };
}

const roicOnly: FactorGap = {
  status: 'not-applicable',
  reason: 'Fator usado só no grupo de ROIC.',
};

export function signedDirection(factor: FundamentalFactor) {
  return factor === 'leverage' || factor === 'risk' ? -1 : 1;
}

export function availableFactorCount(row: FundamentalRow, includePrice = true): number {
  const factors = row.metric === 'ROIC' ? corporateFactors : financialFactors;
  return factors.filter((factor) => (includePrice || factor !== 'price') && isNumber(row[factor]))
    .length;
}

function normalizeGroup(rows: FundamentalRow[], factors: readonly ScoreFactor[]) {
  for (const factor of factors) {
    const observed = rows.flatMap((row) => {
      const value = row[factor];
      return isNumber(value) ? [{ row, value }] : [];
    });
    if (observed.length < 2) continue;
    const mean = observed.reduce((sum, { value }) => sum + value, 0) / observed.length;
    const variance =
      observed.reduce((sum, { value }) => sum + (value - mean) ** 2, 0) / observed.length;
    const first = observed[0]?.value;
    // A média de valores iguais pode diferir deles no último bit.
    const deviation = observed.every(({ value }) => value === first) ? 0 : Math.sqrt(variance);
    for (const { row, value } of observed) {
      row.zScores[factor] =
        deviation === 0 ? 0 : signedDirection(factor) * ((value - mean) / deviation);
    }
  }
}

function aggregate(row: FundamentalRow, factors: readonly ScoreFactor[]): number | null {
  const zScores = factors.map((factor) => row.zScores[factor]);
  return zScores.every(isNumber)
    ? zScores.reduce((sum, score) => sum + score, 0) / factors.length
    : null;
}

export function buildFundamentalRanks(
  data: ComparisonData,
  leverage: SectorLeverageSnapshot | null,
  reinvestment: SectorReinvestmentSnapshot | null,
  marketYields: MarketYieldsSnapshot | null = null,
  trailingAccounts: TrailingAccountsSnapshot | null = null,
) {
  const comparison = rankRoicDrawdown({
    manifest: data.roic,
    companies: data.companies.filter((company) => company.metric === 'ROIC'),
  });
  const { years } = comparison;
  const riskByName = new Map(comparison.rows.map(({ name, drawdownPp }) => [name, drawdownPp]));
  const latest = years.at(-1);
  const sourceYears = years.filter((year) => data.roic.years.includes(year));
  const leverageByName = matchingCompanies(leverage, data.roic.asOf, latest);
  const moatByName = matchingCompanies(reinvestment, data.roic.asOf, latest);
  const market = marketYields?.selectionAsOf === data.roic.asOf ? marketYields : null;
  const yieldByName = new Map(market?.companies.map(({ name, valuation }) => [name, valuation]));
  const trailing =
    trailingAccounts?.manifest.asOf === data.roic.asOf ? trailingAccounts.companies : [];
  const trailingByName = new Map(trailing.map((company) => [company.name, company]));
  const contextOf = (company: Company) =>
    latest === undefined ? undefined : annualComparisonContext(company, latest);
  // O balanço de outro perímetro não entra no ranking nem na média do grupo.
  const excluded = data.companies.flatMap((company) => {
    const context = contextOf(company);
    return context
      ? [{ name: company.name, metric: company.metric, note: context.note, url: context.sourceUrl }]
      : [];
  });
  const eligible = data.companies.filter((company) => !contextOf(company));
  const rows = eligible.map((company): FundamentalRow => {
    const { name, metric } = company;
    const isRoic = metric === 'ROIC';
    const latestObservation = latest === undefined ? undefined : annualObservation(company, latest);
    const latestRate = annualRate(latestObservation);
    const leverageRow = isRoic ? leverageByName.get(name) : undefined;
    const moatRow = isRoic ? moatByName.get(name) : undefined;
    const risk = isRoic ? (riskByName.get(name) ?? null) : null;
    const growth = growthIn(company, years, sourceYears);
    const marketYield = yieldByName.get(name);
    const expectedYield = metric === 'ROIC' ? 'operatingYield' : 'earningsYield';
    const annualPrice = marketYield?.metric === expectedYield ? marketYield.value : null;
    const recent = trailingFactors(trailingByName.get(name), data.roic.taxRate, market);
    const price = recent?.price ? recent.price.value : annualPrice;
    const investments = investmentsBesideDebt(leverageRow);
    const historyGap = describeHistoryGap(
      years.map((year) => {
        const observation = sourceYears.includes(year)
          ? annualObservation(company, year)
          : undefined;
        return { year, value: annualRate(observation), reason: observation?.reason };
      }),
    );
    const validYears = sourceYears.filter((year) =>
      isNumber(annualRate(annualObservation(company, year))),
    ).length;
    const gaps: FundamentalRow['gaps'] = {};
    if (recent) {
      if (recent.profitability.gap) gaps.profitability = recent.profitability.gap;
    } else if (!isNumber(latestRate)) {
      gaps.profitability = {
        status: 'unavailable',
        reason: latestObservation?.reason ?? 'Exercício ausente na base.',
      };
    }
    const leverageGap = !isRoic
      ? roicOnly
      : recent?.leverage
        ? recent.leverage.gap
        : ratioGap(leverageRow);
    if (leverageGap) gaps.leverage = leverageGap;
    const moatGap = isRoic ? ratioGap(moatRow) : roicOnly;
    if (moatGap) gaps.moat = moatGap;
    if (!isRoic) {
      gaps.risk = roicOnly;
    } else if (risk === null) {
      gaps.risk = {
        status: historyGap?.missingYears ? 'incomplete' : 'unavailable',
        reason: `${validYears} de ${years.length} exercícios. ${historyGap?.reason ?? ''}`.trim(),
      };
    }
    if (growth.growthReason) {
      gaps.growth = {
        status: growth.growthReason === nonPositiveGrowth ? 'not-applicable' : 'unavailable',
        reason: growth.growthReason,
      };
    }
    if (price === null) {
      gaps.price = recent?.price?.gap ?? {
        status: 'unavailable',
        reason: market
          ? (marketYield?.reason ?? 'Rendimento ausente no lote de mercado.')
          : 'Sem lote de mercado para esta seleção.',
      };
    }
    return {
      name,
      sector: comparisonSector(company),
      metric,
      profitability: recent ? recent.profitability.value : isNumber(latestRate) ? latestRate : null,
      moat: moatRow?.value ?? null,
      leverage: recent?.leverage ? recent.leverage.value : (leverageRow?.value ?? null),
      risk,
      price,
      validYears,
      ...growth,
      gaps,
      historyGap,
      priceReferenceDate:
        price === null
          ? null
          : recent?.price
            ? recent.referenceDate
            : (marketYield?.accounting?.referenceDate ?? null),
      accountsDate: recent?.referenceDate ?? null,
      lowCapex:
        moatRow?.inputs && leverageRow?.inputs
          ? isLowCapexCoverage(moatRow.inputs.capexBrl, ownedDepreciation(leverageRow.inputs))
          : false,
      worksOutsideCapex: Boolean(moatRow?.inputs?.infrastructureRevenue),
      debtNotice: debtNotice(name),
      // O saldo de aplicações vem da DFP e não combina com a dívida do trimestre.
      investments:
        investments && recent && latest !== undefined
          ? { ...investments, ratio: null, year: latest }
          : investments,
      score: null,
      accountingScore: null,
      zScores: {},
    };
  });
  normalizeGroup(
    rows.filter(({ metric }) => metric === 'ROIC'),
    corporateFactors,
  );
  normalizeGroup(
    rows.filter(({ metric }) => metric === 'ROE'),
    financialFactors,
  );
  for (const row of rows) {
    row.score = aggregate(row, row.metric === 'ROIC' ? corporateFactors : financialFactors);
    if (row.metric === 'ROIC') row.accountingScore = aggregate(row, accountingFactors);
  }
  return {
    years,
    rows,
    excluded,
    trailing: rows.some(({ accountsDate }) => accountsDate !== null),
    selectionAsOf: data.roic.asOf,
    marketTradeDate: market?.tradeDate ?? null,
    source: data.roic.source,
  };
}

export function orderFundamentalRanks(rows: FundamentalRow[], factor: FundamentalFactor) {
  return [...rows].sort((left, right) => {
    const a = left[factor];
    const b = right[factor];
    if (a === b) return compareNames(left.name, right.name);
    if (a === null) return 1;
    if (b === null) return -1;
    return (b - a) * signedDirection(factor);
  });
}

export function rankPositions(rows: FundamentalRow[], factor: FundamentalFactor) {
  const positions = new Map<number, number>();
  for (const [index, row] of rows.entries()) {
    const value = row[factor];
    if (value !== null && !positions.has(value)) positions.set(value, index + 1);
  }
  return positions;
}

/** Posição entre as empresas do mesmo grupo que têm o valor. */
export function rankPlace(rows: FundamentalRow[], row: FundamentalRow, factor: FundamentalFactor) {
  const value = row[factor];
  if (value === null) return null;
  const group = orderFundamentalRanks(
    rows.filter((entry) => entry.metric === row.metric && entry[factor] !== null),
    factor,
  );
  return { place: rankPositions(group, factor).get(value), total: group.length };
}
