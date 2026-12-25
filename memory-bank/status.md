# Status (2026-12-25)
Version 1 is complete and playable locally. Not deployed.

Done
- Engine, 58 cards, 4 wardens, 10 sites, bot, balance sim (wardens 46–53%, first player 49.8%, 6.8 rounds).
- Server: router, MatchRoom, Lobby, per-address rate limit; online suites (main and `--clock`) pass on local wrangler.
- Client: friend link, stranger queue, practice, deck builder, rules, match screen (desktop and phone).
- Orchestrator played in the browser on local wrangler: a full practice game, a full friend match (desktop vs phone size, both sides agreed), queue match, emotes.

Next
1. User: `npm exec -- wrangler login`, then OK to deploy (`npm run deploy`).
2. After deploy: run `scripts/online-test.ts <url>` against the real site; watch for the `ratelimits` binding (see decisions). The suite opens many sockets from one address, so the 60/min limit may reject part of it there.
3. Try on real phones, Safari and Firefox.

Known
- Never run on real Cloudflare. Untested: real phones, Safari, Firefox, reduced motion, sound by ear, windows wider than 1440px.
- Bot looks one action ahead. Balance tested only bot vs bot with starter decks.
- Not a git repository: nothing is versioned.
