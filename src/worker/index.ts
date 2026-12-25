import type { Env } from './env.ts';
import { CODE_RE, originAllowed, randomCode } from './validate.ts';

export { MatchRoom } from './match.ts';
export { Lobby } from './lobby.ts';

const LOCAL_HOST = /^(localhost|127\.0\.0\.1|\[::1\])$/;
const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  Response.json(body, { status, headers: { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', ...headers } });
const fail = (status: number, error: string, headers?: Record<string, string>) => json({ error }, status, headers);

async function api(request: Request, env: Env, path: string): Promise<Response> {
  const isUpgrade = request.headers.get('upgrade')?.toLowerCase() === 'websocket';
  const originOk = () => originAllowed(request.headers.get('origin'), request.url);

  // No visitor address means a local request, which is not limited.
  const visitor = request.headers.get('cf-connecting-ip');
  if (visitor && !LOCAL_HOST.test(new URL(request.url).hostname) && env.LIMITER && !(await env.LIMITER.limit({ key: visitor })).success) {
    return fail(429, 'Too many requests, wait a minute', { 'retry-after': '60' });
  }

  if (path === '/api/rooms') {
    if (request.method !== 'POST') return fail(405, 'Use POST', { allow: 'POST' });
    if (!originOk()) return fail(403, 'Origin not allowed');
    for (let attempt = 0; attempt < 5; attempt++) {
      const code = randomCode();
      if (await env.MATCH.get(env.MATCH.idFromName(code)).create(code, 'friend')) return json({ code });
    }
    return fail(503, 'Could not create a room, try again');
  }

  if (path === '/api/queue/ws') {
    if (request.method !== 'GET') return fail(405, 'Use GET', { allow: 'GET' });
    if (!isUpgrade) return fail(426, 'WebSocket upgrade required', { upgrade: 'websocket' });
    if (!originOk()) return fail(403, 'Origin not allowed');
    return env.LOBBY.get(env.LOBBY.idFromName('global')).fetch(request);
  }

  const room = /^\/api\/rooms\/([^/]+)(\/ws)?$/.exec(path);
  if (room) {
    if (request.method !== 'GET') return fail(405, 'Use GET', { allow: 'GET' });
    const code = room[1].toUpperCase();
    const valid = CODE_RE.test(code); // malformed codes never reach a Durable Object
    if (!room[2]) return json(valid ? await env.MATCH.get(env.MATCH.idFromName(code)).info() : { exists: false, open: false });
    if (!isUpgrade) return fail(426, 'WebSocket upgrade required', { upgrade: 'websocket' });
    if (!originOk()) return fail(403, 'Origin not allowed');
    if (!valid) return fail(404, 'No such room');
    return env.MATCH.get(env.MATCH.idFromName(code)).fetch(request);
  }
  return fail(404, 'Not found');
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const path = new URL(request.url).pathname;
    if (path !== '/api' && !path.startsWith('/api/')) return env.ASSETS.fetch(request);
    try {
      return await api(request, env, path);
    } catch (e) {
      console.error('api error', path.replace(/\/rooms\/[^/]+/, '/rooms/*'), e instanceof Error ? e.message : 'unknown');
      return fail(500, 'Server error, try again');
    }
  },
};
