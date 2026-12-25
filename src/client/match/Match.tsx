import type { ComponentChildren } from 'preact';
import { useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState } from 'preact/hooks';
import type { Action, Keyword, Place, PlayerView, Seat, StackItem, Target, ToolInst, UnitInst } from '../../shared/types.ts';
import { EMOTES, type EmoteId } from '../../shared/protocol.ts';
import { CARD } from '../../shared/cards.ts';
import { RULES } from '../../shared/rules.ts';
import { SITE } from '../../shared/sites.ts';
import { WARDEN } from '../../shared/wardens.ts';
import { DOMAIN_NAME } from '../../shared/domains.ts';
import { keywordOf, legalActions, powerOf, stateFromView, strikeTotal } from '../../shared/engine.ts';
import { defaultOrder, findTool } from '../../shared/core.ts';
import { cardArt, blockArt } from '../art/compose.ts';
import { Cairn, Moor } from '../art/Scene.tsx';
import { sound } from '../lib/sound.ts';
import { CardDetail, CardFace, Marks, Portrait, RulesText, WardenDetail } from '../ui/Card.tsx';
import { MuteButton, Sheet } from '../ui/bits.tsx';
import { Icon } from '../ui/Icon.tsx';
import { RulesBody } from '../screens/Rules.tsx';
import type { MatchController, Orb } from './controller.ts';
import { cardOf, defName, findUnit, finish, itemLabel, keywordLabel, matching, missing, progress, promptFor, situation, targetName, viewUnits, whyNot, type Pick } from './text.ts';

const SITES2 = [0, 1] as const;
const PLACES = ['camp', 0, 1] as const;
const toPlace = (s: string | undefined): Place | undefined => (s === 'camp' ? 'camp' : s === '0' ? 0 : s === '1' ? 1 : undefined);

type Tip = { key: string; x: number; y: number; w: number; h: number; touch: boolean };

