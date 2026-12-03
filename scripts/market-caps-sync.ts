import { execFile } from 'node:child_process';
import { chmod, lstat, mkdir, mkdtemp, readFile, rename, rm } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { promisify } from 'node:util';
import { parseCompanyDirectory } from '../packages/data-contracts/src/company-directory.ts';
import { parseMarketYieldsSnapshot } from '../packages/data-contracts/src/market-yields.ts';
import {
  isDate,
  isObject,
  isPositiveInteger,
  isTimestamp,
} from '../packages/data-contracts/src/validation.ts';

const github = 'lukasmonken/Moat-Analytics-Dados';
const actions = `repos/${github}/actions`;
const maxBytes = 2 * 1024 * 1024;
const refreshInterval = 30 * 60 * 1000;
const brazilDate = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' });
const exec = promisify(execFile);

async function runGh(binary: string, args: string[], signal: AbortSignal) {
  const { stdout } = await exec(binary, args, {
    signal,
    maxBuffer: maxBytes,
    env: { ...process.env, GH_PROMPT_DISABLED: '1' },
  });
  return stdout;
}

function validatedVersion(payload: string, directory: ReturnType<typeof parseCompanyDirectory>) {
  const value: unknown = JSON.parse(payload);
  const { tradeDate, selectionAsOf, companies } = parseMarketYieldsSnapshot(value);
  const manifest = isObject(value) ? value.manifest : undefined;
  if (
    !isObject(manifest) ||
    !isTimestamp(manifest.generatedAt) ||
    tradeDate > brazilDate.format(new Date()) ||
    directory.asOf !== selectionAsOf ||
    directory.companies.length !== companies.length ||
    !directory.companies.every((name) => companies.some((company) => company.name === name)) ||
    !companies.some(({ valuation }) => valuation.value !== null)
  ) {
    throw new Error('O lote privado não corresponde à seleção anual ou à data do pregão.');
  }
  return `${tradeDate}/${new Date(manifest.generatedAt).toISOString()}`;
}

function artifactMatches(name: unknown, prefix: string) {
  if (typeof name !== 'string') return false;
  return (
    name === prefix || (name.startsWith(prefix + '-') && isDate(name.slice(prefix.length + 1)))
  );
}

export function createMarketCapsSync({
  file,
  directoryFile,
  log,
  binary = 'gh',
  run = (args, signal) => runGh(binary, args, signal),
}: {
  file: string;
  directoryFile: string;
  log: (message: string) => void;
  binary?: string;
  run?: (args: string[], signal: AbortSignal) => Promise<string>;
}) {
  let nextCheck = 0;
  let pending: Promise<void> | undefined;
  let lastCheckedArtifact: string | undefined;

  async function update() {
    const signal = AbortSignal.timeout(8_000);
    const directory = parseCompanyDirectory(JSON.parse(await readFile(directoryFile, 'utf8')));
    const runs: unknown = JSON.parse(
      await run(
        [
          'api',
          '--hostname',
          'github.com',
          '--method',
          'GET',
          `${actions}/workflows/market-caps.yml/runs`,
          '-f',
          'branch=main',
          '-f',
          'status=success',
          '-F',
          'per_page=5',
          '--jq',
          '.workflow_runs | map({id,run_attempt})',
        ],
        signal,
      ),
    );
    if (!Array.isArray(runs)) throw new Error('Execuções de mercado indisponíveis.');
    for (const entry of runs as unknown[]) {
      if (!isObject(entry) || !isPositiveInteger(entry.id) || !isPositiveInteger(entry.run_attempt))
        continue;
      const prefix = `market-caps-${entry.id}-${entry.run_attempt}`;
      const artifacts: unknown = JSON.parse(
        await run(
          [
            'api',
            '--hostname',
            'github.com',
            `${actions}/runs/${entry.id}/artifacts`,
            '--jq',
            '[.artifacts[] | select(.expired == false) | .name]',
          ],
          signal,
        ),
      );
      if (!Array.isArray(artifacts)) continue;
      const name = (artifacts as unknown[]).find((artifact) => artifactMatches(artifact, prefix));
      if (typeof name !== 'string') continue;
      if (name === lastCheckedArtifact) {
        const localFileExists = await lstat(file).then(
          (item) => item.isFile(),
          () => false,
        );
        if (localFileExists) return;
      }

      await mkdir(dirname(file), { recursive: true, mode: 0o700 });
      const temp = await mkdtemp(join(dirname(file), '.sync-'));
      try {
        await run(
          [
            'run',
            'download',
            String(entry.id),
            '--repo',
            `github.com/${github}`,
            '--name',
            name,
            '--dir',
            temp,
          ],
          signal,
        );
        const candidate = join(temp, 'latest.json');
        const item = await lstat(candidate);
        if (!item.isFile() || item.size > maxBytes) throw new Error('Arquivo de mercado inválido.');
        const version = validatedVersion(await readFile(candidate, 'utf8'), directory);
        if (name !== prefix && name.slice(prefix.length + 1) !== version.slice(0, 10))
          throw new Error('Pregão divergente do artefato de mercado.');
        const current = await readFile(file, 'utf8')
          .then((payload) => validatedVersion(payload, directory))
          .catch(() => null);
        if (current === null || version > current) {
          await chmod(candidate, 0o600);
          await rename(candidate, file);
          log(`Lote privado de mercado atualizado para o pregão de ${version.slice(0, 10)}.`);
        }
        lastCheckedArtifact = name;
        return;
      } catch {
        if (signal.aborted) throw signal.reason;
        log('Um lote privado de mercado foi descartado durante a sincronização.');
      } finally {
        await rm(temp, { recursive: true, force: true });
      }
    }
    throw new Error('Nenhum lote de mercado recente está disponível.');
  }

  return () => {
    if (pending) return pending;
    if (Date.now() < nextCheck) return Promise.resolve();
    nextCheck = Date.now() + refreshInterval;
    pending = update()
      .catch(() =>
        log('Não foi possível sincronizar o mercado privado. Usando o lote local disponível.'),
      )
      .finally(() => {
        pending = undefined;
      });
    return pending;
  };
}
