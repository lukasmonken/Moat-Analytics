import type { CompanyDirectorySnapshot } from '@moat/data-contracts';
import { useEffect, useState } from 'react';
import { loadSectorComparison } from '../../shared/data-client/sectorComparison';
import { loadSectorRoicComparison } from '../../shared/data-client/sectorRoicComparison';
import { combineSnapshots, type ComparisonData } from '../company/companyQualityData';

export type ComparisonState =
  { status: 'loading' | 'error' } | { status: 'ready'; data: ComparisonData };

export function usePortfolioComparison(
  directory: CompanyDirectorySnapshot | null,
  requested: boolean,
) {
  const [state, setState] = useState<ComparisonState>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!requested || !directory) return;
    const controller = new AbortController();
    const { signal } = controller;
    void Promise.all([loadSectorComparison(signal), loadSectorRoicComparison(signal)])
      .then(([roe, roic]) => {
        if (signal.aborted) return;
        const comparison = combineSnapshots(roe, roic);
        if (comparison.roe.asOf !== directory.asOf) throw new Error('Seleções incompatíveis.');
        const names = new Set(directory.companies);
        const companies = comparison.companies.filter(({ name }) => names.has(name));
        setState({ status: 'ready', data: { ...comparison, companies } });
      })
      .catch(() => {
        if (!signal.aborted) setState({ status: 'error' });
      });
    return () => controller.abort();
  }, [attempt, directory, requested]);

  function reload() {
    setState({ status: 'loading' });
    setAttempt((current) => current + 1);
  }
  return { state, reload };
}