export function Match({ c, onExit }: { c: MatchController; onExit: () => void }) {
  const [, redraw] = useReducer((n: number, _: void) => n + 1, 0);
  const [pick, setPick] = useState<Pick | null>(null);
  const [tip, setTip] = useState<Tip | null>(null);
  const [drag, setDrag] = useState<{ x: number; y: number } | null>(null);
  const [sheet, setSheet] = useState<'log' | 'rules' | 'concede' | 'mine' | 'theirs' | null>(null);
  const [talk, setTalk] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => c.subscribe(() => redraw()), [c]);

  const v = c.view!;
  const can = c.canAct;
  const legal = useMemo<Action[]>(() => (can ? legalActions(v) : []), [v, can]);
  const state = stateFromView(v);
  const pw = (u: UnitInst): number => powerOf(state, u, findUnit(v, u.uid)?.place ?? 'camp');
  const q = can ? v.pending : null;
  useEffect(() => { if (q) setTip(null); }, [q?.kind]); // a preview must not cover a question
  const choosing = can && v.pending?.kind === 'target', dividing = can && v.pending?.kind === 'assign' ? v.pending : null;
  const [order, setOrder] = useState<number[]>([]);
  useEffect(() => setOrder([]), [dividing?.site, dividing?.total, v.turn]);

  // A pick only makes sense while it is still legal.
  useEffect(() => { if (pick && (!can || !matching(legal, pick).length)) setPick(null); }, [legal, can]);
  const acts = choosing ? legal : pick ? matching(legal, pick) : [];
  const okPlaces = new Set<Place>(), okUnits = new Set<number>(), okItems = new Set<number>(), okCards = new Map<number, Target>();
  for (const a of acts) {
    if (a.type === 'move') { if (pick?.kind === 'units' && pick.uids.every(u => acts.some(b => b.type === 'move' && b.units[0] === u && b.to === a.to))) okPlaces.add(a.to); }
    else if (a.type === 'play' && a.place !== undefined) okPlaces.add(a.place);
    else if (a.type === 'bury') okPlaces.add(a.site);
    else if (a.type === 'fit') okUnits.add(a.unit);
    else {
      for (const t of a.type === 'choose' ? (a.target ? [a.target] : []) : pick ? missing(a, pick) : []) {
        if (t.kind === 'site') okPlaces.add(t.site); else if (t.kind === 'base') okPlaces.add('camp'); else if (t.kind === 'unit') okUnits.add(t.uid); else if (t.kind === 'item') okItems.add(t.id); else okCards.set(t.uid, t);
      }
    }
  }
  const step = pick ? progress(legal, pick) : null;
  if (dividing) for (const u of viewUnits(v, v.seat === 0 ? 1 : 0, dividing.site)) if (!order.includes(u.uid)) okUnits.add(u.uid);
  const instant = step?.ready ?? null; // everything needed is picked

  const act = (a: Action) => { setPick(null); setTip(null); c.act(a); };
  /** Sends a finished rite, or moves on to the echo's second run. */
  const proceed = (a: Action, p: Pick) => { const next = finish(a, p); if ('type' in next) act(next); else setPick(next); };
  const take = (p: Pick) => { const s = progress(legal, p); if (s.ready && !s.more) proceed(s.ready, p); else setPick(p); };
  const refuse = (text: string) => { sound('no'); c.say(text); };
  const start = (p: Pick): boolean => {
    if (c.busy || c.pending) return false;
    if (p.kind === 'card' && CARD[cardOf(v, p.uid) ?? '']?.repeatTargets) p.repeat = 1 + (CARD[cardOf(v, p.uid) ?? ''].also?.length ?? 0);
    if (c.status !== 'online') { refuse('Not connected. Trying to reconnect…'); return false; }
    if (!matching(legal, p).length) {
      const only = p.kind === 'card' && !p.eager && !p.bury ? [{ ...p, eager: true }, { ...p, bury: true }, { ...p, echo: true }].find(x => matching(legal, x).length) : undefined;
      if (!only) { refuse(whyNot(v, p)); return false; }
      p = only;
    }
    setPick(p); setTip(null); return true;
  };
  type At = { place?: Place; uid?: number; item?: number; card?: number };
  /** The player pointed at a place, unit or stack item while something is wanted. */
  const choose = (p: Pick | null, at: At) => {
    const place = at.place ?? (at.uid !== undefined ? findUnit(v, at.uid)?.place : undefined);
    const hits = (t: { kind: string; uid?: number; site?: number; id?: number } | null | undefined) => !!t && (t.kind === 'unit' ? t.uid === at.uid : t.kind === 'site' ? t.site === place : t.kind === 'base' ? place === 'camp' : t.kind === 'item' ? t.id === at.item : t.uid === at.card);
    if (choosing) { const a = legal.find(x => x.type === 'choose' && hits(x.target)); return a ? act(a) : refuse('That cannot be chosen.'); }
    if (!p) return;
    if (p.kind === 'units') return place !== undefined && okPlaces.has(place) ? act({ type: 'move', units: p.uids, to: place }) : refuse(place !== p.from && place !== 'camp' && p.from !== 'camp' ? 'Only units with Ganking move from battlefield to battlefield.' : 'Choose another place.');
    if (p.kind === 'card' && !p.bury && CARD[cardOf(v, p.uid) ?? '']?.type === 'rite') {
      const s = progress(legal, p);
      if (s.modes.length) return refuse('First choose what it does.');
      if (s.ready && !s.more) return proceed(s.ready, p);
      const t = matching(legal, p).flatMap(x => missing(x, p)).find(hits);
      return t ? take({ ...p, got: [...(p.got ?? []), t] }) : refuse(promptFor(v, p));
    }
    if (p.kind === 'power' && WARDEN[v.me.warden].power!.chooseDomain && !p.domain) return refuse(promptFor(v, p));
    const a = matching(legal, p).find(x => (x.type === 'play' ? (x.place === undefined || x.place === place) : x.type === 'power' ? !x.targets || hits(x.targets[0]) : x.type === 'fit' ? x.unit === at.uid : x.type === 'bury' && x.site === place));
    return a ? act(a) : refuse(promptFor(v, p));
  };
  const say = situation(v);
  const pass = () => {
    if (can && !v.pending) act({ type: v.stack.length || v.standoff ? 'pass' : 'endTurn' });
    else if (!c.busy && v.phase === 'day') refuse(v.pending && can ? 'Make your choice first.' : `Wait: ${v.foe.name} is acting.`);
  };
  const power = () => { if (pick?.kind === 'power') return setPick(null); start({ kind: 'power' }); };

  // ---------------------------------------------------------------- pointer: hover, long press, drag
  const live = useRef({ start, choose, pick, busy: c.busy }); live.current = { start, choose, pick, busy: c.busy };
  const muteClick = useRef(false);
  const tipFrom = (el: Element | null, touch: boolean) => {
    const t = el?.closest<HTMLElement>('[data-tip]');
    if (!t) return setTip(null);
    const r = t.getBoundingClientRect();
    setTip({ key: t.dataset.tip!, x: r.left, y: r.top, w: r.width, h: r.height, touch });
  };
  useEffect(() => {
    const el = root.current!;
    let hover = 0, hoverOn: Element | null = null;
    let down: { x: number; y: number; id: number; pick: Pick | null; press: number; dragging: boolean; long: boolean } | null = null;
    const over = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse' || down) return;
      const t = (e.target as Element).closest?.('[data-tip]') ?? null;
      if (t === hoverOn) return;
      hoverOn = t; clearTimeout(hover); setTip(null);
      if (t) hover = window.setTimeout(() => { if (!down && !live.current.busy && t.isConnected) tipFrom(t, false); }, t.closest('.hand') ? 130 : 320);
    };
    const leave = () => { hoverOn = null; clearTimeout(hover); setTip(t => (t?.touch ? t : null)); };
    const press = (e: PointerEvent) => {
      muteClick.current = false;
      if (e.button !== 0 || !(e.target instanceof Element)) return;
      clearTimeout(hover); setTip(null);
      const src = e.target.closest<HTMLElement>('[data-drag]');
      const [kind, uid] = src?.dataset.drag?.split(':') ?? [];
      const held = live.current.pick, id = Number(uid);
      const p: Pick | null = kind === 'card' || kind === 'tool' ? { kind, uid: id } : kind === 'unit' ? (held?.kind === 'units' && held.uids.includes(id) ? held : { kind: 'units', uids: [id], from: toPlace(src!.dataset.from) ?? 'camp' }) : null;
      const target = e.target;
      down = { x: e.clientX, y: e.clientY, id: e.pointerId, pick: p, dragging: false, long: false,
        press: e.pointerType === 'mouse' ? 0 : window.setTimeout(() => { if (down && !down.dragging) { down.long = true; muteClick.current = true; tipFrom(target, true); } }, 380) };
    };
    const moveTo = (e: PointerEvent) => {
      if (!down || e.pointerId !== down.id || !down.pick) return;
      if (!down.dragging && Math.hypot(e.clientX - down.x, e.clientY - down.y) > 9) {
        clearTimeout(down.press);
        if (down.long) setTip(null);
        muteClick.current = true;
        if (!live.current.start(down.pick)) { down.pick = null; return; }
        down.dragging = true;
      }
      if (down.dragging) setDrag({ x: e.clientX, y: e.clientY });
    };
    const up = (e: PointerEvent) => {
      if (!down || e.pointerId !== down.id) return;
      clearTimeout(down.press);
      const d = down; down = null;
      if (!d.dragging) return;
      setDrag(null);
      if (e.type === 'pointercancel') return setPick(null);
      const hit = document.elementFromPoint(e.clientX, e.clientY);
      const unit = hit?.closest<HTMLElement>('.board [data-uid]'), site = hit?.closest<HTMLElement>('[data-place]');
      if (unit || site) live.current.choose(d.pick!, { uid: unit ? Number(unit.dataset.uid) : undefined, place: toPlace(site?.dataset.place) });
      else setPick(null);
    };
    const click = (e: MouseEvent) => { if (muteClick.current) { muteClick.current = false; e.stopPropagation(); e.preventDefault(); } };
    const menu = (e: Event) => { if ((e.target as Element).closest?.('[data-tip]')) e.preventDefault(); };
    el.addEventListener('pointerover', over); el.addEventListener('pointerleave', leave); el.addEventListener('pointerdown', press);
    addEventListener('pointermove', moveTo); addEventListener('pointerup', up); addEventListener('pointercancel', up);
    el.addEventListener('click', click, true); el.addEventListener('contextmenu', menu);
    return () => {
      clearTimeout(hover);
      el.removeEventListener('pointerover', over); el.removeEventListener('pointerleave', leave); el.removeEventListener('pointerdown', press);
      removeEventListener('pointermove', moveTo); removeEventListener('pointerup', up); removeEventListener('pointercancel', up);
      el.removeEventListener('click', click, true); el.removeEventListener('contextmenu', menu);
    };
  }, []);

  // ---------------------------------------------------------------- keyboard
  useLayoutEffect(() => {
    // before paint, so a fast key press never sees the previous selection
    const key = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || sheet || document.querySelector('[role=dialog]') || (e.target as Element).matches?.('input,textarea')) return;
      const n = Number(e.key);
      if (e.key === ' ') { e.preventDefault(); if (!e.repeat) { if (c.busy) c.skip(); else pass(); } }
      else if (e.key === 'Escape') { setPick(null); setTip(null); setTalk(false); }
      else if (n >= 1 && n <= 9) { const h = v.me.hand[n - 1]; if (h) { if (pick?.kind === 'card' && pick.uid === h.uid) setPick(null); else start({ kind: 'card', uid: h.uid }); } }
      else if ('qwe'.includes(e.key.toLowerCase()) && e.key.length === 1) { if (pick || choosing) choose(pick, { place: PLACES['qwe'.indexOf(e.key.toLowerCase())] }); }
      else if (e.key === 'p') power();
      else if (e.key === 'Enter' && instant && pick && (!(e.target as Element).closest?.('button') || (e.target as Element).closest('.unit.picked'))) { e.preventDefault(); proceed(instant, pick); }
    };
    addEventListener('keydown', key);
    return () => removeEventListener('keydown', key);
  });

  useFlip(root, `${PLACES.map(p => ([0, 1] as const).map(s => viewUnits(v, s, p).map(u => u.uid).join()).join('/')).join('|')}#${v.me.hand.map(h => h.uid).join()}`);

  const isGot = (uid: number) => pick?.kind === 'card' && !!pick.got?.some(t => t.kind === 'unit' && t.uid === uid);
  const clickUnit = (u: UnitInst, e: MouseEvent) => {
    if (pick?.kind === 'card' && isGot(u.uid) && !pick.repeat) return setPick({ ...pick, got: pick.got!.filter(t => t.kind !== 'unit' || t.uid !== u.uid) });
    if (dividing) { if (!okUnits.has(u.uid)) return refuse('Choose the enemies in the order they should take damage.'); const o = [...order, u.uid]; return o.length === viewUnits(v, u.owner, dividing.site).length ? act({ type: 'assign', order: o }) : setOrder(o); }
    if (choosing) return choose(null, { uid: u.uid });
    const place = findUnit(v, u.uid)!.place, movable = legal.some(a => a.type === 'move' && a.units[0] === u.uid);
    if (pick?.kind === 'units' && u.owner === v.seat && place === pick.from) { // add to or take from the group
      const uids = pick.uids.includes(u.uid) ? pick.uids.filter(x => x !== u.uid) : movable ? [...pick.uids, u.uid] : pick.uids;
      return setPick(uids.length ? { ...pick, uids } : null);
    }
    if (pick) return choose(pick, { uid: u.uid });
    if (u.owner === v.seat && (movable || legal.some(a => a.type === 'stir' && a.unit === u.uid))) return void start({ kind: 'units', uids: [u.uid], from: place });
    if (u.owner === v.seat && can) c.say(whyNot(v, { kind: 'units', uids: [u.uid], from: place }));
    tipFrom(e.currentTarget as Element, true);
  };
  const clickCard = (uid: number, e: MouseEvent) => {
    if (pick?.kind === 'card' && pick.uid === uid) return setPick(null);
    if (!start({ kind: 'card', uid })) tipFrom(e.currentTarget as Element, true);
  };
  const clickTool = (t: ToolInst, e: MouseEvent) => {
    const use = legal.find(a => a.type === 'play' && a.card === t.uid);
    if (use) return act(use);
    if (!start({ kind: 'tool', uid: t.uid })) tipFrom(e.currentTarget as Element, true);
  };

  const foeSeat: Seat = v.seat === 0 ? 1 : 0;
  const pickedDef = pick?.kind === 'card' || pick?.kind === 'tool' ? CARD[cardOf(v, pick.uid) ?? ''] : pick?.kind === 'units' ? CARD[findUnit(v, pick.uids[0])?.unit.def ?? ''] : undefined;
  const item = choosing && v.pending?.kind === 'target' ? v.stack.find(i => v.pending?.kind === 'target' && i.id === v.pending.item) : undefined;
  const myPower = WARDEN[v.me.warden], over = v.phase === 'over' && !c.busy;
  const turn = v.phase !== 'day' ? 'none' : v.active === v.seat ? 'me' : 'foe';
  const canEager = pick?.kind === 'card' && !pick.eager && matching(legal, { kind: 'card', uid: pick.uid, eager: true }).length > 0;
  const canBury = pick?.kind === 'card' && !pick.bury && matching(legal, { kind: 'card', uid: pick.uid, bury: true }).length > 0;
  const canEcho = pick?.kind === 'card' && !pick.echo && !pick.bury && pick.mode === undefined && !pick.got?.length && matching(legal, { kind: 'card', uid: pick.uid, echo: true }).length > 0;
  const stir = pick?.kind === 'units' && pick.uids.length === 1 ? legal.find(a => a.type === 'stir' && a.unit === pick.uids[0]) : undefined;
  const turnDown = choosing ? legal.find(a => a.type === 'choose' && !a.target) : undefined;
  // rites with ebb show up beside the hand while they can be played from the discard
  const ebbing = v.me.discard.filter(d => CARD[d.def]?.ebb && legal.some(a => a.type === 'play' && a.card === d.uid));
  const hand = [...(v.me.companion ? [{ ...v.me.companion, own: true, tag: 'Champion' }] : []), ...v.me.hand.map(h => ({ ...h, own: false, tag: '' })), ...ebbing.map(d => ({ ...d, own: false, tag: 'Flow' }))];
  const toolPick = (uid: number) => { if (pick?.kind === 'tool' && pick.uid === uid) setPick(null); else start({ kind: 'tool', uid }); };
  const line = (seat: Seat, place: Place) => {
    const units = viewUnits(v, seat, place), mine = seat === v.seat, tools = place === 'camp' ? (mine ? v.me : v.foe).tools : [];
    return (
      <div class={`line ${mine ? 'me' : 'foe'}`} data-n={units.length + tools.length}>
        {units.map(u => <Unit key={u.uid} u={u} c={c} power={pw(u)} keys={(['guard', 'lag', 'roam', 'charge', 'brace', 'wary', 'forage'] as const).filter(k => keywordOf(state, u, place, k))} place={place} mine={mine}
          picked={(pick?.kind === 'units' && pick.uids.includes(u.uid)) || isGot(u.uid)} rank={order.indexOf(u.uid) + 1} ok={okUnits.has(u.uid)} onTool={mine && !pick && !q ? toolPick : undefined} movable={!pick && mine && legal.some(a => a.type === 'move' && a.units[0] === u.uid)} onClick={e => { e.stopPropagation(); clickUnit(u, e); }} />)}
        {tools.map(t => <button key={t.uid} class={`tool-chip o-${CARD[t.def].order} ${t.spent ? 'spent' : ''} ${pick?.kind === 'tool' && pick.uid === t.uid ? 'picked' : ''}`} data-tip={`def:${t.def}`} data-drag={mine ? `tool:${t.uid}` : undefined} aria-label={`${defName(t.def)}, gear`} onClick={e => { e.stopPropagation(); if (mine) clickTool(t, e); else tipFrom(e.currentTarget, true); }}>
          <img src={cardArt(t.def, CARD[t.def].motif, CARD[t.def].order)} alt="" draggable={false} /><span>{defName(t.def)}</span></button>)}
        {!units.length && !tools.length && <span class="empty">{mine && okPlaces.has(place) ? 'Here' : ''}</span>}
      </div>);
  };
  const pickPlace = (place: Place) => { if (pick || choosing) choose(pick, { place }); };

  return (
    <div class={`match turn-${turn} ${pick ? 'picking' : ''} ${c.busy ? 'busy' : ''}`} ref={root} onPointerDownCapture={() => { if (c.busy) c.skip(); }}>
      <Moor round={Math.ceil(v.turn / 2)} />

      <header class={`bar foe-bar ${turn === 'foe' ? 'acting' : ''}`}>
        <div class="who" data-tip={`warden:${v.foe.warden}`} tabIndex={0} role="button" aria-label={`${v.foe.name}, ${WARDEN[v.foe.warden]?.name}`} onClick={e => tipFrom(e.currentTarget, true)}>
          <Portrait warden={v.foe.warden} />
          <div class="who-text"><b class="pname">{v.foe.name}</b>
            <small>{!c.foeOnline ? 'Disconnected' : turn === 'foe' ? <span class="thinking">Thinking</span> : c.lastFoe || WARDEN[v.foe.warden]?.title}</small></div>
        </div>
        {c.emotes.foe && <div class="bubble">{EMOTES[c.emotes.foe]}</div>}
        <div class="tally">
          <Wicks p={v.foe} />
          <span class="chip" title="Cards in hand"><Icon name="cards" />{v.foe.handCount}</span>
          <span class="chip" title="Cards left in deck"><Icon name="deck" />{v.foe.deckCount}</span>
          <button class="chip" title="Their Trash" aria-label={`Their Trash, ${v.foe.discard.length} cards`} onClick={() => setSheet('theirs')}><Icon name="skull" />{v.foe.discard.length}</button>
          {v.foe.lore > 0 && <span class="chip" title="XP"><Icon name="forage" />{v.foe.lore}</span>}
        </div>
        <LightTrack who="foe" n={v.foe.light} name={v.foe.name} bump={c.bump === 'foe'} />
        <div class="round"><b>Turn {Math.max(1, v.turn)}</b><small>{v.turnSeat === v.seat ? 'Yours' : 'Theirs'}</small></div>
        <nav class="tools">
          <button class="icon-btn" aria-label="Event log" title="Event log" onClick={() => setSheet('log')}><Icon name="log" /></button>
          <button class="icon-btn" aria-label="How to play" title="How to play" onClick={() => setSheet('rules')}><Icon name="book" /></button>
          <MuteButton />
          <button class="icon-btn" aria-label="Concede" title="Concede" onClick={() => setSheet('concede')}><Icon name="flag" /></button>
        </nav>
      </header>

      <main class="board">
        <section class={`lane camp ${okPlaces.has('camp') ? 'ok' : ''}`} data-place="camp" aria-label="Bases and Chain" onClick={() => pickPlace('camp')}>
          {line(foeSeat, 'camp')}
          <div class="site stack" aria-live="polite">
            {v.stack.length ? <ol>{v.stack.slice().reverse().map((i, n) => <Item key={i.id} i={i} v={v} top={n === 0} ok={okItems.has(i.id)} onClick={e => { if (okItems.has(i.id)) { e.stopPropagation(); choose(pick, { item: i.id }); } }} />)}</ol>
              : <div class="site-text"><h3>Bases</h3><p>{v.standoff ? `Showdown at ${SITE[v.sites[v.standoff.site].def]?.name}: Action and Reaction cards work now.` : 'Units ready here. Spells and abilities waiting on the Chain are shown in this space.'}</p></div>}
          </div>
          {line(v.seat, 'camp')}
        </section>
        {SITES2.map(i => {
          const s = v.sites[i], def = SITE[s.def], lit = s.holder === null ? null : s.holder === v.seat ? 'me' : 'foe', b = s.buried, open = v.standoff?.site === i;
          const digs = !!b?.card && legal.some(a => a.type === 'play' && a.card === b.card!.uid);
          return (
            <section key={i} class={`lane ${okPlaces.has(i) ? 'ok' : ''} ${open || c.clash === i ? 'clashing' : ''}`} data-site={i} data-place={i} aria-label={def?.name} onClick={() => pickPlace(i)}>
              {line(foeSeat, i)}
              <div class={`site held-${lit ?? 'none'}`} data-tip={`site:${i}`}>
                <img class="site-art" src={blockArt(def.id, def.motif, 'wayfarer')} alt="" draggable={false} />
                <div class="site-text">
                  <h3>{def?.name ?? ''}</h3>
                  <p>{def && <RulesText text={def.text} />}</p>
                  <div class="forecast">{open ? 'Showdown' : lit === 'me' ? 'You control it' : lit === 'foe' ? 'They control it' : 'Uncontrolled'}{s.scored[v.seat] ? ' · you scored it this turn' : ''}</div>
                </div>
                <div class="sums" title="Might here: theirs above, yours below"><span class="sum-foe">{strikeTotal(state, foeSeat, i)}</span><span class="sum-me">{strikeTotal(state, v.seat, i)}</span></div>
                {b && <button class={`buried ${b.seat === v.seat ? 'me' : 'foe'} ${digs ? 'ready' : ''}`} data-tip={b.card ? `def:${b.card.def}` : undefined} aria-label={b.card ? `Facedown: ${defName(b.card.def)}` : 'A card is facedown here'} onClick={e => { e.stopPropagation(); if (b.card) clickCard(b.card.uid, e); else c.say('They have a facedown card here. It can be played at any moment.'); }}><Icon name="bury" />{b.card ? defName(b.card.def) : 'Facedown'}</button>}
                {okPlaces.has(i) && <button class="site-pick" aria-label={`Choose ${def?.name}`} onClick={e => { e.stopPropagation(); pickPlace(i); }}>Choose</button>}
              </div>
              {line(v.seat, i)}
            </section>);
        })}
      </main>

      <footer class={`bar me-bar ${turn === 'me' ? 'acting' : ''}`}>
        {c.toast && <div class="notice" role="status" key={c.toast.id}>{c.toast.text}</div>}
        <div class="me-panel">
          <div class="who" data-tip={`warden:${v.me.warden}`} tabIndex={0} role="button" aria-label={`You, ${myPower.name}`} onClick={e => tipFrom(e.currentTarget, true)}>
            <Portrait warden={v.me.warden} /><div class="who-text"><b class="pname">{v.me.name}</b><small>{myPower.name}</small></div>
          </div>
          {c.emotes.me && <div class="bubble">{EMOTES[c.emotes.me]}</div>}
          <LightTrack who="me" n={v.me.light} name="You" bump={c.bump === 'me'} />
          <div class="tally">
            <Wicks p={v.me} onUse={can && !v.pending ? (wick, give) => act({ type: 'wick', wick, give }) : undefined} />
            <span class="chip" title="Cards left in your deck"><Icon name="deck" />{v.me.deckCount}</span>
            <button class="chip" title="Your Trash" aria-label={`Your Trash, ${v.me.discard.length} cards`} onClick={() => setSheet('mine')}><Icon name="skull" />{v.me.discard.length}</button>
            {v.me.lore > 0 && <span class="chip" title="XP"><Icon name="forage" />{v.me.lore}</span>}
            <button class="icon-btn" aria-label="Say something" aria-expanded={talk} onClick={() => setTalk(!talk)}><Icon name="talk" /></button>
          </div>
          {talk && <div class="talk">{(Object.keys(EMOTES) as EmoteId[]).map(id => <button key={id} onClick={() => { c.conn.emote(id); setTalk(false); }}>{EMOTES[id]}</button>)}</div>}
        </div>
        <div class={`hand n${hand.length}`} style={{ '--n': hand.length }}>
          {hand.map((h, i) => {
            const def = CARD[h.def];
            if (!def) return null;
            const playable = legal.some(a => (a.type === 'play' || a.type === 'bury') && a.card === h.uid), picked = pick?.kind === 'card' && pick.uid === h.uid, key = i - (v.me.companion ? 1 : 0);
            return <button key={h.uid} class={`hand-card ${h.own ? 'companion' : ''} ${h.tag === 'Flow' ? 'ebb' : ''} ${playable ? 'playable' : ''} ${picked ? 'picked' : ''} ${picked && drag ? 'lifted' : ''}`} style={{ '--i': i }} data-flip={`h${h.uid}`} data-drag={`card:${h.uid}`} data-tip={`hand:${h.uid}`}
              aria-pressed={picked} aria-label={`${h.tag ? h.tag + ': ' : ''}${def.name}, ${def.cost} Energy${def.type === 'unit' ? `, ${def.power} Might` : `, ${def.type === 'rite' ? 'Spell' : 'Gear'}`}. ${def.text}`} onClick={e => clickCard(h.uid, e)}>
              <CardFace def={def} dim={turn === 'me' && !c.busy && !playable} />{h.tag ? <kbd>{h.tag}</kbd> : key < 9 && <kbd>{key + 1}</kbd>}
            </button>;
          })}
          {!hand.length && v.phase === 'day' && <span class="empty">Your hand is empty. You draw {RULES.drawPerTurn} each turn.</span>}
        </div>
        <div class="controls">
          <div class="turn"><b>{say.title}</b><Clock deadline={c.deadline} running={v.phase !== 'over'} mine={turn === 'me'} /></div>
          {myPower.power && <button class={`btn power o-${myPower.orders[0]} ${v.me.wardenSpent ? 'spent' : ''} ${pick?.kind === 'power' ? 'on' : ''}`} data-tip={`warden:${v.me.warden}`} aria-disabled={!legal.some(a => a.type === 'power')} onClick={power}>
            <span>{myPower.power.name}</span><span class="mini-cost"><Icon name="ember" />{myPower.power.cost}</span></button>}
          <button class={`btn pass ${can && legal.length === 1 ? 'ends' : ''}`} aria-disabled={!can || !!v.pending} onClick={pass}><span>{say.pass || 'Wait'}</span></button>
          {(item || dividing) && <div class="prompt" role="status"><span><b>{item ? defName(item.def) : `Divide ${dividing!.total} damage`}</b><em>{item ? (okCards.size ? 'Choose a card.' : 'Choose a target on the board.') : 'Click enemies in the order they take it. Tank first, Backline last.'}</em>
            {item && <span class="prompt-text"><RulesText text={CARD[item.def]?.text ?? ''} /></span>}</span>
            {turnDown && <button class="btn small" onClick={() => act(turnDown)}>No, thanks</button>}
            {dividing && <button class="btn small go" onClick={() => act({ type: 'assign', order: defaultOrder(state, foeSeat, dividing.site) })}>Weakest first</button>}</div>}
          {pick && !item && !dividing && <div class="prompt" role="status">
            <span><b>{pick.kind === 'power' ? myPower.power!.name : pick.kind === 'units' && pick.uids.length > 1 ? `${pick.uids.length} units` : pickedDef?.name}</b><em>{promptFor(v, pick)}</em>
              {pick.kind !== 'units' && <span class="prompt-text"><RulesText text={pick.kind === 'power' ? myPower.power!.text : pickedDef?.text ?? ''} /></span>}</span>
            <span class="prompt-row">
              {pick.kind === 'power' && myPower.power!.chooseDomain && myPower.orders.map(o => <button key={o} class={`btn small go o-${o}`} onClick={() => act({ type: 'power', domain: o })}>{DOMAIN_NAME[o]} Power</button>)}
              {step?.modes.map(m => <button key={m} class="btn small go" onClick={() => take({ ...pick, mode: m } as Pick)}>{pickedDef?.modes?.[m].text}</button>)}
              {instant && <button class="btn small go" onClick={() => proceed(instant, pick)}>{pick.kind === 'card' && pick.echo && !pick.first ? 'Next' : 'Play'}</button>}
              {stir && <button class="btn small go" title={pickedDef?.stir ? 'Pay once; it stays Empowered' : 'Activate this unit’s ability'} onClick={() => act(stir)}>{pickedDef?.stir ? 'Empower' : 'Activate'}</button>}
              {canEcho && <button class="btn small" title="Pay more to repeat the effect" onClick={() => setPick({ kind: 'card', uid: pick.uid, echo: true })}>Repeat</button>}
              {canEager && <button class="btn small" title="Pay 1 Energy and 1 Power more to enter ready" onClick={() => setPick({ kind: 'card', uid: pick.uid, eager: true })}>Accelerate</button>}
              {canBury && <button class="btn small" title="Pay 1 Power to Hide this" onClick={() => setPick({ kind: 'card', uid: pick.uid, bury: true })}>Hide</button>}
              <button class="btn small" onClick={() => setPick(null)}>Cancel</button></span></div>}
        </div>
      </footer>

      {(q || okCards.size > 0) && <Ask key={JSON.stringify(q)} v={v} act={act} cards={[...okCards.values()]} onPick={uid => choose(pick, { card: uid })} />}
      {drag && pickedDef && <div class="ghost" style={{ transform: `translate(${drag.x}px, ${drag.y}px)` }}><img src={cardArt(pickedDef.id, pickedDef.motif, pickedDef.order)} alt="" /></div>}
      {c.orbs.map(o => <Orb key={o.id} o={o} />)}
      {c.showcase && c.showcase.who === 'foe' && <div class="showcase" key={c.showcase.id}>
        {c.showcase.def && CARD[c.showcase.def] ? <CardFace def={CARD[c.showcase.def]} size="big" /> : c.showcase.warden && <WardenDetail id={c.showcase.warden} />}
        <p>{c.showcase.note}</p></div>}
      {c.banner && <div class="banner" key={c.banner.title}><b>{c.banner.title}</b><span>{c.banner.sub}</span></div>}
      {c.busy && c.clash !== null && <div class="skip-hint">Click to skip</div>}
      {c.status !== 'online' && !c.ended && <div class="net" role="status">{c.status === 'connecting' ? 'Connecting…' : 'Connection lost. Reconnecting…'}</div>}
      {tip && !drag && !c.busy && <TipView tip={tip} c={c} />}

      {v.phase === 'mulligan' && !c.busy && !c.ended && <Mulligan c={c} />}
      {over && !(c.endedCode === 'replaced') && <GameOver c={c} onExit={onExit} />}
      {c.ended && (!over || c.endedCode === 'replaced') && <Sheet title="Game closed" onClose={onExit}><p>{c.ended}</p><button class="btn go" onClick={onExit}>Back to the start</button></Sheet>}
      {sheet === 'log' && <Sheet title="What happened" onClose={() => setSheet(null)}><Log c={c} /></Sheet>}
      {(sheet === 'mine' || sheet === 'theirs') && <Sheet title={sheet === 'mine' ? 'Your Trash' : `${v.foe.name}'s Trash`} onClose={() => setSheet(null)} wide><Pile v={v} side={sheet === 'mine' ? v.me : v.foe} /></Sheet>}
      {sheet === 'rules' && <Sheet title="How to play" onClose={() => setSheet(null)} wide><RulesBody /></Sheet>}
      {sheet === 'concede' && <Sheet title={over ? 'Leave the table?' : 'Concede this game?'} onClose={() => setSheet(null)}>
        <p>{over ? 'The game is finished.' : `${v.foe.name} will win. This cannot be undone.`}</p>
        <div class="row"><button class="btn danger" onClick={() => { setSheet(null); if (over) onExit(); else c.act({ type: 'concede' }); }}>{over ? 'Leave' : 'Concede'}</button><button class="btn" onClick={() => setSheet(null)}>Keep playing</button></div></Sheet>}
    </div>
  );
}

