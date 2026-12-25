import { render } from 'preact';
import { Moor } from './art/Scene.tsx';
import { go, usePath } from './lib/router.ts';
import { applyCardTextOverlay } from './lib/cardText.ts';
import { applyTheme } from './lib/theme.ts';
import { Decks } from './screens/Decks.tsx';
import { Home } from './screens/Home.tsx';
import { Practice, Room } from './screens/Play.tsx';
import { RulesBody } from './screens/Rules.tsx';
import { Icon } from './ui/Icon.tsx';
import './styles/themes.css';
import './styles/base.css';
import './styles/cards.css';
import './styles/pages.css';
import './styles/match.css';

function App() {
  const path = usePath();
  const room = /^\/r\/([A-Za-z0-9]{1,12})\/?$/.exec(path);
  if (room) return <Room key={room[1]} code={room[1].toUpperCase()} />;
  if (path === '/practice') return <Practice />;
  if (path === '/decks') return <Decks />;
  if (path === '/rules') return <div class="page"><Moor round={4} /><section class="panel rules-page"><header><button class="btn" onClick={() => go('/')}><Icon name="back" />Start</button><h1>How to play</h1></header><RulesBody /></section></div>;
  return <Home />;
}
applyTheme();
applyCardTextOverlay();
render(<App />, document.getElementById('app')!);
