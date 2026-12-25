/** CONTRACT FILE. Rules engine data model (rules v2, see memory-bank/design.md). Change only via the orchestrator. */
export type Seat = 0 | 1;
export type SiteIndex = 0 | 1;
export type Place = 'camp' | SiteIndex;
export type Order = 'kiln' | 'moss' | 'tide' | 'hush' | 'wayfarer'; // wayfarer = neutral
export type WickOrder = Exclude<Order, 'wayfarer'>;
export type Keyword = 'guard' | 'lag' | 'roam' | 'eager' | 'fleeting' | 'bury' | 'charge' | 'brace' | 'wary';
/** Keyword -> value. Plain keywords have value 1; charge, brace and wary add up. */
export type Keywords = Partial<Record<Keyword, number>>;
export type Speed = 'plain' | 'quick' | 'instant';

/** What must be picked. `rite` = a rite waiting on the stack. */
export type TargetSpec = 'none' | 'ally' | 'enemy' | 'unit' | 'site' | 'rite';
export type Target = { kind: 'unit'; uid: number } | { kind: 'site'; site: SiteIndex } | { kind: 'item'; id: number };

export interface CardDef {
  id: string;               // kebab-case, stable
  name: string;
  order: Order;
  type: 'unit' | 'rite' | 'tool';
  cost: number;             // embers
  marks: number;            // glints of the card's own order (always 0 for wayfarer)
  power?: number;           // units; for tools the bonus given while fitted
  keywords?: Keywords;      // for tools: given to the bearer
  speed: Speed;
  fit?: { cost: number; marks: number }; // tools that can be attached
  text: string;             // rules text, WITHOUT listing plain keywords ('' if vanilla)
  target: TargetSpec;       // rites: picked while playing; units: picked when Arrive goes on the stack
  companionOf?: string;     // warden id: may be that warden's companion
  motif: Motif;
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
  id: string; name: string; title: string; orders: [WickOrder, WickOrder];
  power: { name: string; cost: number; marks: number; speed: Speed; text: string; target: TargetSpec }; // spends the warden
  passive: { name: string; text: string };
  motif: Motif;
}
export interface SiteDef { id: string; name: string; text: string; motif: Motif }

export interface Deck {
  name: string; warden: string;
  companion: string;        // card id, not repeated in `cards`; counts towards its copy limit and the deck size
  cards: string[];          // card ids, repeated for copies
  wicks: Partial<Record<WickOrder, number>>; // adds up to RULES.wicks
  sites: string[];          // 3 different site ids
}

export interface CardInst { uid: number; def: string }
export interface WickInst { uid: number; order: WickOrder; spent: boolean }
export interface ToolInst { uid: number; def: string; spent: boolean }
export interface UnitInst {
  uid: number; def: string; owner: Seat;
  power: number;            // printed + lasting changes other than the notch
  notch: boolean;           // +1 power, at most one
  tempPower: number;        // this turn only
  damage: number;           // falls when damage >= effective power (and >= 1)
  keywords: Keywords;       // printed and lasting
  tempKeywords: Keywords;   // this turn only
  tools: ToolInst[];        // fitted
  spent: boolean;
  dazed: boolean;           // deals no clash damage this turn
}
export interface SiteState {
  def: string;
  holder: Seat | null;
  units: [UnitInst[], UnitInst[]];                 // by seat
  buried: { seat: Seat; card: CardInst; turn: number } | null; // turn it was buried
  scored: [boolean, boolean];                      // already paid this seat this turn
}

/** Something waiting on the stack; the last one resolves first. */
export interface StackItem {
  id: number; seat: Seat;
  kind: 'rite' | 'power' | 'trigger';
  def: string;              // card, warden or site id
  source: number | null;    // uid of the card or unit
  trigger?: TriggerName;
  place?: Place;            // where the source stood
  targets: Target[];
  onlyAt?: SiteIndex;       // played from buried: targets must be here
  needs?: TargetSpec;       // a trigger still waiting for its target
}
export type TriggerName = 'arrive' | 'lastLight' | 'dawn' | 'dusk' | 'take' | 'hold' | 'attack' | 'defend' | 'other';

/** A decision the game waits for; `active` is the seat that must make it. */
export type Pending =
  | { kind: 'target'; seat: Seat; item: number }                                   // pick for a trigger on the stack
  | { kind: 'assign'; seat: Seat; site: SiteIndex; total: number };                // order the enemies for clash damage

/** mover acts first; `passes` counts passes in a row while nothing is waiting. */
export interface Standoff {
  site: SiteIndex; mover: Seat; focus: Seat; passes: number;
  clash: boolean;           // both sides have been here: attackers and defenders are set
  dividing: boolean;        // talking is over, damage is being divided
}
/** Where the turn stands. Everything but 'day' moves on by itself once nothing is waiting. */
export type Step = 'dawn' | 'score' | 'kindle' | 'day' | 'dusk' | 'end';

