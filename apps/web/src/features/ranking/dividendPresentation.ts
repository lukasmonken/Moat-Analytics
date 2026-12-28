import {
  type DividendList,
  type DividendRow,
  type RankedDividend,
} from '../../shared/analytics/dividendLists';
import type { ListImage } from '../../shared/export/chartImage';
import type { ReportValue, WorkbookReport } from '../../shared/export/report';
import { formatRate } from '../company/QualityHistory';
import { formatCompactCurrency } from '../company/financialPresentation';
import type { ScreenerExportScope } from '../screener/ScreenerExport';

export const dividendTexts: Record<
  DividendList,
  { title: string; value: string; base: string; definition: string }
> = {
  payout: {
    title: 'Quem mais distribuiu o lucro',
    value: 'Parte do lucro',
    base: 'Lucro',
    definition: 'Dividendos e JCP pagos sobre o lucro dos controladores.',
  },
  cash: {
    title: 'Quem pagou mais do que gerou de caixa',
    value: 'Pago sem cobertura do caixa',
    base: 'Caixa antes do imposto',
    definition:
      'Caixa: EBITDA menos aumento do capital de giro. Antes de imposto, juros e investimentos.',
  },
};

export const formatDividend = (list: DividendList, value: number) =>
  list === 'payout' ? formatRate(value) : formatCompactCurrency(value);
/** Prejuízo diminui a soma do lucro e aumenta o percentual. */
export const lossNote = (lossYears: number) =>
  lossYears === 0 ? null : `Prejuízo em ${lossYears} ${lossYears === 1 ? 'ano' : 'anos'}`;

export function dividendImage({
  rows,
  compared,
  list,
  steady,
  period,
  sector,
  tickers,
  size,
}: {
  /** Linhas da tabela, na ordem e com a posição dela. */
  rows: readonly RankedDividend[];
  compared: number;
  list: DividendList;
  steady: boolean;
  period: string;
  sector: string;
  tickers: ReadonlyMap<string, string>;
  size: number;
}): ListImage {
  const { title, definition } = dividendTexts[list];
  const shown = rows.slice(0, size);
  return {
    title,
    subtitle: `${sector || 'Todos os setores'} · ${period}${list === 'cash' ? ', parte que o caixa não cobriu' : ''}${steady ? ', só quem pagou todo ano' : ''}`,
    rows: shown.map(({ name, place, paid, base, value, lossYears }) => ({
      place,
      label: tickers.get(name) ?? name,
      detail:
        list === 'payout'
          ? `${formatCompactCurrency(paid)} de ${formatCompactCurrency(base)}${lossYears > 0 ? '*' : ''}`
          : `de ${formatCompactCurrency(paid)} pagos`,
      text: formatDividend(list, value),
    })),
    notes: [
      `Posição entre ${compared} ${compared === 1 ? 'empresa' : 'empresas'} com a conta completa.`,
      definition,
      ...(list === 'payout' && shown.some(({ lossYears }) => lossYears > 0)
        ? ['*Prejuízo em algum ano, o que aumenta o percentual.']
        : []),
      'Fonte: CVM. Cálculos do Moat Analytics.',
    ],
  };
}

export function dividendReport(
  {
    ranked,
    all,
    list,
    period,
  }: {
    ranked: readonly RankedDividend[];
    all: readonly DividendRow[];
    list: DividendList;
    period: string;
  },
  scope: ScreenerExportScope,
  filters: readonly (readonly [string, string])[],
): WorkbookReport {
  const { title, value: valueLabel, base: baseLabel, definition } = dividendTexts[list];
  // Na seleção inteira, a lista de caixa traz também quem pagou menos do que gerou.
  const rows: readonly DividendRow[] =
    scope === 'filtered'
      ? ranked
      : [
          ...all
            .filter(({ value }) => value !== null)
            .sort((left, right) => (right.value ?? 0) - (left.value ?? 0)),
          ...all.filter(({ value }) => value === null),
        ];
  return {
    sheets: [
      {
        name: 'Dividendos',
        columns: [
          { label: 'Companhia', width: 52 },
          { label: 'Setor', width: 43 },
          { label: 'Dividendos e JCP pagos', format: 'currency', width: 24 },
          { label: baseLabel, format: 'currency', width: 24 },
          { label: valueLabel, format: list === 'payout' ? 'percent' : 'currency', width: 22 },
          { label: 'Anos com pagamento', format: 'number', width: 20 },
          { label: 'Anos com prejuízo', format: 'number', width: 20 },
          { label: 'Motivo da falta', width: 70 },
        ],
        rows: rows.map((row): ReportValue[] => [
          row.name,
          row.sector,
          row.paid,
          row.base,
          row.value,
          row.reason === null ? row.paidYears : null,
          row.reason === null ? row.lossYears : null,
          row.reason,
        ]),
      },
    ],
    notes: [
      ['Fonte', 'CVM: DFP. Licença ODbL 1.0.'],
      ['Definição', definition],
      ['Dividendos', 'Valores que saíram do caixa da controladora em cada ano.'],
      ['Período', period],
      ...(scope === 'filtered' ? [['Lista', title] as const, ...filters] : []),
    ],
  };
}
