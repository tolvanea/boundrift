# Status (2026-12-25)
Rules version 2 is built and playable locally on branch `rules-v2`. `main` holds version 1. Git is local only: no remote. Not deployed.

Done
- Engine v2: two cairns, camps, wicks (embers and glints), stack with priority, standoffs, clash, bury, companions, first to 8 light. 67 cards, 4 starter decks, bot. Rules in `design.md`.
- Server uses the engine's parser and `defaultAction`; client match screen, deck builder and rules page rewritten.
- Simulation, 960 bot games: Hot Hands 51.7%, Slow Green 46.7%, Night Ferry 45.8%, Low Bell 55.8%; first player 57.8%; 15.1 turns.

Next
1. User: play it, then decide on merging `rules-v2` into `main`.
2. Balance: first-player edge; Low Bell beats Night Ferry about 66/34.
3. User: `npm exec -- wrangler login`, then OK to deploy (`npm run deploy`). Then run `scripts/online-test.ts <url>` on the real site; its many sockets may hit the 60/min limit.

Known
- Online suite: "strangers" timed out waiting for the queue sockets to close in 2 of 6 v2 runs (0 of 3 on v1). Lobby code is unchanged since v1. Both failures happened while browser automation was also running; cause not established.
- Simplified: simultaneous triggers are ordered automatically; clash damage is divided by choosing an order of enemies; single games only.
- Old v1 deck codes and running v1 matches are not compatible with v2.
- Not tried by hand in the v2 client: bury, eager, tools, damage order, drag, keyboard, deck editing and import/export, a friend match.
- Never run on real Cloudflare. Untested: real phones, Safari, Firefox, reduced motion, sound by ear, windows wider than 1440px.
- Bot looks one action ahead. Balance tested only bot vs bot with starter decks.
