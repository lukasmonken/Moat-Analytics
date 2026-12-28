import type { ReportValue, WorkbookReport } from '../../shared/export/report';
import type { SectorSummary } from '../../shared/analytics/sectorMedians';
import {
  accountingColumns,
  accountingPeriod,
  accountsPeriod,
  capitalColumns,
  hasTrailing,
  multipleColumns,
  reportFormats,
  type AccountsBatch,
  type MultiplesRow,
} from './multiplesRows';

const accounts = [
  ['Receita líquida', 'revenueBrl'],
  ['EBIT', 'ebitBrl'],
  ['EBITDA', 'ebitdaBrl'],
  ['Lucro dos controladores', 'netIncomeBrl'],
  ['Patrimônio dos controladores', 'equityBrl'],
  ['Dívida líquida', 'netDebtBrl'],
  ['Dividendos e JCP pagos', 'dividendsJcpBrl'],
] as const;

export function multiplesReport(
  rows: MultiplesRow[],
  { annual, trailing: recent, costs }: AccountsBatch,
  medians: Map<string, SectorSummary> | null,
  marketNote: string,
  filters: readonly (readonly [string, string])[],
): WorkbookReport {
  const { source, asOf, year } = annual.manifest;
  const trailing = hasTrailing(recent);
  const measures = [
    ...multipleColumns,
    ...accountingColumns.map((column) => ({
      ...column,
      label: `${column.label} (${accountingPeriod(column, year, trailing)})`,
    })),
    ...capitalColumns,
  ];
  return {
    sheets: [
      {
        name: 'Múltiplos',
        columns: [
          { label: 'Companhia', width: 52 },
          { label: 'Setor', width: 43 },
          { label: 'Grupo', width: 10 },
          { label: 'Código', width: 12 },
          { label: 'Preço de fechamento', format: 'currency', width: 22 },
          { label: 'Valor de mercado', format: 'currency', width: 24 },
          ...measures.map(({ label, kind }) => ({
            label,
            format: reportFormats[kind],
            width: 22,
          })),
          ...accounts.map(([label]) => ({ label, format: 'currency' as const, width: 26 })),
          { label: 'Período das contas', width: 28 },
          { label: 'Motivos das lacunas', width: 70 },
          { label: 'Avisos', width: 70 },
          { label: 'Balanço de 12 meses na CVM', width: 60 },
          { label: 'DFP na CVM', width: 60 },
        ],
        rows: rows.map(
          ({
            company,
            accounts: used,
            name,
            marketCap,
            quote,
            measures: values,
            notice,
            alerts,
          }): ReportValue[] => [
            name,
            company.sector,
            company.metric,
            quote?.ticker ?? null,
            quote?.closePriceBrl ?? null,
            marketCap,
            ...measures.map(({ key }) => values[key].value),
            ...accounts.map(([, field]) => used[field]),
            accountsPeriod(used),
            measures
              .flatMap(({ key, label }) =>
                values[key].reason === null ? [] : [`${label}: ${values[key].reason}`],
              )
              .join(' ') || null,
            [notice, ...alerts.map(({ text }) => text)].filter(Boolean).join(' ') || null,
            used.filing?.filingUrl ?? null,
            company.filing?.filingUrl ?? null,
          ],
        ),
      },
      ...(medians
        ? [
            {
              name: 'Medianas por setor',
              columns: [
                { label: 'Setor', width: 48 },
                { label: 'Empresas', format: 'number' as const, width: 12 },
                ...multipleColumns.flatMap(({ label, kind }) => [
                  { label, format: reportFormats[kind], width: 16 },
                  { label: `Empresas com ${label}`, format: 'number' as const, width: 26 },
                ]),
              ],
              rows: [...medians.values()].map(
                ({ sector, companies, medians: values }): ReportValue[] => [
                  sector,
                  companies,
                  ...multipleColumns.flatMap(({ key }) => {
                    const { value, count } = values[key];
                    return [value, count];
                  }),
                ],
              ),
            },
          ]
        : []),
    ],
    notes: [
      ['Contas de 12 meses', 'Últimos 12 meses e balanço mais recente, de ITR e DFP'],
      ['Lucro e patrimônio por ação', `DFP de ${year}, com as ações de 31/12/${year}`],
      ['Valor de mercado', marketNote],
      ...(medians
        ? ([['Mediana do setor', 'Só com pelo menos 3 empresas com o múltiplo']] as const)
        : []),
      ['Valor da firma', 'Valor de mercado mais dívida líquida'],
      ...(costs?.manifest.asOf === asOf
        ? ([
            [
              'Custo do capital',
              'WACC. Em bancos e seguradoras, custo do capital próprio. A conta está na ficha de cada empresa',
            ],
            ['Data do custo do capital', new Date(costs.manifest.tradeDate)],
          ] as const)
        : []),
      ...filters,
      ['Fonte das contas', source.name],
      ['Endereço da fonte', source.datasetUrl],
      ['Licença', source.license],
      ['Termos da licença', source.licenseUrl],
      ['Data-base da seleção', new Date(asOf)],
    ],
  };
}
