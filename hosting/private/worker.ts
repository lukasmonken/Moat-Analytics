import { parseMarketYieldsSnapshot } from '../../packages/data-contracts/src/market-yields.ts';
import {
  isObject,
  isPositiveInteger,
  isTimestamp,
} from '../../packages/data-contracts/src/validation.ts';

interface Statement {
  bind(...values: string[]): Statement;
  first<T>(): Promise<T | null>;
  run(): Promise<{ success: boolean }>;
}

export interface PrivateHostEnv {
  ASSETS: { fetch(request: Request): Promise<Response> };
  MARKET_DB: { prepare(sql: string): Statement };
  APP_ORIGIN?: string;
  GITHUB_USER_ID?: string;
  GITHUB_CLIENT_ID?: string;
  GITHUB_CLIENT_SECRET?: string;
  SESSION_SECRET?: string;
  MARKET_INGEST_TOKEN?: string;
}

interface AuthConfig {
  origin: string;
  userId: string;
  clientId: string;
  clientSecret: string;
  sessionSecret: string;
}

const oauthCookie = '__Host-moat-oauth';
const sessionCookie = '__Host-moat-session';
const oauthSeconds = 10 * 60;
const sessionSeconds = 7 * 24 * 60 * 60;
const maxBatchBytes = 512 * 1024;
const encoder = new TextEncoder();
const brazilDate = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' });

const loginMarkup = `<!doctype html>
<html lang="pt-BR">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Entrar no Moat Analytics</title>
<style>
body{box-sizing:border-box;margin:0;min-height:100vh;display:grid;place-items:center;padding:1rem;background:#11181d;color:#f5f7f8;font:1rem/1.55 system-ui,sans-serif}
main{width:min(100%,28rem)}
h1{font-size:clamp(1.75rem,5vw,2.5rem);margin:0}
p{color:#bdc8cd;margin:.6rem 0 1.4rem}
a{display:inline-block;background:#a5e4ca;color:#11181d;padding:.65rem 1rem;border-radius:.45rem;font-weight:650;text-decoration:none}
a:focus-visible{outline:2px solid #f5f7f8;outline-offset:4px}
</style>
<main><h1>Moat Analytics</h1><p>Entre para acessar o ranking e a pontuação de preço do último pregão.</p><a href="/auth/login">Entrar com GitHub</a></main>
</html>`;

function privateResponse(
  body: BodyInit | null,
  init: ResponseInit = {},
  referrerPolicy = 'no-referrer',
) {
  const headers = new Headers(init.headers);
  headers.set('Cache-Control', 'private, no-store');
  headers.set('Referrer-Policy', referrerPolicy);
  headers.set('X-Content-Type-Options', 'nosniff');
  headers.set('Cross-Origin-Resource-Policy', 'same-origin');
  headers.set(
    'Content-Security-Policy',
    "frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
  );
  if (body !== null && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'text/plain; charset=utf-8');
  }
  return new Response(body, { ...init, headers });
}

function redirect(location: string, ...cookies: string[]) {
  const headers = new Headers({ Location: location });
  for (const value of cookies) headers.append('Set-Cookie', value);
  return privateResponse(null, { status: 303, headers });
}

function cookie(name: string, value: string, maxAge: number) {
  return `${name}=${value}; Path=/; Max-Age=${maxAge}; Secure; HttpOnly; SameSite=Lax`;
}

function readCookie(request: Request, name: string) {
  return request.headers
    .get('Cookie')
    ?.split(';')
    .map((part) => part.trim())
    .find((part) => part.startsWith(name + '='))
    ?.slice(name.length + 1);
}

function base64url(bytes: Uint8Array) {
  return btoa(String.fromCharCode(...bytes))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replace(/=+$/, '');
}

function randomId() {
  return base64url(crypto.getRandomValues(new Uint8Array(32)));
}

function getKey(secret: string) {
  return crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify'],
  );
}

async function seal(secret: string, purpose: string, payload: string) {
  const signed = await crypto.subtle.sign(
    'HMAC',
    await getKey(secret),
    encoder.encode(`${purpose}.${payload}`),
  );
  return payload + '.' + base64url(new Uint8Array(signed));
}