function Unit({ u, c, power, keys, place, mine, picked, rank, ok, movable, onClick, onTool }: { u: UnitInst; c: MatchController; power: number; keys: Keyword[]; place: Place; mine: boolean; picked: boolean; rank: number; ok: boolean; movable: boolean; onClick: (e: MouseEvent) => void; onTool?: (uid: number) => void }) {
  const def = CARD[u.def];
  if (!def) return null;
  const state = stateFromView(c.view!), pops = c.pops.filter(p => p.uid === u.uid).slice(-3);
  return (
    <button class={`unit o-${def.order} ${keys.includes('guard') ? 'guard' : ''} ${u.spent ? 'spent' : ''} ${picked ? 'picked' : ''} ${ok ? 'ok' : ''} ${movable ? 'movable' : ''} ${c.dying.has(u.uid) ? 'dying' : ''} ${c.shake.has(u.uid) ? 'shake' : ''}`}
      data-uid={u.uid} data-from={place} data-flip={`u${u.uid}`} data-tip={`unit:${u.uid}`} data-drag={mine ? `unit:${u.uid}` : undefined} onClick={onClick}
      aria-label={`${def.name}, ${mine ? 'friendly' : 'enemy'}, ${power} Might${u.damage ? `, ${u.damage} damage` : ''}, ${u.spent ? 'exhausted' : 'ready'}${keys.length ? ', ' + keys.map(k => keywordLabel(k, keywordOf(state, u, place, k))).join(', ') : ''}${u.dazed ? ', stunned' : ''}`}>
      <span class="unit-in">
        <img src={cardArt(def.id, def.motif, def.order)} alt="" draggable={false} />
        <span class="unit-keys">{keys.map(k => <i key={k} class="uk"><Icon name={k} /></i>)}</span>
        <span class="unit-flags">{u.notch > 0 && <i class="notch" title={`${u.notch} buff${u.notch === 1 ? '' : 's'}`}>+{u.notch}</i>}{u.stirred && <i class="notch" title="Empowered"><Icon name="stir" /></i>}{u.tools.map(t => <i key={t.uid} class={onTool ? 'mine' : ''} title={onTool ? `${defName(t.def)}: click to attach it to another unit` : defName(t.def)} onClick={onTool && (e => { e.stopPropagation(); onTool(t.uid); })}><Icon name="fit" /></i>)}{u.dazed && <i class="dazed" title="Stunned">z</i>}</span>
        {rank > 0 && <i class="rank">{rank}</i>}
        <span class="unit-name">{def.name}</span>
        <span class="unit-stats"><b class={`stat stat-power ${power > def.power! ? 'up' : power < def.power! ? 'down' : ''}`}>{power}</b>{u.damage > 0 && <b class="stat stat-hurt">−{u.damage}</b>}</span>
      </span>
      {pops.map((p, i) => <span key={p.id} class={`pop ${p.tone}`} style={{ '--k': i }}>{p.text}</span>)}
    </button>
  );
}
/** Everything the game asks that is not a click on the board. Sits over the table so the board stays readable. */
function Ask({ v, act, cards, onPick }: { v: PlayerView; act: (a: Action) => void; cards: Target[]; onPick: (uid: number) => void }) {
  const q = v.pending, [list, setList] = useState<number[]>([]), [parts, setParts] = useState<number[]>(() => (q?.kind === 'split' ? q.targets.map((_, i) => (i ? 1 : q.total - q.targets.length + 1)) : []));
  const face = (uid: number, def: string, note: string, onClick: () => void) => <button key={uid} class="ask-card" onClick={onClick}><CardFace def={CARD[def]} size="list" />{note && <small>{note}</small>}</button>;
  const box = (title: string, note: string, body: ComponentChildren) => <div class="ask" role="dialog" aria-label={title}><h3>{title}</h3>{note && <p>{note}</p>}{body}</div>;
  const mine = q && q.seat === v.seat ? q : null;
  if (mine?.kind === 'omen') return box('Top of your Main Deck', 'Only you see it.', <><div class="ask-cards">{mine.card && CARD[mine.card.def] && <div class="ask-card"><CardFace def={CARD[mine.card.def]} size="list" /></div>}</div>
    <div class="row"><button class="btn go" onClick={() => act({ type: 'answer', yes: false })}>Keep it on top</button><button class="btn" onClick={() => act({ type: 'answer', yes: true })}>Put it at the bottom</button></div></>);
  if (mine?.kind === 'discard') return box(mine.remaining && mine.remaining > 1 ? `Discard ${mine.remaining} cards` : 'Discard a card', 'Choose from your hand, one at a time.', <div class="ask-cards">{v.me.hand.map(h => face(h.uid, h.def, '', () => act({ type: 'discard', card: h.uid })))}</div>);
  if (mine?.kind === 'may') { const i = v.stack.find(x => x.id === mine.item); return box(i ? defName(i.def) : 'Use it?', CARD[i?.def ?? '']?.text ?? '', <div class="row"><button class="btn go" onClick={() => act({ type: 'answer', yes: true })}>Yes</button><button class="btn" onClick={() => act({ type: 'answer', yes: false })}>No</button></div>); }
  if (mine?.kind === 'order') {
    const add = (id: number) => { const l = [...list, id]; if (l.length === mine.items.length - 1) act({ type: 'order', items: [...l, ...mine.items.filter(x => !l.includes(x))] }); else setList(l); };
    return box('What happens first?', 'These happen at the same time. Click them in the order you want.', <><ol class="ask-list">{mine.items.map(id => { const i = v.arriving.find(x => x.id === id)!, k = list.indexOf(id); return <li key={id}><button class="btn" disabled={k >= 0} onClick={() => add(id)}>{k >= 0 && <b>{k + 1}. </b>}{defName(i.def)} · {itemLabel(i)}</button></li>; })}</ol>
      <div class="row"><button class="btn small" onClick={() => act({ type: 'order', items: mine.items })}>Any order</button></div></>);
  }
  if (mine?.kind === 'split') {
    const left = mine.total - parts.reduce((a, b) => a + b, 0), change = (k: number, d: number) => setParts(parts.map((n, i) => (i === k ? n + d : n)));
    return box(`Divide ${mine.total} damage`, left ? `${left} left to give.` : 'At least 1 each.', <><ol class="ask-list">{mine.targets.map((uid, k) => <li key={uid}><span>{targetName(v, { kind: 'unit', uid })}</span><button class="step" aria-label="Less" disabled={parts[k] <= 1} onClick={() => change(k, -1)}>−</button><b>{parts[k]}</b><button class="step" aria-label="More" disabled={left <= 0} onClick={() => change(k, 1)}>+</button></li>)}</ol>
      <div class="row"><button class="btn go" disabled={left !== 0} onClick={() => act({ type: 'split', amounts: parts })}>Deal it</button></div></>);
  }
  if (!cards.length) return null;
  const s = stateFromView(v);
  return box(cards[0].kind === 'tool' ? 'Choose an Equipment' : 'Choose from your Trash', '', <div class="ask-cards">{cards.map(t => {
    if (t.kind === 'tool') { const f = findTool(s, t.uid); return f && face(t.uid, f.tool.def, `${f.seat === v.seat ? 'Yours' : 'Theirs'}, ${f.unit ? `on ${defName(f.unit.def)}` : 'in Base'}`, () => onPick(t.uid)); }
    const c = t.kind === 'card' ? v.me.discard.find(x => x.uid === t.uid) : undefined;
    return c && face(c.uid, c.def, '', () => onPick(c.uid));
  })}</div>);
}
function Pile({ v, side }: { v: PlayerView; side: Pick2 }) {
  const show = (l: { uid: number; def: string }[]) => <div class="ask-cards">{l.slice().reverse().map(c => CARD[c.def] && <div class="ask-card" key={c.uid}><CardFace def={CARD[c.def]} size="list" /></div>)}</div>;
  return <>{side.discard.length ? show(side.discard) : <p>Nothing yet.</p>}{side === v.me && side.discard.some(c => CARD[c.def]?.ebb) && <p class="soft">Spells with Flow appear beside your hand when you can play them from here.</p>}{side.lost.length > 0 && <><h3>Banishment</h3>{show(side.lost)}</>}</>;
}
function Item({ i, v, top, ok, onClick }: { i: StackItem; v: PlayerView; top: boolean; ok: boolean; onClick: (e: MouseEvent) => void }) {
  const card = CARD[i.def], w = WARDEN[i.def], s = SITE[i.def], src = card ? cardArt(card.id, card.motif, card.order) : w ? blockArt(w.id, w.motif, w.orders[0]) : s ? blockArt(s.id, s.motif, 'wayfarer') : '';
  return <li class={`item ${i.seat === v.seat ? 'me' : 'foe'} ${top ? 'top' : ''} ${ok ? 'ok' : ''}`} data-tip={card ? `def:${i.def}` : w ? `warden:${i.def}` : undefined} onClick={onClick}>
    <img src={src} alt="" /><span><b>{defName(i.def)}</b><small>{itemLabel(i)}{[...i.targets, ...(i.again?.targets ?? [])].length ? ` → ${[...i.targets, ...(i.again?.targets ?? [])].map(t => targetName(v, t)).join(', ')}` : ''}{i.mode !== undefined && card?.modes ? ` · ${card.modes[i.mode].text}` : ''}{top ? ' · next' : ''}</small></span></li>;
}
/** Runes in play. Cards pay automatically; click for Energy or right-click to recycle for Power. */
function Wicks({ p, onUse }: { p: Pick2; onUse?: (uid: number, give: 'ember' | 'glint') => void }) {
  const ready = p.wicks.filter(w => !w.spent).length, loose = Object.entries(p.glints).filter(([, n]) => n > 0), restricted = Object.entries(p.spellPower).filter(([, n]) => n > 0), restrictedTotal = restricted.reduce((n, [, x]) => n + x, 0);
  return <span class="wicks" role="group" aria-label={`${ready} of ${p.wicks.length} runes ready${p.embers ? `, ${p.embers} unspent Energy` : ''}${restrictedTotal ? `, ${restrictedTotal} spell-only Power` : ''}`} title={onUse ? 'Runes pay for cards automatically. Click one for Energy; right-click to recycle it for Power.' : `${ready} of ${p.wicks.length} runes ready`}>
    <b>{ready}</b>{p.wicks.slice().sort((a, b) => a.order.localeCompare(b.order) || Number(a.spent) - Number(b.spent)).map(w => <button key={w.uid} class={`wick o-${w.order} ${w.spent ? 'spent' : ''}`} tabIndex={-1} aria-label={`${DOMAIN_NAME[w.order]} rune, ${w.spent ? 'exhausted' : 'ready'}`} disabled={!onUse}
      onClick={() => !w.spent && onUse?.(w.uid, 'ember')} onContextMenu={e => { e.preventDefault(); onUse?.(w.uid, 'glint'); }} />)}
    {p.embers > 0 && <i class="loose" title="Unspent Energy"><Icon name="ember" />{p.embers}</i>}{loose.map(([o, n]) => <i key={o} class="loose" title="Unspent Power"><Marks n={n} order={o} /></i>)}{restricted.map(([o, n]) => <i key={o} class="loose spell-power" title="Power usable only to play spells"><Marks n={n} order={o} /></i>)}</span>;
}
type Pick2 = PlayerView['me'] | PlayerView['foe'];

