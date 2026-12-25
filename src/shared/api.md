# Shared module API (contract)
All pure, no DOM, no Node, no Worker APIs, no Math.random/Date in the engine. Relative imports use the `.ts` extension.

`rules.ts`   — `RULES`: every tunable number.
`cards.ts` / `wardens.ts` / `sites.ts` — official `CARDS`, `CARD`, `WARDENS`, `WARDEN`, `SITES`, `SITE`; stable internal ids and official collector `code` values.
`domains.ts` — official domain names for the legacy internal domain ids.
`decks.ts`   — `STARTER_DECKS`, `validateDeck(deck: unknown)` (survives hostile JSON), `legalOrdersFor(warden)`, `cardDomains`, `cardFits`, `WICK_ORDERS`. Enforces domain identity, name copy limits, Chosen Champions, and Signature tags.
`engine.ts`:
- `createGame({ seed, first?, players })`, `applyAction(state, seat, action, { auto? })`, `forfeit(state, seat, reason)` — return `{ state, events }`, never mutate input, throw `GameError` on anything illegal or malformed.
- `parseAction(raw)` — clean Action or `GameError`. Base/location targets and multi-domain Legend actions are validated here too.
- `viewFor(state, seat)`, `eventsFor(events, seat)` — hidden information removed.
- `legalActions(view)` — all but concede, mulligan and manual rune actions. Target sets are listed once, in one order. For the special six-instance `repeatTargets` card, a representative plan per unit is returned; the client builds every mixed selection interactively and `perform` validates the final six targets. Variable-size groups are pruned by the card's aggregate rule.
- `defaultAction(state, seat)` — what a timeout plays.
- `powerOf`, `keywordOf`, `toFell`, `strikeTotal`, `unitsAt`, `findUnit` — read a state (`stateFromView(view)` in the client).
`bot.ts`     — `chooseBotAction(view, rand, level)`. Only sees the view: it must not cheat.

Resource and state additions: `Price.orders` supports multi-domain Power; `PlayerState.spellPower` restricts added resources to spells; numeric `UnitInst.notch` counts buffs; `tempFloor` preserves printed minimum Might. Official card images are not part of this module. They are downloaded locally by `scripts/sync-riftbound-art.ts` into Git-ignored `public/cards/`.
