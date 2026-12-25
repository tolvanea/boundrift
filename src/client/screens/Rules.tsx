import { RULES } from '../../shared/rules.ts';
import { CARD } from '../../shared/cards.ts';
import { Cairn } from '../art/Scene.tsx';
import { cardArt } from '../art/compose.ts';
import { KEYWORD_TEXT, TRIGGER_TEXT } from '../match/text.ts';
import { CardFace } from '../ui/Card.tsx';
import { Icon } from '../ui/Icon.tsx';

const Mini = ({ id, p, hit }: { id: string; p: string; hit?: boolean }) => <span class={`rule-unit ${hit ? 'hit' : ''}`}><img src={cardArt(id, CARD[id].motif, CARD[id].order)} alt="" /><b>{p}</b></span>;

export function RulesBody() {
  return (
    <div class="rules">
      <p class="lede">Two wardens race to light the cairns of a night moor. Send units to take the two cairns and keep them. First to {RULES.lightToWin} light wins.</p>
      <section class="rule-fig"><div class="fig"><CardFace def={CARD['bracken-ram']} size="big" /></div>
        <div><h3>A card</h3><p>Top left is its <b>cost</b> in embers, with coloured <b>marks</b> under it for glints. A <b>unit</b> has <b>power</b>: the damage it deals, and the damage that fells it. A <b>rite</b> takes effect once. A <b>tool</b> stays at your camp or is fitted to a unit, and can be moved to another unit by paying again.</p>
          <h3>Wicks</h3><p>You kindle {RULES.kindlePerTurn} wicks a turn. Spend a wick for 1 ember; it is ready again next turn. A glint costs more: the wick goes back under your wick deck. One wick can give both. Cards pay by themselves when you play them.</p>
          <h3>Your turn</h3><p>Everything wakes, held cairns give light, you kindle and draw {RULES.drawPerTurn}. Then do as much as you like: play cards, move units, use your warden. When you end the turn, all damage heals and unspent embers are lost.</p></div></section>
      <section class="rule-fig"><div class="fig clash-fig"><div><Mini id="tollgate-twins" p="3" hit /><Mini id="causeway-dog" p="2" hit /></div><Cairn lit="me" /><div><Mini id="peat-ox" p="7" /></div></div>
        <div><h3>Moving</h3><p>Units arrive spent, at your camp or a cairn you hold. A ready unit is spent to move between camp and a cairn. Pick several to send them together.</p>
          <h3>Standoff and clash</h3><p>Moving to a cairn you do not hold starts a standoff. Both players may use quick cards, in turns, until both pass. If only one side is there, it takes the cairn. Otherwise they clash: both sides deal their whole power at once, felling one unit before the next.</p>
          <p>If a defender is left, the attackers go back to camp. If only attackers are left, the cairn is theirs.</p></div></section>
      <section><h3>Light</h3><p>Taking a cairn gives {RULES.takeLight} light, holding one at your dawn gives {RULES.holdLight}, at most once per cairn each turn. The light that wins cannot come from taking a cairn unless you scored both this turn; you draw a card instead. If your deck runs out, your discard is shuffled into it and the opponent gains 1 light.</p></section>
      <section><h3>The stack</h3><p>Rites and effects wait before they happen, so they can be answered. The newest happens first, once both players pass. Only instant cards can answer. When several of your effects start at the same moment, you choose their order; the player whose turn it is puts theirs on the stack first, so the other player's happen first.</p></section>
      <section><h3>Lore, stirring and lost cards</h3><p><b>Lore</b> comes from forage and is never used up: a card that says "with 3 lore" works as long as you have that much. A <b>stirred</b> unit stays stirred until it leaves play. <b>Lost</b> cards are out of the game; losing a unit is not dying, so no Last Light.</p></section>
      <section class="two"><div><h3>Keywords</h3><dl>{Object.entries(KEYWORD_TEXT).map(([k, t]) => <div key={k}><dt><Icon name={k} />{k}</dt><dd>{t}</dd></div>)}</dl></div>
        <div><h3>When things happen</h3><dl>{Object.entries(TRIGGER_TEXT).map(([k, t]) => <div key={k}><dt>{k}</dt><dd>{t}</dd></div>)}</dl><p><b>Notch:</b> a lasting +1 power. A unit has one at most. <b>Dazed:</b> deals no clash damage this turn.</p></div></section>
      <section><h3>Decks</h3><p>One warden, one of their companions and at least {RULES.deckMin - 1} more cards in the warden's two orders or wayfarer, at most {RULES.maxCopies} of each. <b>Keepsakes</b> belong to one warden, and a deck has at most {RULES.keepsakes} of them. Also {RULES.wicks} wicks and {RULES.deckSites} cairns, one of which is drawn for each game.</p>
        <h3>Controls</h3><p>Drag a card or unit to where you want it, or click it and then click the target. Hover, or press and hold on a touch screen, to read a card.</p>
        <p class="keylist"><kbd>1</kbd>–<kbd>9</kbd> choose a card <kbd>Q</kbd> camp <kbd>W</kbd><kbd>E</kbd> cairns <kbd>P</kbd> warden power <kbd>Space</kbd> pass or end turn <kbd>Esc</kbd> cancel</p></section>
    </div>
  );
}