function LightTrack({ who, n, name, bump }: { who: 'me' | 'foe'; n: number; name: string; bump: boolean }) {
  return (
    <div class={`light light-${who} ${bump ? 'bump' : ''}`} data-light={who} role="img" aria-label={`${name}: ${n} of ${RULES.lightToWin} points`} title={`Points: ${n} of ${RULES.lightToWin}`}>
      <Icon name="light" /><b>{n}<i>/{RULES.lightToWin}</i></b>
      <span class="pips">{Array.from({ length: RULES.lightToWin }, (_, i) => <i key={i} class={i < n ? 'on' : ''} />)}</span>
    </div>
  );
}
function Clock({ deadline, running, mine }: { deadline: number | null; running: boolean; mine: boolean }) {
  const [, tick] = useReducer((n: number, _: void) => n + 1, 0);
  useEffect(() => { if (deadline === null || !running) return; const t = setInterval(() => tick(), 500); return () => clearInterval(t); }, [deadline, running]);
  if (deadline === null || !running) return null;
  const s = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
  return <span class={`clock ${s <= 15 ? 'hurry' : ''}`} role="timer" aria-label={`${s} seconds left ${mine ? 'for you' : 'for them'}`}>{Math.floor(s / 60)}:{String(s % 60).padStart(2, '0')}</span>;
}
function Orb({ o }: { o: Orb }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const a = document.querySelector(o.site === null ? '.board' : `[data-site="${o.site}"] .site-art`)?.getBoundingClientRect(), b = document.querySelector(`[data-light=${o.who}]`)?.getBoundingClientRect();
    if (!a || !b || !ref.current) return;
    const x0 = a.left + a.width / 2, y0 = a.top + a.height * 0.3, x1 = b.left + 14, y1 = b.top + b.height / 2;
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) { ref.current.style.transform = `translate(${x1}px,${y1}px)`; return; }
    ref.current.animate([{ transform: `translate(${x0}px,${y0}px) scale(.5)` }, { transform: `translate(${(x0 + x1) / 2 + 50}px,${(y0 + y1) / 2}px) scale(1.25)`, offset: 0.45 }, { transform: `translate(${x1}px,${y1}px) scale(.8)` }], { duration: 430, easing: 'ease-in-out', fill: 'both' });
  }, []);
  return <div class={`orb ${o.who}`} ref={ref}><Icon name="light" /><b>+{o.amount}</b></div>;
}

