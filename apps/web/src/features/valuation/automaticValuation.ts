import type {
  CostOfCapitalSnapshot,
  DfpAccountReview,
  SectorLeverageSnapshot,
  SectorReinvestmentSnapshot,
  SectorRoicObservation,
  SectorRoicSnapshot,
} from '@moat/data-contracts';
import { discountValuationFlows, valuePerpetuity } from '../../shared/analytics/valuation';
import { debtNotice } from '../../shared/analytics/debtNotes';
import { separateCapex } from '../../shared/analytics/capexCoverage';
import type { Company, ComparisonData } from '../company/companyQualityData';

interface ValuationReference {
  referenceDate: string;
  filingUrl: string;
}

interface DcfBase extends ValuationReference {
  model: 'dcf';
  nopatBrl: number;
  depreciationBrl: number;
  depreciationAdjustment?: 'impairment' | 'separate-right-of-use';
  depreciationReview?: DfpAccountReview;
  /** Parcela da depreciação que vem de aluguéis, publicada em linha própria. */
  leaseDepreciationBrl?: number;
  capexBrl: number;
  capexReview?: DfpAccountReview;
  /** Compras fora das contas de imobilizado e intangível, já somadas ao CAPEX. */
  separateCapex?: { label: string; amountBrl: number }[];
  worksOutsideCapex?: boolean;
  /** Média das variações anuais em `workingCapitalYears`. */
  workingCapitalChangeBrl: number;
  workingCapitalYears?: { year: number; changeBrl: number; filingUrl: string }[];
  netDebtBrl: number | null;
  investmentsBrl?: number;
  /** Explica a dívida que soma contas fora dos empréstimos. */
  debtNote?: string;
}

export type AutomaticValuationBase =
  DcfBase | (ValuationReference & { model: 'ddm'; dividendsJcpBrl: number });

export interface ValuationData {
  comparison: ComparisonData;
  leverage: SectorLeverageSnapshot | null;
  reinvestment: SectorReinvestmentSnapshot | null;
  costs: CostOfCapitalSnapshot | null;
}

const leaseLabel = /direitos? de uso|arrendamento|ifrs/i;
export const leaseNotice =
  'O fluxo soma a depreciação dos aluguéis e não desconta o pagamento deles.';

type Unavailable = { status: 'unavailable'; reason: string };

function unavailable(reason: string): Unavailable {
  return { status: 'unavailable', reason };
}

function sameFiling(
  filing: NonNullable<SectorRoicObservation['filing']>,
  candidate: SectorRoicObservation['filing'],
) {
  return (
    candidate !== null &&
    candidate.filingUrl === filing.filingUrl &&
    candidate.referenceDate === filing.referenceDate &&
    candidate.receivedAt === filing.receivedAt &&
    candidate.version === filing.version &&
    candidate.basis === filing.basis &&
    candidate.supportingDocumentUrl === filing.supportingDocumentUrl
  );
}

