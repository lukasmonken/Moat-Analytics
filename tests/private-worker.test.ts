// @vitest-environment node
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, describe, expect, it, vi } from 'vitest';
import worker, { type PrivateHostEnv } from '../hosting/private/worker.ts';

const origin = 'https://moat.example.test';
const marketPath = '/__moat/market-yields.json';
const importPath = '/internal/market-yields';
const ingestToken = 'test-'.repeat(12);
const databases: DatabaseSync[] = [];
const schema = readFileSync(
  new URL('../hosting/private/migrations/0001_market_snapshot.sql', import.meta.url),
  'utf-8',
);

function createHost() {
  const database = new DatabaseSync(':memory:');
  databases.push(database);
  database.exec(schema);

  type Statement = ReturnType<PrivateHostEnv['MARKET_DB']['prepare']>;
  function statement(sql: string, values: string[] = []): Statement {
    return {
      bind: (...parameters) => statement(sql, parameters),
      async first<T>() {
        return (database.prepare(sql).get(...values) as T | undefined) ?? null;
      },
      async run() {
        database.prepare(sql).run(...values);
        return { success: true };
      },
    };
  }

  const asset = vi.fn(
    async () => new Response('Moat privado', { headers: { 'Cache-Control': 'public' } }),
  );
  const env: PrivateHostEnv = {
    ASSETS: { fetch: asset },
    MARKET_DB: { prepare: statement },
    APP_ORIGIN: origin,
    GITHUB_USER_ID: '42',
    GITHUB_CLIENT_ID: 'client-id',
    GITHUB_CLIENT_SECRET: 'client-secret',
    SESSION_SECRET: 'session-'.repeat(8),
    MARKET_INGEST_TOKEN: ingestToken,
  };
  return {
    asset,
    env,
    request: (path: string, options?: RequestInit) =>
      worker.fetch(new Request(origin + path, options), env),
  };
}

type Host = ReturnType<typeof createHost>;

function mockGitHub(id: number, scope = '') {
  const github = vi.fn(async (url: string) => {
    if (url === 'https://github.com/login/oauth/access_token') {
      return Response.json({ access_token: 'oauth-token-only-used-on-server', scope });
    }
    if (url === 'https://api.github.com/user') return Response.json({ id });
    throw new Error('Unexpected URL');
  });
  vi.stubGlobal('fetch', github);
  return github;
}

function responseCookie(response: Response, name: string) {
  const value = response.headers.getSetCookie().find((entry) => entry.startsWith(name + '='));
  if (!value) throw new Error('Cookie ausente.');
  return value;
}

async function begin(host: Host) {
  const start = await host.request('/auth/login');
  expect(start.status).toBe(303);
  const target = new URL(start.headers.get('Location') ?? '');
  const pending = responseCookie(start, '__Host-moat-oauth');
  expect(target.origin).toBe('https://github.com');
  expect(target.searchParams.get('scope')).toBe('');
  expect(target.searchParams.get('redirect_uri')).toBe(origin + '/auth/callback');
  expect(target.searchParams.get('code_challenge_method')).toBe('S256');
  expect(target.searchParams.get('code_challenge')).toMatch(/^[A-Za-z0-9_-]{43}$/);
  expect(pending).toContain('Secure; HttpOnly; SameSite=Lax');
  const params = new URLSearchParams({
    code: 'one-time-code',
    state: target.searchParams.get('state') ?? '',
  });
  return { path: '/auth/callback?' + params, cookie: pending.split(';')[0] ?? '' };
}

async function session(host: Host) {
  mockGitHub(42);
  const login = await begin(host);
  const callback = await host.request(login.path, { headers: { Cookie: login.cookie } });
  expect(callback.status).toBe(303);
  expect(callback.headers.get('Location')).toBe('/#/screener');
  const cookies = responseCookie(callback, '__Host-moat-session');
  expect(cookies).toContain('Secure; HttpOnly; SameSite=Lax');
  expect(cookies).not.toContain('oauth-token');
  return cookies.split(';')[0] ?? '';
}

function snapshot(tradeDate = '2020-01-03', generatedAt = '2020-01-04T00:10:00Z', value = 0.05) {
  return {
    manifest: {
      schemaVersion: '1.0.0',
      valuationMethodologyVersion: 'market-yields-dfp.v1',
      tradeDate,
      selectionAsOf: '2019-01-01',
      generatedAt,
    },
    companies: [
      {
        name: 'Companhia A',
        ticker: 'TEST3',
        capCheck: { ratios: { TEST3: 1 } },
        marketCapBrl: 9_999_999,
        valuation: {
          metric: 'operatingYield',
          value,
          accounting: { referenceDate: '2019-12-31', internalAccount: 111 },
          reason: null,
        },
      },
    ],
  };
}