/** Slides units and cards from where they were to where they are when the arrangement changes. */
function useFlip(root: { current: HTMLElement | null }, signature: string) {
  const last = useRef(new Map<string, DOMRect>());
  const moving = useRef(new Map<string, Animation>());
  useLayoutEffect(() => {
    const now = new Map<string, DOMRect>();
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const list = [...(root.current?.querySelectorAll<HTMLElement>('[data-flip]') ?? [])];
    for (const a of moving.current.values()) a.cancel();
    moving.current.clear();
    for (const el of list) now.set(el.dataset.flip!, el.getBoundingClientRect());
    if (!still) for (const el of list) {
      const id = el.dataset.flip!, a = last.current.get(id) ?? (id[0] === 'u' ? last.current.get('h' + id.slice(1)) : undefined), b = now.get(id)!;
      if (!a) continue;
      const dx = a.left - b.left, dy = a.top - b.top;
      if (Math.abs(dx) + Math.abs(dy) < 3) continue;
      moving.current.set(id, el.animate([{ transform: `translate(${dx}px,${dy}px)`, zIndex: 5 }, { transform: 'none', zIndex: 5 }], { duration: 300, easing: 'cubic-bezier(.2,.75,.3,1)' }));
    }
    last.current = now;
  }, [signature]);
  useEffect(() => { const f = () => { last.current = new Map(); }; addEventListener('resize', f); return () => removeEventListener('resize', f); }, []);
}