async function unseal(secret: string, purpose: string, value: string | undefined) {
  const match = value?.match(/^([A-Za-z0-9._-]{1,256})\.([A-Za-z0-9_-]{43})$/);
  if (!match?.[1] || !match[2]) return null;
  const [, payload, signature] = match;
  const bytes = Uint8Array.from(
    atob(signature.replaceAll('-', '+').replaceAll('_', '/') + '='),
    (char) => char.charCodeAt(0),
  );
  const valid = await crypto.subtle.verify(
    'HMAC',
    await getKey(secret),
    bytes,
    encoder.encode(`${purpose}.${payload}`),
  );
  return valid ? payload : null;
}

function epochSeconds() {
  return Math.floor(Date.now() / 1000);
}

function authConfig(env: PrivateHostEnv, origin: string): AuthConfig | null {
  const { GITHUB_USER_ID, GITHUB_CLIENT_ID, GITHUB_CLIENT_SECRET, SESSION_SECRET } = env;
  if (
    !GITHUB_USER_ID ||
    !/^[1-9]\d*$/.test(GITHUB_USER_ID) ||
    !GITHUB_CLIENT_ID ||
    !GITHUB_CLIENT_SECRET ||
    !SESSION_SECRET ||
    SESSION_SECRET.length < 32
  )
    return null;
  return {
    origin,
    userId: GITHUB_USER_ID,
    clientId: GITHUB_CLIENT_ID,
    clientSecret: GITHUB_CLIENT_SECRET,
    sessionSecret: SESSION_SECRET,
  };
}

async function hasSession(request: Request, auth: AuthConfig) {
  const payload = await unseal(auth.sessionSecret, 'session', readCookie(request, sessionCookie));
  const parts = payload?.match(/^([1-9]\d*)\.(\d+)$/);
  return parts?.[1] === auth.userId && Number(parts?.[2]) > epochSeconds();
}

async function beginLogin(auth: AuthConfig) {
  const state = randomId();
  const verifier = randomId();
  const codeChallenge = base64url(
    new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(verifier))),
  );
  const pending = await seal(
    auth.sessionSecret,
    'oauth',
    `${state}.${verifier}.${epochSeconds() + oauthSeconds}`,
  );
  const url = new URL('https://github.com/login/oauth/authorize');
  url.search = new URLSearchParams({
    client_id: auth.clientId,
    redirect_uri: auth.origin + '/auth/callback',
    scope: '',
    state,
    code_challenge: codeChallenge,
    code_challenge_method: 'S256',
    allow_signup: 'false',
  }).toString();
  return redirect(url.toString(), cookie(oauthCookie, pending, oauthSeconds));
}

function loginDenied(message: string, status: number) {
  return privateResponse(message, {
    status,
    headers: { 'Set-Cookie': cookie(oauthCookie, '', 0) },
  });
}

