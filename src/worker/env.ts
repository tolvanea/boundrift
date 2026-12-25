import type { MatchRoom } from './match.ts';
import type { Lobby } from './lobby.ts';

export interface Env {
  ASSETS: Fetcher;
  MATCH: DurableObjectNamespace<MatchRoom>;
  LOBBY: DurableObjectNamespace<Lobby>;
  LIMITER?: RateLimit;
  /** Tests only (`wrangler dev --var TEST_TURN_MS:300`): shortens turn, mulligan and no-show clocks. */
  TEST_TURN_MS?: string;
}

/** WebSocket close codes. 4xxx mean "do not reconnect"; the reason is also sent as a message first. */
export const CLOSE = { normal: 1000, policy: 1008, tooBig: 1009, retry: 1011, ended: 4000, refused: 4003, notFound: 4004 } as const;

/** A 101 response. DOM and Workers typings disagree about `webSocket`, hence the cast. */
export function upgradeResponse(client: WebSocket): Response {
  return new Response(null, { status: 101, webSocket: client } as ResponseInit);
}

/** Finishes the closing handshake a player started. Without it their socket hangs until this object goes idle. */
export function answerClose(ws: WebSocket, code: number): void {
  const sendable = code === 1000 || (code >= 3000 && code <= 4999); // the rest are reserved or may not be sent
  try { ws.close(sendable ? code : CLOSE.normal); } catch { /* already closed */ }
}
