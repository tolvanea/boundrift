/** CONTRACT FILE. Official Riftbound engine data model (see memory-bank/design.md). Change only via the orchestrator. Internal ids are legacy identifiers; user-facing terminology is Riftbound. */
export type Seat = 0 | 1;
export type SiteIndex = 0 | 1;
export type Place = 'camp' | SiteIndex;
export type Order = 'kiln' | 'moss' | 'tide' | 'hush' | 'body' | 'order' | 'wayfarer'; // internal ids; wayfarer = colorless
export type WickOrder = Exclude<Order, 'wayfarer'>;
export type Keyword = 'guard' | 'lag' | 'roam' | 'eager' | 'fleeting' | 'bury' | 'charge' | 'brace' | 'wary'
  | 'omen' | 'forage' | 'snatch' | 'deft' | 'pounce' | 'singular';
/** Keyword -> value. Plain keywords have value 1; charge, brace, wary and forage add up. */
export type Keywords = Partial<Record<Keyword, number>>;
export type Speed = 'plain' | 'quick' | 'instant';

/** What must be picked. rite = a rite waiting on the stack; tool = any tool in play; mytool = one of yours that can be fitted; fallen = a unit card in your discard. */
export type TargetSpec = 'none' | 'ally' | 'enemy' | 'unit' | 'site' | 'location' | 'rite' | 'tool' | 'mytool' | 'fallen';
export type Target = { kind: 'unit'; uid: number } | { kind: 'site'; site: SiteIndex } | { kind: 'base'; seat: Seat } | { kind: 'item'; id: number }
  | { kind: 'tool'; uid: number } | { kind: 'card'; uid: number };
/** Energy and domain Power costs. */
export interface Fee { cost: number; marks: number }
/** The choices for one run of an effect. */
export interface Picks { mode?: number; targets?: Target[] }

export interface CardDef {
  id: string;               // kebab-case, stable
  name: string;
  order: Order;              // primary domain used by the UI; domains lists the full identity
  domains?: readonly WickOrder[]; // multi-domain cards; omitted for single-domain/colorless
  universalPower?: boolean;  // [A]: Power of any domain pays this card's printed cost
  type: 'unit' | 'rite' | 'tool'; // rite = spell, tool = gear/Equipment
  cost: number;             // Energy
  marks: number;            // domain Power (0 for colorless)
  power?: number;           // units: Might; gear: Might bonus while attached
  keywords?: Keywords;      // for tools: given to the bearer
  speed: Speed;
  fit?: Fee;                // tools that can be attached
  stir?: Fee;               // units: pay once to stir it for good
  echo?: Fee;               // rites: pay more to do it twice, with fresh choices
  ebb?: Fee;                // rites: may be played from your discard for this, then it is lost
  text: string;             // rules text, WITHOUT listing plain keywords ('' if vanilla)
  target: TargetSpec;       // rites: picked while playing; units: picked when Arrive goes on the stack
  also?: TargetSpec[];      // rites: further targets, all different
  upTo?: boolean;           // rites: the targets are optional
  repeatTargets?: boolean;  // rites: the same unit may be chosen for separate damage instances
  variableTargets?: 'units'; // rites: any number of units; allowGroup validates the whole set
  modes?: { text: string; target: TargetSpec }[]; // rites: choose one; replaces target
  may?: boolean;            // units: the trigger is optional
  keepsakeOf?: string;      // warden id: only in that warden's decks, 3 keepsakes in all
  companionOf?: string;     // warden id: may be that warden's companion
  motif: Motif;
  code?: string;             // official Riftbound collector number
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
  id: string; name: string; title: string; code?: string; orders: [WickOrder, WickOrder];
  power?: { name: string; cost: number; marks: number; speed: Speed; text: string; target: TargetSpec; chooseDomain?: boolean; adds?: 'spellPower' }; // exhausts the legend
  passive?: { name: string; text: string };
  motif: Motif;
}
export interface SiteDef { id: string; name: string; text: string; motif: Motif; code?: string }

export interface Deck {
  name: string; warden: string; // Champion Legend id
  companion: string;        // Chosen Champion id, counted in deck size and its name's copy limit
  cards: string[];          // card ids, repeated for copies
  wicks: Partial<Record<WickOrder, number>>; // rune domains, adds up to RULES.wicks
  sites: string[];          // 3 different Battlefield ids
}