async function completeLogin(request: Request, url: URL, auth: AuthConfig) {
  const payload = await unseal(auth.sessionSecret, 'oauth', readCookie(request, oauthCookie));
  const parts = payload?.match(/^([A-Za-z0-9_-]{43})\.([A-Za-z0-9_-]{43})\.(\d+)$/);
  const code = url.searchParams.get('code');
  if (
    !parts?.[1] ||
    !parts[2] ||
    Number(parts[3]) <= epochSeconds() ||
    parts[1] !== url.searchParams.get('state') ||
    !code
  ) {
    return loginDenied(
      'Sua tentativa de login expirou ou foi cancelada. Volte à página inicial para entrar.',
      400,
    );
  }

  const tokenResponse = await fetch('https://github.com/login/oauth/access_token', {
    method: 'POST',
    headers: { Accept: 'application/json' },
    body: new URLSearchParams({
      client_id: auth.clientId,
      client_secret: auth.clientSecret,
      code,
      code_verifier: parts[2],
      redirect_uri: auth.origin + '/auth/callback',
    }),
    redirect: 'error',
    signal: AbortSignal.timeout(8_000),
  });
  const token: unknown = tokenResponse.ok ? await tokenResponse.json() : null;
  if (
    !isObject(token) ||
    typeof token.access_token !== 'string' ||
    !token.access_token ||
    token.scope !== ''
  ) {
    return loginDenied(
      'O GitHub recusou o login. Volte à página inicial para tentar de novo.',
      401,
    );
  }

  const identityResponse = await fetch('https://api.github.com/user', {
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: 'Bearer ' + token.access_token,
      'User-Agent': 'Moat-Analytics',
    },
    redirect: 'error',
    signal: AbortSignal.timeout(8_000),
  });
  if (!identityResponse.ok)
    return loginDenied('O GitHub não confirmou a conta. Tente novamente.', 502);
  const identity: unknown = await identityResponse.json();
  if (
    !isObject(identity) ||
    !isPositiveInteger(identity.id) ||
    String(identity.id) !== auth.userId
  ) {
    return loginDenied('Acesso reservado à conta configurada no Moat Analytics.', 403);
  }

  const session = await seal(
    auth.sessionSecret,
    'session',
    `${auth.userId}.${epochSeconds() + sessionSeconds}`,
  );
  return redirect(
    '/#/screener',
    cookie(oauthCookie, '', 0),
    cookie(sessionCookie, session, sessionSeconds),
  );
}

async function hasIngestToken(request: Request, secret: string | undefined) {
  const supplied = request.headers.get('Authorization')?.match(/^Bearer ([!-~]{32,512})$/)?.[1];
  if (!supplied || !secret || secret.length < 32) return false;
  const [actual, expected] = await Promise.all([
    crypto.subtle.digest('SHA-256', encoder.encode(supplied)),
    crypto.subtle.digest('SHA-256', encoder.encode(secret)),
  ]);
  const expectedBytes = new Uint8Array(expected);
  return (
    new Uint8Array(actual).reduce(
      (difference, byte, index) => difference | (byte ^ (expectedBytes[index] ?? 0)),
      0,
    ) === 0
  );
}

async function readMarketJson(request: Request): Promise<unknown> {
  const reader = request.body?.getReader();
  if (!reader) throw new SyntaxError('Sem corpo.');
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let size = 0;
  let text = '';
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBatchBytes) {
        await reader.cancel();
        throw new RangeError('Lote grande demais.');
      }
      text += decoder.decode(value, { stream: true });
    }
    return JSON.parse(text + decoder.decode()) as unknown;
  } finally {
    reader.releaseLock();
  }
}

function projectMarket(input: unknown) {
  const snapshot = parseMarketYieldsSnapshot(input);
  const manifest = isObject(input) && isObject(input.manifest) ? input.manifest : null;
  if (!manifest || !isTimestamp(manifest.generatedAt))
    throw new Error('Lote sem horário de geração.');
  const generated = new Date(manifest.generatedAt);
  const now = new Date();
  if (
    snapshot.tradeDate > brazilDate.format(now) ||
    snapshot.tradeDate > brazilDate.format(generated) ||
    generated.getTime() > now.getTime() + 300_000 ||
    !snapshot.companies.some(({ valuation }) => valuation.value !== null)
  )
    throw new Error('Lote sem rendimentos ou com data incorreta.');
  const generatedAt = generated.toISOString();
  return {
    tradeDate: snapshot.tradeDate,
    generatedAt,
    payload: JSON.stringify({
      manifest: {
        schemaVersion: manifest.schemaVersion,
        valuationMethodologyVersion: manifest.valuationMethodologyVersion,
        tradeDate: snapshot.tradeDate,
        selectionAsOf: snapshot.selectionAsOf,
        generatedAt,
      },
      companies: snapshot.companies.map(
        ({
          name,
          ticker = null,
          closePriceBrl = null,
          marketCapBrl = null,
          valuation: { metric, value, accounting, reason },
        }) => ({
          name,
          ticker,
          closePriceBrl,
          marketCapBrl,
          valuation: {
            metric,
            value,
            accounting: accounting && { referenceDate: accounting.referenceDate },
            reason,
          },
        }),
      ),
    }),
  };
}

