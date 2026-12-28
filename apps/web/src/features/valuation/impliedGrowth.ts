import type { MarketYieldsSnapshot } from '@moat/data-contracts';
import {
  isHighCapex,
  isLowCapexCoverage,
  worksOutsideCapexNotice,
} from '../../shared/analytics/capexCoverage';
import { capitalLabel } from '../../shared/analytics/capitalMeasures';
import { impliedGrowth, realGrowth } from '../../shared/analytics/valuation';
import type { ReportSheet, WorkbookReport } from '../../shared/export/report';
import { annualComparisonContext, type Company } from '../company/companyQualityData';
import { formatDate } from '../company/financialPresentation';
import { compareNames } from '../screener/presentation';
import {
  leaseNotice,
  baseFlow,
  buildValuationBase,
  type AutomaticValuationBase,
  type ValuationData,
} from './automaticValuation';
import { capitalDiscount } from './discount';

interface Identity {
  name: string;
  metric: Company['metric'];
  ticker: string | null;
}

export interface GrowthRow extends Identity {
  marketCapBrl: number;
  netDebtBrl: number | null;
  flowBrl: number;
  referenceDate: string;
  rate: { name: string; value: number };
  /** Crescimento anual e perpétuo do fluxo que iguala a estimativa ao valor de mercado. */
  growth: number;
  /** A mesma conta com o CDI no desconto. */
  growthWithCdi: number | null;
  /** O que pode distorcer o fluxo e, com ele, o crescimento. */
  warnings: { label: string; text: string }[];
}

export interface GrowthGap extends Identity {
  reason: string;
}

