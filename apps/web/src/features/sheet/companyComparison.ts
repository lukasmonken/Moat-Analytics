import type { CompanyHistory, QuarterlyCompany } from '@moat/data-contracts';
import { financialGap, withoutCap, type Measure } from '../../shared/analytics/multiples';
import { narrowGap } from '../../shared/analytics/capitalMeasures';
import { adjustedDebtLabel } from '../../shared/analytics/debtNotes';
import { quarterlyRows } from '../../shared/analytics/quarterlyRows';
import { maxImageRows, type TableImage } from '../../shared/export/chartImage';
import { annualComparisonContext, type Company } from '../company/companyQualityData';
import { formatCompactCurrency, formatCurrency } from '../company/financialPresentation';
import {
  accountsPeriod,
  formatMeasure,
  type MeasureKey,
  type MeasureKind,
  type MultiplesRow,
} from '../multiples/multiplesRows';
import { rankPlace, type buildFundamentalRanks } from '../ranking/fundamentalRanks';
import { formatRankingValue, rankingGapReason } from '../ranking/rankingPresentation';
import { formatDate } from '../screener/presentation';
import { formatGrowth, type buildGrowthRows } from '../valuation/impliedGrowth';
import { measureText } from './evolutionMeasures';

export const maxCompanies = 3;

export interface ComparedCompany {
  row: MultiplesRow;
  company: Company;
  quarterly: QuarterlyCompany | null;
  history: CompanyHistory | null;
  /** Motivo do lote para a empresa sem valor de mercado. */
  marketGap: string | null;
}

export interface ComparisonContext {
  ranks: ReturnType<typeof buildFundamentalRanks>;
  growth: ReturnType<typeof buildGrowthRows>;
}

export interface ComparisonCell {
  text: string;
  /** Período, motivo da falta ou ressalva. */
  note: string | null;
  known: boolean;
}

export interface ComparisonLine {
  key: string;
  label: string;
  hint: string;
  cells: ComparisonCell[];
}

export interface ComparisonGroup {
  title: string;
  lines: ComparisonLine[];
}

/** As datas já vão nas notas da imagem. */
export const inImage = ({ key }: ComparisonLine) => key !== 'period';

/** Linhas que já vêm marcadas para a imagem. */
export const defaultImageLines: readonly string[] = [
  'marketCap',
  'priceEarnings',
  'dividendYield',
  'returnRate',
  'growth',
  'impliedGrowth',
];

const gap = (text: string, note: string | null): ComparisonCell => ({ text, note, known: false });
const found = (text: string, note: string | null = null): ComparisonCell => ({
  text,
  note,
  known: true,
});
const notApplicable = gap('Não se aplica', financialGap);
const corporateOnly = new Set<MeasureKey>(['evEbitda', 'operatingMargin', 'leverage']);

export const isMixed = (companies: readonly ComparedCompany[]) =>
  new Set(companies.map(({ company }) => company.metric)).size > 1;

/** Código da ação ou, sem ele, o nome. */
export const shortName = ({ row }: ComparedCompany) => row.quote?.ticker ?? row.name;

