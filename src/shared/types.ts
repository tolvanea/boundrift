/** CONTRACT FILE. Rules engine data model. Change only via the orchestrator (see AGENTS.md). */
export type Seat = 0 | 1;
export type SiteIndex = 0 | 1 | 2;
export type Order = 'kiln' | 'moss' | 'tide' | 'hush' | 'wayfarer'; // wayfarer = neutral
export type Keyword = 'guard' | 'swift' | 'ward' | 'pierce' | 'regrow';

/** What the player must pick when playing a card / using a power. */
export type TargetSpec = 'none' | 'ally' | 'enemy' | 'unit' | 'site';
export type Target = { kind: 'unit'; uid: number } | { kind: 'site'; site: SiteIndex };

export interface CardDef {
  id: string;               // kebab-case, stable
  name: string;
  order: Order;
  type: 'unit' | 'rite';    // rite = one-shot spell
  cost: number;
  power?: number;           // units
  health?: number;          // units
  keywords?: Keyword[];
  text: string;             // rules text, WITHOUT listing plain keywords ('' if vanilla)
  target: TargetSpec;       // for units: target of the Arrive effect
  /** if true, unit with a target may be played without one when no legal target exists (always true for units) */
  motif: Motif;             // drawn by the client
  token?: boolean;          // not collectible
}
/** Client owns an original SVG drawing for each motif. */
export type Motif =
  | 'flame' | 'hammer' | 'anvil' | 'kilnpot' | 'spark' | 'smoke'
  | 'leaf' | 'stag' | 'root' | 'mushroom' | 'acorn' | 'bear'
  | 'wave' | 'heron' | 'boat' | 'fish' | 'shell' | 'rain'
  | 'moth' | 'bell' | 'mask' | 'veil' | 'candle' | 'crow'
  | 'lantern' | 'stone' | 'boot' | 'shield' | 'spear' | 'hound' | 'eye' | 'scroll';

export interface WardenDef {
  id: string; name: string; title: string; order: Exclude<Order, 'wayfarer'>;
  power: { name: string; cost: number; text: string; target: TargetSpec }; // usable once per round
  passive: { name: string; text: string };
  motif: Motif;
}
export interface SiteDef { id: string; name: string; text: string; motif: Motif }

export interface Deck { name: string; warden: string; cards: string[] } // card ids, repeated for copies

export interface CardInst { uid: number; def: string }
export interface UnitInst {
  uid: number; def: string; owner: Seat;
  power: number;            // current, incl. permanent buffs
  tempPower: number;        // extra this round only (effective power = max(0, power + tempPower))
  health: number; maxHealth: number;
  keywords: Keyword[];      // current keywords
  wardUp: boolean;          // ward still unspent
  moved: boolean;           // already moved this round
  arrived: boolean;         // entered play this round
}
export interface SiteState { def: string; units: [UnitInst[], UnitInst[]] } // by seat; index 0 = front
export type Phase = 'mulligan' | 'action' | 'over';

export interface PlayerState {
  name: string; warden: string;
  deck: CardInst[]; hand: CardInst[]; discard: CardInst[];
  embers: number; light: number;
  powerUsed: boolean; mulliganed: boolean;
}
export interface GameState {
  phase: Phase; round: number;
  active: Seat;             // who may act now (action phase)
  first: Seat;              // holds initiative this round
  passes: number;           // consecutive passes
  players: [PlayerState, PlayerState];
  sites: [SiteState, SiteState, SiteState];
  winner: Seat | 'draw' | null;
  endReason: 'light' | 'rounds' | 'concede' | 'timeout' | null;
  rng: number; nextUid: number;
}

/** What one player is allowed to know. `me`/`foe` are relative; `sites[].units` stay indexed by absolute seat. */
export interface PlayerView {
  seat: Seat; phase: Phase; round: number; active: Seat; first: Seat; passes: number;
  me: { name: string; warden: string; hand: CardInst[]; deckCount: number; discard: CardInst[]; embers: number; light: number; powerUsed: boolean; mulliganed: boolean };
  foe: { name: string; warden: string; handCount: number; deckCount: number; discard: CardInst[]; embers: number; light: number; powerUsed: boolean; mulliganed: boolean };
  sites: [SiteState, SiteState, SiteState];
  winner: Seat | 'draw' | null;
  endReason: GameState['endReason'];
}

export type Action =
  | { type: 'mulligan'; cards: number[] }                       // uids to replace, may be []
  | { type: 'play'; card: number; site?: SiteIndex; target?: Target } // site required for units
  | { type: 'move'; unit: number; to: SiteIndex }
  | { type: 'power'; target?: Target }
  | { type: 'pass' }
  | { type: 'concede' };

/** Ordered log of what happened; the client animates these. */
export type GameEvent =
  | { t: 'roundStart'; round: number; first: Seat; lightValue: number }
  | { t: 'draw'; seat: Seat; card: CardInst | null }            // null when hidden from the viewer
  | { t: 'burn'; seat: Seat; def: string }                      // hand full, card discarded
  | { t: 'play'; seat: Seat; def: string; uid: number; site?: SiteIndex; target?: Target }
  | { t: 'summon'; seat: Seat; unit: UnitInst; site: SiteIndex }
  | { t: 'move'; seat: Seat; uid: number; from: SiteIndex; to: SiteIndex }
  | { t: 'power'; seat: Seat; warden: string; target?: Target }
  | { t: 'pass'; seat: Seat; auto?: boolean }
  | { t: 'clashStart'; site: SiteIndex }
  | { t: 'damage'; uid: number; amount: number; health: number }
  | { t: 'wardBreak'; uid: number }
  | { t: 'heal'; uid: number; amount: number; health: number }
  | { t: 'buff'; uid: number; power: number; health: number; temp?: boolean }
  | { t: 'keyword'; uid: number; keyword: Keyword }
  | { t: 'death'; uid: number; def: string; seat: Seat; site: SiteIndex }
  | { t: 'bounce'; uid: number; def: string; seat: Seat }       // returned to hand
  | { t: 'embers'; seat: Seat; amount: number }
  | { t: 'light'; seat: Seat; amount: number; site?: SiteIndex; total: number }
  | { t: 'gameOver'; winner: Seat | 'draw'; reason: NonNullable<GameState['endReason']> };
