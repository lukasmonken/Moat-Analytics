import { ipcaRateUrl, type InflationRate } from '../../shared/data-client/inflationRate';
import { cdiRateUrl, type RiskFreeRate } from '../../shared/data-client/riskFreeRate';
import type { ReportSheet, ReportValue, WorkbookReport } from '../../shared/export/report';
import type { AutomaticValuationBase } from './automaticValuation';
import {
  baseFlowLabel,
  dcfAccounts,
  valuationMeasures,
  valuationNotes,
  type ReadyValuation,
} from './automaticValuationSummary';

export function buildAutomaticValuationReport(
  company: string,
  base: AutomaticValuationBase,
  result: ReadyValuation,
  ipca: InflationRate,
  cdi: RiskFreeRate,
): WorkbookReport {
  const accounts = dcfAccounts(base);
  const { alerts, notes } = valuationNotes(base, result);
  const sheets: ReportSheet[] = [
    {
      name: 'Resultado',
      columns: [
        { label: 'Indicador', width: 48 },
        { label: 'Valor (R$)', format: 'currency', width: 26 },
        { label: 'Percentual', format: 'percent', width: 16 },
        { label: 'Motivo da ausência', width: 60 },
      ],
      rows: valuationMeasures(base, result).map(({ label, value, format, reason }) => [
        label,
        format === 'currency' ? value : null,
        format === 'percent' ? value : null,
        reason,
      ]),
    },
    ...(accounts.length
      ? [
          {
            name: 'Contas da DFP',
            columns: [
              { label: 'Conta', width: 48 },
              { label: 'Valor (R$)', format: 'currency' as const, width: 26 },
            ],
            rows: accounts.map(({ label, value }) => [label, value]),
          },
        ]
      : []),
    {
      name: 'Projeções anuais',
      columns: [
        { label: 'Ano', format: 'integer', width: 8 },
        { label: `${baseFlowLabel(base)} (R$)`, format: 'currency', width: 36 },
        { label: 'Valor presente (R$)', format: 'currency', width: 26 },
      ],
      rows: result.years.map(({ year, flow, presentValue }) => [year, flow, presentValue]),
    },
    {
      name: 'Taxas',
      columns: [
        { label: 'Taxa', width: 24 },
        { label: 'Valor ao ano', format: 'percent', width: 16 },
        { label: 'Data-base', format: 'date', width: 16 },
        { label: 'Coleta (UTC)', format: 'datetime', width: 22 },
        { label: 'Fonte', width: 40 },
        { label: 'Endereço', width: 70 },
      ],
      rows: (
        [
          ['IPCA de 12 meses', ipca, ipcaRateUrl],
          ['CDI anualizado', cdi, cdiRateUrl],
        ] as const
      ).map(([label, { value, provenance }, url]) => [
        label,
        value,
        new Date(provenance.referenceDate),
        new Date(provenance.retrievedAt),
        provenance.source,
        url,
      ]),
    },
  ];
  const reviews: [string, ReportValue][] =
    base.model === 'dcf'
      ? [
          ['D&A nas demonstrações auditadas', base.depreciationReview] as const,
          ['CAPEX nas demonstrações auditadas', base.capexReview] as const,
        ].flatMap(([label, review]) =>
          review ? [[label, `${review.documentUrl} · p. ${review.page}`]] : [],
        )
      : [];
  return {
    sheets,
    notes: [
      ['Companhia', company],
      [
        'Modelo',
        base.model === 'dcf' ? 'Fluxo de caixa descontado (DCF)' : 'Desconto de dividendos (DDM)',
      ],
      ['Data-base da DFP', new Date(base.referenceDate)],
      ['DFP na CVM', base.filingUrl],
      ...reviews,
      [
        'Projeção',
        'Dez anos em BRL nominal, a partir do fluxo do exercício. O IPCA corrige os fluxos e a perpetuidade. O CDI anualizado desconta os valores sem prêmio de risco.',
      ],
      ...alerts.map((text) => ['Atenção', text] as const),
      ...notes.map((text) => ['Observação', text] as const),
    ],
  };
}
