// @vitest-environment node
import { execFileSync } from 'node:child_process';
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';

const workflow = readFileSync('.github/workflows/ci.yml', 'utf8');
const script = (workflow.split('name: Abrir, atualizar ou encerrar o aviso')[1] ?? '')
  .split(/\n {8}run: \|\n/)[1]
  ?.replaceAll(/^ {10}/gm, '');
const directory = mkdtempSync(join(tmpdir(), 'moat-notice-'));
const log = join(directory, 'calls');
writeFileSync(
  join(directory, 'gh'),
  `#!/bin/bash
if [[ "$*" == *--jq* ]]; then printf '%s' "$OPEN"; else printf '%s\\n' "$*" >> "$CALLS"; fi
`,
);
chmodSync(join(directory, 'gh'), 0o755);
afterAll(() => rmSync(directory, { recursive: true }));

function run(changes: Record<string, string> = {}) {
  writeFileSync(log, '');
  execFileSync('bash', ['-e', '-o', 'pipefail', '-c', script ?? 'exit 1'], {
    env: {
      PATH: `${directory}:${process.env.PATH}`,
      CALLS: log,
      OPEN: '',
      GITHUB_REPOSITORY: 'dono/site',
      GITHUB_REPOSITORY_OWNER: 'dono',
      RUN_URL: 'https://example.test/run',
      TEST: 'false',
      REFRESH: 'success',
      TRAILING: 'success',
      QUARTERLY: 'success',
      HISTORY: 'success',
      LATEST: 'success',
      PRICES: 'success',
      CAPITAL: 'success',
      VALIDATE: 'success',
      DEPLOY: 'success',
      ...changes,
    },
  });
  return readFileSync(log, 'utf8');
}

describe('Aviso da coleta diária', () => {
  it('fica em silêncio quando tudo funciona e encerra o aviso aberto', () => {
    expect(run()).toBe('');
    const calls = run({ OPEN: '7' });
    expect(calls).toContain('issues/7/comments');
    expect(calls).toContain('-X PATCH repos/dono/site/issues/7 -f state=closed');
  });

  it('abre um aviso com o motivo e atualiza o que já está aberto', () => {
    const prices = run({ PRICES: 'failure' });
    expect(prices).toContain('title=A coleta diária falhou');
    expect(prices).toContain('assignees[]=dono');
    expect(prices).toContain('- Os preços do último pregão não foram atualizados.');
    expect(prices).not.toContain('12 meses');
    expect(run({ QUARTERLY: 'failure' })).toContain('- Os resultados trimestrais');
    expect(run({ CAPITAL: 'failure' })).toContain('- O beta e o custo do capital não foram');
    expect(run({ LATEST: 'failure' })).toContain('- Os últimos balanços não foram');
    const again = run({ PRICES: 'failure', OPEN: '7' });
    expect(again).toContain('-X PATCH repos/dono/site/issues/7 -f body=');
    expect(again).not.toContain('title=');
  });

  it('separa falha na CVM, nos testes e na publicação', () => {
    const cvm = run({ REFRESH: 'failure', TRAILING: '', PRICES: '', DEPLOY: 'skipped' });
    expect(cvm).toContain('balanços da CVM');
    expect(cvm).toContain('não foi publicado');
    expect(run({ VALIDATE: 'failure', DEPLOY: 'skipped' })).toContain('testes do site falharam');
  });

  it('usa outro título no teste manual', () => {
    expect(run({ TEST: 'true', REFRESH: 'skipped' })).toContain(
      'title=Teste do aviso da coleta diária',
    );
  });
});
