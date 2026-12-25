# Shared module API (contract)
All pure, no DOM, no Node, no Worker APIs, no Math.random/Date in the engine. Relative imports use the `.ts` extension.

`rules.ts`   — `RULES`: every tunable number.
`cards.ts` / `wardens.ts` / `sites.ts` — `CARDS`, `CARD`, `WARDENS`, `WARDEN`, `SITES`, `SITE`
`decks.ts`   — `STARTER_DECKS`, `validateDeck(deck: unknown)` (survives hostile JSON), `legalOrdersFor(warden)`, `WICK_ORDERS`
`engine.ts`:
- `createGame({ seed, first?, players })`, `applyAction(state, seat, action, { auto? })`, `forfeit(state, seat, reason)` — return `{ state, events }`, never mutate input, throw `GameError` on anything illegal or malformed
- `parseAction(raw)` — clean Action or `GameError`
- `viewFor(state, seat)`, `eventsFor(events, seat)` — hidden information removed
- `legalActions(view)` — all but concede, mulligan and manual wicks. Target sets are listed once, in one order. Moves list single units and "everyone who can" per place; check other groups with `moveProblem`
- `defaultAction(state, seat)` — what a timeout plays
- `powerOf`, `keywordOf`, `toFell`, `strikeTotal`, `unitsAt`, `findUnit` — read a state (`stateFromView(view)` in the client)
`bot.ts`     — `chooseBotAction(view, rand, level)`. Only sees the view: it must not cheat.
