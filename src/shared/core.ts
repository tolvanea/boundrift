/** Mutable working copy of a game plus the primitives card effects are built from. Internal to the engine. */
import { CARD } from './cards.ts';
import { FX, SITE_FX, WARDEN_FX } from './effects.ts';
import { RULES } from './rules.ts';
import type { CardInst, GameEvent, GameState, Keyword, PlayerState, Seat, SiteIndex, SiteState, UnitInst } from './types.ts';

export const other = (s: Seat): Seat => (s === 0 ? 1 : 0);
export const SITES3: readonly SiteIndex[] = [0, 1, 2];
export const effectivePower = (u: UnitInst): number => Math.max(0, u.power + u.tempPower);
export function lightValue(round: number): number {
  let v = 0;
  for (const s of RULES.lightByRound) if (round >= s.from) v = s.value;
  return v;
}

/** Unit objects are copied; CardInst and keyword arrays are shared because nothing ever mutates them. */
const copyUnit = (u: UnitInst): UnitInst => ({ ...u });
const copyPlayer = (p: PlayerState): PlayerState => ({ ...p, deck: p.deck.slice(), hand: p.hand.slice(), discard: p.discard.slice() });
export const copySite = (s: SiteState): SiteState => ({ def: s.def, units: [s.units[0].map(copyUnit), s.units[1].map(copyUnit)] });
export const cloneState = (s: GameState): GameState => ({
  ...s,
  players: [copyPlayer(s.players[0]), copyPlayer(s.players[1])],
  sites: [copySite(s.sites[0]), copySite(s.sites[1]), copySite(s.sites[2])],
});

export function findUnit(s: { sites: readonly SiteState[] }, uid: number): { unit: UnitInst; site: SiteIndex } | null {
  for (const site of SITES3) for (const row of s.sites[site].units) for (const unit of row) if (unit.uid === uid) return { unit, site };
  return null;
}

/** Order in which `row` is struck: guards first, then front to back; pierce goes back to front and ignores guard. */
function strikeOrder(row: UnitInst[], pierce: boolean): UnitInst[] {
  if (pierce) return row.slice().reverse();
  return [...row.filter((u) => u.keywords.includes('guard')), ...row.filter((u) => !u.keywords.includes('guard'))];
}

export class Game {
  s: GameState;
  events: GameEvent[] = [];
  private queue: (() => void)[] = [];
  private fired = 0;
  /** `s` is owned and mutated by this object: pass a clone. */
  constructor(s: GameState) { this.s = s; }

