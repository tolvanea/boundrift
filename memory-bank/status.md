# Status (2026-12-25)
Rules version 2 is built and playable locally on `main` (version 1 is commit `89e4cef`). The public repo is github.com/tolvanea/boundrift (WTFPL), linked from the start page. Not deployed.

Done
- Engine v2 with full rules parity to Riftbound 1v1 (mechanics only; names, cards, art and wording are ours): two cairns, wicks, stack with priority, standoffs, clash, trigger ordering, every keyword. 92 cards (8 of them companions), 4 starter decks, bot. Rules in `design.md`.
- Server uses the engine's parser and `defaultAction`; client has prompts for every choice, discard piles, deck builder with companion choice, rules page.
- Four colour themes with a picker on the start page; dark Plum is the default.
- Scenery: battlefield with lanes, rocks and bushes; a dry rune fountain on the title screen.
- Simulation, 640 bot games: Hot Hands 43.3%, Slow Green 55.0%, Night Ferry 53.3%, Low Bell 48.3%; first player 58.8%; 15.2 turns.

Next
1. User: play it.
2. Balance: first-player edge; Hot Hands is weakest.
3. User: `npm exec -- wrangler login`, then OK to deploy (`npm run deploy`). Then run `scripts/online-test.ts <url>` on the real site; its many sockets may hit the 60/min limit.

Known
- On purpose: single games, two players, four orders.
- Clash damage is divided by choosing an order of enemies.
- Matches and practice games saved under older rules are dropped. v1 deck codes do not work.
- Not tried by hand: bury, eager, deft and pounce prompts, damage order, drag, deck editing and import/export, a friend match.
- Themes: question boxes, result screen and sheets were not looked at in the dark themes.
- Never run on real Cloudflare. Untested: real phones, Safari, Firefox, reduced motion, sound by ear, windows wider than 1440px.
- Bot looks one action ahead; it judges omen and discards by cost only. Balance tested only bot vs bot with starter decks.
- Cheating audit: no illegal move gets through; the three small gaps it found are fixed.
