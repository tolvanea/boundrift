# Riftbound — game design (source of truth for rules)
Unofficial two-player browser implementation of Riftbound. The current official Core Rules (2026-10-09) and official card-gallery text are the sources of truth. Riftbound and League of Legends are trademarks of Riot Games; this project is not endorsed by Riot Games.

## Supported scope
- 1v1 only. No team, multiplayer, free-for-all, or best-of-three mode.
- 93 collectible official cards, 2 official unit tokens, 5 Champion Legends, 10 Battlefields, 5 starter decks. Chosen Champions and Signature cards are included in those counts.
- Cards not in this pool are not claimed to work. In particular, Kai'Sa, Evolutionary (nested Trash spell play/recycle) and Bandle Tree (a second facedown slot) are excluded rather than approximated. Other Legends and sets may be added only with exact behavior and tests.
- Riot card images are local-only and Git-ignored. `npm run cards` downloads them from the official gallery; see `CARD_ASSETS.md`.

## Deckbuilding
- 1 Champion Legend in the Legend Zone, with two domains. Main Deck cards must match that identity or be colorless; multi-domain cards require all their domains.
- 40 or more Main Deck cards: one matching Chosen Champion plus units, gear, and spells. At most 3 copies of a full card name, including the Chosen Champion.
- The Chosen Champion starts face up in the Champion Zone and can be played from there. Other matching champions may join the Main Deck if their domain allows it.
- At most 3 Signature cards in total, all with the Legend's champion tag. Unique cards are limited to one copy of their name.
- 12 runes in the Legend's domains, in a separate shuffled Rune Deck.
- 3 different Battlefields. One is selected from each deck for the two-board game.

## Setup and turns
- Draw 4. In turn order, set aside up to 2 cards, draw that many, then recycle the set-aside cards. The second player channels one extra rune on their first turn.
- **Awaken:** ready all objects that can ready.
- **Beginning:** start-of-Beginning effects, then Hold every controlled Battlefield and score it. Temporary deaths occur before scoring.
- **Channel:** channel 2 runes ready.
- **Draw:** draw 1. If the Main Deck is exhausted, perform Burn Out: recycle Trash into it, an opponent scores 1 point, then finish the action.
- **Main:** unspent Energy and Power empty, then play cards, move units, and use abilities.
- **Ending:** end effects, heal all units, expire this-turn effects and Stun, and empty Energy and Power again.

## Resources and costs
- Exhaust a ready rune to add 1 Energy. Recycle a ready or exhausted rune to the bottom of its Rune Deck to add 1 Power of its domain. One rune can produce both, Energy first.
- Energy pays numeric costs. Power pays domain symbols. A multi-domain card's `[C]` accepts any of its domains; `[A]` accepts any domain.
- Spell-only Power, such as Daughter of the Void's added resource, is tracked separately and cannot pay for units, gear, Equip, Empower, or other abilities.
- Resource-adding abilities resolve immediately and cannot be reacted to. Rune Pools empty at Main and Ending.

## Board, play, and timing
- Locations are each player's Base and the two Battlefields. Units enter exhausted at a chosen legal location; gear enters ready in Base. Equipment can attach for its Equip cost, adding Might and effect text.
- Standard moves are Main-Phase-only, cost exhaustion, and connect Base to a battlefield. Ganking also allows battlefield-to-battlefield movement. Several units can standard-move together. Movement caused by a card effect does not itself exhaust the unit.
- Spells and abilities use the Chain, newest resolving first after both players pass. Units, gear, and resource-adding abilities resolve immediately.
- Action also works in showdowns; Reaction works in showdowns and in response to the Chain. Other cards require the caster's Main Phase in an open, neutral state.
- Simultaneous triggers are ordered by their controller. The turn player's enter first, so the other player's resolve first. Optional triggers are accepted or declined when they enter.
- A target that became illegal is skipped; other instructions still happen. Cleanups do not occur in the middle of a resolving Chain item.

## Showdowns, combat, and scoring
- Contesting a Battlefield opens a showdown. The mover has Focus first; players alternate Action/Reaction plays until both pass.
- If only one side has units, it conquers. If both do, combat assigns both sides' Might simultaneously, killing one unit before moving to the next. Tank is first; Backline is last. Stunned units assign no combat damage.
- Deathknell resolves after combat damage but before control changes. Units dying together do not see each other die. Survivors heal; defenders stay, attackers return to Base if defenders remain, and attackers conquer if only they remain.
- Conquer scores 1 point. Hold scores 1 point. Each Battlefield scores for a player at most once per turn.
- First to 8 points and ahead wins. The winning point cannot come from a single conquest unless every Battlefield scored for that player that turn; draw instead. Holds and card effects can win without that restriction.

## Implemented keyword names
Tank, Backline, Ganking, Accelerate, Temporary, Hidden, Assault, Shield, Deflect, Vision, Hunt (XP and Level), Quick-Draw, Weaponmaster, Ambush, Unique, Empower, Repeat, Flow, Equip, Action, Reaction, and Legion.
Buffs are +1 Might counters, normally capped at one per unit; Lee Sin, Ascetic is explicitly uncapped. Stun prevents combat damage until the end of turn. Banished cards leave the game without dying or triggering Deathknell.

## Domains
Fury, Calm, Mind, Body, Chaos, Order, plus colorless. Internal ids in the engine are legacy identifiers only; user-facing names and behavior are official.

## Verification expectations
Every included card has its official name, collector number, Energy, Power, Might, type, domains, keywords, and behavior, with focused tests. The complete suite must pass, random full-pool games must conserve every card, and no hidden hand, deck, RNG, or facedown identity may leak through server views or events.
