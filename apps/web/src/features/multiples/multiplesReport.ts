import type { SectorMultiplesSnapshot } from '@moat/data-contracts';
import type { ReportValue, WorkbookReport } from '../../shared/export/report';
import {
  accountingColumns,
  multipleColumns,
  reportFormats,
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
  { source, asOf, year }: SectorMultiplesSnapshot['manifest'],
  marketNote: string,
  filters: readonly (readonly [string, string])[],
): WorkbookReport {
  const measures = [...multipleColumns, ...accountingColumns];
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
          { label: 'Motivos das lacunas', width: 70 },
          { label: 'Avisos', width: 70 },
          { label: 'DFP na CVM', width: 60 },
        ],
        rows: rows.map(
          ({ company, name, marketCap, quote, measures: values, notice }): ReportValue[] => [
            name,
            company.sector,
            company.metric,
            quote?.ticker ?? null,
            quote?.closePriceBrl ?? null,
            marketCap,
            ...measures.map(({ key }) => values[key].value),
            ...accounts.map(([, field]) => company[field]),
            measures
              .flatMap(({ key, label }) =>
                values[key].reason === null ? [] : [`${label}: ${values[key].reason}`],
              )
              .join(' ') || null,
            notice,
            company.filing?.filingUrl ?? null,
          ],
        ),
      },
    ],
    notes: [
      ['Balanço', `DFP de ${year}`],
      ['Valor de mercado', marketNote],
      ['Valor da firma', 'Valor de mercado mais dívida líquida'],
      ...filters,
      ['Fonte das contas', source.name],
      ['Endereço da fonte', source.datasetUrl],
      ['Licença', source.license],
      ['Termos da licença', source.licenseUrl],
      ['Data-base da seleção', new Date(asOf)],
    ],
  };
}
