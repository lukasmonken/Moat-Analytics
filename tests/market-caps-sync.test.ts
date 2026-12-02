// @vitest-environment node
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it, vi } from 'vitest';
import { readCvm2025 } from './fixtures/annual-cvm-2025';
import { parseCompanyDirectory } from '../packages/data-contracts/src/company-directory';
import { createMarketCapsSync } from '../scripts/market-caps-sync';

const temps: string[] = [];
const name = 'WEG S.A.';
const directory = {
  ...parseCompanyDirectory(readCvm2025('cvm-company-selection')),
  companies: [name],
};

function snapshot(tradeDate: string, company = name) {
  return JSON.stringify({
    manifest: {
      schemaVersion: '1.0.0',
      valuationMethodologyVersion: 'market-yields-dfp.v1',
      tradeDate,
      selectionAsOf: directory.asOf,
      generatedAt: tradeDate + 'T23:50:00Z',
    },
    companies: [
      {
        name: company,
        valuation: {
          metric: 'operatingYield',
          value: 0.08,
          accounting: { referenceDate: '2025-12-31' },
          reason: null,
        },
      },
    ],
  });
}

async function setup(candidate: string, artifact: string, current?: string) {
  const temp = await mkdtemp(join(tmpdir(), 'moat-market-caps-sync-'));
  temps.push(temp);
  const file = join(temp, 'latest.json');
  const directoryFile = join(temp, 'company-directory.json');
  await writeFile(directoryFile, JSON.stringify(directory));
  if (current) await writeFile(file, current);
  const run = vi.fn(async (args: string[]) => {
    if (args.includes('download')) {
      const destination = args.at(-1);
      if (!destination) throw new Error('Diretório de download ausente.');
      await writeFile(join(destination, 'latest.json'), candidate);
      return '';
    }
    if (args.some((arg) => arg.endsWith('/artifacts'))) return JSON.stringify([artifact]);
    return JSON.stringify([{ id: 20, run_attempt: 2 }]);
  });
  const log = vi.fn();
  return { file, log, run, sync: createMarketCapsSync({ file, directoryFile, run, log }) };
}

afterEach(async () => {
  vi.restoreAllMocks();
  await Promise.all(temps.splice(0).map((path) => rm(path, { recursive: true, force: true })));
});

it('sincroniza um pregão mais recente e compartilha a consulta entre páginas', async () => {
  const payload = snapshot('2026-11-27');
  const { sync, run, file } = await setup(
    payload,
    'market-caps-20-2-2026-11-27',
    snapshot('2026-11-26'),
  );
  await Promise.all([sync(), sync()]);
  await sync();
  expect(run).toHaveBeenCalledTimes(3);
  expect(await readFile(file, 'utf8')).toBe(payload);
});

it('preserva o lote local quando o artefato é antigo, incompatível ou a consulta falha', async () => {
  const current = snapshot('2026-11-27');
  const old = await setup(snapshot('2026-11-26'), 'market-caps-20-2', current);
  await old.sync();
  expect(await readFile(old.file, 'utf8')).toBe(current);
  const incompatible = await setup(
    snapshot('2026-11-30', 'COMPANHIA DIFERENTE'),
    'market-caps-20-2',
    current,
  );
  await incompatible.sync();
  expect(incompatible.log).toHaveBeenCalledWith(expect.stringContaining('Usando o lote local'));
  expect(await readFile(incompatible.file, 'utf8')).toBe(current);
  const failed = await setup('', 'market-caps-20-2', current);
  failed.run.mockRejectedValueOnce(new Error('Falha na autenticação'));
  await failed.sync();
  await failed.sync();
  expect(failed.run).toHaveBeenCalledTimes(1);
  expect(await readFile(failed.file, 'utf8')).toBe(current);
});

it('recupera o mesmo artefato quando o arquivo local desaparece', async () => {
  const now = vi.spyOn(Date, 'now');
  const payload = snapshot('2026-11-27');
  const { sync, run, file } = await setup(payload, 'market-caps-20-2-2026-11-27');
  await sync();
  await rm(file);
  now.mockReturnValue(Date.now() + 31 * 60 * 1000);
  await sync();
  expect(run).toHaveBeenCalledTimes(6);
  expect(await readFile(file, 'utf8')).toBe(payload);
});

it('procura o artefato anterior quando o mais recente é inválido', async () => {
  const payload = snapshot('2026-11-27');
  const { sync, run, file } = await setup(payload, 'market-caps-20-2-2026-11-27');
  run
    .mockResolvedValueOnce(
      JSON.stringify([
        { id: 21, run_attempt: 1 },
        { id: 20, run_attempt: 2 },
      ]),
    )
    .mockResolvedValueOnce(JSON.stringify(['market-caps-21-1-2026-11-30']))
    .mockRejectedValueOnce(new Error('Arquivo inválido'));
  await sync();
  expect(run).toHaveBeenCalledTimes(5);
  expect(await readFile(file, 'utf8')).toBe(payload);
});