export type Phase = 'mulligan' | 'day' | 'over';
export interface PlayerState {
  name: string; warden: string; wardenSpent: boolean;
  companion: CardInst | null;                      // set aside, playable; null once played
  deck: CardInst[]; hand: CardInst[]; discard: CardInst[];
  wickDeck: WickInst[]; wicks: WickInst[];
  camp: UnitInst[]; tools: ToolInst[];             // unfitted tools
  embers: number; glints: Record<WickOrder, number>;
  light: number; mulliganed: boolean;
  played: number;                                  // cards played this turn (chorus)
  once: string[];                                  // once-a-turn effects already used
}
export interface GameState {
  phase: Phase; step: Step; turn: number;                      // counts both players' turns, from 1
  turnSeat: Seat; first: Seat;
  active: Seat;                                    // who must act now
  passes: number;                                  // passes in a row while something waits
  stack: StackItem[]; pending: Pending | null;
  standoff: Standoff | null; standoffs: SiteIndex[]; // running, and still to come
  assigned: [number[] | null, number[] | null];    // clash damage order chosen by each seat
  players: [PlayerState, PlayerState];
  sites: [SiteState, SiteState];
  winner: Seat | null;
  endReason: 'light' | 'concede' | 'timeout' | null;
  rng: number; nextUid: number;
}

type Shared = Pick<PlayerState, 'name' | 'warden' | 'wardenSpent' | 'companion' | 'discard' | 'wicks' | 'camp' | 'tools' | 'embers' | 'glints' | 'light' | 'mulliganed' | 'played' | 'once'>
  & { deckCount: number; wickDeckCount: number };
/** A buried card's identity is known to its owner only. */
export type SiteView = Omit<SiteState, 'buried'> & { buried: { seat: Seat; card: CardInst | null; turn: number } | null };
/** What one player is allowed to know. `me`/`foe` are relative; everything indexed by seat stays absolute. */
export interface PlayerView extends Omit<GameState, 'players' | 'sites' | 'rng' | 'nextUid'> {
  seat: Seat;
  me: Shared & { hand: CardInst[] };
  foe: Shared & { handCount: number };
  sites: [SiteView, SiteView];
}

export type Action =
  | { type: 'mulligan'; cards: number[] }                              // at most RULES.mulliganMax uids
  | { type: 'wick'; wick: number; give: 'ember' | 'glint' }            // allowed whenever you may act
  | { type: 'play'; card: number; place?: Place; targets?: Target[]; eager?: boolean } // hand, companion or buried card
  | { type: 'bury'; card: number; site: SiteIndex; pay: WickOrder }
  | { type: 'move'; units: number[]; to: Place }
  | { type: 'power'; targets?: Target[] }
  | { type: 'fit'; tool: number; unit: number }
  | { type: 'choose'; target: Target | null }                          // answers pending 'target'; null only if none is legal
  | { type: 'assign'; order: number[] }                                // answers pending 'assign'
  | { type: 'pass' }                                                   // stack or standoff
  | { type: 'endTurn' }
  | { type: 'concede' };

/** Ordered log of what happened; the client animates these. */
export type GameEvent =
  | { t: 'turnStart'; turn: number; seat: Seat }
  | { t: 'kindle'; seat: Seat; wicks: WickInst[] }
  | { t: 'wick'; seat: Seat; uid: number; give: 'ember' | 'glint'; order: WickOrder }
  | { t: 'draw'; seat: Seat; card: CardInst | null }                   // null when hidden from the viewer
  | { t: 'reshuffle'; seat: Seat }                                     // empty deck: discard shuffled in
  | { t: 'play'; seat: Seat; def: string; uid: number; place?: Place; from: 'hand' | 'companion' | 'buried' }
  | { t: 'bury'; seat: Seat; uid: number; site: SiteIndex }
  | { t: 'unearth'; seat: Seat; def: string; site: SiteIndex }         // buried card lost with its cairn
  | { t: 'stack'; item: StackItem }
  | { t: 'resolve'; id: number; def: string; fizzled?: boolean }
  | { t: 'summon'; seat: Seat; unit: UnitInst; place: Place }
  | { t: 'tool'; seat: Seat; tool: ToolInst; unit: number | null }     // arrives at camp, or fitted to a unit
  | { t: 'move'; seat: Seat; uids: number[]; to: Place; recall?: boolean }
  | { t: 'ready' | 'spend'; uid: number }
  | { t: 'pass'; seat: Seat; auto?: boolean }
  | { t: 'standoff'; site: SiteIndex; mover: Seat }
  | { t: 'clash'; site: SiteIndex; attack: number; defend: number }
  | { t: 'damage'; uid: number; amount: number }
  | { t: 'heal' }                                                      // all damage is gone
  | { t: 'buff'; uid: number; power: number; temp?: boolean; notch?: boolean }
  | { t: 'keyword'; uid: number; keyword: Keyword; value: number }
  | { t: 'daze'; uid: number }
  | { t: 'death'; uid: number; def: string; seat: Seat; place: Place }
  | { t: 'bounce'; uid: number; def: string; seat: Seat }
  | { t: 'holder'; site: SiteIndex; seat: Seat | null }
  | { t: 'light'; seat: Seat; amount: number; why: 'take' | 'hold' | 'card' | 'reshuffle'; site?: SiteIndex; total: number }
  | { t: 'lightDenied'; seat: Seat; site: SiteIndex }                  // last light may not come from this take
  | { t: 'gameOver'; winner: Seat; reason: NonNullable<GameState['endReason']> };
