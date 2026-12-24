/** Consulta reserva: o Banco Central às vezes responde a `ultimos/1` sem o valor. */
export const recentRateUrl = (url: string) => url.replace('/ultimos/1?', '/ultimos/5?');

async function request(url: string, signal: AbortSignal): Promise<unknown> {
  const response = await fetch(url, {
    signal: AbortSignal.any([signal, AbortSignal.timeout(10_000)]),
    credentials: 'omit',
  });
  if (!response.ok) throw new Error('Falha ao consultar o Banco Central.');
  return response.json();
}

/** Última observação de uma série do SGS. A reserva traz cinco, da mais antiga à mais recente. */
export async function loadSgsRate<Rate>(
  url: string,
  signal: AbortSignal,
  parse: (input: unknown, retrievedAt: Date) => Rate | null,
) {
  try {
    return parse(await request(url, signal), new Date());
  } catch (error) {
    if (signal.aborted) throw error;
    const recent = await request(recentRateUrl(url), signal);
    return parse(Array.isArray(recent) ? recent.slice(-1) : recent, new Date());
  }
}
