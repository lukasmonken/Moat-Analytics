import type { SectorRoicCompany, SectorRoicSnapshot } from '@moat/data-contracts';
import { compareNames } from '../screener/presentation';

const windowSize = 5;
// Falta o exercício inteiro. Os demais motivos do lote tratam de contas da DFP existente.
const missingYearReason = /^(DFP |Encerramento fiscal |Exercício anual )/;

export interface HistoryGap {
  missingYears: boolean;
  reason: string;
}

export interface RoicDrawdownRow {
  name: string;
  sector: string;
  drawdownPp: number | null;
  peakYear: number | null;
  troughYear: number | null;
  validYears: number;
  gap: HistoryGap | null;
}

function formatYears(years: number[]) {
  const first = years[0] ?? 0;
  const last = years.at(-1) ?? 0;
  return years.length > 2 && last - first === years.length - 1
    ? `${first} a ${last}`
    : years.join(', ');
}

export function describeHistoryGap(
  points: { year: number; value: number | null | undefined; reason?: string | null | undefined }[],
): HistoryGap | null {
  const yearsByReason = new Map<string | null, number[]>();
  for (const { year, value, reason } of points) {
    if (typeof value === 'number' && Number.isFinite(value)) continue;
    const key = reason ?? null;
    yearsByReason.set(key, [...(yearsByReason.get(key) ?? []), year]);
  }
  if (yearsByReason.size === 0) return null;
  const entries = [...yearsByReason];
  return {
    missingYears: entries.every(([reason]) => reason === null || missingYearReason.test(reason)),
    reason: entries
      .map(([reason, years]) => `${formatYears(years)}: ${reason ?? 'Exercício ausente na base.'}`)
      .join(' '),
  };
}

export function historyGapLabel(gap: HistoryGap | null) {
  return gap?.missingYears ? 'Histórico incompleto' : 'Indisponível';
}

function companyDrawdown(
  company: SectorRoicCompany,
  years: number[],
  sourceYears: number[],
): RoicDrawdownRow {
  const observations = years.map((year) => {
    const observation = sourceYears.includes(year)
      ? company.observations.find((entry) => entry.year === year)
      : undefined;
    return { year, value: observation?.roic, reason: observation?.reason };
  });
  const points = observations.flatMap(({ year, value }) => {
    return typeof value === 'number' && Number.isFinite(value) ? [{ year, value }] : [];
  });
  const row: RoicDrawdownRow = {
    name: company.name,
    sector: company.sector,
    drawdownPp: null,
    peakYear: null,
    troughYear: null,
    validYears: points.length,
    gap: describeHistoryGap(observations),
  };
  if (points.length !== windowSize) return row;

  row.drawdownPp = 0;
  let peak = points[0];
  for (const point of points) {
    if (!peak || point.value > peak.value) peak = point;
    const lossPp = (peak.value - point.value) * 100;
    if (lossPp > row.drawdownPp) {
      row.drawdownPp = lossPp;
      row.peakYear = peak.year;
      row.troughYear = point.year;
    }
  }
  return row;
}

export function rankRoicDrawdown(snapshot: SectorRoicSnapshot): {
  years: number[];
  rows: RoicDrawdownRow[];
} {
  const lastYear = snapshot.manifest.years.at(-1);
  const years =
    lastYear === undefined
      ? []
      : Array.from({ length: windowSize }, (_, index) => lastYear - windowSize + 1 + index);
  const sourceYears = years.filter((year) => snapshot.manifest.years.includes(year));
  const rows = snapshot.companies.map((company) => companyDrawdown(company, years, sourceYears));
  rows.sort(
    (left, right) =>
      (right.drawdownPp ?? -1) - (left.drawdownPp ?? -1) || compareNames(left.name, right.name),
  );
  return { years, rows };
}
