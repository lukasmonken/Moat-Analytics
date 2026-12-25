import { useId, useState } from 'react';
import { worksOutsideCapexNotice } from '../../shared/analytics/capexCoverage';
import { companyValuationPath } from '../../shared/navigation/valuation';
import { adjustedDebtLabel } from '../../shared/analytics/debtNotes';
import { ButtonLink, Select, Table } from '../../shared/ui';
import { compareNames } from '../screener/presentation';
import type { FundamentalRow } from './fundamentalRanks';
import {
  accountsNote,
  formatRankingScore,
  formatRankingValue,
  isAggregate,
  lowCapexNotice,
  priceYearNotice,
  rankingFactors,
  rankingGapReason,
} from './rankingPresentation';
import './fundamental-comparison.css';

export function FundamentalComparison({
  rows,
  years,
  marketTradeDate,
}: {
  rows: FundamentalRow[];
  years: number[];
  marketTradeDate: string | null;
}) {
  const id = useId();
  const [firstName, setFirstName] = useState('');
  const [secondName, setSecondName] = useState('');
  const names = rows.map(({ name }) => name).sort(compareNames);
  const first = rows.find(({ name }) => name === firstName);
  const second = first && rows.find(({ name }) => name === secondName && name !== first.name);
  const selected = first && second ? ([first, second] as const) : null;
  const annualSources = selected?.map((company) => company.growthHistory.points.at(-1)?.filingUrl);
  const latest = years.at(-1);
  const trailing = Boolean(first?.accountsDate ?? second?.accountsDate);
  const factors = rankingFactors(first?.metric ?? 'ROIC', years, marketTradeDate, trailing);

  if (names.length < 2) return null;

  return (
    <details className="fundamental-comparison">
      <summary>Comparar fundamentos</summary>
      <div className="fundamental-comparison__body">
        <div className="fundamental-comparison__selectors">
          <Select
            id={`${id}-first`}
            label="Primeira companhia"
            value={first?.name ?? ''}
            onChange={(event) => {
              const name = event.currentTarget.value;
              setFirstName(name);
              if (!name || name === secondName) setSecondName('');
            }}
          >
            <option value="">Selecione uma companhia</option>
            {names.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </Select>
          <Select
            id={`${id}-second`}
            label="Segunda companhia"
            value={second?.name ?? ''}
            disabled={!first}
            onChange={(event) => setSecondName(event.currentTarget.value)}
          >
            <option value="">Selecione uma companhia</option>
            {names
              .filter((name) => name !== first?.name)
              .map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
          </Select>
        </div>
        {selected && (
          <>
            <p>
              Z-scores calculados no grupo completo de {selected[0].metric}. No Z-score, valores
              maiores são melhores.
            </p>
            <div
              className="fundamental-comparison__scroll"
              role="region"
              aria-label="Comparação lado a lado"
              tabIndex={0}
            >
              <Table aria-label="Comparação de fundamentos">
                <thead>
                  <tr>
                    <th scope="col">Indicador</th>
                    {selected.map(({ name }) => (
                      <th key={name} scope="col">
                        {name}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {factors.map(({ factor, label, period }) => (
                    <tr key={factor}>
                      <th scope="row">
                        {label}
                        {period && <small>{period}</small>}
                      </th>
                      {selected.map((company) => {
                        const showScore = !isAggregate(factor) && company[factor] !== null;
                        const notice =
                          rankingGapReason(company, factor) ??
                          (factor === 'price' ? priceYearNotice(company, years) : null) ??
                          (factor === 'moat' && company.worksOutsideCapex
                            ? worksOutsideCapexNotice
                            : null) ??
                          (factor === 'moat' && company.lowCapex ? lowCapexNotice : null) ??
                          (factor === 'leverage' && company.debtNotice ? adjustedDebtLabel : null);
                        const accounts = trailing ? accountsNote(company, factor, years) : null;
                        const score = showScore ? company.zScores[factor] : undefined;
                        return (
                          <td key={company.name}>
                            <span>{formatRankingValue(company, factor)}</span>
                            {accounts && <small>{accounts}</small>}
                            {notice && <small>{notice}</small>}
                            {showScore && (
                              <small>
                                {score === undefined
                                  ? 'Z-score indisponível'
                                  : `Z-score ${formatRankingScore(score)}`}
                              </small>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                  {annualSources?.some(Boolean) && (
                    <tr>
                      <th scope="row">Balanço anual da CVM</th>
                      {selected.map(({ name }, index) => {
                        const url = annualSources[index];
                        return (
                          <td key={name}>
                            {url ? (
                              <a href={url} target="_blank" rel="noreferrer">
                                DFP de {latest}
                              </a>
                            ) : (
                              'Indisponível'
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  )}
                  <tr>
                    <th scope="row">Valuation</th>
                    {selected.map(({ name }) => (
                      <td key={name}>
                        <ButtonLink
                          to={companyValuationPath(name)}
                          variant="quiet"
                          aria-label={`Abrir Valuation de ${name}`}
                        >
                          Abrir Valuation
                        </ButtonLink>
                      </td>
                    ))}
                  </tr>
                </tbody>
              </Table>
            </div>
          </>
        )}
      </div>
    </details>
  );
}
