import type { Action, GameEvent, PlayerView, Seat } from '../../shared/types.ts';
import type { EmoteId, ServerMsg } from '../../shared/protocol.ts';

export type NetStatus = 'connecting' | 'online' | 'reconnecting' | 'closed';
export type ConnEvent = ServerMsg | { type: 'status'; status: NetStatus };
export type Snapshot = Extract<ServerMsg, { type: 'snapshot' }>;

/** The match screen talks only to this, so online and practice games behave the same. */
export interface MatchConnection {
  readonly kind: 'online' | 'practice';
  /** Replays the latest state to a new listener. */
  subscribe(f: (e: ConnEvent) => void): () => void;
  action(a: Action): void;
  rematch(): void;
  emote(id: EmoteId): void;
  /** Leaves for good; forfeits a running game. */
  leave(): void;
  /** Drops the connection without forfeiting. */
  dispose(): void;
}
export type { Action, GameEvent, PlayerView, Seat, EmoteId };
