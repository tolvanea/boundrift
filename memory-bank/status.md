# Status (2026-12-26)
Riftcap, the exact Riftbound conversion, is playable locally and committed on `main`. The public repo is github.com/tolvanea/riftcap. The conversion has not been pushed or deployed.

Done
- Project, menus, package, repository link and Cloudflare Worker renamed Riftcap; `origin` now targets `tolvanea/riftcap`. Official Riftbound references and the browser-clone description remain.
- Official branding and terminology throughout. The old original-only instruction is reversed in `AGENTS.md` and `decisions.md`; the rules source of truth is the current official Core Rules and gallery.
- 93 collectible cards, 2 tokens, 5 Champion Legends, 10 Battlefields, 5 starters. All six domains, multi-domain cards, Chosen Champions, and Signature cards.
- Exact implemented keywords and special behavior: multi-buff Lee Sin, Might floors, spell-only Power, repeated targets, variable groups, effect-driven movement, Trash recursion, Recruit creation, and battlefield auras/triggers.
- Official local artwork: 220 WebP files in Git-ignored `public/cards/`. `npm run cards` obtains/refreshes them; `CARD_ASSETS.md` explains the workflow and licensing.
- Deck builder, official full-card detail view, rules page, opening hand, practice board, and Daughter of the Void's domain-choice prompt checked in Chromium with no console errors.
- Card bodies show a conditional ellipsis when their text overflows; resizing rechecks truncation, and untruncated cards have no marker.
- The front-page Settings dialog contains theme colours and a saved card text-overlay choice with a live example. The default shows the complete printed card, including its original effect text; overlay mode uses cropped art and covers the bottom half with the name and rules.
- Full-card mulligan containers use the official scan's exact 744:1039 ratio, removing the excess phone surround; the taller text-overlay layout is unchanged.
- Hand hover previews are 20% larger (232→278px, capped for narrow screens). Deck-picker hover text explains each starter's strategy and shows its domains, card mix, Chosen Champion, rune count, and Battlefield count.
- `npm run check`: typecheck, 123/123 tests across 8 files, and production build all clean. Tests include 70 full-pool random games and 100 bot matches.
- Online worker suite: all checks passed in 13.5 s, including two full games, rematches, reconnects, security, and hidden-information redaction.
- `npm run sim -- 10`: 250 games completed in 15.7 s. First player 58.4%; Kai’Sa Aggro 28.8% (small-sample balance issue only).
- Random-deck generation and repeated-target selection no longer hang or grow as N^6.
- OpenCode mobile preview opened at 390×844 CSS px for interactive user testing against the app on :8787.

Next
1. User: play the converted game.
2. Optional later work: add more official cards only with exact engine behavior and tests. Kai'Sa, Evolutionary and Bandle Tree are currently excluded.
3. User: `npm exec -- wrangler login`, then OK to deploy (`npm run deploy`). Afterwards run `scripts/online-test.ts <url>` on the real site.

Known
- Scope is deliberately 1v1 with the supported pool, not the complete Riftbound card catalog, multiplayer, teams, or best-of-three.
- Riot images are intentionally absent from Git; a fresh checkout needs `npm run cards` before `npm run dev`.
- The conversion commit is local only; no push or deployment has been performed.
- Real Cloudflare, Safari, Firefox, real phones, reduced motion, and sound by ear remain untested.
