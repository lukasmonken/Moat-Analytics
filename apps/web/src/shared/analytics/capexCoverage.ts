export const lowCapexShare = 0.35;

export const highCapexShare = 1.5;

// Os cortes só acionam avisos na tela. Nenhum cálculo usa estes resultados.
const leaseLabel = /direitos? de uso|arrendamento|ifrs/i;

/**
 * Depreciação sem os aluguéis publicados em linha própria. Eles são pagos em dinheiro e não são
 * repostos com CAPEX. A linha que mistura aluguel e intangível fica inteira.
 */
export function ownedDepreciation(inputs: {
  depreciationBrl: number;
  depreciationAccounts?: { label: string; amountBrl: number }[] | undefined;
}): number {
  return (inputs.depreciationAccounts ?? [])
    .filter(({ label }) => leaseLabel.test(label) && !/intang/i.test(label))
    .reduce((rest, { amountBrl }) => rest - amountBrl, inputs.depreciationBrl);
}

export function isLowCapexCoverage(capexBrl: number, depreciationBrl: number): boolean {
  return depreciationBrl > 0 && capexBrl < lowCapexShare * depreciationBrl;
}

export function isHighCapex(capexBrl: number, depreciationBrl: number): boolean {
  return depreciationBrl > 0 && capexBrl > highCapexShare * depreciationBrl;
}

const capexGroups = {
  capexContract: 'ativos de contrato',
  capexInvestmentProperty: 'propriedades para investimento',
  capexBiological: 'ativos biológicos',
  fleetPurchases: 'frota e equipamentos de locação, menos o valor contábil dos vendidos',
  fleetDisposals: 'frota e equipamentos de locação, menos o valor contábil dos vendidos',
} as const;

/** Compras publicadas à parte de imobilizado e intangível, somadas por classe. */
export function separateCapex(accounts: readonly { key: string; amountBrl: number }[]) {
  const totals = new Map<string, number>();
  for (const { key, amountBrl } of accounts) {
    if (!(key in capexGroups) || amountBrl === 0) continue;
    const label = capexGroups[key as keyof typeof capexGroups];
    totals.set(label, (totals.get(label) ?? 0) - amountBrl);
  }
  return [...totals].map(([label, amountBrl]) => ({ label, amountBrl }));
}

export const worksOutsideCapexNotice =
  'Obras de transmissão fora do CAPEX: a companhia não separa esse gasto na DFC.';