const percent = new Intl.NumberFormat('pt-BR', {
  style: 'percent',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const tooHigh = 'O fluxo pode estar baixo demais, e o crescimento, alto demais.';
const tooLow = 'O fluxo pode estar alto demais, e o crescimento, baixo demais.';

function flowWarnings(base: AutomaticValuationBase): GrowthRow['warnings'] {
  if (base.model === 'ddm') return [];
  const { capexBrl, depreciationBrl, workingCapitalChangeBrl, nopatBrl } = base;
  const share = depreciationBrl > 0 ? percent.format(capexBrl / depreciationBrl) : '';
  return [
    ...(isHighCapex(capexBrl, depreciationBrl)
      ? [
          {
            label: 'CAPEX alto',
            text: `O CAPEX equivale a ${share} da depreciação e amortização. ${tooHigh}`,
          },
        ]
      : []),
    ...(isLowCapexCoverage(capexBrl, depreciationBrl)
      ? [
          {
            label: 'CAPEX baixo',
            text: `O CAPEX equivale a ${share} da depreciação e amortização. ${tooLow}`,
          },
        ]
      : []),
    ...(Math.abs(workingCapitalChangeBrl) > Math.abs(nopatBrl)
      ? [
          {
            label: 'Giro com peso alto',
            text: `A variação média do capital de giro supera o NOPAT. ${workingCapitalChangeBrl > 0 ? tooHigh : tooLow}`,
          },
        ]
      : []),
    ...(base.leaseDepreciationBrl
      ? [{ label: 'Aluguéis no fluxo', text: `${leaseNotice} ${tooLow}` }]
      : []),
    ...(base.worksOutsideCapex
      ? [{ label: 'Obras fora do CAPEX', text: `${worksOutsideCapexNotice} ${tooLow}` }]
      : []),
  ];
}

/** Inverte o Valuation automático: parte do valor de mercado e chega ao crescimento do fluxo. */
export function buildGrowthRows(
  data: ValuationData,
  market: MarketYieldsSnapshot | null,
  cdi: number | null,
): { rows: GrowthRow[]; gaps: GrowthGap[] } {
  const { asOf, years } = data.comparison.roic;
  const year = years.at(-1);
  const quotes = new Map(
    market?.selectionAsOf === asOf ? market.companies.map((entry) => [entry.name, entry]) : [],
  );
  const rows: GrowthRow[] = [];
  const gaps: GrowthGap[] = [];

  for (const company of data.comparison.companies) {
    const { name, metric } = company;
    const quote = quotes.get(name);
    const identity = { name, metric, ticker: quote?.ticker ?? null };
    const skip = (reason: string) => gaps.push({ ...identity, reason });
    if (year === undefined) {
      skip('Exercício indisponível.');
      continue;
    }
    const context = annualComparisonContext(company, year);
    if (context) {
      skip(`O balanço anual retrata outro perímetro da companhia. ${context.note}`);
      continue;
    }
    const source = buildValuationBase(company, year, data);
    if (source.status === 'unavailable') {
      skip(source.reason);
      continue;
    }
    const { base } = source;
    const netDebtBrl = base.model === 'dcf' ? base.netDebtBrl : 0;
    if (netDebtBrl === null) {
      skip('Dívida líquida indisponível na DFP.');
      continue;
    }
    const marketCapBrl = quote?.marketCapBrl;
    if (marketCapBrl == null) {
      skip('Valor de mercado indisponível.');
      continue;
    }
    const flowBrl = baseFlow(base);
    if (flowBrl <= 0) {
      skip(
        base.model === 'dcf'
          ? 'O fluxo de caixa do exercício não é positivo.'
          : 'A companhia não pagou dividendos nem JCP no exercício.',
      );
      continue;
    }
    if (marketCapBrl + netDebtBrl <= 0) {
      skip('O caixa líquido supera o valor de mercado.');
      continue;
    }
    const discount = capitalDiscount(company, data.costs, asOf);
    if (discount.value === null) {
      skip(discount.reason);
      continue;
    }
    const value = marketCapBrl + netDebtBrl;
    const growth = impliedGrowth(value, flowBrl, discount.value);
    if (growth === null) {
      skip('A conta está fora da faixa suportada.');
      continue;
    }
    rows.push({
      ...identity,
      marketCapBrl,
      netDebtBrl: base.model === 'dcf' ? netDebtBrl : null,
      flowBrl,
      referenceDate: base.referenceDate,
      rate: { name: capitalLabel(metric), value: discount.value },
      growth,
      growthWithCdi: cdi === null ? null : impliedGrowth(value, flowBrl, cdi),
      warnings: flowWarnings(base),
    });
  }
  rows.sort((left, right) => right.growth - left.growth || compareNames(left.name, right.name));
  return { rows, gaps };
}

export const formatGrowth = (value: number | null) =>
  value === null ? 'Aguarda o CDI' : percent.format(value);

/** Quanto o crescimento fica acima ou abaixo da inflação. */
export function realGrowthText(growth: number, ipca: number | null) {
  if (ipca === null) return null;
  const real = realGrowth(growth, ipca);
  return `${percent.format(Math.abs(real))} ao ano ${real < 0 ? 'abaixo' : 'acima'} da inflação`;
}

export const growthReading =
  'Nenhuma empresa cresce muito acima da economia para sempre. Um número alto indica que o mercado espera anos de crescimento forte, ou que o fluxo do exercício foi baixo. Um número negativo indica que o mercado espera queda, ou que o fluxo foi alto demais. Em bancos e seguradoras, a conta usa o dividendo pago: quem distribui pouco do lucro aparece com crescimento maior.';

export function growthText(
  rows: readonly GrowthRow[],
  { tradeDate, ipca, source, url }: Context & { url: string },
) {
  return [
    'Crescimento embutido no preço',
    'Quanto o fluxo de caixa precisaria crescer por ano, para sempre, para justificar o valor de mercado.',
    '',
    ...rows.map(
      ({ name, ticker, growth, rate, warnings }) =>
        `${name}${ticker ? ` (${ticker})` : ''}: ${percent.format(growth)} | ${rate.name} ${percent.format(rate.value)}${warnings.length ? ` | Atenção: ${warnings.map(({ label }) => label).join(', ')}` : ''}`,
    ),
    '',
    `Valor de mercado de ${formatDate(tradeDate)}.${ipca === null ? '' : ` IPCA de 12 meses: ${percent.format(ipca)}.`}`,
    source,
    url,
  ].join('\n');
}

interface Context {
  tradeDate: string;
  ipca: number | null;
  source: string;
}

export function growthReport(
  rows: readonly GrowthRow[],
  gaps: readonly GrowthGap[],
  { tradeDate, ipca, source }: Context,
): WorkbookReport {
  const sheets: ReportSheet[] = [
    {
      name: 'Crescimento embutido',
      columns: [
        { label: 'Companhia', width: 48 },
        { label: 'Código', width: 12 },
        { label: 'Crescimento embutido ao ano', format: 'percent', width: 28 },
        { label: 'Acima da inflação', format: 'percent', width: 20 },
        { label: 'Crescimento pelo CDI', format: 'percent', width: 22 },
        { label: 'Taxa usada', width: 28 },
        { label: 'Taxa ao ano', format: 'percent', width: 14 },
        { label: 'Valor de mercado (R$)', format: 'currency', width: 26 },
        { label: 'Dívida líquida (R$)', format: 'currency', width: 26 },
        { label: 'Fluxo do exercício (R$)', format: 'currency', width: 26 },
        { label: 'Data da DFP', format: 'date', width: 14 },
        { label: 'Atenção', width: 70 },
      ],
      rows: rows.map((row) => [
        row.name,
        row.ticker,
        row.growth,
        ipca === null ? null : realGrowth(row.growth, ipca),
        row.growthWithCdi,
        row.rate.name,
        row.rate.value,
        row.marketCapBrl,
        row.netDebtBrl,
        row.flowBrl,
        new Date(row.referenceDate),
        row.warnings.map(({ text }) => text).join(' ') || null,
      ]),
    },
    {
      name: 'Sem cálculo',
      columns: [
        { label: 'Companhia', width: 48 },
        { label: 'Motivo', width: 80 },
      ],
      rows: gaps.map(({ name, reason }) => [name, reason]),
    },
  ];
  return {
    sheets,
    notes: [
      ['Pregão', new Date(tradeDate)],
      [
        'Conta',
        'Crescimento = (valor × taxa − fluxo) ÷ (valor + fluxo). O valor é o de mercado mais a dívida líquida da DFP. Em bancos e seguradoras, é só o de mercado, e o fluxo são os dividendos e JCP pagos.',
      ],
      ['Leitura', growthReading],
      ...(ipca === null ? [] : [['IPCA de 12 meses', percent.format(ipca)] as const]),
      ['Fontes', source],
    ],
  };
}
