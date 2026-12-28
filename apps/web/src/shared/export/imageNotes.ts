/** Nas listas de dívida líquida, o sinal precisa de explicação. */
export const netCashNote = 'Número negativo: o caixa é maior que a dívida.';

/** O texto da maioria uma vez só, e as exceções com o nome de cada empresa. */
export function groupedNotes(
  label: string,
  entries: readonly { name: string; text: string | null }[],
): string[] {
  const groups = new Map<string, string[]>();
  for (const { name, text } of entries)
    if (text) groups.set(text, [...(groups.get(text) ?? []), name]);
  const [most, ...others] = [...groups].sort(([, a], [, b]) => b.length - a.length);
  if (!most) return [];
  const lower = (text: string) => text.charAt(0).toLowerCase() + text.slice(1);
  return [
    `${label} ${[
      lower(most[0]),
      ...others.map(([text, names]) => `${names.join(', ')}, ${lower(text)}`),
    ].join('; ')}.`,
  ];
}
