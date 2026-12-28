import type { CompanyHistory } from '@moat/data-contracts';
import { useEffect, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { loadCompanyHistory } from '../../shared/data-client/companyHistory';
import { loadSectorMultiples } from '../../shared/data-client/sectorMultiples';
import { companySheetPath } from '../../shared/navigation/companySheet';
import { Button, EmptyState, Panel } from '../../shared/ui';

export interface HistoryCompanies {
  companies: {
    name: string;
    sector: string;
    metric: 'ROIC' | 'ROE';
    history: CompanyHistory | null;
  }[];
  baseYear: number;
}
type LoadState = { status: 'loading' | 'error' } | ({ status: 'ready' } & HistoryCompanies);

/** Quadro de uma lista feita com os cinco exercícios, com carga, falha e nova tentativa. */
export function HistoryPanel({
  id,
  title,
  children,
}: {
  id: string;
  title: string;
  children: (data: HistoryCompanies) => ReactNode;
}) {
  const [state, setState] = useState<LoadState>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    void Promise.all([loadCompanyHistory(signal), loadSectorMultiples(signal)]).then(
      ([history, { annual }]) => {
        if (signal.aborted) return;
        const histories = new Map(history.companies.map((company) => [company.name, company]));
        setState({
          status: 'ready',
          baseYear: history.manifest.baseYear,
          companies: annual.companies.map(({ name, sector, metric }) => ({
            name,
            sector,
            metric,
            history: histories.get(name) ?? null,
          })),
        });
      },
      () => {
        if (!signal.aborted) setState({ status: 'error' });
      },
    );
    return () => controller.abort();
  }, [attempt]);

  return (
    <Panel className="roic-ranking" aria-labelledby={id}>
      <h2 id={id}>{title}</h2>
      {state.status === 'loading' && <p role="status">Carregando os balanços…</p>}
      {state.status === 'error' && (
        <EmptyState
          icon="database"
          title="Lista indisponível"
          description="Houve um problema ao carregar os balanços da CVM."
        >
          <Button
            onClick={() => {
              setState({ status: 'loading' });
              setAttempt((current) => current + 1);
            }}
          >
            Tentar novamente
          </Button>
        </EmptyState>
      )}
      {state.status === 'ready' && children(state)}
    </Panel>
  );
}

/** Quem ficou fora da lista, com o motivo. */
export function MissingCompanies({
  label,
  rows,
}: {
  label: string;
  rows: readonly { name: string; reason: string | null }[];
}) {
  if (rows.length === 0) return null;
  return (
    <details>
      <summary>
        {label}: {rows.length}
      </summary>
      <ul className="changes-missing">
        {rows.map(({ name, reason }) => (
          <li key={name}>
            <Link className="ranking-company-link" to={companySheetPath(name)}>
              {name}
            </Link>
            <br />
            {reason}
          </li>
        ))}
      </ul>
    </details>
  );
}