async function importMarket(request: Request, env: PrivateHostEnv) {
  if (request.method !== 'PUT')
    return privateResponse(null, { status: 405, headers: { Allow: 'PUT' } });
  if (!(await hasIngestToken(request, env.MARKET_INGEST_TOKEN))) {
    return privateResponse('Acesso negado.', { status: 401 });
  }
  if (!/^application\/json(?:\s*;|$)/i.test(request.headers.get('Content-Type') ?? '')) {
    return privateResponse('Envie um lote JSON.', { status: 415 });
  }
  if (Number(request.headers.get('Content-Length')) > maxBatchBytes) {
    return privateResponse('Lote grande demais.', { status: 413 });
  }
  let market: ReturnType<typeof projectMarket>;
  try {
    market = projectMarket(await readMarketJson(request));
  } catch (error) {
    return error instanceof RangeError
      ? privateResponse('Lote grande demais.', { status: 413 })
      : privateResponse('Lote de mercado inválido.', { status: 400 });
  }
  const write = await env.MARKET_DB.prepare(
    `
    INSERT INTO market_snapshot(id, trade_date, generated_at, payload)
    VALUES (1, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE
    SET trade_date = excluded.trade_date, generated_at = excluded.generated_at, payload = excluded.payload
    WHERE excluded.trade_date > market_snapshot.trade_date OR
      (excluded.trade_date = market_snapshot.trade_date AND excluded.generated_at > market_snapshot.generated_at)
  `,
  )
    .bind(market.tradeDate, market.generatedAt, market.payload)
    .run();
  if (!write.success) throw new Error('Falha ao guardar o lote.');
  return privateResponse(null, { status: 204 });
}

export default {
  async fetch(request: Request, env: PrivateHostEnv): Promise<Response> {
    try {
      const url = new URL(request.url);
      if (url.protocol !== 'https:' || url.origin !== env.APP_ORIGIN) {
        return privateResponse('Endereço do Moat indisponível.', { status: 404 });
      }
      if (url.pathname === '/internal/market-yields') return await importMarket(request, env);
      const auth = authConfig(env, url.origin);
      if (!auth)
        return privateResponse('A hospedagem privada ainda não está configurada.', { status: 503 });

      if (request.method === 'GET' && url.pathname === '/auth/login') return await beginLogin(auth);
      if (request.method === 'GET' && url.pathname === '/auth/callback')
        return await completeLogin(request, url, auth);
      if (url.pathname === '/auth/logout') {
        if (request.method !== 'POST')
          return privateResponse(null, { status: 405, headers: { Allow: 'POST' } });
        if (request.headers.get('Origin') !== auth.origin)
          return privateResponse('Acesso negado.', { status: 403 });
        return redirect('/', cookie(sessionCookie, '', 0), cookie(oauthCookie, '', 0));
      }

      if (request.method !== 'GET' && request.method !== 'HEAD')
        return privateResponse(null, { status: 405, headers: { Allow: 'GET, HEAD' } });
      const authenticated = await hasSession(request, auth);
      if (url.pathname === '/__moat/market-yields.json') {
        if (!authenticated)
          return privateResponse(
            request.method === 'HEAD' ? null : 'Entre para acessar o lote de preços.',
            { status: 401 },
          );
        const record = await env.MARKET_DB.prepare(
          'SELECT payload FROM market_snapshot WHERE id = 1',
        ).first<{ payload: string }>();
        if (!record) return privateResponse(null, { status: 404 });
        return privateResponse(request.method === 'HEAD' ? null : record.payload, {
          headers: { 'Content-Type': 'application/json; charset=utf-8' },
        });
      }
      if (!authenticated)
        return privateResponse(request.method === 'HEAD' ? null : loginMarkup, {
          status: 401,
          headers: { 'Content-Type': 'text/html; charset=utf-8' },
        });

      const asset = await env.ASSETS.fetch(request);
      return privateResponse(
        asset.body,
        { status: asset.status, statusText: asset.statusText, headers: asset.headers },
        'same-origin',
      );
    } catch {
      return privateResponse(
        request.method === 'HEAD' ? null : 'Serviço privado temporariamente indisponível.',
        { status: 503 },
      );
    }
  },
};
