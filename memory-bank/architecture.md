# Architecture
- `src/shared/` pure engine, cards, bot, contracts (`api.md`, `types.ts`, `protocol.ts`). Used by client, worker, tests.
- `src/worker/index.ts` router; `match.ts` `MatchRoom` DO (one per room code: seats, state, turn clock via alarm, reconnect, rematch); `lobby.ts` `Lobby` DO (one global queue that pairs strangers).
- `src/client/` Preact SPA built by Vite to `dist/`, served as Workers static assets (free, do not count as Worker requests).
- Practice against the bot runs wholly in the browser with the same engine.
- Data flow online: client action → DO `applyAction` → persist → redacted snapshot + events to each seat → client animates events, then shows the snapshot.
