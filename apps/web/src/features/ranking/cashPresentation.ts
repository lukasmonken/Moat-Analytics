import {
  orderConversions,
  type CashConversion,
  type CashOrder,
  type RankedConversion,
} from '../../shared/analytics/cashConversion';
import type { ListImage } from '../../shared/export/chartImage';
import type { ReportValue, WorkbookReport } from '../../shared/export/report';
import { formatRate } from '../company/QualityHistory';
import { formatCompactCurrency } from '../company/financialPresentation';
import type { ScreenerExportScope } from '../screener/ScreenerExport';

export const cashTitles: Record<CashOrder, string> = {
  least: 'Quem menos transforma EBITDA em caixa',
  most: 'Quem mais transforma EBITDA em caixa',
};
export const cashDefinition =
  'Caixa: EBITDA menos imposto de 34% do EBIT e aumento do capital de giro. Antes de juros e investimentos.';

export function cashImage({
  rows,
  compared,
  order,
  period,
  sector,
  tickers,
  size,
}: {
  /** Linhas da tabela, na ordem e com a posição dela. */
  rows: readonly RankedConversion[];
  compared: number;
  order: CashOrder;
  period: string;
  sector: string;
  tickers: ReadonlyMap<string, string>;
  size: number;
}): ListImage {
  return {
    title: cashTitles[order],
    subtitle: `${sector || 'Todos os setores'} · ${period}, caixa sobre o EBITDA`,
    rows: rows.slice(0, size).map(({ name, place, ebitda, cash, share }) => ({
      place,
      label: tickers.get(name) ?? name,
      detail: `${formatCompactCurrency(cash ?? 0)} de ${formatCompactCurrency(ebitda ?? 0)}`,
      text: formatRate(share),
    })),
    notes: [
      `Posição entre ${compared} ${compared === 1 ? 'empresa' : 'empresas'} com a conta completa.`,
      cashDefinition,
      'Fonte: CVM. Cálculos do Moat Analytics.',
    ],
  };
}

export function cashReport(
  {
    ranked,
    all,
    order,
    period,
  }: {
    ranked: readonly RankedConversion[];
    all: readonly CashConversion[];
    order: CashOrder;
    period: string;
  },
  scope: ScreenerExportScope,
  filters: readonly (readonly [string, string])[],
): WorkbookReport {
  const rows: readonly CashConversion[] =
    scope === 'filtered'
      ? ranked
      : [...orderConversions(all, order), ...all.filter(({ share }) => share === null)];
  return {
    sheets: [
      {
        name: 'Caixa do EBITDA',
        columns: [
          { label: 'Companhia', width: 52 },
          { label: 'Setor', width: 43 },
          { label: 'EBITDA', format: 'currency', width: 24 },
          { label: 'Caixa', format: 'currency', width: 24 },
          { label: 'Caixa ÷ EBITDA', format: 'percent', width: 20 },
          { label: 'Motivo da falta', width: 70 },
        ],
        rows: rows.map(({ name, sector, ebitda, cash, share, reason }): ReportValue[] => [
          name,
          sector,
          ebitda,
          cash,
          share,
          reason,
        ]),
      },
    ],
    notes: [
      ['Fonte', 'CVM: DFP. Licença ODbL 1.0.'],
      ['Definição', cashDefinition],
      ['Capital de giro', 'Clientes mais estoques menos fornecedores.'],
      ['Período', period],
      ['Lista', cashTitles[order]],
      ...(scope === 'filtered' ? filters : []),
    ],
  };
}
