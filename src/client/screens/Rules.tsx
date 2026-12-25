import { useMemo } from 'preact/hooks';
import { RULES } from '../../shared/rules.ts';
import { CARD } from '../../shared/cards.ts';
import { Cairn } from '../art/Scene.tsx';
import { cardArt } from '../art/compose.ts';
import { KEYWORD_TEXT, TRIGGER_TEXT } from '../match/text.ts';
import { CardFace } from '../ui/Card.tsx';
import { Icon } from '../ui/Icon.tsx';

const Mini = ({ id, p, h, hit }: { id: string; p: number; h: string; hit?: boolean }) => <span class={`rule-unit ${hit ? 'hit' : ''}`}><img src={cardArt(id, CARD[id].motif, CARD[id].order)} alt="" /><b>{p}</b><b>{h}</b></span>;

export function RulesBody() {
  const sample = useMemo(() => CARD['spore-gatherer'], []);
  return (
    <div class="rules">
      <p class="lede">Two wardens race to light the cairns of a night moor. Have more power standing at a cairn at dusk and it gives you light. First to {RULES.lightToWin} light wins.</p>
      <section class="rule-fig"><div class="fig"><CardFace def={sample} size="big" /></div>
        <div><h3>A card</h3><p>Top left is its <b>cost</b> in embers. A unit has <b>power</b> on the left, the damage it deals and its weight when a cairn is counted, and <b>health</b> on the right. A <b>rite</b> has neither: it takes effect once and is gone.</p>
          <h3>Dawn</h3><p>Draw {RULES.drawPerRound} cards (you can hold {RULES.handMax}). You get one ember more than the round number, up to {RULES.emberMax}. Up to {RULES.emberCarry} unspent embers carry over.</p>
          <h3>Day</h3><p>Take turns doing <b>one thing</b>: play a card, move a unit to another cairn (costs {RULES.moveCost}, once a round, not in the round it arrived), use your warden's power, or pass. You can act again after passing. Two passes in a row end the day.</p></div></section>
      <section class="rule-fig"><div class="fig clash-fig"><div><Mini id="tollgate-twins" p={2} h="6→1" hit /><Mini id="causeway-dog" p={3} h="3" /></div><Cairn lit="me" /><div><Mini id="peat-ox" p={5} h="8→3" hit /></div></div>
        <div><h3>Dusk: the clash</h3><p>Cairns are settled from left to right. Both lines strike at the same time. Damage goes to units with <b>guard</b> first, then from the front (left) to the back, and what is left over spills on to the next unit. Damage stays between rounds.</p>
          <p>Then whoever has more power still standing takes the light: {RULES.lightByRound.map((l, i, a) => `${l.value} from round ${l.from}${i < a.length - 1 ? ', ' : ''}`)}. A tie gives nothing.</p>
          <p>A skull <Icon name="skull" /> marks units that would fall if the day ended now, and the flame on each cairn shows who would hold it.</p></div></section>
      <section><h3>The end</h3><p>Reach {RULES.lightToWin} light at the end of a round to win. If both do, the higher total wins. After round {RULES.lastRound}, the higher total wins. The lead passes to the other player every round.</p></section>
      <section class="two"><div><h3>Keywords</h3><dl>{Object.entries(KEYWORD_TEXT).map(([k, t]) => <div key={k}><dt><Icon name={k} />{k}</dt><dd>{t}</dd></div>)}</dl></div>
        <div><h3>When things happen</h3><dl>{Object.entries(TRIGGER_TEXT).map(([k, t]) => <div key={k}><dt>{k}</dt><dd>{t}</dd></div>)}</dl></div></section>
      <section><h3>Decks</h3><p>One warden and {RULES.deckSize} cards, at most {RULES.maxCopies} of each. Use your warden's order, one other order, and any wayfarers.</p>
        <h3>Controls</h3><p>Drag a card or unit to where you want it, or click it and then click the target. Hover, or press and hold on a touch screen, to read a card.</p>
        <p class="keylist"><kbd>1</kbd>–<kbd>9</kbd> choose a card <kbd>Q</kbd><kbd>W</kbd><kbd>E</kbd> choose a cairn <kbd>P</kbd> warden power <kbd>Space</kbd> pass <kbd>Esc</kbd> cancel</p></section>
    </div>
  );
}