export interface CardInst { uid: number; def: string }
export interface WickInst { uid: number; order: WickOrder; spent: boolean }
export interface ToolInst { uid: number; def: string; spent: boolean }
export interface UnitInst {
  uid: number; def: string; owner: Seat;
  power: number;            // printed + lasting changes other than the notch
  notch: number;            // Buff counters, +1 Might each; normally capped at one
  tempPower: number;        // this turn only
  tempFloor: number;        // printed minimum for temporary Might changes, usually 0
  damage: number;           // falls when damage >= effective power (and >= 1)
  keywords: Keywords;       // printed and lasting
  tempKeywords: Keywords;   // this turn only
  tools: ToolInst[];        // fitted
  spent: boolean;           // exhausted
  stirred: boolean;         // Empowered
  dazed: boolean;           // Stunned: assigns no combat damage this turn
}
export interface SiteState {
  def: string;
  holder: Seat | null;
  units: [UnitInst[], UnitInst[]];                 // by seat
  buried: { seat: Seat; card: CardInst; turn: number } | null; // facedown card and the turn it was Hidden
  scored: [boolean, boolean];                      // already paid this seat this turn
}

/** Something waiting on the Chain; the last one resolves first. */
export interface StackItem {
  id: number; seat: Seat;
  kind: 'rite' | 'power' | 'trigger' | 'fit' | 'stir';
  def: string;              // card, warden or site id
  source: number | null;    // uid of the card, unit or tool
  trigger?: TriggerName;
  place?: Place;            // where the source stood
  targets: Target[];
  onlyAt?: SiteIndex;       // played from buried: targets must be here
  mode?: number;
  domain?: WickOrder;       // a [C] resource choice made by a multi-domain legend
  again?: Picks;            // echo was paid: the second run
  ebbed?: boolean;          // played from the discard: lost afterwards
  value?: number;           // forage
  needs?: TargetSpec;       // a trigger still waiting for its target
  may?: boolean;            // a trigger its owner may still turn down
}
export type TriggerName = 'arrive' | 'lastLight' | 'dawn' | 'dusk' | 'take' | 'hold' | 'attack' | 'defend' | 'other'
  | 'omen' | 'forage' | 'fade' | 'snatch' | 'deft'; // from keywords; fade = fleeting

/** A decision the game waits for; `active` is the seat that must make it. */
export type Pending =
  | { kind: 'target'; seat: Seat; item: number }                                   // pick for a trigger on the stack
  | { kind: 'assign'; seat: Seat; site: SiteIndex; total: number }                 // order the enemies for clash damage
  | { kind: 'order'; seat: Seat; items: number[] }                                 // own triggers in `arriving`: which happens first
  | { kind: 'may'; seat: Seat; item: number }                                      // use this trigger?
  | { kind: 'omen'; seat: Seat; card?: CardInst }                                  // top card, shown to its owner only: keep or put under the deck
  | { kind: 'discard'; seat: Seat; remaining?: number; returnCard?: CardInst }      // choose; returnCard moves from Trash after the last discard
  | { kind: 'split'; seat: Seat; total: number; targets: number[] };               // divide damage, at least 1 each

/** mover acts first; `passes` counts passes in a row while nothing is waiting. */
export interface Standoff {
  site: SiteIndex; mover: Seat; focus: Seat; passes: number;
  clash: boolean;           // both sides have been here: attackers and defenders are set
  dividing: boolean;        // talking is over, damage is being divided
  struck: boolean;          // damage is dealt; once Last Lights are done the cairn changes hands
  acted: boolean;           // the focused player started the stack: the other one acts next
  met: number[];            // units that have already become attackers or defenders
}
/** Where the turn stands. Everything but 'day' moves on by itself once nothing is waiting. */
export type Step = 'dawn' | 'score' | 'kindle' | 'day' | 'dusk' | 'end';

