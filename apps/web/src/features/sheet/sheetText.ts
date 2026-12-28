export interface SheetFigure {
  label: string;
  value: string;
  note: string | null;
}
type Cell = { text: string; reason: string | null };

export interface SheetTextData {
  title: string;
  sector: string;
  figures: SheetFigure[];
  notices: string[];
  multiples: {
    label: string;
    value: string;
    reason: string | null;
    peers: { text: string; count: number } | null;
  }[];
  accounts: { label: string; recent: Cell | null; annual: Cell }[];
  /** Fim dos 12 meses. Null quando a empresa só tem o balanço anual. */
  recentDate: string | null;
  quarters: {
    label: string;
    values: { label: string; text: string; reason: string | null; change: string | null }[];
  }[];
  /** Null sem o lote do custo do capital. */
  capital: { verdict: string | null; figures: SheetFigure[] } | null;
  metric: string;
  returns: { year: number; value: string; reason: string | null }[];
  growth: SheetFigure | null;
  sources: string[];
}

const withNote = (value: string, note: string | null) => (note ? `${value} (${note})` : value);
const cell = ({ text, reason }: Cell) => withNote(text, reason);

/** Resumo da ficha em texto simples, com a data de cada número e o motivo do que falta. */
export function sheetText(data: SheetTextData): string {
  const year = data.returns.at(-1)?.year;
  const line = ({ label, value, note }: SheetFigure) => `${label}: ${withNote(value, note)}`;
  const sections = [
    [data.title, data.sector],
    data.figures.map(line),
    data.notices,
    [
      'Múltiplos',
      ...data.multiples.map(({ label, value, reason, peers }) =>
        line({
          label,
          value,
          note:
            [reason, peers && `mediana do setor: ${peers.text}, ${peers.count} empresas`]
              .filter(Boolean)
              .join(' ') || null,
        }),
      ),
    ],
    [
      data.recentDate ? `Contas de 12 meses até ${data.recentDate}` : `Contas de ${year}`,
      ...data.accounts.map(({ label, recent, annual }) =>
        recent
          ? `${label}: ${cell(recent)} | em ${year}: ${cell(annual)}`
          : `${label}: ${cell(annual)}`,
      ),
    ],
    data.capital && data.capital.figures.length > 0
      ? [
          'Custo do capital',
          ...data.capital.figures.map(line),
          ...(data.capital.verdict ? [data.capital.verdict] : []),
        ]
      : [],
    data.quarters.length > 0
      ? [
          'Trimestres, com a variação sobre o mesmo trimestre do ano anterior',
          ...data.quarters.map(
            ({ label, values }) =>
              `${label}: ${values.map((entry) => `${entry.label} ${withNote(entry.text, entry.reason ?? entry.change)}`).join(' | ')}`,
          ),
        ]
      : [],
    [
      `${data.metric} por exercício`,
      ...data.returns.map((entry) => `${entry.year}: ${withNote(entry.value, entry.reason)}`),
      ...(data.growth ? [line(data.growth)] : []),
    ],
    ['Fontes', ...data.sources],
  ];
  // O espaço fixo dos valores em reais atrapalha a busca no texto colado.
  return sections
    .filter((lines) => lines.length > 0)
    .map((lines) => lines.join('\n'))
    .join('\n\n')
    .replace(/[\u00a0\u202f]/g, ' ');
}