  // ---- rng and cards
  random(): number {
    this.s.rng = (this.s.rng + 0x6d2b79f5) >>> 0;
    let t = this.s.rng;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  shuffle<T>(a: T[]): void {
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(this.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
  }
  draw(seat: Seat, n: number): void {
    const p = this.s.players[seat];
    for (let i = 0; i < n; i++) {
      const card = p.deck.shift();
      if (!card) return;
      if (p.hand.length >= RULES.handMax) {
        p.discard.push(card);
        this.events.push({ t: 'burn', seat, def: card.def });
      } else {
        p.hand.push(card);
        this.events.push({ t: 'draw', seat, card });
      }
    }
  }
  embers(seat: Seat, n: number): void {
    this.s.players[seat].embers += n;
    this.events.push({ t: 'embers', seat, amount: n });
  }
  light(seat: Seat, n: number, site?: SiteIndex): void {
    const p = this.s.players[seat];
    p.light += n;
    this.events.push({ t: 'light', seat, amount: n, ...(site === undefined ? {} : { site }), total: p.light });
  }
  behind(seat: Seat): boolean { return this.s.players[seat].light < this.s.players[other(seat)].light; }

  // ---- reading the board
  row(site: SiteIndex, seat: Seat): UnitInst[] { return this.s.sites[site].units[seat]; }
  /** Front living unit: the target of every "front enemy" effect. */
  front(site: SiteIndex, seat: Seat): UnitInst | undefined { return this.row(site, seat).find((u) => u.health > 0); }
  siteOf(u: UnitInst): SiteIndex | null {
    for (const i of SITES3) if (this.row(i, u.owner).includes(u)) return i;
    return null;
  }
  hasRoom(site: SiteIndex, seat: Seat): boolean { return this.row(site, seat).length < RULES.siteSlots; }
  /** Living units, sites left to right, initiative holder's side first, front to back. */
  all(): { u: UnitInst; site: SiteIndex }[] {
    const out: { u: UnitInst; site: SiteIndex }[] = [];
    for (const site of SITES3) for (const seat of [this.s.first, other(this.s.first)]) for (const u of this.row(site, seat)) if (u.health > 0) out.push({ u, site });
    return out;
  }
  allies(seat: Seat): UnitInst[] { return SITES3.flatMap((i) => this.row(i, seat).filter((u) => u.health > 0)); }

  // ---- triggers
  later(fn: () => void): void { this.queue.push(fn); }
  /** Bury the dead and run queued triggers until the board is quiet. */
  settle(): void {
    for (;;) {
      this.bury();
      const next = this.queue.shift();
      if (!next) return;
      if (++this.fired > RULES.triggerCap) { this.queue.length = 0; return; }
      next();
    }
  }
  private bury(): void {
    const dead = SITES3.flatMap((site) => [this.s.first, other(this.s.first)].flatMap((seat) => this.row(site, seat).filter((u) => u.health <= 0).map((u) => ({ u, site }))));
    if (!dead.length) return;
    for (const site of SITES3) for (const seat of [0, 1] as const) this.s.sites[site].units[seat] = this.row(site, seat).filter((u) => u.health > 0);
    for (const { u, site } of dead) {
      if (!CARD[u.def].token) this.s.players[u.owner].discard.push({ uid: u.uid, def: u.def });
      this.events.push({ t: 'death', uid: u.uid, def: u.def, seat: u.owner, site });
    }
    for (const { u, site } of dead) {
      const last = FX[u.def]?.lastLight;
      if (last) this.later(() => last(this, u, site));
      const place = SITE_FX[this.s.sites[site].def]?.death;
      if (place) this.later(() => place(this, u, site));
      const warden = WARDEN_FX[this.s.players[u.owner].warden]?.allyDeath;
      if (warden) this.later(() => warden(this, u, site));
      for (const w of this.all()) {
        const see = FX[w.u.def]?.seeDeath;
        if (see) this.later(() => { if (this.siteOf(w.u) !== null) see(this, w.u, u, site); });
      }
    }
  }

  // ---- changing units
  damage(u: UnitInst | undefined, n: number): void {
    if (!u || n <= 0 || u.health <= 0) return;
    if (!this.hit(u, n) || u.health <= 0) return;
    // this path is never used by clash strikes, so it is always "outside a clash"
    const fx = FX[u.def]?.hurt;
    const warden = WARDEN_FX[this.s.players[u.owner].warden]?.allyHurt;
    this.later(() => {
      const site = this.siteOf(u);
      if (site === null || u.health <= 0) return;
      warden?.(this, u, site);
      fx?.(this, u, site);
    });
  }
  /** Raw damage without triggers. False when ward ate it. */
  private hit(u: UnitInst, n: number): boolean {
    if (u.wardUp) {
      u.wardUp = false;
      u.keywords = u.keywords.filter((k) => k !== 'ward');
      this.events.push({ t: 'wardBreak', uid: u.uid });
      return false;
    }
    const amount = Math.min(n, u.health);
    u.health -= amount;
    this.events.push({ t: 'damage', uid: u.uid, amount, health: u.health });
    return true;
  }
  heal(u: UnitInst, n: number): void {
    const amount = Math.min(n, u.maxHealth - u.health);
    if (amount <= 0 || u.health <= 0) return;
    u.health += amount;
    this.events.push({ t: 'heal', uid: u.uid, amount, health: u.health });
  }
  buff(u: UnitInst, power: number, health = 0): void {
    if (u.health <= 0) return;
    u.power += power; u.maxHealth += health; u.health += health;
    this.events.push({ t: 'buff', uid: u.uid, power, health });
  }
  temp(u: UnitInst | undefined, power: number): void {
    if (!u || u.health <= 0 || !power) return;
    u.tempPower += power;
    this.events.push({ t: 'buff', uid: u.uid, power, health: 0, temp: true });
  }
  keyword(u: UnitInst, k: Keyword): void {
    if (k === 'ward') u.wardUp = true;
    if (!u.keywords.includes(k)) u.keywords = [...u.keywords, k];
    this.events.push({ t: 'keyword', uid: u.uid, keyword: k });
  }
  destroy(u: UnitInst): void { u.health = 0; }

  /** Puts a unit at the back of the line. Null when the site is full. */
  place(seat: Seat, card: CardInst, site: SiteIndex): UnitInst | null {
    if (!this.hasRoom(site, seat)) return null;
    const def = CARD[card.def], keywords = def.keywords ?? [];
    const u: UnitInst = {
      uid: card.uid, def: def.id, owner: seat, power: def.power ?? 0, tempPower: 0, health: def.health ?? 1, maxHealth: def.health ?? 1,
      keywords, wardUp: keywords.includes('ward'), moved: false, arrived: true,
    };
    this.row(site, seat).push(u);
    this.events.push({ t: 'summon', seat, unit: { ...u, keywords: [...keywords] }, site });
    return u;
  }
  summonToken(seat: Seat, def: string, site: SiteIndex): void {
    if (this.hasRoom(site, seat)) this.place(seat, { uid: this.s.nextUid++, def }, site);
  }
  bounce(u: UnitInst): void {
    const site = this.siteOf(u);
    if (site === null) return;
    const p = this.s.players[u.owner];
    this.s.sites[site].units[u.owner] = this.row(site, u.owner).filter((x) => x !== u);
    this.events.push({ t: 'bounce', uid: u.uid, def: u.def, seat: u.owner });
    if (CARD[u.def].token) return; // tokens fade instead of entering a hand
    const card = { uid: u.uid, def: u.def };
    if (p.hand.length < RULES.handMax) p.hand.push(card);
    else {
      p.discard.push(card);
      this.events.push({ t: 'burn', seat: u.owner, def: u.def });
    }
  }
  move(u: UnitInst, to: SiteIndex): void {
    const from = this.siteOf(u);
    if (from === null || from === to || !this.hasRoom(to, u.owner)) return;
    this.s.sites[from].units[u.owner] = this.row(from, u.owner).filter((x) => x !== u);
    this.row(to, u.owner).push(u);
    this.events.push({ t: 'move', seat: u.owner, uid: u.uid, from, to });
    SITE_FX[this.s.sites[to].def]?.moveIn?.(this, u, to);
    WARDEN_FX[this.s.players[u.owner].warden]?.allyMove?.(this, u, to);
    for (const w of this.row(to, u.owner)) if (w !== u) FX[w.def]?.allyMovesHere?.(this, w, u);
    FX[u.def]?.moved?.(this, u, from, to);
  }

  // ---- end of round
  /** Dusk triggers and all three clashes. Leaves the survivors on the board. */
  dusk(): void {
    for (const site of SITES3) SITE_FX[this.s.sites[site].def]?.dusk?.(this, site);
    this.settle();
    for (const { u } of this.all()) {
      const site = this.siteOf(u), fx = FX[u.def]?.dusk;
      if (!fx || site === null) continue;
      fx(this, u, site);
      this.settle();
    }
    for (const site of SITES3) this.clash(site);
  }
  private clash(site: SiteIndex): void {
    const [a, b] = this.s.sites[site].units;
    if (!a.length || !b.length) return;
    this.events.push({ t: 'clashStart', site });
    // both sides strike with the power they had before the clash; health falls only on the other side, so order is fair
    this.strike(a, b);
    this.strike(b, a);
    this.settle();
  }
  private strike(from: UnitInst[], to: UnitInst[]): void {
    for (const u of from) {
      let left = effectivePower(u);
      for (const v of strikeOrder(to, u.keywords.includes('pierce'))) {
        if (left <= 0) break;
        if (v.health <= 0) continue;
        const before = v.health;
        if (!this.hit(v, left)) break; // ward swallows the whole strike
        left -= before - v.health;
      }
    }
  }
  sitePower(site: SiteIndex, seat: Seat): number { return this.row(site, seat).reduce((n, u) => n + effectivePower(u), 0); }
  holder(site: SiteIndex): Seat | null {
    const a = this.sitePower(site, 0), b = this.sitePower(site, 1);
    return a === b ? null : a > b ? 0 : 1;
  }
  holdSites(): void {
    const value = lightValue(this.s.round);
    for (const site of SITES3) {
      const seat = this.holder(site);
      if (seat === null) continue;
      this.light(seat, value, site);
      SITE_FX[this.s.sites[site].def]?.hold?.(this, seat, site);
      for (const u of this.row(site, seat).slice()) FX[u.def]?.hold?.(this, u, site);
      this.settle();
    }
  }
  end(winner: Seat | 'draw', reason: NonNullable<GameState['endReason']>): void {
    this.s.phase = 'over'; this.s.winner = winner; this.s.endReason = reason;
    this.events.push({ t: 'gameOver', winner, reason });
  }
  /** Dusk, light, victory check and, if the game goes on, the next dawn. */
  endDay(): void {
    this.dusk();
    this.holdSites();
    const [a, b] = [this.s.players[0].light, this.s.players[1].light];
    const lead: Seat | 'draw' = a === b ? 'draw' : a > b ? 0 : 1;
    if (Math.max(a, b) >= RULES.lightToWin && lead !== 'draw') return this.end(lead, 'light');
    if (this.s.round >= RULES.lastRound) return this.end(lead, 'rounds');
    this.s.first = other(this.s.first);
    this.dawn();
  }
  dawn(): void {
    const s = this.s;
    s.round++; s.phase = 'action'; s.active = s.first; s.passes = 0;
    this.events.push({ t: 'roundStart', round: s.round, first: s.first, lightValue: lightValue(s.round) });
    for (const seat of [s.first, other(s.first)]) {
      const p = s.players[seat];
      p.powerUsed = false;
      p.embers = Math.min(p.embers, RULES.emberCarry) + Math.min(s.round + RULES.emberBase, RULES.emberMax)
        + (s.round === 1 && seat !== s.first ? RULES.secondPlayerEmbers : 0);
      this.draw(seat, RULES.drawPerRound);
    }
    for (const { u } of this.all()) {
      u.tempPower = 0; u.moved = false; u.arrived = false;
      if (u.keywords.includes('regrow')) this.heal(u, u.maxHealth);
    }
    for (const site of SITES3) SITE_FX[s.sites[site].def]?.dawn?.(this, site);
    for (const seat of [s.first, other(s.first)]) WARDEN_FX[s.players[seat].warden]?.dawn?.(this, seat);
    this.settle();
    for (const { u } of this.all()) {
      const site = this.siteOf(u);
      if (site !== null) FX[u.def]?.dawn?.(this, u, site);
      this.settle();
    }
  }
}
