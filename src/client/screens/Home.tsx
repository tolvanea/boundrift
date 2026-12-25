import { useEffect, useRef, useState } from 'preact/hooks';
import { Fountain } from '../art/Scene.tsx';
import { go } from '../lib/router.ts';
import { markJoined } from '../lib/store.ts';
import { createRoom, joinQueue } from '../net/online.ts';
import { clearPractice, savedPractice, type BotLevel } from '../net/practice.ts';
import { DeckPicker, MuteButton, NameField } from '../ui/bits.tsx';
import { Icon } from '../ui/Icon.tsx';
import { Settings } from './Settings.tsx';

/** Which room came from the stranger queue, so the waiting text fits. */
export const origin = { queue: '' };

export function Home() {
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [queue, setQueue] = useState(false);
  const [settings, setSettings] = useState(false);
  const friend = async () => {
    setBusy(true); setError('');
    try { const code = await createRoom(); markJoined(code); go(`/r/${code}`); }
    catch { setError('The game server cannot be reached. You can still practise.'); setBusy(false); }
  };
  const practise = (level: BotLevel, resume = false) => { if (!resume) clearPractice(); go(`/practice?level=${level}`); };
  return (
    <div class="page home"><Fountain />
      <div class="home-grid">
        <header class="title"><h1>Riftbound</h1><p>A browser clone of Riftbound, the League of Legends trading card game.</p><p class="soft"><small>Riftbound and League of Legends are trademarks of Riot Games. This unofficial fan project is not endorsed by Riot Games.</small></p></header>
        {queue ? <Queue onStop={() => setQueue(false)} /> : <>
          <section class="panel play"><h2>Play</h2>
            <button class="choice main" disabled={busy} onClick={friend}><Icon name="share" /><span><b>{busy ? 'Making a room…' : 'Play a friend'}</b><small>Get a link to send them</small></span></button>
            <button class="choice" onClick={() => setQueue(true)}><Icon name="lead" /><span><b>Play a stranger</b><small>Wait for the next player to come by</small></span></button>
            <div class="choice split"><Icon name="cards" /><span><b>Practise</b><small>Against the computer, no connection needed</small></span>
              <span class="row"><button class="btn small" onClick={() => practise('easy')}>Easy</button><button class="btn small" onClick={() => practise('normal')}>Normal</button></span></div>
            {savedPractice() && <button class="btn" onClick={() => practise('normal', true)}>Continue the practice game</button>}
            {error && <p class="error" role="alert">{error}</p>}
          </section>
          <section class="panel you"><NameField /><DeckPicker />
            <div class="row"><button class="btn" onClick={() => go('/decks')}><Icon name="deck" />Build decks</button><button class="btn" onClick={() => go('/rules')}><Icon name="book" />How to play</button><button class="btn" onClick={() => setSettings(true)}><Icon name="settings" />Settings</button><MuteButton /></div></section>
        </>}
        <footer class="home-foot"><a href="https://github.com/tolvanea/boundrift" target="_blank" rel="noopener noreferrer"><Icon name="fork" />Fork me on GitHub</a></footer>
      </div>
      {settings && <Settings onClose={() => setSettings(false)} />}
    </div>
  );
}

function Queue({ onStop }: { onStop: () => void }) {
  const [t, setT] = useState(0), [waiting, setWaiting] = useState<number | null>(null), [ok, setOk] = useState(false);
  const began = useRef(Date.now());
  useEffect(() => {
    const clock = setInterval(() => setT(Math.floor((Date.now() - began.current) / 1000)), 500);
    const stop = joinQueue({ waiting: setWaiting, status: s => setOk(s === 'online'), matched: code => { origin.queue = code; markJoined(code); go(`/r/${code}`); } });
    return () => { clearInterval(clock); stop(); };
  }, []);
  return (
    <section class="panel queue" role="status"><h2>Looking for a stranger</h2>
      <div class="elapsed">{Math.floor(t / 60)}:{String(t % 60).padStart(2, '0')}</div>
      <p>{!ok ? 'Connecting to the game server…' : waiting && waiting > 1 ? 'Someone else is here. Pairing you up…' : 'You are first in line. The game starts when someone joins.'}</p>
      {t >= 30 && <p class="soft">It is quiet tonight. A practice game is always open, or send a friend a link.</p>}
      <button class="btn" onClick={onStop}>Stop looking</button></section>
  );
}