function TipView({ tip, c }: { tip: Tip; c: MatchController }) {
  const ref = useRef<HTMLDivElement>(null);
  const v = c.view!, [kind, id] = tip.key.split(':');
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const w = el.offsetWidth, h = el.offsetHeight, W = innerWidth, H = innerHeight, g = 10;
    let x: number, y: number;
    if (kind === 'hand') { x = tip.x + tip.w / 2 - w / 2; y = tip.y - h - g; }
    else { x = tip.x + tip.w + g; if (x + w > W - 6) x = tip.x - w - g; y = tip.y + tip.h / 2 - h / 2; if (x < 6) { x = tip.x + tip.w / 2 - w / 2; y = tip.y > H / 2 ? tip.y - h - g : tip.y + tip.h + g; } }
    el.style.left = `${Math.max(6, Math.min(W - w - 6, x))}px`; el.style.top = `${Math.max(6, Math.min(H - h - 6, y))}px`;
  });
  let body = null;
  if (kind === 'warden') body = <WardenDetail id={id} />;
  else if (kind === 'site') { const s = SITE[v.sites[Number(id)].def]; body = s && <div class="site-detail"><h3>{s.name}</h3><p><RulesText text={s.text} /></p><p class="soft">Conquering it scores {RULES.takeLight} point. Holding it in your Beginning Phase scores {RULES.holdLight}. It can score for you once per turn at most.</p></div>; }
  else if (kind === 'unit') { const f = findUnit(v, Number(id)); body = f && CARD[f.unit.def] && <CardDetail def={CARD[f.unit.def]} unit={f.unit} power={powerOf(stateFromView(v), f.unit, f.place)} />; }
  else { const def = CARD[kind === 'def' ? id : cardOf(v, Number(id)) ?? '']; body = def && <CardDetail def={def} />; }
  return body ? <div class={`tip ${kind === 'hand' ? 'hand-tip' : ''}`} ref={ref}>{body}</div> : null;
}

