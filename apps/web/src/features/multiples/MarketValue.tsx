import { formatCompactCurrency, formatCurrency } from '../company/financialPresentation';
import type { MultiplesRow } from './multiplesRows';

/** Valor de mercado do lote ou campo para o visitante informar o preço. */
export function MarketValue({
  row,
  onEntry,
}: {
  row: MultiplesRow;
  onEntry: (row: MultiplesRow, value: string) => void;
}) {
  const { name, marketCap, entryUnit, entry, invalidEntry } = row;
  const formatted = marketCap === null ? null : formatCompactCurrency(marketCap);
  if (entryUnit === null)
    return (
      <>
        {formatted ?? 'Indisponível'}
        {row.quote && (
          <small>
            {row.quote.ticker} a {formatCurrency(row.quote.closePriceBrl)}
          </small>
        )}
      </>
    );
  const isPrice = entryUnit === 'price';
  return (
    <>
      <span className="multiples-entry">
        <input
          className="ui-input"
          inputMode="decimal"
          autoComplete="off"
          maxLength={24}
          aria-label={
            isPrice
              ? `Preço da ação de ${name}`
              : `Valor de mercado de ${name}, em milhões de reais`
          }
          aria-invalid={invalidEntry}
          value={entry}
          onChange={(event) => onEntry(row, event.currentTarget.value)}
        />
        <span>{isPrice ? 'R$/ação' : 'R$ mi'}</span>
      </span>
      {invalidEntry && <small role="alert">Use só números e vírgula, sem ponto de milhar.</small>}
      {isPrice && formatted && <small>{formatted} no total</small>}
    </>
  );
}
