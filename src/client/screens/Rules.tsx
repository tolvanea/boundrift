import { RULES } from '../../shared/rules.ts';
import { CARD } from '../../shared/cards.ts';
import { Cairn } from '../art/Scene.tsx';
import { cardArt } from '../art/compose.ts';
import { KEYWORD_TEXT, TRIGGER_TEXT, keywordLabel } from '../match/text.ts';
import { CardFace } from '../ui/Card.tsx';
import { Icon } from '../ui/Icon.tsx';

const Mini = ({ id, p, hit }: { id: string; p: string; hit?: boolean }) => <span class={`rule-unit ${hit ? 'hit' : ''}`}><img src={cardArt(id, CARD[id].motif, CARD[id].order)} alt="" /><b>{p}</b></span>;
const TRIGGERS = ['Deathknell', 'Conquer', 'Hold', 'Attack', 'Defend', 'Legion'];

export function RulesBody() {
  return (
    <div class="rules">
      <p class="lede">Two Champion Legends lead their armies across the battlefields. Conquer and hold battlefields to score. First to {RULES.lightToWin} points wins, but the final point must follow the conquest rule below.</p>
      <section class="rule-fig"><div class="fig"><CardFace def={CARD['bracken-ram']} size="big" /></div>
        <div><h3>Cards and costs</h3><p>A card’s upper-left number is its <b>Energy</b> cost. Domain symbols are its <b>Power</b> cost. A <b>unit</b> has <b>Might</b>: the damage it assigns in combat and the damage needed to kill it. A <b>spell</b> resolves once. <b>Gear</b> stays in your Base; Equipment can attach to a unit and add its Might bonus and effect text.</p>
          <h3>Runes</h3><p>You channel {RULES.kindlePerTurn} runes each turn. Exhaust a ready rune to add 1 <b>Energy</b>; it readies next turn. Recycle a rune to the bottom of its Rune Deck to add 1 <b>Power</b> of its domain. One rune can produce both, Energy first. Cards pay their costs automatically when you play them.</p>
          <h3>Your turn</h3><p><b>Awaken:</b> ready your objects. <b>Beginning:</b> beginning effects happen, then you hold and score your battlefields. <b>Channel:</b> channel runes. <b>Draw:</b> draw {RULES.drawPerTurn}. <b>Main:</b> play cards, move units, and use abilities. <b>Ending:</b> end effects happen, damage heals, this-turn effects end, and unspent Energy and Power are lost.</p></div></section>
      <section class="rule-fig"><div class="fig clash-fig"><div><Mini id="tollgate-twins" p="3" hit /><Mini id="causeway-dog" p="2" hit /></div><Cairn lit="me" /><div><Mini id="peat-ox" p="7" /></div></div>
        <div><h3>Moving</h3><p>Units enter exhausted, in your Base or at a battlefield you control. Exhaust a ready unit to make a standard move between your Base and a battlefield. Ganking also allows battlefield-to-battlefield moves. Pick several units to move them together.</p>
          <h3>Showdown and combat</h3><p>Contesting a battlefield opens a <b>showdown</b>. Players alternate playing Action and Reaction cards until both pass. If only one side has units, it conquers. If both do, they fight <b>combat</b>: both sides assign their Might simultaneously, killing one unit before moving to the next. Tank takes damage first; Backline takes it last.</p>
          <p>If defenders remain, surviving attackers return to Base. If only attackers remain, they conquer the battlefield.</p></div></section>
      <section><h3>Scoring</h3><p>Conquering scores {RULES.takeLight} point; holding at your Beginning Phase scores {RULES.holdLight}. Each battlefield can score for you at most once per turn. The winning point cannot come from a single conquest unless you scored every battlefield that turn; draw a card instead. If your Main Deck runs out, recycle your Trash into it and an opponent scores 1 point before you finish the action.</p></section>
      <section><h3>The Chain</h3><p>Spells and abilities wait on the <b>Chain</b>, newest resolving first after all players pass. <b>Action</b> cards also work in showdowns; <b>Reaction</b> cards work in showdowns and in response to the Chain. When your abilities trigger together, choose their order. The turn player’s triggers enter first, so the other player’s resolve first.</p></section>
      <section><h3>XP, Empower, and Banishment</h3><p><b>Hunt</b> grants <b>XP</b> when a unit conquers or holds. Level abilities check your current XP; other effects can spend it. Pay a card’s <b>Empower</b> cost once to keep it Empowered while it remains in play. <b>Banished</b> cards leave the game; banishing a unit is not killing it and does not trigger Deathknell.</p></section>
      <section class="two"><div><h3>Keywords</h3><dl>{Object.entries(KEYWORD_TEXT).map(([k, t]) => <div key={k}><dt><Icon name={k} />{keywordLabel(k, 1)}</dt><dd>{t}</dd></div>)}</dl></div>
        <div><h3>When things happen</h3><dl>{TRIGGERS.map(k => <div key={k}><dt>{k}</dt><dd>{TRIGGER_TEXT[k]}</dd></div>)}</dl><p><b>Buff:</b> a +1 Might counter. A unit normally has at most one. <b>Stun:</b> the unit contributes no combat damage this turn.</p></div></section>
      <section><h3>Deckbuilding</h3><p>Bring one Champion Legend, one matching Chosen Champion, and at least {RULES.deckMin - 1} other Main Deck cards in the legend’s domains or colorless, with at most {RULES.maxCopies} copies of a name including the Chosen Champion. A deck has at most {RULES.keepsakes} Signature cards, all matching the legend’s champion tag. Also bring {RULES.wicks} runes in those domains and {RULES.deckSites} different battlefields; one of each player’s battlefields is selected for the game.</p>
        <h3>Controls</h3><p>Drag a card or unit to its destination, or click it and then click the target. Hover, or press and hold on a touch screen, to read the official card and its current state.</p>
        <p class="keylist"><kbd>1</kbd>–<kbd>9</kbd> choose a card <kbd>Q</kbd> Base <kbd>W</kbd><kbd>E</kbd> battlefields <kbd>P</kbd> legend ability <kbd>Space</kbd> pass or end turn <kbd>Esc</kbd> cancel</p></section>
    </div>
  );
}