/** Os números da ficha de cada empresa, na mesma linha. Não há cálculo próprio aqui. */
export function comparisonGroups(
  companies: readonly ComparedCompany[],
  { ranks, growth }: ComparisonContext,
): ComparisonGroup[] {
  const mixed = isMixed(companies);
  const [first] = companies;
  const metric = mixed ? 'ROIC ou ROE' : (first?.company.metric ?? 'ROIC');
  const corporate = companies.some(({ company }) => company.metric === 'ROIC');
  const years = ranks.years;
  const noPrice = 'Sem preço do último pregão.';
  const line = (
    key: string,
    label: string,
    hint: string,
    cell: (entry: ComparedCompany) => ComparisonCell,
  ): ComparisonLine => ({ key, label, hint, cells: companies.map(cell) });

  const measured = (
    key: MeasureKey,
    label: string,
    hint: string,
    kind: MeasureKind,
    prefix: (entry: ComparedCompany) => string = () => '',
  ) =>
    line(key, label, hint, (entry) => {
      const { row, company, marketGap } = entry;
      if (company.metric === 'ROE' && corporateOnly.has(key)) return notApplicable;
      const measure: Measure = row.measures[key];
      if (key === 'excessReturn' && measure.value !== null && Math.abs(measure.value) < narrowGap)
        return found(formatMeasure(measure, kind), 'Diferença pequena, perto de empate.');
      return measure.value === null
        ? gap(
            formatMeasure(measure, kind),
            measure.reason === withoutCap ? (marketGap ?? noPrice) : measure.reason,
          )
        : found(`${prefix(entry)}${formatMeasure(measure, kind)}`);
    });
  const account = (
    field: 'revenueBrl' | 'netIncomeBrl' | 'dividendsJcpBrl',
    label: string,
    hint = '12 meses',
  ) =>
    line(field, label, hint, ({ row: { accounts }, company }) => {
      const value = accounts[field];
      if (value !== null) return found(formatCompactCurrency(value));
      if (company.metric === 'ROE' && field === 'revenueBrl') return notApplicable;
      return gap('Indisponível', accounts.gaps[field] ?? null);
    });
  const ranked = ({ row }: ComparedCompany) => ranks.rows.find(({ name }) => name === row.name);
  const outside = gap('Indisponível', 'Fora dos rankings.');
  const metricPrefix = ({ company }: ComparedCompany) => (mixed ? `${company.metric} ` : '');

  return [
    {
      title: 'Preço',
      lines: [
        line('price', 'Preço da ação', 'Fechamento do pregão', ({ row, marketGap }) =>
          row.quote
            ? found(formatCurrency(row.quote.closePriceBrl))
            : gap('Indisponível', marketGap ?? noPrice),
        ),
        line(
          'marketCap',
          'Valor de mercado',
          'Preço de cada classe × ações',
          ({ row, marketGap }) =>
            row.marketCap === null
              ? gap('Indisponível', marketGap ?? noPrice)
              : found(formatCompactCurrency(row.marketCap)),
        ),
        measured('priceEarnings', 'P/L', 'Preço ÷ lucro de 12 meses', 'ratio'),
        measured('priceBook', 'P/VP', 'Preço ÷ patrimônio', 'ratio'),
        ...(corporate
          ? [measured('evEbitda', 'EV/EBITDA', 'Valor da firma ÷ EBITDA', 'ratio')]
          : []),
        measured('dividendYield', 'Dividend yield', 'Dividendos e JCP pagos em 12 meses', 'rate'),
        line(
          'impliedGrowth',
          'Crescimento embutido no preço',
          'Caixa ou dividendo, ao ano, para sempre',
          ({ row }) => {
            const entry = growth.rows.find(({ name }) => name === row.name);
            if (entry)
              return found(
                formatGrowth(entry.growth),
                entry.warnings.map(({ label }) => label).join(', ') || null,
              );
            return gap(
              'Indisponível',
              growth.gaps.find(({ name }) => name === row.name)?.reason ?? null,
            );
          },
        ),
      ],
    },
    {
      title: 'Rentabilidade e dívida',
      lines: [
        measured('returnRate', metric, 'Retorno de 12 meses', 'rate', metricPrefix),
        measured('costOfCapital', 'Custo do capital', 'WACC ou capital próprio, estimado', 'rate'),
        measured('excessReturn', 'Retorno menos custo', 'Diferença entre os dois', 'points'),
        ...(corporate
          ? [
              measured('operatingMargin', 'Margem EBIT', 'EBIT ÷ receita de 12 meses', 'rate'),
              measured('leverage', 'Dívida líquida/EBITDA', 'Empréstimos menos caixa', 'ratio'),
            ]
          : []),
      ],
    },
    {
      title: 'Crescimento e tamanho',
      lines: [
        line(
          'growth',
          mixed
            ? 'Crescimento do resultado'
            : `Crescimento ${corporate ? 'do NOPAT' : 'do lucro'} ao ano`,
          `Média anual, ${years[0]} a ${years.at(-1)}`,
          (entry) => {
            const rank = ranked(entry);
            if (!rank) return outside;
            const text = formatRankingValue(rank, 'growth');
            return rank.growth === null ? gap(text, rankingGapReason(rank, 'growth')) : found(text);
          },
        ),
        line(
          'quarter',
          'Lucro do último trimestre',
          'Variação sobre um ano antes',
          ({ quarterly, row }) => {
            const restated = (row.accounts.restated && years.at(-1)) || null;
            const last = quarterly && quarterlyRows(quarterly, restated).at(-1);
            if (!last) return gap('Indisponível', quarterly?.gap ?? 'Trimestre indisponível.');
            const { text, reason, change } = measureText(last, 'netIncomeBrl');
            if (reason) return gap(text, reason);
            const amount = `${text} no ${last.label}`;
            return change ? found(change, amount) : gap('Sem comparação', amount);
          },
        ),
        ...(corporate ? [account('revenueBrl', 'Receita líquida')] : []),
        account('netIncomeBrl', 'Lucro dos controladores'),
        account('dividendsJcpBrl', 'Dividendos e JCP pagos'),
      ],
    },
    {
      title: 'Ranking e datas',
      lines: [
        line(
          'place',
          'Posição no ranking',
          mixed ? 'Cada grupo tem o seu' : 'Entre as empresas com nota',
          (entry) => {
            const rank = ranked(entry);
            if (!rank) return outside;
            const key =
              rank.metric === 'ROIC' && ranks.marketTradeDate === null
                ? 'accountingScore'
                : 'score';
            const place = rankPlace(ranks.rows, rank, key);
            return place
              ? found(
                  `${place.place}ª de ${place.total}`,
                  key === 'score' ? null : 'Pontuação contábil, sem preço.',
                )
              : gap('Sem nota', rankingGapReason(rank, key));
          },
        ),
        line('period', 'Contas de 12 meses', 'Período usado', ({ row }) => {
          const period = accountsPeriod(row.accounts);
          return period ? found(period) : gap('Indisponível', null);
        }),
      ],
    },
  ];
}

