import { useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState } from 'preact/hooks';
import type { Action, Seat, SiteIndex, UnitInst } from '../../shared/types.ts';
import { EMOTES, type EmoteId } from '../../shared/protocol.ts';
import { CARD } from '../../shared/cards.ts';
import { RULES } from '../../shared/rules.ts';
import { SITE } from '../../shared/sites.ts';
import { WARDEN } from '../../shared/wardens.ts';
import { effectivePower, forecastSite, legalActions, lightValue } from '../../shared/engine.ts';
import { cardArt } from '../art/compose.ts';
import { Cairn, Moor } from '../art/Scene.tsx';
import { sound } from '../lib/sound.ts';
import { CardDetail, CardFace, Portrait, RulesText, WardenDetail } from '../ui/Card.tsx';
import { MuteButton, Sheet } from '../ui/bits.tsx';
import { Icon } from '../ui/Icon.tsx';
import { RulesBody } from '../screens/Rules.tsx';
import type { MatchController, Orb } from './controller.ts';
import { findUnit, matching, promptFor, siteName, whyNot, whyNotHere, type Pick } from './text.ts';

const SITES3 = [0, 1, 2] as const;
type Tip = { key: string; x: number; y: number; w: number; h: number; touch: boolean };

export function Match({ c, onExit }: { c: MatchController; onExit: () => void }) {
  const [, redraw] = useReducer((n: number, _: void) => n + 1, 0);
  const [pick, setPick] = useState<Pick | null>(null);
  const [tip, setTip] = useState<Tip | null>(null);
  const [drag, setDrag] = useState<{ x: number; y: number } | null>(null);
  const [sheet, setSheet] = useState<'log' | 'rules' | 'concede' | 'menu' | null>(null);
  const [talk, setTalk] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => c.subscribe(() => redraw()), [c]);

  const v = c.view!;
  const can = c.canAct;
  const legal = useMemo<Action[]>(() => (can ? legalActions(v) : []), [v, can]);
  const forecast = useMemo(() => {
    if (c.busy || v.phase !== 'action') return null;
    try { return SITES3.map(i => forecastSite(v, i)); } catch (e) { console.error(e); return null; }
  }, [v, c.busy]);
  const doomed = useMemo(() => {
    const s = new Set<number>();
    if (forecast) for (const i of SITES3) { const alive = new Set([...forecast[i].mineLeft, ...forecast[i].foeLeft]); for (const row of v.sites[i].units) for (const u of row) if (!alive.has(u.uid)) s.add(u.uid); }
    return s;
  }, [forecast]);

  // A pick only makes sense while it is still legal.
  useEffect(() => { if (pick && (!can || !matching(legal, pick).length)) setPick(null); }, [legal, can]);
  const acts = pick ? matching(legal, pick) : [];
  const okSites = new Set<SiteIndex>(), okUnits = new Set<number>();
  for (const a of acts) {
    if (a.type === 'move') okSites.add(a.to);
    else if (a.type === 'play' && a.site !== undefined && pick?.kind === 'card' && pick.site === undefined) okSites.add(a.site);
    else if ((a.type === 'play' || a.type === 'power') && a.target) { if (a.target.kind === 'site') okSites.add(a.target.site); else okUnits.add(a.target.uid); }
  }
  const instant = acts.length === 1 && ((acts[0].type === 'play' && !acts[0].target && acts[0].site === undefined) || (acts[0].type === 'power' && !acts[0].target)) ? acts[0] : null;

  const act = (a: Action) => { setPick(null); setTip(null); c.act(a); };
  const refuse = (text: string) => { sound('no'); c.say(text); };
  const start = (p: Pick): boolean => {
    if (c.busy || c.pending) return false;
    if (c.status !== 'online') { refuse('Not connected. Trying to reconnect…'); return false; }
    if (!matching(legal, p).length) { refuse(whyNot(v, p) ?? 'That is not possible now.'); return false; }
    setPick(p); setTip(null); return true;
  };
  /** The player pointed at a cairn or unit while something is picked. */
  const choose = (p: Pick, at: { site?: SiteIndex; uid?: number }) => {
    const list = matching(legal, p);
    const site = at.site ?? (at.uid !== undefined ? findUnit(v, at.uid)?.site : undefined);
    const now = list.find(a => (a.type === 'play' || a.type === 'power') && !a.target && !(a.type === 'play' && a.site !== undefined));
    if (now) return act(now);
    const move = list.find(a => a.type === 'move' && a.to === site);
    if (move) return act(move);
    if (p.kind === 'card' && p.site === undefined && list.some(a => a.type === 'play' && a.site !== undefined)) {
      const here = list.filter(a => a.type === 'play' && a.site === site);
      if (!here.length) return refuse(whyNotHere(v, p, at));
      if (here.length === 1) return act(here[0]);
      return setPick({ ...p, site });
    }
    const hit = list.find(a => (a.type === 'play' || a.type === 'power') && a.target && (a.target.kind === 'unit' ? a.target.uid === at.uid : a.target.site === site));
    if (hit) return act(hit);
    refuse(whyNotHere(v, p, at));
  };
  const pass = () => { if (can) { act({ type: 'pass' }); } else if (!c.busy && v.phase === 'action') refuse(`Wait: ${v.foe.name} is acting.`); };
  const power = () => { const p: Pick = { kind: 'power' }; if (pick?.kind === 'power') return setPick(null); if (start(p)) { const l = matching(legal, p); if (l.length === 1 && l[0].type === 'power' && !l[0].target) act(l[0]); } };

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
      const p: Pick | null = kind === 'card' || kind === 'unit' ? { kind, uid: Number(uid) } : null;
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
      const unit = hit?.closest<HTMLElement>('.board [data-uid]'), site = hit?.closest<HTMLElement>('[data-site]');
      if (unit || site) live.current.choose(d.pick!, { uid: unit ? Number(unit.dataset.uid) : undefined, site: site ? Number(site.dataset.site) as SiteIndex : undefined });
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
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || sheet || document.querySelector('[role=dialog]') || (e.target as Element).matches?.('input,textarea')) return;
      const n = Number(e.key);
      if (e.key === ' ') { e.preventDefault(); if (!e.repeat) { if (c.busy) c.skip(); else pass(); } }
      else if (e.key === 'Escape') { setPick(null); setTip(null); setTalk(false); }
      else if (n >= 1 && n <= 9) { const h = v.me.hand[n - 1]; if (h) { if (pick?.kind === 'card' && pick.uid === h.uid) setPick(null); else start({ kind: 'card', uid: h.uid }); } }
      else if ('qwe'.includes(e.key.toLowerCase()) && e.key.length === 1) { if (pick) choose(pick, { site: 'qwe'.indexOf(e.key.toLowerCase()) as SiteIndex }); }
      else if (e.key === 'p') power();
      else if (e.key === 'Enter' && instant && !(e.target as Element).closest?.('button')) act(instant);
    };
    addEventListener('keydown', key);
    return () => removeEventListener('keydown', key);
  });

  useFlip(root, `${SITES3.map(i => v.sites[i].units.map(r => r.map(u => u.uid).join()).join('/')).join('|')}#${v.me.hand.map(h => h.uid).join()}`);

  const clickUnit = (u: UnitInst, e: MouseEvent) => {
    if (pick && !(pick.kind === 'unit' && pick.uid === u.uid)) return choose(pick, { uid: u.uid });
    if (pick) return setPick(null);
    const p: Pick = { kind: 'unit', uid: u.uid };
    if (u.owner === v.seat && matching(legal, p).length) return void start(p);
    if (u.owner === v.seat && can) c.say(whyNot(v, p) ?? '');
    tipFrom(e.currentTarget as Element, true);
  };
  const clickHand = (uid: number, e: MouseEvent) => {
    if (pick?.kind === 'card' && pick.uid === uid) return setPick(null);
    if (!start({ kind: 'card', uid })) tipFrom(e.currentTarget as Element, true);
  };

  const foeSeat: Seat = v.seat === 0 ? 1 : 0;
  const pickedCard = pick?.kind === 'card' ? CARD[v.me.hand.find(h => h.uid === pick.uid)?.def ?? ''] : undefined;
  const pickedUnit = pick?.kind === 'unit' ? findUnit(v, pick.uid)?.unit : undefined;
  const pickedDef = pickedCard ?? (pickedUnit && CARD[pickedUnit.def]);
  const myPower = WARDEN[v.me.warden], over = v.phase === 'over' && !c.busy;
  const dusk = c.busy && c.clash !== null;
  const turn = v.phase !== 'action' || dusk ? 'none' : v.active === v.seat ? 'me' : 'foe';
  const endsDay = v.passes === 1 && turn === 'me';

  return (
    <div class={`match turn-${turn} ${pick ? 'picking' : ''} ${c.busy ? 'busy' : ''}`} ref={root} onPointerDownCapture={() => { if (c.busy) c.skip(); }}>
      <Moor round={v.round} />

      <header class={`bar foe-bar ${turn === 'foe' ? 'acting' : ''}`}>
        <div class="who" data-tip={`warden:${v.foe.warden}`} tabIndex={0} role="button" aria-label={`${v.foe.name}, ${WARDEN[v.foe.warden]?.name}`} onClick={e => tipFrom(e.currentTarget, true)}>
          <Portrait warden={v.foe.warden} />
          <div class="who-text"><b class="pname">{v.foe.name}</b>
            <small>{!c.foeOnline ? 'Disconnected' : turn === 'foe' ? <span class="thinking">Thinking</span> : c.lastFoe || WARDEN[v.foe.warden]?.title}</small></div>
        </div>
        {c.emotes.foe && <div class="bubble">{EMOTES[c.emotes.foe]}</div>}
        <div class="tally">
          <span class="chip" title="Embers"><Icon name="ember" />{v.foe.embers}</span>
          <span class="chip" title="Cards in hand"><Icon name="cards" />{v.foe.handCount}</span>
          <span class="chip" title="Cards left in deck"><Icon name="deck" />{v.foe.deckCount}</span>
        </div>
        <LightTrack who="foe" n={v.foe.light} name={v.foe.name} bump={c.bump === 'foe'} />
        <div class="round" title={`Initiative: ${v.first === v.seat ? 'you lead' : `${v.foe.name} leads`} this round`}>
          <b>Round {Math.max(1, v.round)}<i>/{RULES.lastRound}</i></b>
          <small><Icon name="light" />{lightValue(Math.max(1, v.round))} per cairn</small>
          <small class="lead"><Icon name="lead" />{v.first === v.seat ? 'You lead' : 'They lead'}</small>
        </div>
        <nav class="tools">
          <button class="icon-btn" aria-label="Event log" title="Event log" onClick={() => setSheet('log')}><Icon name="log" /></button>
          <button class="icon-btn" aria-label="How to play" title="How to play" onClick={() => setSheet('rules')}><Icon name="book" /></button>
          <MuteButton />
          <button class="icon-btn" aria-label="Concede" title="Concede" onClick={() => setSheet('concede')}><Icon name="flag" /></button>
        </nav>
      </header>

      <main class="board">
        {SITES3.map(i => {
          const s = v.sites[i], def = SITE[s.def], f = forecast?.[i];
          const mine = s.units[v.seat], foes = s.units[foeSeat];
          const lit = f ? (f.holder === null ? null : f.holder === v.seat ? 'me' : 'foe') : null;
          const sum = (l: UnitInst[]) => l.reduce((t, u) => t + effectivePower(u), 0);
          const line = (units: UnitInst[], who: 'me' | 'foe') => (
            <div class={`line ${who}`} data-n={units.length}>
              {units.map(u => <Unit key={u.uid} u={u} c={c} doomed={doomed.has(u.uid)} mine={who === 'me'} picked={pick?.kind === 'unit' && pick.uid === u.uid}
                ok={okUnits.has(u.uid)} movable={!pick && who === 'me' && legal.some(a => a.type === 'move' && a.unit === u.uid)} onClick={e => { e.stopPropagation(); clickUnit(u, e); }} />)}
              {who === 'me' && pickedCard && pick?.kind === 'card' && pick.site === i && <div class="unit placing"><img src={cardArt(pickedCard.id, pickedCard.motif, pickedCard.order)} alt="" /></div>}
              {!units.length && !(pick?.kind === 'card' && pick.site === i) && <span class="empty">{who === 'me' ? (okSites.has(i) ? 'Place here' : '') : ''}</span>}
            </div>);
          return (
            <section key={i} class={`lane ${okSites.has(i) ? 'ok' : ''} ${c.clash === i ? 'clashing' : ''} ${c.clash !== null && c.clash !== i ? 'aside' : ''}`} data-site={i} aria-label={def?.name}
              onClick={() => { if (pick) choose(pick, { site: i }); }}>
              {line(foes, 'foe')}
              <div class={`site held-${lit ?? 'none'}`} data-tip={`site:${i}`}>
                <Cairn lit={lit} />
                <div class="site-text">
                  <h3>{def?.name ?? ''}</h3>
                  <p>{def && <RulesText text={def.text} />}</p>
                  <div class="forecast" aria-live="off">
                    {f ? (mine.length || foes.length ? (lit === 'me' ? 'You would hold it' : lit === 'foe' ? 'They would hold it' : 'Nobody would hold it') : 'Unlit') : ''}
                  </div>
                </div>
                <div class="sums" title="Total power now: theirs above, yours below"><span class="sum-foe">{sum(foes)}</span><span class="sum-me">{sum(mine)}</span></div>
                {okSites.has(i) && <button class="site-pick" aria-label={`Choose ${def?.name}`} onClick={e => { e.stopPropagation(); if (pick) choose(pick, { site: i }); }}>Choose</button>}
              </div>
              {line(mine, 'me')}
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
            <span class="chip big" title="Your embers"><Icon name="ember" />{v.me.embers}<i>embers</i></span>
            <span class="chip" title="Cards left in your deck"><Icon name="deck" />{v.me.deckCount}</span>
            <button class="icon-btn" aria-label="Say something" aria-expanded={talk} onClick={() => setTalk(!talk)}><Icon name="talk" /></button>
          </div>
          {talk && <div class="talk">{(Object.keys(EMOTES) as EmoteId[]).map(id => <button key={id} onClick={() => { c.conn.emote(id); setTalk(false); }}>{EMOTES[id]}</button>)}</div>}
        </div>
        <div class={`hand n${v.me.hand.length}`} style={{ '--n': v.me.hand.length }}>
          {v.me.hand.map((h, i) => {
            const def = CARD[h.def];
            if (!def) return null;
            const playable = legal.some(a => a.type === 'play' && a.card === h.uid), picked = pick?.kind === 'card' && pick.uid === h.uid;
            return <button key={h.uid} class={`hand-card ${playable ? 'playable' : ''} ${picked ? 'picked' : ''} ${picked && drag ? 'lifted' : ''}`} style={{ '--i': i }} data-flip={`h${h.uid}`} data-drag={`card:${h.uid}`} data-tip={`hand:${h.uid}`}
              aria-pressed={picked} aria-label={`${def.name}, cost ${def.cost}${def.type === 'unit' ? `, ${def.power} power, ${def.health} health` : ', rite'}. ${def.text}`} onClick={e => clickHand(h.uid, e)}>
              <CardFace def={def} dim={turn === 'me' && !c.busy && !playable} />{i < 9 && <kbd>{i + 1}</kbd>}
            </button>;
          })}
          {!v.me.hand.length && v.phase === 'action' && <span class="empty">Your hand is empty. You draw {RULES.drawPerRound} at dawn.</span>}
        </div>
        <div class="controls">
          <div class="turn"><b>{dusk ? 'Dusk' : turn === 'me' ? 'Your turn' : turn === 'foe' ? 'Their turn' : v.phase === 'over' ? 'Game over' : 'Opening hands'}</b><Clock deadline={c.deadline} running={v.phase !== 'over'} mine={turn === 'me'} /></div>
          <button class={`btn power o-${myPower.order} ${pick?.kind === 'power' ? 'on' : ''}`} data-tip={`warden:${v.me.warden}`} aria-disabled={!legal.some(a => a.type === 'power')} onClick={power}>
            <span>{myPower.power.name}</span><span class="mini-cost"><Icon name="ember" />{myPower.power.cost}</span></button>
          <button class={`btn pass ${endsDay ? 'ends' : ''}`} aria-disabled={!can} onClick={pass}><span>Pass</span><small>{endsDay ? 'starts dusk' : 'both pass: dusk'}</small></button>
          {pick && <div class="prompt" role="status">
            <span><b>{pick.kind === 'power' ? myPower.power.name : pickedDef?.name}</b><em>{promptFor(v, pick)}</em>
              <span class="prompt-text">{pick.kind === 'power' ? myPower.power.text : pickedDef && <RulesText text={pickedDef.text} />}</span></span>
            {instant && <button class="btn small go" onClick={() => act(instant)}>Play</button>}
            <button class="btn small" onClick={() => setPick(null)}>Cancel</button></div>}
        </div>
      </footer>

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
      {sheet === 'rules' && <Sheet title="How to play" onClose={() => setSheet(null)} wide><RulesBody /></Sheet>}
      {sheet === 'concede' && <Sheet title={over ? 'Leave the table?' : 'Concede this game?'} onClose={() => setSheet(null)}>
        <p>{over ? 'The game is finished.' : `${v.foe.name} will win. This cannot be undone.`}</p>
        <div class="row"><button class="btn danger" onClick={() => { setSheet(null); if (over) onExit(); else c.act({ type: 'concede' }); }}>{over ? 'Leave' : 'Concede'}</button><button class="btn" onClick={() => setSheet(null)}>Keep playing</button></div></Sheet>}
    </div>
  );
}

function Unit({ u, c, doomed, mine, picked, ok, movable, onClick }: { u: UnitInst; c: MatchController; doomed: boolean; mine: boolean; picked: boolean; ok: boolean; movable: boolean; onClick: (e: MouseEvent) => void }) {
  const def = CARD[u.def];
  if (!def) return null;
  const pw = effectivePower(u), pops = c.pops.filter(p => p.uid === u.uid).slice(-3);
  return (
    <button class={`unit o-${def.order} ${u.keywords.includes('guard') ? 'guard' : ''} ${picked ? 'picked' : ''} ${ok ? 'ok' : ''} ${movable ? 'movable' : ''} ${c.dying.has(u.uid) ? 'dying' : ''} ${c.shake.has(u.uid) ? 'shake' : ''} ${doomed ? 'doomed' : ''}`}
      data-uid={u.uid} data-flip={`u${u.uid}`} data-tip={`unit:${u.uid}`} data-drag={mine ? `unit:${u.uid}` : undefined} onClick={onClick}
      aria-label={`${def.name}, ${mine ? 'yours' : 'enemy'}, ${pw} power, ${u.health} of ${u.maxHealth} health${u.keywords.length ? ', ' + u.keywords.join(', ') : ''}${doomed ? ', would die at dusk' : ''}`}>
      <span class="unit-in">
        <img src={cardArt(def.id, def.motif, def.order)} alt="" draggable={false} />
        <span class="unit-keys">{u.keywords.map(k => (k === 'ward' && !u.wardUp ? null : <i key={k} class="uk"><Icon name={k} /></i>))}</span>
        {doomed && <i class="doom"><Icon name="skull" /></i>}
        <span class="unit-name">{def.name}</span>
        <span class="unit-stats">
          <b class={`stat stat-power ${pw > def.power! ? 'up' : pw < def.power! ? 'down' : ''}`}>{pw}</b>
          <b class={`stat stat-health ${u.health < u.maxHealth ? 'down' : u.health > def.health! ? 'up' : ''}`}>{u.health}</b>
        </span>
      </span>
      {pops.map((p, i) => <span key={p.id} class={`pop ${p.tone}`} style={{ '--k': i }}>{p.text}</span>)}
    </button>
  );
}

function LightTrack({ who, n, name, bump }: { who: 'me' | 'foe'; n: number; name: string; bump: boolean }) {
  return (
    <div class={`light light-${who} ${bump ? 'bump' : ''}`} data-light={who} role="img" aria-label={`${name}: ${n} of ${RULES.lightToWin} light`} title={`Light: ${n} of ${RULES.lightToWin}`}>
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
    const a = document.querySelector(o.site === null ? '.board' : `[data-site="${o.site}"] .cairn`)?.getBoundingClientRect(), b = document.querySelector(`[data-light=${o.who}]`)?.getBoundingClientRect();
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
  else if (kind === 'site') { const s = SITE[v.sites[Number(id)].def]; body = s && <div class="site-detail"><h3>{s.name}</h3><p><RulesText text={s.text} /></p><p class="soft">Whoever has more power standing here after the clash gains {lightValue(Math.max(1, v.round))} light this round.</p></div>; }
  else if (kind === 'unit') { const f = findUnit(v, Number(id)); body = f && CARD[f.unit.def] && <CardDetail def={CARD[f.unit.def]} unit={f.unit} />; }
  else { const h = v.me.hand.find(x => x.uid === Number(id)); body = h && CARD[h.def] && <CardDetail def={CARD[h.def]} />; }
  return body ? <div class="tip" ref={ref}>{body}</div> : null;
}

function Mulligan({ c }: { c: MatchController }) {
  const v = c.view!;
  const [out, setOut] = useState<number[]>([]);
  const flip = (uid: number) => setOut(o => (o.includes(uid) ? o.filter(x => x !== uid) : [...o, uid]));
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
      <p>{done ? `Waiting for ${v.foe.name}…` : 'Choose any cards to replace. You do this once.'} {v.first === v.seat ? 'You lead the first round.' : `${v.foe.name} leads the first round.`} <Clock deadline={c.deadline} running mine={!done} /></p>
      <div class="mull-cards">{v.me.hand.map((h, i) => CARD[h.def] && <button key={h.uid} class={`mull-card ${out.includes(h.uid) ? 'out' : ''}`} disabled={done} aria-pressed={out.includes(h.uid)} onClick={() => flip(h.uid)}>
        <CardFace def={CARD[h.def]} size="big" />{out.includes(h.uid) && <span class="out-tag">Replace</span>}<kbd>{i + 1}</kbd></button>)}</div>
      {!done && <button class="btn go large" disabled={c.pending} onClick={() => c.act({ type: 'mulligan', cards: out })}>{out.length ? `Replace ${out.length} card${out.length > 1 ? 's' : ''}` : 'Keep all'}</button>}
    </div></div>
  );
}
function GameOver({ c, onExit }: { c: MatchController; onExit: () => void }) {
  const v = c.view!, won = v.winner === v.seat, draw = v.winner === 'draw';
  const [hidden, hide] = useState(false);
  const why = { light: won ? `You reached ${v.me.light} light.` : `${v.foe.name} reached ${v.foe.light} light.`, rounds: 'The last round is over.', concede: won ? `${v.foe.name} conceded.` : 'You conceded.', timeout: won ? `${v.foe.name} ran out of time.` : 'You ran out of time.' }[v.endReason ?? 'light'];
  const iAsked = c.rematch[v.seat], theyAsked = c.rematch[v.seat === 0 ? 1 : 0];
  if (hidden) return <button class="btn go reopen" onClick={() => hide(false)}>Show result</button>;
  return (
    <div class="veil"><div class={`result ${won ? 'won' : draw ? 'drawn' : 'lost'}`} role="dialog" aria-modal="true" aria-label="Game over">
      <Cairn lit={won ? 'me' : draw ? null : 'foe'} />
      <h2>{draw ? 'The night is shared' : won ? 'The moor is yours' : `${v.foe.name} holds the moor`}</h2>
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
export { siteName };
