import type { CompanyCostOfCapital, CostOfCapitalSnapshot } from '@moat/data-contracts';
import { narrowGap } from '../../shared/analytics/capitalMeasures';
import type { Measure } from '../../shared/analytics/multiples';
import { formatNumber } from '../../shared/analytics/ratios';
import { Panel, Table } from '../../shared/ui';
import { formatCompactCurrency } from '../company/financialPresentation';
import { formatRate } from '../company/QualityHistory';
import { formatMeasure, type MultiplesRow } from '../multiples/multiplesRows';
import { formatDate } from '../screener/presentation';
import type { SheetFigure } from './sheetText';

export type CapitalParameters = CostOfCapitalSnapshot['manifest'];

export const capitalLabel = (metric: 'ROIC' | 'ROE') =>
  metric === 'ROIC' ? 'WACC' : 'Custo do capital próprio';

/** Os números do painel e do texto copiado. */
export function capitalFigures(
  { capital, measures }: MultiplesRow,
  { beta: window }: CapitalParameters,
): SheetFigure[] {
  if (!capital) return [];
  const { beta, metric, costOfEquity } = capital;
  const entry = (label: string, measure: Measure, kind: 'rate' | 'number' | 'points') => ({
    label,
    value: formatMeasure(measure, kind),
    note: measure.reason,
  });
  return [
    {
      ...entry('Beta', measures.beta, 'number'),
      ...(beta && { note: `${beta.weeks} semanas até ${formatDate(window.through)}` }),
    },
    ...(metric === 'ROIC' && costOfEquity !== null
      ? [{ label: 'Custo do capital próprio', value: formatRate(costOfEquity), note: null }]
      : []),
    entry(capitalLabel(metric), measures.costOfCapital, 'rate'),
    entry(`${metric} de 12 meses`, measures.returnRate, 'rate'),
    entry(`${metric} menos o custo`, measures.excessReturn, 'points'),
  ];
}

export function capitalVerdict({ capital, measures }: MultiplesRow) {
  const { value } = measures.excessReturn;
  if (!capital || value === null) return null;
  if (Math.abs(value) < narrowGap)
    return `Empate: o ${capital.metric} fica perto do custo do capital. Uma mudança pequena nas premissas inverte o sinal.`;
  return value > 0
    ? `A empresa rende mais do que o custo do capital.`
    : `A empresa rende menos do que o custo do capital.`;
}

function steps(company: CompanyCostOfCapital, parameters: CapitalParameters) {
  const { riskFree, equityRiskPremium, debt, beta: window } = parameters;
  const { beta, costOfEquity, costOfCapital, marketCapBrl, grossDebtBrl, debtDate, equityWeight } =
    company;
  if (!beta || costOfEquity === null) return [];
  const rows = [
    {
      step: 'Beta',
      account: `${formatNumber(beta.raw)} medido contra o ${window.index} em ${beta.weeks} semanas. Dois terços dele mais um terço.`,
      note: `Ação usada: ${company.ticker}. Erro-padrão do beta medido: ${formatNumber(beta.standardError)}.`,
      result: formatNumber(beta.adjusted),
    },
    {
      step: 'Juro sem risco',
      account: `Tesouro Prefixado ${riskFree.bondMaturity.slice(0, 4)} de ${formatRate(riskFree.bondRate)} menos ${formatRate(riskFree.defaultSpread)} de risco do país.`,
      note: `Taxa de ${formatDate(riskFree.date)}. O risco do país já está no prêmio.`,
      result: formatRate(riskFree.rate),
    },
    {
      step: 'Custo do capital próprio',
      account: `${formatRate(riskFree.rate)} + ${formatNumber(beta.adjusted)} × ${formatRate(equityRiskPremium.rate)} de prêmio de risco do Brasil.`,
      note: `Prêmio de ${formatDate(equityRiskPremium.date)}.`,
      result: formatRate(costOfEquity),
    },
  ];
  if (
    company.metric === 'ROE' ||
    costOfCapital === null ||
    marketCapBrl === null ||
    grossDebtBrl === null ||
    equityWeight === null
  )
    return rows;
  return [
    ...rows,
    {
      step: 'Custo da dívida',
      account: `CDI de ${formatRate(debt.cdi)} mais ${formatRate(debt.spread)}, menos ${formatRate(debt.taxRate)} de imposto.`,
      note: `CDI de ${formatDate(debt.date)}. O acréscimo é uma premissa igual para todas as empresas.`,
      result: formatRate(debt.rate),
    },
    {
      step: 'WACC',
      account: `${formatRate(equityWeight)} em ações e ${formatRate(1 - equityWeight)} em dívida.`,
      note: `Valor de mercado de ${formatCompactCurrency(marketCapBrl)} em ${formatDate(parameters.tradeDate)} e dívida bruta de ${formatCompactCurrency(grossDebtBrl)}${debtDate ? ` em ${formatDate(debtDate)}` : ''}.`,
      result: formatRate(costOfCapital),
    },
  ];
}

/** Quanto custa o dinheiro da empresa, com a conta inteira. */
export function CostOfCapital({
  row,
  parameters,
}: {
  row: MultiplesRow;
  parameters: CapitalParameters;
}) {
  const { capital, name } = row;
  if (!capital) return null;
  const verdict = capitalVerdict(row);
  const account = steps(capital, parameters);
  const sources = [
    parameters.riskFree.source,
    parameters.equityRiskPremium.source,
    ...(capital.metric === 'ROIC' ? [parameters.debt.source] : []),
    parameters.beta.source,
  ];
  return (
    <Panel className="company-sheet" aria-labelledby="company-sheet-capital">
      <h2 id="company-sheet-capital">Custo do capital</h2>
      <p>
        {verdict ?? 'Quanto a empresa precisa render para compensar o risco de quem põe dinheiro.'}
      </p>
      <dl className="ui-measures">
        {capitalFigures(row, parameters).map(({ label, value, note }) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>
              {value}
              {note && <small>{note}</small>}
            </dd>
          </div>
        ))}
      </dl>
      {account.length > 0 && (
        <details>
          <summary>Ver a conta</summary>
          <Table
            aria-label={`Custo do capital de ${name}`}
            className="company-sheet__table company-sheet__steps"
          >
            <thead>
              <tr>
                <th scope="col">Passo</th>
                <th scope="col">Conta</th>
                <th scope="col">Resultado</th>
              </tr>
            </thead>
            <tbody>
              {account.map(({ step, account: text, note, result }) => (
                <tr key={step}>
                  <th scope="row">{step}</th>
                  <td>
                    {text}
                    <small>{note}</small>
                  </td>
                  <td>{result}</td>
                </tr>
              ))}
            </tbody>
          </Table>
          <p className="company-source-links company-sheet__sources">
            {sources.map(({ name: label, url }) => (
              <a key={url} href={url} target="_blank" rel="noreferrer">
                {label}
              </a>
            ))}
          </p>
        </details>
      )}
    </Panel>
  );
}