/** O que muda a leitura dos números lado a lado. */
export function comparisonNotices(companies: readonly ComparedCompany[], year: number | undefined) {
  return [
    ...(isMixed(companies)
      ? [
          {
            subject: null,
            text: 'Bancos e seguradoras usam ROE, e as outras empresas, ROIC. São contas diferentes: compare cada um com o seu custo do capital, e não um com o outro.',
          },
        ]
      : []),
    ...companies.flatMap(({ row, company }) => {
      const context = year === undefined ? undefined : annualComparisonContext(company, year);
      return [
        ...(context ? [context.note] : []),
        ...(row.notice ? [`${adjustedDebtLabel}. ${row.notice}`] : []),
        ...row.alerts.map(({ text }) => text),
      ].map((text) => ({ subject: row.name, text }));
    }),
  ];
}

const plain = (text: string) => text.replace(/[\u00a0\u202f]/g, ' ');

export function comparisonText(
  companies: readonly ComparedCompany[],
  groups: readonly ComparisonGroup[],
  notices: ReturnType<typeof comparisonNotices>,
  { tradeDate, source, url }: { tradeDate: string | null; source: string; url: string },
) {
  return plain(
    [
      companies.map(shortName).join(' x '),
      ...companies.map((entry) => `${shortName(entry)}: ${entry.row.name}`),
      ...groups.flatMap(({ title, lines }) => [
        '',
        title,
        ...lines.map(
          ({ label, cells }) =>
            `${label}: ${cells
              .map(({ text, note }, index) => {
                const entry = companies[index];
                return `${entry ? shortName(entry) : ''} ${text}${note ? ` (${note.replace(/\.$/, '')})` : ''}`;
              })
              .join(' | ')}`,
        ),
      ]),
      ...(notices.length > 0
        ? ['', ...notices.map(({ subject, text }) => (subject ? `${subject}: ${text}` : text))]
        : []),
      '',
      ...(tradeDate ? [`Preços do pregão de ${formatDate(tradeDate)}.`] : []),
      source,
      url,
    ].join('\n'),
  );
}

/** Conteúdo da imagem, com os mesmos valores da tabela. */
export function comparisonImage(
  companies: readonly ComparedCompany[],
  groups: readonly ComparisonGroup[],
  selected: ReadonlySet<string>,
  { tradeDate, source }: { tradeDate: string | null; source: string },
): TableImage {
  const lines = groups
    .flatMap((group) => group.lines)
    .filter(({ key }) => selected.has(key))
    .slice(0, maxImageRows);
  const dates = [...new Set(companies.map(({ row }) => row.accounts.filing?.referenceDate))].filter(
    (date) => date !== undefined,
  );
  const [date] = dates;
  const accountsText =
    dates.length === 1 && date
      ? `Contas até ${formatDate(date)}.`
      : `Contas: ${companies
          .flatMap((entry) => {
            const end = entry.row.accounts.filing?.referenceDate;
            return end ? `${shortName(entry)} até ${formatDate(end)}` : [];
          })
          .join(', ')}.`;
  const shows = (name: string) => lines.some(({ key }) => key === name);
  const implied = lines.find(({ key }) => key === 'impliedGrowth');
  const caution = implied?.cells.flatMap(({ known, note }, index) => {
    const entry = companies[index];
    return known && note && entry ? `${shortName(entry)}: ${note}` : [];
  });
  return {
    title: companies.map(shortName).join(' x '),
    subtitle: tradeDate ? `Pregão de ${formatDate(tradeDate)}` : 'Contas da CVM',
    columns: companies.map((entry) => ({
      label: shortName(entry),
      detail: entry.row.quote ? entry.row.name : null,
    })),
    rows: lines.map(({ label, hint, cells }) => ({
      label,
      hint,
      cells: cells.map(({ text, known }) => ({ text, known })),
    })),
    notes: [
      accountsText,
      ...(isMixed(companies) && shows('returnRate') ? ['ROIC e ROE são contas diferentes.'] : []),
      ...(shows('priceEarnings')
        ? companies.flatMap((entry) =>
            entry.row.alerts.flatMap(({ short }) =>
              short ? [`${shortName(entry)}: ${short.toLowerCase()}, o que infla o P/L.`] : [],
            ),
          )
        : []),
      ...(implied && companies.some(({ company }) => company.metric === 'ROE')
        ? [
            'Em bancos, o crescimento embutido parte do dividendo: quem distribui pouco aparece com mais.',
          ]
        : []),
      ...(caution?.length
        ? [`Fluxo atípico no crescimento embutido em ${caution.join('; ')}.`]
        : []),
      ...(shows('leverage')
        ? companies.flatMap((entry) =>
            entry.row.notice ? [`${shortName(entry)}: ${adjustedDebtLabel.toLowerCase()}.`] : [],
          )
        : []),
      source,
    ],
  };
}
