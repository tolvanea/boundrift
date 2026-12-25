# Shared module API (contract)
All pure, no DOM, no Node, no Worker APIs, no Math.random/Date in the engine. Relative imports use the `.ts` extension.

`rules.ts`   — `RULES` const: every tunable number.
`cards.ts`   — `CARDS: CardDef[]`, `CARD: Record<string, CardDef>`
`wardens.ts` — `WARDENS: WardenDef[]`, `WARDEN: Record<string, WardenDef>`
`sites.ts`   — `SITES: SiteDef[]`, `SITE: Record<string, SiteDef>`
`decks.ts`   — `STARTER_DECKS: Deck[]` (one per warden), `validateDeck(deck: unknown): { ok: true; deck: Deck } | { ok: false; error: string }` (must survive arbitrary hostile JSON), `legalOrdersFor(cards, warden)`
`engine.ts`:
- `createGame(o: { seed: number; first?: Seat; players: [{ name: string; deck: Deck }, { name: string; deck: Deck }] }): { state: GameState; events: GameEvent[] }`
- `applyAction(state, seat, action, opts?: { auto?: boolean }): { state: GameState; events: GameEvent[] }` — never mutates input; throws `GameError` (readable message) on illegal or malformed action. During mulligan both seats may act in any order.
- `forfeit(state, seat, reason: 'concede' | 'timeout')` — same return type
- `viewFor(state, seat): PlayerView`; `eventsFor(events, seat): GameEvent[]` — redact hidden info
- `legalActions(view: PlayerView): Action[]` — all legal actions except concede/mulligan; [] when not my turn
- `forecastSite(view, site): { mineLeft: number[]; foeLeft: number[]; holder: Seat | null }` — uids surviving if the clash happened now
- `lightValue(round): number`
- `siteUnits(view, site, seat)`, `effectivePower(unit)`
`bot.ts`     — `chooseBotAction(view: PlayerView, rand: () => number, level: 'easy' | 'normal'): Action` (also handles mulligan). Only sees the view: it must not cheat.
