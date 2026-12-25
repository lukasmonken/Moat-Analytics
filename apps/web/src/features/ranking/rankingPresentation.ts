import { unsignedZero } from '../../shared/analytics/unsignedZero';
import { formatRatio } from '../../shared/analytics/ratios';
import { formatCompactCurrency } from '../company/financialPresentation';
import { formatPoints, formatRate } from '../company/QualityHistory';
import { formatDate } from '../screener/presentation';
import {
  accountingFactors,
  type FactorGap,
  type FundamentalFactor,
  type FundamentalRow,
  type ScoreFactor,
} from './fundamentalRanks';

export const rankingFactorLabels: Record<FundamentalFactor, string> = {
  profitability: 'Rentabilidade',
  moat: 'NOPAT/reinvestimento',
  leverage: 'Dívida líquida/EBITDA',
  risk: 'Drawdown do ROIC',
  growth: 'Crescimento',
  price: 'Preço',
  accountingScore: 'Pontuação contábil',
  score: 'Pontuação final',
};

export const gapLabels: Record<FactorGap['status'], string> = {
  'not-applicable': 'Não se aplica',
  unavailable: 'Indisponível',
  incomplete: 'Histórico incompleto',
};

export function investmentsNote({
  amountBrl,
  ratio,
  year,
}: NonNullable<FundamentalRow['investments']>) {
  return (
    `Aplicações financeiras de curto prazo de ${formatCompactCurrency(amountBrl)}${year ? ` no balanço de ${year}` : ''} fora da conta.` +
    (ratio === null ? '' : ` Com o desconto, seria ${formatRatio(ratio)}.`)
  );
}

export const trailingNote =
  'Rentabilidade, dívida e preço usam os últimos 12 meses de cada empresa. Os demais fatores usam os exercícios fechados.';

export const lowCapexNotice = 'CAPEX abaixo de 35% da depreciação e amortização.';

export const capexCoverageNotes = [
  'O CAPEX do fator NOPAT/reinvestimento soma as compras de imobilizado, intangível, ativos de contrato, propriedades para investimento, ativos biológicos e frota identificadas na DFC. A frota entra pelo que supera o valor contábil dos bens vendidos.',
  'O destaque aparece quando o CAPEX fica abaixo de 35% da depreciação e amortização. A causa em cada empresa não foi confirmada. Sem o dado de depreciação, não há destaque.',
  'Algumas transmissoras lançam as obras no caixa operacional, sem conta própria. Nelas, o investimento aparece menor do que é e a posição no ranking pode estar alta demais.',
] as const;

const scoreFormat = new Intl.NumberFormat('pt-BR', {
  maximumFractionDigits: 2,
  minimumFractionDigits: 2,
});

export function formatRankingScore(value: number) {
  return scoreFormat.format(unsignedZero(value));
}

export function isAggregate(factor: FundamentalFactor): factor is 'score' | 'accountingScore' {
  return factor === 'score' || factor === 'accountingScore';
}

export function formatRankingValue(row: FundamentalRow, factor: FundamentalFactor) {
  const value = row[factor];
  if (value === null) {
    return gapLabels[(isAggregate(factor) ? undefined : row.gaps[factor]?.status) ?? 'unavailable'];
  }
  if (factor === 'risk') return formatPoints(value);
  if (isAggregate(factor)) return formatRankingScore(value);
  if (factor === 'profitability' || factor === 'growth' || factor === 'price')
    return formatRate(value);
  return formatRatio(value);
}

export function rankingGapReason(row: FundamentalRow, factor: FundamentalFactor): string | null {
  if (row[factor] !== null) return null;
  if (!isAggregate(factor)) return row.gaps[factor]?.reason ?? null;
  const required: readonly ScoreFactor[] =
    row.metric === 'ROE'
      ? ['profitability', 'growth', 'price']
      : factor === 'score'
        ? [...accountingFactors, 'price']
        : accountingFactors;
  const missing = required.filter((candidate) => row[candidate] === null);
  return missing.length > 0
    ? `Falta: ${missing.map((candidate) => rankingFactorLabels[candidate]).join(', ')}.`
    : 'O Z-score exige duas empresas com dados.';
}

export function priceYearNotice(row: FundamentalRow, years: number[]): string | null {
  if (row.accountsDate && row.priceReferenceDate === row.accountsDate) return null;
  const latest = years.at(-1);
  const year = row.priceReferenceDate?.slice(0, 4);
  return year && latest && year !== latest.toString()
    ? `Preço com balanço de ${year}. O ano comum é ${latest}.`
    : null;
}

const trailingFactorNames: readonly FundamentalFactor[] = ['profitability', 'leverage', 'price'];

/** Data das contas de cada empresa nos fatores que usam os últimos 12 meses. */
export function accountsNote(row: FundamentalRow, factor: FundamentalFactor, years: number[]) {
  if (!trailingFactorNames.includes(factor) || row[factor] === null) return null;
  if (row.accountsDate) {
    return factor === 'price' && row.priceReferenceDate !== row.accountsDate
      ? null
      : `12 meses até ${formatDate(row.accountsDate)}`;
  }
  return factor === 'price' ? null : `Exercício de ${years.at(-1)}`;
}

export function rankingFactors(
  metric: FundamentalRow['metric'],
  years: number[],
  marketTradeDate: string | null,
  trailing: boolean,
) {
  const isRoic = metric === 'ROIC';
  const latest = years.at(-1)?.toString();
  const recent = trailing ? 'Últimos 12 meses' : latest;
  const period = years.length > 1 ? `${years[0]} a ${latest}` : latest;
  const factors: { factor: FundamentalFactor; label: string; period?: string | undefined }[] = [
    { factor: 'profitability', label: metric, period: recent },
    {
      factor: 'growth',
      label: `Crescimento anualizado ${isRoic ? 'do NOPAT' : 'do lucro atribuível'}`,
      period,
    },
  ];
  if (isRoic) {
    factors.push(
      { factor: 'moat', label: rankingFactorLabels.moat, period: latest },
      { factor: 'leverage', label: rankingFactorLabels.leverage, period: recent },
      { factor: 'risk', label: rankingFactorLabels.risk, period },
    );
  }
  factors.push({
    factor: 'price',
    label: isRoic ? 'NOPAT/EV' : 'Earnings yield',
    period: marketTradeDate ? `Pregão de ${formatDate(marketTradeDate)}` : undefined,
  });
  if (isRoic)
    factors.push({ factor: 'accountingScore', label: rankingFactorLabels.accountingScore });
  factors.push({ factor: 'score', label: rankingFactorLabels.score });
  return factors;
}