export function buildAutomaticDcfBase(
  company: Company,
  year: number,
  roicManifest: SectorRoicSnapshot['manifest'],
  leverage: SectorLeverageSnapshot | null,
  reinvestment: SectorReinvestmentSnapshot | null,
): { status: 'ready'; base: DcfBase } | Unavailable {
  if (company.metric !== 'ROIC') return unavailable('O DCF usa dados de empresas de ROIC.');
  const observation = company.observations.find((item) => item.year === year);
  if (!observation?.filing || !observation.inputs) {
    return unavailable(observation?.reason ?? 'NOPAT indisponível no exercício.');
  }
  if (!leverage || !reinvestment) {
    return unavailable('Lotes de depreciação, CAPEX ou capital de giro indisponíveis.');
  }

  const roicArchive = roicManifest.archives.find(
    (item) => item.kind === 'dfp' && item.year === year,
  );
  if (
    !roicArchive ||
    [leverage.manifest, reinvestment.manifest].some(
      (manifest) =>
        manifest.asOf !== roicManifest.asOf ||
        manifest.year !== year ||
        manifest.archive.url !== roicArchive.url ||
        manifest.archive.sha256 !== roicArchive.sha256,
    )
  ) {
    return unavailable('Os lotes contábeis precisam corresponder à mesma seleção e DFP anual.');
  }

  const leverageCompany = leverage.companies.find((item) => item.name === company.name);
  const reinvestmentCompany = reinvestment.companies.find((item) => item.name === company.name);
  if (!leverageCompany?.inputs) {
    return unavailable(leverageCompany?.reason ?? 'Depreciação e amortização indisponíveis.');
  }
  if (!reinvestmentCompany?.inputs) {
    return unavailable(reinvestmentCompany?.reason ?? 'CAPEX ou capital de giro indisponíveis.');
  }

  const { filing, inputs } = observation;
  if (
    !sameFiling(filing, leverageCompany.filing) ||
    !sameFiling(filing, reinvestmentCompany.filing) ||
    leverageCompany.inputs.ebitBrl !== inputs.ebitBrl ||
    reinvestmentCompany.inputs.nopatBrl !== inputs.nopatBrl
  ) {
    return unavailable(
      'As contas do fluxo de caixa precisam corresponder à mesma DFP da companhia.',
    );
  }
  const {
    depreciationAccount,
    depreciationAccounts,
    depreciationBrl,
    depreciationDvaAccount,
    depreciationImpairmentReconciliation,
    depreciationReview,
    netDebtBrl,
    shortTermInvestments,
  } = leverageCompany.inputs;
  const { accounts, capexBrl, capexReview, infrastructureRevenue, workingCapitalHistory } =
    reinvestmentCompany.inputs;
  const workingCapitalYears = workingCapitalHistory.map(
    ({ year: exercise, openingBrl, closingBrl, filingUrl }) => ({
      year: exercise,
      changeBrl: closingBrl - openingBrl,
      filingUrl,
    }),
  );
  const separate = separateCapex(accounts);
  const debtNote = debtNotice(company.name);
  const depreciationAdjustment = depreciationImpairmentReconciliation
    ? 'impairment'
    : depreciationDvaAccount && /amorti/i.test(depreciationAccount?.label ?? '')
      ? 'separate-right-of-use'
      : undefined;
  const leaseDepreciationBrl = (depreciationAccounts ?? [])
    .filter(({ label }) => leaseLabel.test(label))
    .reduce((sum, { amountBrl }) => sum + amountBrl, 0);
  return {
    status: 'ready',
    base: {
      model: 'dcf',
      ...(debtNote && { debtNote }),
      referenceDate: filing.referenceDate,
      filingUrl: filing.filingUrl,
      nopatBrl: inputs.nopatBrl,
      depreciationBrl,
      ...(depreciationAdjustment && { depreciationAdjustment }),
      ...(depreciationReview && { depreciationReview }),
      ...(leaseDepreciationBrl > 0 && { leaseDepreciationBrl }),
      capexBrl,
      ...(capexReview && { capexReview }),
      ...(separate.length > 0 && { separateCapex: separate }),
      ...(infrastructureRevenue && { worksOutsideCapex: true }),
      workingCapitalChangeBrl:
        workingCapitalYears.reduce((sum, { changeBrl }) => sum + changeBrl, 0) /
        workingCapitalYears.length,
      workingCapitalYears,
      ...(shortTermInvestments && { investmentsBrl: shortTermInvestments.amountBrl }),
      netDebtBrl,
    },
  };
}

