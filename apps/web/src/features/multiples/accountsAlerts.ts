import type { TrailingCompany } from '@moat/data-contracts';

/** Acima disso, o lucro do período é tão baixo que o P/L deixa de comparar preços. */
const highPriceEarnings = 50;

/** Ressalvas sobre as contas de 12 meses. */
export function accountsAlerts(
  priceEarnings: number | null,
  { restated, filing }: Pick<TrailingCompany, 'restated' | 'filing'>,
) {
  const alerts: { short: string | null; text: string }[] = [];
  if ((priceEarnings ?? 0) > highPriceEarnings)
    alerts.push({
      short: 'Lucro muito baixo em 12 meses',
      text: 'O lucro dos últimos 12 meses foi muito baixo para o tamanho da empresa. O P/L fica alto por isso e diz pouco sobre o preço.',
    });
  if (restated)
    alerts.push({
      short: null,
      text:
        filing?.form === 'DFP'
          ? 'A empresa mudou depois os números do ano anterior. A comparação entre os dois anos pode ficar distorcida.'
          : 'A empresa mudou depois os números do ano anterior. A soma de 12 meses usa a versão original, que combina com o balanço anual.',
    });
  return alerts;
}
