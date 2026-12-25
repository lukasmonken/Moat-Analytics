import type { SectorRoicSnapshot } from '@moat/data-contracts';
import { worksOutsideCapexNotice } from '../../shared/analytics/capexCoverage';
import { formatRatio } from '../../shared/analytics/ratios';
import type { ReportFormat, ReportValue, WorkbookReport } from '../../shared/export/report';
import type { ScreenerExportScope } from '../screener/ScreenerExport';
import {
  type buildFundamentalRanks,
  type FundamentalFactor,
  type FundamentalRow,
} from './fundamentalRanks';
import {
  capexCoverageNotes,
  formatRankingValue,
  isAggregate,
  lowCapexNotice,
  priceYearNotice,
  rankingFactors,
  rankingGapReason,
  trailingNote,
} from './rankingPresentation';
import { historyGapLabel, type RoicDrawdownRow } from './roicDrawdown';

type RankingData = ReturnType<typeof buildFundamentalRanks>;
type Column = { label: string; format?: ReportFormat; width?: number };

const factorFormats: Record<FundamentalFactor, ReportFormat> = {
  profitability: 'percent',
  growth: 'percent',
  price: 'percent',
  moat: 'number',
  leverage: 'number',
  risk: 'number',
  accountingScore: 'number',
  score: 'number',
};

function sourceNotes(
  source: SectorRoicSnapshot['manifest']['source'],
  asOf: string,
  years: number[],
): WorkbookReport['notes'] {
  return [
    ['Fonte', source.name],
    ['Endereço da fonte', source.datasetUrl],
    ['Licença', source.license],
    ['Termos da licença', source.licenseUrl],
    ['Data-base da seleção', new Date(asOf)],
    ['Exercícios', `${years[0]} a ${years.at(-1)}`],
  ];
}

export function fundamentalRankingReport(
  data: RankingData,
  rows: FundamentalRow[],
  factor: FundamentalFactor,
  {
    scope,
    metric,
    criterion,
    filters,
    positions,
  }: {
    scope: ScreenerExportScope;
    metric: FundamentalRow['metric'];
    criterion: string;
    filters: readonly (readonly [string, string])[];
    positions: Map<number, number>;
  },
): WorkbookReport {
  const { years, marketTradeDate, selectionAsOf, source, excluded } = data;
  const isRoic = metric === 'ROIC';
  const earnings = isRoic ? 'NOPAT' : 'Lucro atribuível';
  const factors = rankingFactors(metric, years, marketTradeDate, data.trailing).filter(
    (entry) => marketTradeDate !== null || (entry.factor !== 'price' && entry.factor !== 'score'),
  );
  const columns: Column[] = [
    { label: 'Posição', format: 'integer', width: 11 },
    { label: 'Companhia', width: 52 },
    { label: 'Setor', width: 43 },
    ...factors.flatMap(({ factor: key, label }): Column[] => {
      const value = {
        label: key === 'risk' ? `${label} (p.p.)` : label,
        format: factorFormats[key],
      };
      return isAggregate(key)
        ? [value]
        : [value, { label: `Z-score · ${label}`, format: 'number' }];
    }),
    { label: `${earnings} em ${years[0]}`, format: 'currency', width: 24 },
    { label: `${earnings} em ${years.at(-1)}`, format: 'currency', width: 24 },
    ...(data.trailing
      ? [{ label: 'Contas de 12 meses até', format: 'date' as const, width: 24 }]
      : []),
    ...(marketTradeDate
      ? [{ label: 'Balanço usado no preço', format: 'date' as const, width: 24 }]
      : []),
    { label: 'Exercícios disponíveis', format: 'integer', width: 23 },
    { label: 'Motivos das lacunas', width: 70 },
    { label: 'Avisos', width: 70 },
  ];

  return {
    sheets: [
      {
        name: 'Ranking',
        columns,
        rows: rows.map((row): ReportValue[] => {
          const position = row[factor];
          const gaps = factors.flatMap(({ factor: key, label }) => {
            const reason = rankingGapReason(row, key);
            return reason ? [`${label} · ${formatRankingValue(row, key)}. ${reason}`] : [];
          });
          if (row.historyGap) gaps.push(`Histórico de ${metric}. ${row.historyGap.reason}`);
          const notices = [
            row.debtNotice,
            row.worksOutsideCapex ? worksOutsideCapexNotice : null,
            row.lowCapex ? lowCapexNotice : null,
            priceYearNotice(row, years),
          ].filter(Boolean);
          return [
            position === null ? null : (positions.get(position) ?? null),
            row.name,
            row.sector,
            ...factors.flatMap(({ factor: key }) =>
              isAggregate(key) ? [row[key]] : [row[key], row.zScores[key] ?? null],
            ),
            row.growthBaseBrl,
            row.growthFinalBrl,
            ...(data.trailing ? [row.accountsDate ? new Date(row.accountsDate) : null] : []),
            ...(marketTradeDate
              ? [row.priceReferenceDate ? new Date(row.priceReferenceDate) : null]
              : []),
            row.validYears,
            gaps.join('\n') || null,
            notices.join('\n') || null,
          ];
        }),
      },
    ],
    notes: [
      ...sourceNotes(source, selectionAsOf, years),
      ['Pregão do valor de mercado', marketTradeDate ? new Date(marketTradeDate) : null],
      ['Grupo', `Empresas de ${metric}`],
      ['Ordenação', criterion],
      ['Escopo', scope === 'filtered' ? 'Companhias filtradas' : 'Todas as companhias do grupo'],
      ...(scope === 'filtered' ? filters : []),
      ['Companhias exportadas', rows.length],
      ...excluded
        .filter((company) => company.metric === metric)
        .map(({ name, note }): [string, string] => ['Fora do ranking', `${name}. ${note}`]),
      ...(data.trailing ? [['Contas', trailingNote] as const] : []),
      [
        'Z-score',
        `Calculado no grupo completo de ${metric}. Acima de zero é melhor que a média do grupo.`,
      ],
      [
        'Pontuação',
        'Média dos Z-scores com pesos iguais. Exige todos os fatores que se aplicam ao grupo.',
      ],
      ...(isRoic
        ? capexCoverageNotes.map((note): [string, string] => ['Cobertura do CAPEX', note])
        : []),
      ...(marketTradeDate
        ? []
        : [
            [
              'Preço e Pontuação final',
              'Fora do arquivo. Dependem do lote privado com valor de mercado.',
            ] as const,
          ]),
    ],
  };
}

