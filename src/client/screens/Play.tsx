/** The two routes that end in a match: /r/CODE and /practice. */
import { useEffect, useReducer, useRef, useState } from 'preact/hooks';
import { Cairn, Moor } from '../art/Scene.tsx';
import { go } from '../lib/router.ts';
import { chosenDeck, clearJoined, markJoined, plain, token, wasJoined } from '../lib/store.ts';
import { MatchController } from '../match/controller.ts';
import { Match } from '../match/Match.tsx';
import type { MatchConnection } from '../net/connection.ts';
import { OnlineConnection, roomInfo } from '../net/online.ts';
import { PracticeConnection } from '../net/practice.ts';
import { CopyButton, DeckPicker, NameField, playerName } from '../ui/bits.tsx';
import { Icon } from '../ui/Icon.tsx';
import { origin } from './Home.tsx';

function useController(make: () => MatchConnection): MatchController | null {
  const [c, set] = useState<MatchController | null>(null);
  const [, redraw] = useReducer((n: number, _: void) => n + 1, 0);
  const first = useRef(make);
  useEffect(() => {
    const m = new MatchController(first.current());
    set(m); const off = m.subscribe(() => redraw());
    return () => { off(); m.destroy(); m.conn.dispose(); };
  }, []);
  return c;
}

export function Practice() {
  const c = useController(() => new PracticeConnection({ deck: plain(chosenDeck()), name: playerName(), level: new URLSearchParams(location.search).get('level') === 'easy' ? 'easy' : 'normal', resume: true }));
  if (!c?.view) return null;
  return <Match c={c} onExit={() => { if (c.view?.phase === 'over') c.conn.leave(); go('/'); }} />;
}

export function Room({ code }: { code: string }) {
  const [state, setState] = useState<'checking' | 'form' | 'in' | 'gone' | 'full' | 'down'>(wasJoined(code) ? 'in' : 'checking');
  const [note, setNote] = useState(''), [again, retry] = useState(0);
  useEffect(() => {
    if (state !== 'checking') return;
    let on = true;
    roomInfo(code).then(r => { if (on) setState(!r.exists ? 'gone' : r.open ? 'form' : 'full'); }, () => { if (on) setState('down'); });
    return () => { on = false; };
  }, [state, again]);
  if (state === 'in') return <Table code={code} onRefused={(why, msg) => { clearJoined(); if (why === 'badDeck') { setNote(msg); setState('form'); } else setState(why === 'full' ? 'full' : 'gone'); }} />;
  const text = { gone: ['No such room', 'The link may be mistyped, or the room has closed. Rooms close after a day.'], full: ['This room is full', 'Two players are already at the table. Ask your friend for a new link, or make one yourself.'], down: ['The server is not answering', 'Check your connection and try again.'] } as const;
  return (
    <div class="page"><Moor round={5} />
      <section class="panel solo">
        <Cairn lit={state === 'form' ? 'foe' : null} />
        {state === 'checking' && <h2>Finding the room…</h2>}
        {state === 'form' && <><h2>A friend is waiting</h2><p>Room {code}</p>{note && <p class="error" role="alert">{note}</p>}<NameField /><DeckPicker /><button class="btn go large" onClick={() => { markJoined(code); setState('in'); }}>Join the game</button></>}
        {(state === 'gone' || state === 'full' || state === 'down') && <><h2>{text[state][0]}</h2><p>{text[state][1]}</p>
          <div class="row">{state === 'down' && <button class="btn go" onClick={() => { retry(again + 1); setState('checking'); }}>Try again</button>}<button class="btn" onClick={() => go('/')}>To the start</button></div></>}
      </section></div>
  );
}

function Table({ code, onRefused }: { code: string; onRefused: (why: string, message: string) => void }) {
  const c = useController(() => new OnlineConnection(code, token(), playerName(), plain(chosenDeck())));
  const refused = c && !c.view && (c.endedCode === 'full' || c.endedCode === 'notFound' || c.endedCode === 'badDeck') ? c.endedCode : null;
  useEffect(() => { if (refused) onRefused(refused, c!.ended ?? ''); }, [refused]);
  const exit = () => { if (!c || !c.view || c.view.phase === 'over') { c?.conn.leave(); clearJoined(); } go('/'); };
  if (c?.view) return <Match c={c} onExit={exit} />;
  const link = `${location.origin}/r/${code}`, stranger = origin.queue === code;
  return (
    <div class="page"><Moor round={4} />
      <section class="panel solo" role="status"><Cairn lit={c?.waitingCode ? 'me' : null} />
        {c?.ended ? <><h2>This table is closed</h2><p>{c.ended}</p><button class="btn go" onClick={exit}>To the start</button></>
          : !c?.waitingCode ? <><h2>{c?.status === 'reconnecting' ? 'Reconnecting…' : 'Sitting down…'}</h2><button class="btn" onClick={exit}>Cancel</button></>
          : stranger ? <><h2>Opponent found</h2><p>Waiting for them to sit down…</p><button class="btn" onClick={exit}>Leave</button></>
          : <><h2>Send this link to your friend</h2><p>The game starts when they join. Keep this page open.</p>
            <input class="link" readOnly value={link} aria-label="Link to this room" onFocus={e => e.currentTarget.select()} />
            <div class="row"><CopyButton text={link} label="Copy link" />{'share' in navigator && <button class="btn" onClick={() => { navigator.share({ title: 'Riftcap', text: 'Play Riftcap, a browser clone of Riftbound, with me.', url: link }).catch(() => {}); }}><Icon name="share" />Share</button>}
              <button class="btn" onClick={exit}>Cancel</button></div>
            <p class="waiting">Waiting for your friend</p></>}
      </section></div>
  );
}