function put(host: Host, value: unknown, token = ingestToken) {
  return host.request(importPath, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
    body: JSON.stringify(value),
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
  for (const database of databases.splice(0)) database.close();
});

describe('Moat hospedado com acesso privado', () => {
  it('nega acesso ao lote e aos assets até o login', async () => {
    const host = createHost();
    const home = await host.request('/');
    expect(home.status).toBe(401);
    expect(await home.text()).toContain('Entrar com GitHub');
    expect((await host.request('/assets/app.js')).status).toBe(401);
    expect(host.asset).not.toHaveBeenCalled();
    const market = await host.request(marketPath);
    expect(market.status).toBe(401);
    expect(market.headers.get('Cache-Control')).toBe('private, no-store');
    expect(market.headers.get('Access-Control-Allow-Origin')).toBeNull();
    expect(
      (await worker.fetch(new Request('https://different.example.test/'), host.env)).status,
    ).toBe(404);
  });

  it('confere o state, limita o login à conta autorizada e funciona com logout', async () => {
    const host = createHost();
    const oauth = await begin(host);
    const gitHub = mockGitHub(23);
    expect(
      (
        await host.request('/auth/callback?code=bad&state=bad', {
          headers: { Cookie: oauth.cookie },
        })
      ).status,
    ).toBe(400);
    expect(gitHub).not.toHaveBeenCalled();

    const callback = await host.request(oauth.path, { headers: { Cookie: oauth.cookie } });
    expect(callback.status).toBe(403);
    expect(
      callback.headers.getSetCookie().some((entry) => entry.startsWith('__Host-moat-session=')),
    ).toBe(false);

    const cookie = await session(host);
    const page = await host.request('/', { headers: { Cookie: cookie } });
    expect(await page.text()).toBe('Moat privado');
    expect(page.headers.get('Cache-Control')).toBe('private, no-store');
    expect(page.headers.get('Referrer-Policy')).toBe('same-origin');
    expect((await host.request(marketPath, { headers: { Cookie: cookie + 'x' } })).status).toBe(
      401,
    );
    expect(
      (
        await host.request('/auth/logout', {
          method: 'POST',
          headers: { Cookie: cookie, Origin: 'https://different.example.test' },
        })
      ).status,
    ).toBe(403);
    const logout = await host.request('/auth/logout', {
      method: 'POST',
      headers: { Cookie: cookie, Origin: origin },
    });
    expect(logout.status).toBe(303);
    expect(responseCookie(logout, '__Host-moat-session')).toContain('Max-Age=0');
  });

  it('recusa escopos do GitHub além da identidade pública', async () => {
    const host = createHost();
    const login = await begin(host);
    const github = mockGitHub(42, 'repo');
    expect((await host.request(login.path, { headers: { Cookie: login.cookie } })).status).toBe(
      401,
    );
    expect(github).toHaveBeenCalledTimes(1);
  });

  it('só importa com a credencial do workflow e conserva o lote mais recente', async () => {
    const host = createHost();
    const cookie = await session(host);
    expect((await host.request(marketPath, { headers: { Cookie: cookie } })).status).toBe(404);
    expect((await put(host, snapshot(), 'wrong-token')).status).toBe(401);
    expect((await put(host, { invalid: true })).status).toBe(400);
    expect((await put(host, 'x'.repeat(513 * 1024))).status).toBe(413);
    expect((await put(host, snapshot())).status).toBe(204);
    expect((await put(host, snapshot('2020-01-03', '2020-01-04T00:11:00Z', 0.07))).status).toBe(
      204,
    );
    expect(
      (await put(host, snapshot('2020-01-03', '2020-01-03T21:11:00-03:00', 0.11))).status,
    ).toBe(204);
    expect((await put(host, snapshot('2020-01-02', '2020-01-04T00:12:00Z', 0.25))).status).toBe(
      204,
    );

    expect(
      (await host.request(marketPath, { headers: { Authorization: 'Bearer ' + ingestToken } }))
        .status,
    ).toBe(401);
    const reply = await host.request(marketPath, { headers: { Cookie: cookie } });
    expect(reply.status).toBe(200);
    expect(await reply.json()).toEqual({
      manifest: {
        ...snapshot().manifest,
        generatedAt: '2020-01-04T00:11:00.000Z',
      },
      companies: [
        {
          name: 'Companhia A',
          ticker: 'TEST3',
          closePriceBrl: null,
          marketCapBrl: 9_999_999,
          valuation: {
            metric: 'operatingYield',
            value: 0.07,
            reason: null,
            accounting: { referenceDate: '2019-12-31' },
          },
        },
      ],
    });
  });
});
