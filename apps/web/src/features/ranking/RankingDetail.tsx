import { useEffect, useRef } from 'react';
import { worksOutsideCapexNotice } from '../../shared/analytics/capexCoverage';
import { companySheetPath } from '../../shared/navigation/companySheet';
import { companyValuationPath } from '../../shared/navigation/valuation';
import { Button, ButtonLink, Table } from '../../shared/ui';
import type { FundamentalFactor, FundamentalRow } from './fundamentalRanks';
import {
  accountsNote,
  formatRankingScore,
  formatRankingValue,
  investmentsNote,
  isAggregate,
  lowCapexNotice,
  priceYearNotice,
  rankingFactorLabels,
  rankingFactors,
  rankingGapReason,
} from './rankingPresentation';
import './growth-detail.css';

const roicOnlyFactors = ['moat', 'leverage', 'risk'] as const;

export function RankingDetail({
  id,
  row,
  years,
  marketTradeDate,
  onClose,
}: {
  id: string;
  row: FundamentalRow;
  years: number[];
  marketTradeDate: string | null;
  onClose?: () => void;
}) {
  const focus = useRef<HTMLElement>(null);
  const headingId = `${id}-heading`;
  const standalone = onClose !== undefined;
  const factors: { factor: FundamentalFactor; label: string; period?: string | undefined }[] =
    rankingFactors(row.metric, years, marketTradeDate, row.accountsDate !== null).filter(
      ({ factor }) => marketTradeDate !== null || (factor !== 'price' && factor !== 'score'),
    );
  if (row.metric === 'ROE') {
    factors.push(
      ...roicOnlyFactors.map((factor) => ({ factor, label: rankingFactorLabels[factor] })),
    );
  }

  useEffect(() => {
    if (standalone) focus.current?.focus();
  }, [row.name, standalone]);

  return (
    <section
      className="growth-detail"
      id={id}
      aria-labelledby={headingId}
      tabIndex={-1}
      ref={focus}
    >
      <div className="growth-detail__header">
        <h3 id={headingId}>Fatores de {row.name}</h3>
        {onClose && (
          <div className="growth-detail__actions">
            <ButtonLink to={companySheetPath(row.name)} variant="quiet">
              Abrir ficha
            </ButtonLink>
            <ButtonLink to={companyValuationPath(row.name)} variant="quiet">
              Abrir Valuation
            </ButtonLink>
            <Button variant="quiet" onClick={onClose}>
              Fechar fatores
            </Button>
          </div>
        )}
      </div>
      {row.debtNotice && <p className="growth-detail__flag">{row.debtNotice}</p>}
      {row.worksOutsideCapex && (
        <p className="growth-detail__flag">
          <strong>{worksOutsideCapexNotice}</strong> O NOPAT/reinvestimento pode estar alto demais.
        </p>
      )}
      {row.lowCapex && (
        <p className="growth-detail__flag">
          <strong>{lowCapexNotice}</strong> O NOPAT/reinvestimento pode estar mais alto porque parte
          do investimento ficou de fora. A causa nesta empresa não foi confirmada.
        </p>
      )}
      <p>
        O Z-score compara a empresa com o grupo de {row.metric}. Acima de zero é melhor que a média
        do grupo. Abaixo de zero é pior.
      </p>
      <div
        className="growth-detail__scroll"
        role="region"
        aria-label="Valores e Z-scores"
        tabIndex={0}
      >
        <Table aria-label={`Fatores de ${row.name}`} className="ranking-detail-table">
          <thead>
            <tr>
              <th scope="col">Fator</th>
              <th scope="col">Valor</th>
              <th scope="col">Z-score</th>
            </tr>
          </thead>
          <tbody>
            {factors.map(({ factor, label, period }) => {
              const reason = rankingGapReason(row, factor);
              const priceYear = factor === 'price' ? priceYearNotice(row, years) : null;
              const investments = factor === 'leverage' ? row.investments : null;
              const accounts = row.accountsDate ? accountsNote(row, factor, years) : null;
              const zScore = isAggregate(factor) ? undefined : row.zScores[factor];
              return (
                <tr key={factor}>
                  <th scope="row">
                    {label}
                    {period && <small>{period}</small>}
                  </th>
                  <td>
                    {formatRankingValue(row, factor)}
                    {accounts && <small>{accounts}</small>}
                    {reason && <small>{reason}</small>}
                    {priceYear && <small>{priceYear}</small>}
                    {investments && <small>{investmentsNote(investments)}</small>}
                  </td>
                  <td>{zScore === undefined ? '—' : formatRankingScore(zScore)}</td>
                </tr>
              );
            })}
          </tbody>
        </Table>
      </div>
      <p>
        Histórico: {row.validYears} de {years.length} exercícios com {row.metric}.
        {row.historyGap && ` ${row.historyGap.reason}`}
      </p>
      {marketTradeDate === null && (
        <p>Preço e Pontuação final dependem do lote privado com valor de mercado.</p>
      )}
    </section>
  );
}
