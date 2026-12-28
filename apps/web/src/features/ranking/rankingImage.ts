import { adjustedDebtLabel } from '../../shared/analytics/debtNotes';
import type { ListImage } from '../../shared/export/chartImage';
import { groupedNotes, netCashNote } from '../../shared/export/imageNotes';
import { formatDate } from '../screener/presentation';
import {
  orderFundamentalRanks,
  rankPositions,
  type FundamentalFactor,
  type FundamentalRow,
} from './fundamentalRanks';
import {
  accountsNote,
  formatRankingValue,
  isAggregate,
  priceYearNotice,
} from './rankingPresentation';

/** Drawdown zero é falta de queda no período, e não uma queda pequena. */
export const inRankingImage = (row: FundamentalRow, factor: FundamentalFactor) =>
  row[factor] !== null && (factor !== 'risk' || row.risk !== 0);

const titles: Record<FundamentalFactor, (metric: FundamentalRow['metric']) => string> = {
  profitability: (metric) => `Maior ${metric}`,
  growth: (metric) => `Maior crescimento do ${metric === 'ROIC' ? 'NOPAT' : 'lucro'}`,
  moat: () => 'Maior NOPAT/reinvestimento',
  leverage: () => 'Menor dívida líquida/EBITDA',
  risk: () => 'Menor queda do ROIC',
  price: (metric) => (metric === 'ROIC' ? 'Maior NOPAT/EV' : 'Maior lucro sobre o preço'),
  accountingScore: () => 'Maior pontuação contábil',
  score: () => 'Maior pontuação final',
};

const usesTrailing = new Set<FundamentalFactor>([
  'profitability',
  'leverage',
  'price',
  'accountingScore',
  'score',
]);

interface RankingImageOptions {
  /** Recorte dos filtros, sem a busca por nome, que não muda a posição. */
  ranked: readonly FundamentalRow[];
  /** Linhas que a tabela mostra. */
  matches: readonly FundamentalRow[];
  factor: FundamentalFactor;
  metric: FundamentalRow['metric'];
  sector: string;
  /** Outros filtros em uso, por extenso. */
  filters: readonly string[];
  years: number[];
  trailing: boolean;
  tradeDate: string | null;
  tickers: ReadonlyMap<string, string>;
  /** De onde vem o preço. */
  priceOrigin: string;
  size: number;
}

/** As primeiras empresas do ranking filtrado, com os valores e as posições da tabela. */
export function rankingImage({
  ranked,
  matches,
  factor,
  metric,
  sector,
  filters,
  years,
  trailing,
  tradeDate,
  tickers,
  priceOrigin,
  size,
}: RankingImageOptions): ListImage {
  const eligible = orderFundamentalRanks(
    ranked.filter((row) => inRankingImage(row, factor)),
    factor,
  );
  const positions = rankPositions(eligible, factor);
  const names = new Set(matches.map(({ name }) => name));
  const rows = eligible.filter(({ name }) => names.has(name)).slice(0, size);
  const nameOf = ({ name }: FundamentalRow) => tickers.get(name) ?? name;
  const isRoic = metric === 'ROIC';
  const aggregate = isAggregate(factor);
  const usesPrice = factor === 'price' || factor === 'score';
  const usesDebt = isRoic && (factor === 'leverage' || aggregate);
  const usesCapex = isRoic && (factor === 'moat' || aggregate);
  const listed = (label: string, included: (row: FundamentalRow) => boolean) => {
    const found = rows.filter(included).map(nameOf);
    return found.length > 0 ? [`${label}: ${found.join(', ')}.`] : [];
  };
  const latest = years.at(-1);
  const span = `${years[0]} a ${latest}`;
  const period = usesTrailing.has(factor)
    ? usesPrice && tradeDate
      ? `pregão de ${formatDate(tradeDate)}`
      : trailing
        ? '12 meses'
        : `${latest}`
    : factor === 'moat'
      ? `${latest}`
      : factor === 'growth'
        ? `média ao ano, ${span}`
        : span;

  return {
    title: titles[factor](metric),
    subtitle: `${sector || (isRoic ? 'Empresas, sem bancos e seguradoras' : 'Bancos e seguradoras')} · ${period}`,
    rows: rows.map((row) => {
      const ticker = tickers.get(row.name);
      return {
        place: positions.get(row[factor] ?? NaN) ?? 0,
        label: ticker ?? row.name,
        detail: ticker ? row.name : null,
        text: formatRankingValue(row, factor),
      };
    }),
    notes: [
      `Posição entre ${eligible.length} ${eligible.length === 1 ? 'empresa' : 'empresas'} com ${factor === 'risk' ? 'queda no período' : 'dados'}.`,
      ...(filters.length > 0 ? [`Filtros: ${filters.join('; ')}.`] : []),
      ...(aggregate
        ? [
            `Média de ${factor === 'accountingScore' ? 'cinco' : isRoic ? 'seis' : 'três'} fatores com pesos iguais, comparados com a média do grupo.`,
          ]
        : []),
      ...groupedNotes(
        'Contas:',
        rows.map((row) => ({
          name: nameOf(row),
          text: accountsNote(row, aggregate ? 'profitability' : factor, years),
        })),
      ),
      ...(factor === 'growth'
        ? listed('Ano inicial fraco, o que infla o número', (row) => row.growthHistory.lowBase)
        : []),
      ...(factor === 'leverage' && rows.some(({ leverage }) => (leverage ?? 0) < 0)
        ? [netCashNote]
        : []),
      ...(usesDebt ? listed(adjustedDebtLabel, (row) => row.debtNotice !== null) : []),
      ...(usesCapex
        ? [
            ...listed(
              'Obras lançadas fora do CAPEX, o que infla o número',
              (row) => row.worksOutsideCapex,
            ),
            ...listed(
              'CAPEX abaixo de 35% da depreciação',
              (row) => row.lowCapex && !row.worksOutsideCapex,
            ),
          ]
        : []),
      ...(usesPrice
        ? listed('Preço com balanço de outro ano', (row) => priceYearNotice(row, years) !== null)
        : []),
      `Fonte: CVM${usesPrice ? ` e ${priceOrigin}` : ''}. Cálculos do Moat Analytics.`,
    ],
  };
}
