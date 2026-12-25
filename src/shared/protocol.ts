/** CONTRACT FILE. HTTP + WebSocket protocol between client and worker. */
import type { Action, Deck, GameEvent, PlayerView, Seat } from './types.ts';

/*
 * POST /api/rooms                 -> 200 { code }          create a friend room (code: 6 chars, [A-HJ-NP-Z2-9])
 * GET  /api/rooms/:code           -> 200 { exists, open }  open = a seat is free
 * GET  /api/rooms/:code/ws        -> WebSocket (match)
 * GET  /api/queue/ws              -> WebSocket (stranger matchmaking)
 * Friend link: <origin>/r/<CODE>  (SPA route)
 *
 * Identity: the client makes a random `token` (>= 16 chars, kept in localStorage) and sends it in `join`.
 * The same token rejoins the same seat. The server never reveals a token.
 */
export type ClientMsg =
  | { type: 'join'; token: string; name: string; deck: Deck }   // first message on a match socket
  | { type: 'action'; seq: number; action: Action }             // seq = last snapshot.seq seen; stale => rejected
  | { type: 'rematch' }
  | { type: 'emote'; id: EmoteId }
  | { type: 'leave' };                                          // leave for good (forfeits a running game)
export type EmoteId = 'hello' | 'nice' | 'hmm' | 'oops' | 'thanks';
export const EMOTES: Record<EmoteId, string> = { hello: 'Well met!', nice: 'Nicely done.', hmm: 'Hmm…', oops: 'Oops!', thanks: 'Good game.' };

export type ServerMsg =
  | { type: 'waiting'; code: string }                           // seated, opponent not here yet
  | { type: 'snapshot'; seq: number; view: PlayerView; events: GameEvent[]; deadline: number | null; now: number; foeOnline: boolean }
      // full state every time; events = what led here ([] on reconnect). deadline/now are server epoch ms.
  | { type: 'presence'; foeOnline: boolean }
  | { type: 'rematch'; seat: Seat }                             // this seat asked for a rematch
  | { type: 'emote'; seat: Seat; id: EmoteId }
  | { type: 'closed'; reason: 'expired' | 'foeLeft' | 'noShow' | 'replaced' } // noShow: matched stranger never came
  | { type: 'error'; code: 'full' | 'badDeck' | 'badMessage' | 'illegal' | 'stale' | 'notFound'; message: string };

/** Queue socket. Server sends `queued` on connect, then `matched`, then closes. */
export type QueueMsg = { type: 'queued'; waiting: number } | { type: 'matched'; code: string };

/** Text 'ping' is answered 'pong' through setWebSocketAutoResponse (no DO wake-up). Clients ping every 25 s. */
export const PING = 'ping';
export const PONG = 'pong';
export const LIMITS = { nameMax: 20, messageMax: 8192, turnMs: 75_000, mulliganMs: 60_000, noShowMs: 30_000, timeoutsToForfeit: 3, roomIdleMs: 24 * 3600_000, finishedMs: 3600_000 };
