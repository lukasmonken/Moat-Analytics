import { useId } from 'react';
import { unsignedZero } from '../../shared/analytics/unsignedZero';
import { valueScenario, type ValuationInput } from '../../shared/analytics/valuation';
import { Panel, Table } from '../../shared/ui';
import { formatCurrency } from '../company/financialPresentation';
import { CurrencyValue } from '../company/CurrencyValue';
import { valuationPriceMetrics, valuationSensitivity } from './scenario';

const percentage = new Intl.NumberFormat('pt-BR', {
  style: 'percent',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

function formatRate(value: number) {
  return percentage.format(unsignedZero(value, 0.0001));
}

type Result = NonNullable<ReturnType<typeof valueScenario>>;

function Sensitivity({ input }: { input: ValuationInput }) {
  const { growths, rows } = valuationSensitivity(input);
  return (
    <div
      className="valuation-table-scroll"
      role="region"
      tabIndex={0}
      aria-label="Variação das taxas do cenário"
    >
      <Table aria-label="Sensibilidade do valor por ação">
        <thead>
          <tr>
            <th scope="col">Desconto / crescimento</th>
            {growths.map((growth) => (
              <th key={growth} scope="col">
                {formatRate(growth)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map(({ discount, results }) => (
            <tr key={discount}>
              <th scope="row">{formatRate(discount)}</th>
              {growths.map((growth, index) => {
                const perShare = results[index] ?? null;
                return (
                  <td key={growth}>
                    {perShare === null ? 'Indisponível' : formatCurrency(perShare)}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </Table>
    </div>
  );
}

export function ValuationResults({
  input,
  result,
  referencePrice,
}: {
  input: ValuationInput;
  result: Result;
  referencePrice: number | null;
}) {
  const heading = useId();
  const { potential, safety } = valuationPriceMetrics(result.perShare, referencePrice);
  return (
    <Panel className="valuation-panel" aria-labelledby={heading}>
      <h2 id={heading}>Resultado do cenário</h2>
      <dl className="ui-measures">
        <div>
          <dt>Valor intrínseco estimado por ação</dt>
          <dd>
            <strong>{formatCurrency(result.perShare)}</strong>
          </dd>
        </div>
        {referencePrice !== null && (
          <div>
            <dt>Preço informado</dt>
            <dd>
              <CurrencyValue value={referencePrice} />
            </dd>
          </div>
        )}
        {potential !== null && (
          <div>
            <dt>Potencial sobre o preço</dt>
            <dd>{formatRate(potential)}</dd>
          </div>
        )}
        {referencePrice !== null && (
          <div>
            <dt>Margem de segurança</dt>
            <dd>{safety === null ? 'Indisponível' : formatRate(safety)}</dd>
          </div>
        )}
        {result.enterpriseValue !== null && (
          <div>
            <dt>Valor da firma (R$ mi)</dt>
            <dd>
              <CurrencyValue value={result.enterpriseValue} />
            </dd>
          </div>
        )}
        <div>
          <dt>Valor do patrimônio (R$ mi)</dt>
          <dd>
            <CurrencyValue value={result.equityValue} />
          </dd>
        </div>
        <div>
          <dt>Valor presente dos fluxos (R$ mi)</dt>
          <dd>
            <CurrencyValue value={result.presentYears} />
          </dd>
        </div>
        <div>
          <dt>Valor presente da perpetuidade (R$ mi)</dt>
          <dd>
            <CurrencyValue value={result.presentTerminal} />
          </dd>
        </div>
      </dl>
      <h3>Sensibilidade do valor por ação</h3>
      <p>Variação de 1 p.p. acima e abaixo das taxas de desconto e crescimento do cenário.</p>
      <Sensitivity input={input} />
      <details className="company-observation">
        <summary>Fluxos considerados no cenário</summary>
        <div className="company-observation-body">
          <Table aria-label="Fluxos e valores presentes por ano">
            <thead>
              <tr>
                <th scope="col">Ano</th>
                <th scope="col">Fluxo (R$ mi)</th>
                <th scope="col">Valor presente (R$ mi)</th>
              </tr>
            </thead>
            <tbody>
              {result.years.map(({ flow, presentValue }, index) => (
                <tr key={index}>
                  <th scope="row">{index + 1}</th>
                  <td>{formatCurrency(flow)}</td>
                  <td>{formatCurrency(presentValue)}</td>
                </tr>
              ))}
            </tbody>
          </Table>
        </div>
      </details>
    </Panel>
  );
}