export function drawdownReport(
  {
    years,
    rows,
    source,
    asOf,
    leverageByName,
  }: {
    years: number[];
    rows: RoicDrawdownRow[];
    source: SectorRoicSnapshot['manifest']['source'];
    asOf: string;
    leverageByName: Map<string, { value: number | null; reason: string | null }>;
  },
  scope: ScreenerExportScope,
  filters: readonly (readonly [string, string])[],
): WorkbookReport {
  return {
    sheets: [
      {
        name: 'Drawdown do ROIC',
        columns: [
          { label: 'Companhia', width: 52 },
          { label: 'Setor', width: 43 },
          { label: 'Maior queda (p.p.)', format: 'number' },
          { label: 'Ano do pico', width: 14 },
          { label: 'Ano do vale', width: 14 },
          { label: 'Dívida líquida/EBITDA', format: 'number', width: 24 },
          { label: 'Exercícios disponíveis', format: 'integer', width: 23 },
          { label: 'Motivos das lacunas', width: 70 },
        ],
        rows: rows.map((row) => {
          const leverage = leverageByName.get(row.name);
          const gaps = [
            row.gap && `Drawdown · ${historyGapLabel(row.gap)}. ${row.gap.reason}`,
            leverage?.value === null && `Dívida líquida/EBITDA. ${leverage.reason}`,
            !leverage && `Dívida líquida/EBITDA · ${formatRatio(null)}. Lote ausente.`,
          ].filter(Boolean);
          return [
            row.name,
            row.sector,
            row.drawdownPp,
            row.peakYear,
            row.troughYear,
            leverage?.value ?? null,
            row.validYears,
            gaps.join('\n') || null,
          ];
        }),
      },
    ],
    notes: [
      ...sourceNotes(source, asOf, years),
      ['Escopo', scope === 'filtered' ? 'Companhias filtradas' : 'Todas as companhias'],
      ...(scope === 'filtered' ? filters : []),
      ['Companhias exportadas', rows.length],
      [
        'Metodologia',
        'Maior queda de um ROIC anual para um exercício posterior, em pontos percentuais. Exige cinco exercícios.',
      ],
    ],
  };
}