export type Phase = 'mulligan' | 'day' | 'over';
export interface PlayerState {
  name: string; warden: string; wardenSpent: boolean;
  companion: CardInst | null;                      // set aside, playable; null once played
  deck: CardInst[]; hand: CardInst[]; discard: CardInst[];
  lost: CardInst[];                                // Banishment
  lore: number;                                    // XP; Level checks it and some effects spend it
  wickDeck: WickInst[]; wicks: WickInst[];
  camp: UnitInst[];                                // Base
  tools: ToolInst[];                               // unattached gear in Base
  embers: number;           // Energy
  glints: Record<WickOrder, number>; // unrestricted domain Power
  spellPower: Record<WickOrder, number>; // added Power restricted to playing spells
  light: number;            // score / points
  mulliganed: boolean;
  played: number;                                  // cards played this turn (chorus)
  once: string[];                                  // once-a-turn effects already used
}
export interface GameState {
  phase: Phase; step: Step; turn: number;                      // counts both players' turns, from 1
  turnSeat: Seat; first: Seat;
  active: Seat;                                    // who must act now
  passes: number;                                  // passes in a row while something waits
  stack: StackItem[]; pending: Pending | null;
  arriving: StackItem[];                           // triggers about to go on the stack
  standoff: Standoff | null; standoffs: SiteIndex[]; // running, and still to come
  assigned: [number[] | null, number[] | null];    // clash damage order chosen by each seat
  players: [PlayerState, PlayerState];
  sites: [SiteState, SiteState];
  winner: Seat | null;
  endReason: 'light' | 'concede' | 'timeout' | null;
  rng: number; nextUid: number;
}

type Shared = Pick<PlayerState, 'name' | 'warden' | 'wardenSpent' | 'companion' | 'discard' | 'lost' | 'lore' | 'wicks' | 'camp' | 'tools' | 'embers' | 'glints' | 'spellPower' | 'light' | 'mulliganed' | 'played' | 'once'>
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
  | { type: 'play'; card: number; place?: Place; mode?: number; targets?: Target[]; again?: Picks; eager?: boolean } // hand, companion, buried card or ebb rite; `again` pays echo
  | { type: 'bury'; card: number; site: SiteIndex; pay: WickOrder }
  | { type: 'move'; units: number[]; to: Place }
  | { type: 'power'; targets?: Target[]; domain?: WickOrder }
  | { type: 'fit'; tool: number; unit: number }                       // from camp or from another of your units
  | { type: 'stir'; unit: number }
  | { type: 'choose'; target: Target | null }                          // answers pending 'target'; null turns it down, when allowed
  | { type: 'answer'; yes: boolean }                                   // answers 'may', and 'omen' (yes = under the deck)
  | { type: 'order'; items: number[] }                                 // answers 'order': first happens first
  | { type: 'discard'; card: number }
  | { type: 'split'; amounts: number[] }                               // same order as pending.targets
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
  | { t: 'play'; seat: Seat; def: string; uid: number; place?: Place; from: 'hand' | 'companion' | 'buried' | 'discard' }
  | { t: 'bury'; seat: Seat; uid: number; site: SiteIndex }            // uid 0 when hidden from the viewer
  | { t: 'unearth'; seat: Seat; def: string; site: SiteIndex }         // buried card lost with its cairn
  | { t: 'stack'; item: StackItem }
  | { t: 'resolve'; id: number; def: string; fizzled?: boolean; declined?: boolean }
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
  | { t: 'discard'; seat: Seat; uid: number; def: string }
  | { t: 'omen'; seat: Seat; under: boolean }
  | { t: 'lore'; seat: Seat; amount: number; total: number }
  | { t: 'stir'; uid: number }
  | { t: 'toolLost'; seat: Seat; uid: number; def: string }
  | { t: 'lost'; uid: number; def: string; seat: Seat }                // a unit leaves the game
  | { t: 'death'; uid: number; def: string; seat: Seat; place: Place }
  | { t: 'bounce'; uid: number; def: string; seat: Seat }
  | { t: 'holder'; site: SiteIndex; seat: Seat | null }
  | { t: 'light'; seat: Seat; amount: number; why: 'take' | 'hold' | 'card' | 'reshuffle'; site?: SiteIndex; total: number }
  | { t: 'lightDenied'; seat: Seat; site: SiteIndex }                  // last light may not come from this take
  | { t: 'gameOver'; winner: Seat; reason: NonNullable<GameState['endReason']> };