function Mulligan({ c }: { c: MatchController }) {
  const v = c.view!;
  const [out, setOut] = useState<number[]>([]);
  const flip = (uid: number) => setOut(o => (o.includes(uid) ? o.filter(x => x !== uid) : o.length < RULES.mulliganMax ? [...o, uid] : [...o.slice(1), uid]));
  const done = v.me.mulliganed;
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (done || (e.target as Element).matches?.('input')) return;
      const h = v.me.hand[Number(e.key) - 1];
      if (h) flip(h.uid);
      else if (e.key === 'Enter' && !(e.target as Element).closest?.('.mull-card')) { e.preventDefault(); c.act({ type: 'mulligan', cards: out }); }
    };
    addEventListener('keydown', key); return () => removeEventListener('keydown', key);
  });
  return (
    <div class="veil low"><div class="mulligan" role="group" aria-label="Opening hand">
      <h2>{done ? 'Your opening hand' : 'Keep these cards?'}</h2>
      <p>{done ? `Waiting for ${v.foe.name}…` : `Choose up to ${RULES.mulliganMax} cards to replace. You do this once.`} {v.first === v.seat ? 'You go first.' : `${v.foe.name} goes first, so you channel one additional rune on your first turn.`} <Clock deadline={c.deadline} running mine={!done} /></p>
      <div class="mull-cards">{v.me.hand.map((h, i) => CARD[h.def] && <button key={h.uid} class={`mull-card ${out.includes(h.uid) ? 'out' : ''}`} disabled={done} aria-pressed={out.includes(h.uid)} onClick={() => flip(h.uid)}>
        <CardFace def={CARD[h.def]} size="big" />{out.includes(h.uid) && <span class="out-tag">Replace</span>}<kbd>{i + 1}</kbd></button>)}</div>
      {!done && <button class="btn go large" disabled={c.pending} onClick={() => c.act({ type: 'mulligan', cards: out })}>{out.length ? `Replace ${out.length} card${out.length > 1 ? 's' : ''}` : 'Keep all'}</button>}
    </div></div>
  );
}
function GameOver({ c, onExit }: { c: MatchController; onExit: () => void }) {
  const v = c.view!, won = v.winner === v.seat;
  const [hidden, hide] = useState(false);
  const why = { light: won ? `You reached ${v.me.light} points.` : `${v.foe.name} reached ${v.foe.light} points.`, concede: won ? `${v.foe.name} conceded.` : 'You conceded.', timeout: won ? `${v.foe.name} ran out of time.` : 'You ran out of time.' }[v.endReason ?? 'light'];
  const iAsked = c.rematch[v.seat], theyAsked = c.rematch[v.seat === 0 ? 1 : 0];
  if (hidden) return <button class="btn go reopen" onClick={() => hide(false)}>Show result</button>;
  return (
    <div class="veil"><div class={`result ${won ? 'won' : 'lost'}`} role="dialog" aria-modal="true" aria-label="Game over">
      <Cairn lit={won ? 'me' : 'foe'} />
      <h2>{won ? 'Victory is yours' : `${v.foe.name} wins`}</h2>
      <p>{why}</p>
      <div class="score"><span class="me"><small>You</small><b>{v.me.light}</b></span><span class="foe"><small>{v.foe.name}</small><b>{v.foe.light}</b></span></div>
      {theyAsked && !iAsked && !c.ended && <p class="ask">{v.foe.name} wants a rematch.</p>}
      {c.ended && <p class="ask">{c.ended}</p>}
      <div class="row">
        <button class="btn go" disabled={iAsked || !!c.ended} onClick={() => c.conn.rematch()}>{iAsked ? 'Waiting for them…' : 'Rematch'}</button>
        <button class="btn" onClick={() => hide(true)}>Look at the board</button><button class="btn" onClick={onExit}>Leave</button></div>
    </div></div>
  );
}
function Log({ c }: { c: MatchController }) {
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }); }, [c.log.length]);
  return <ol class="log">{c.log.map(l => <li key={l.id} class={`${l.who ?? 'both'} ${l.round ? 'new-round' : ''}`}>{l.text}</li>)}{!c.log.length && <li>Nothing yet.</li>}<div ref={end} /></ol>;
}