/** Fluxo do último exercício: DCF em empresas de ROIC, DDM nas de ROE. */
export function buildValuationBase(company: Company, year: number, data: ValuationData) {
  if (company.metric === 'ROIC') {
    return buildAutomaticDcfBase(
      company,
      year,
      data.comparison.roic,
      data.leverage,
      data.reinvestment,
    );
  }

  const distributions = company.dividends;
  const filing = company.observations.find((observation) => observation.year === year)?.filing;
  if (distributions?.paidBrl == null || distributions.year !== year || !filing) {
    return {
      status: 'unavailable',
      reason: distributions?.reason ?? 'Dividendos e JCP pagos indisponíveis na DFP do exercício.',
    } as const;
  }
  return {
    status: 'ready',
    base: {
      model: 'ddm',
      dividendsJcpBrl: distributions.paidBrl,
      referenceDate: filing.referenceDate,
      filingUrl: filing.filingUrl,
    },
  } as const;
}

export function baseFlow(base: AutomaticValuationBase) {
  return base.model === 'dcf'
    ? base.nopatBrl + base.depreciationBrl - base.capexBrl - base.workingCapitalChangeBrl
    : base.dividendsJcpBrl;
}

const projectionYears = 10;

export type AutomaticValuationResult =
  | Unavailable
  | {
      status: 'ready';
      baseFlow: number;
      years: { year: number; flow: number; presentValue: number }[];
      presentYears: number;
      terminal: number | null;
      presentTerminal: number | null;
      enterpriseValue: number | null;
      equityValue: number | null;
      terminalReason: string | null;
    };

export function evaluateAutomaticValuation(
  base: AutomaticValuationBase | null,
  inflation: number | null,
  discount: number | null,
  discountName = 'CDI',
): AutomaticValuationResult {
  if (!base) return unavailable('Fluxo de caixa do exercício indisponível.');
  if (inflation === null || !Number.isFinite(inflation) || inflation <= -1) {
    return unavailable('IPCA acumulado em 12 meses indisponível ou inválido.');
  }
  if (discount === null || !Number.isFinite(discount) || discount <= -1) {
    return unavailable(`${discountName} indisponível ou inválido.`);
  }
  const flow = baseFlow(base);
  if (!Number.isFinite(flow) || (base.model === 'ddm' && flow < 0)) {
    return unavailable('Fluxo de caixa do exercício inválido.');
  }
  const flows = Array.from(
    { length: projectionYears },
    (_, index) => flow * (1 + inflation) ** (index + 1),
  );
  const { years, presentYears } = discountValuationFlows(flows, discount);
  if (
    !Number.isFinite(presentYears) ||
    years.some((row) => !Number.isFinite(row.flow) || !Number.isFinite(row.presentValue))
  ) {
    return unavailable('Os fluxos projetados estão fora da faixa suportada.');
  }
  const result: AutomaticValuationResult = {
    status: 'ready',
    baseFlow: flow,
    years: years.map((row, index) => ({ year: index + 1, ...row })),
    presentYears,
    terminal: null,
    presentTerminal: null,
    enterpriseValue: null,
    equityValue: null,
    terminalReason: null,
  };
  if (flow <= 0) {
    return { ...result, terminalReason: 'A perpetuidade exige um fluxo do exercício positivo.' };
  }
  if (discount <= inflation) {
    return { ...result, terminalReason: `A perpetuidade exige ${discountName} superior ao IPCA.` };
  }
  const last = flows[projectionYears - 1]!;
  const { terminal, presentTerminal } = valuePerpetuity(last, discount, inflation, projectionYears);
  const total = presentYears + presentTerminal;
  if (![terminal, presentTerminal, total].every(Number.isFinite)) {
    return { ...result, terminalReason: 'O valor terminal está fora da faixa suportada.' };
  }
  const equityValue =
    base.model === 'ddm' ? total : base.netDebtBrl === null ? null : total - base.netDebtBrl;
  return {
    ...result,
    terminal,
    presentTerminal,
    enterpriseValue: base.model === 'dcf' ? total : null,
    equityValue: equityValue !== null && Number.isFinite(equityValue) ? equityValue : null,
  };
}
