import { Link } from 'react-router-dom';
import { ExportWorkbookButton } from '../../shared/export/ExportWorkbookButton';
import { companyValuationPath } from '../../shared/navigation/valuation';
import { privateHostEnabled } from '../../shared/privateHost';
import { CopyButton, InfoNote, Panel, Table } from '../../shared/ui';
import { formatCompactCurrency, formatDate } from '../company/financialPresentation';
import {
  formatGrowth,
  growthReading,
  growthReport,
  growthText,
  realGrowthText,
  type GrowthGap,
  type GrowthRow,
} from './impliedGrowth';

const source = `Fonte: CVM, ${privateHostEnabled ? 'valores de mercado importados' : 'Yahoo Finance'}, Tesouro, Banco Central e Damodaran. Cálculos do Moat Analytics.`;

function CompanyGrowth({ row, ipca }: { row: GrowthRow; ipca: number | null }) {
  const isDcf = row.netDebtBrl !== null;
  const real = realGrowthText(row.growth, ipca);
  const figures = [
    ['Crescimento embutido', `${formatGrowth(row.growth)} ao ano`, real],
    ['Pelo CDI', formatGrowth(row.growthWithCdi), null],
    [row.rate.name, formatGrowth(row.rate.value), null],
    ['Valor de mercado', formatCompactCurrency(row.marketCapBrl), null],
    ...(row.netDebtBrl === null
      ? []
      : [['Dívida líquida na DFP', formatCompactCurrency(row.netDebtBrl), null] as const]),
    [
      isDcf ? 'Fluxo de caixa livre na DFP' : 'Dividendos e JCP pagos',
      formatCompactCurrency(row.flowBrl),
      formatDate(row.referenceDate),
    ],
  ] as const;
  return (
    <>
      <h3>{row.name}</h3>
      <p>
        Para valer {formatCompactCurrency(row.marketCapBrl)}, {isDcf ? 'o caixa' : 'o dividendo'} da
        companhia precisaria {row.growth < 0 ? 'cair' : 'crescer'}{' '}
        <strong>{formatGrowth(Math.abs(row.growth))} ao ano</strong>, para sempre.
      </p>
      <dl className="ui-measures">
        {figures.map(([label, value, note]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>
              {value}
              {note && <small>{note}</small>}
            </dd>
          </div>
        ))}
      </dl>
      {row.warnings.map(({ label, text }) => (
        <p key={label} className="ui-notice">
          <strong>{label}.</strong> {text}
        </p>
      ))}
    </>
  );
}

/** O caminho inverso do Valuation: do preço para o crescimento. */
export function ImpliedGrowth({
  rows,
  gaps,
  selected,
  tradeDate,
  ipca,
  loading,
}: {
  rows: GrowthRow[];
  gaps: GrowthGap[];
  selected: string | null;
  /** Pregão do valor de mercado. Null sem o lote. */
  tradeDate: string | null;
  ipca: number | null;
  loading: boolean;
}) {
  const row = rows.find(({ name }) => name === selected);
  const gap = gaps.find(({ name }) => name === selected);
  return (
    <Panel className="valuation-panel" aria-labelledby="valuation-growth">
      <h2 id="valuation-growth">Crescimento embutido no preço</h2>
      <p>
        A conta inversa: parte do valor de mercado e mostra quanto o caixa do último exercício
        precisaria crescer por ano, para sempre, para justificar esse valor. O desconto usa o custo
        do capital de cada companhia.
      </p>
      {tradeDate === null ? (
        <p role="status">
          {loading
            ? 'Carregando valores de mercado…'
            : 'Os valores de mercado não estão disponíveis agora.'}
        </p>
      ) : (
        <>
          {row && <CompanyGrowth row={row} ipca={ipca} />}
          {gap && (
            <p role="status">
              {gap.name}: {gap.reason}
            </p>
          )}
          <p>{growthReading}</p>
          <details className="valuation-details" open={!selected || undefined}>
            <summary>Ver todas as companhias: {rows.length}</summary>
            <div className="valuation-inputs">
              <div className="valuation-growth__summary">
                <p>
                  Do maior para o menor. Valor de mercado de {formatDate(tradeDate)}.
                  {ipca !== null && ` IPCA de 12 meses: ${formatGrowth(ipca)}.`}
                </p>
                <div className="valuation-actions">
                  <CopyButton
                    label="Copiar lista"
                    done="Lista copiada."
                    text={() =>
                      growthText(rows, { tradeDate, ipca, source, url: window.location.href })
                    }
                  />
                  <ExportWorkbookButton
                    label="Exportar lista em Excel"
                    filename="moat-crescimento-embutido.xlsx"
                    build={() => growthReport(rows, gaps, { tradeDate, ipca, source })}
                  />
                </div>
              </div>
              <div
                className="valuation-table-scroll valuation-growth"
                tabIndex={0}
                role="region"
                aria-label="Tabela do crescimento embutido"
              >
                <Table aria-label="Crescimento embutido no preço">
                  <thead>
                    <tr>
                      <th scope="col">Companhia</th>
                      <th scope="col">Crescimento ao ano</th>
                      <th scope="col">Pelo CDI</th>
                      <th scope="col">Custo do capital</th>
                      <th scope="col">Atenção</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map(({ name, ticker, growth, growthWithCdi, rate, warnings }) => (
                      <tr key={name}>
                        <th scope="row">
                          <Link to={companyValuationPath(name)}>{name}</Link>
                          {ticker && <small>{ticker}</small>}
                        </th>
                        <td>
                          <strong>{formatGrowth(growth)}</strong>
                        </td>
                        <td>{formatGrowth(growthWithCdi)}</td>
                        <td>{formatGrowth(rate.value)}</td>
                        <td>
                          {warnings.map(({ label, text }) => (
                            <InfoNote key={label} label={label} text={text} subject={name} />
                          ))}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </Table>
              </div>
              {gaps.length > 0 && (
                <details>
                  <summary>Sem cálculo: {gaps.length}</summary>
                  <ul className="valuation-growth__gaps">
                    {gaps.map(({ name, reason }) => (
                      <li key={name}>
                        <strong>{name}</strong>
                        <br />
                        {reason}
                      </li>
                    ))}
                  </ul>
                </details>
              )}
            </div>
          </details>
          <p>{source}</p>
        </>
      )}
    </Panel>
  );
}
