import { formatCompactCurrency, formatCurrency } from './financialPresentation';

/** Valor resumido para leitura, com o número completo logo abaixo. */
export function CurrencyValue({ value }: { value: number }) {
  const compact = formatCompactCurrency(value);
  const full = formatCurrency(value);
  return (
    <>
      {compact}
      {compact !== full && <small>{full}</small>}
    </>
  );
}
