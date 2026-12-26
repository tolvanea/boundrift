# Riftcap
Riftcap is an unofficial browser clone of Riftbound, the League of Legends trading card game. Play a friend through a link, a stranger through the queue, or a bot.

This fan project uses official Riftbound card names and card images. Riftbound and League of Legends are trademarks of Riot Games. This unofficial project is not endorsed by Riot Games.

## Supported scope
The game implements 1v1 Riftbound with 93 collectible cards, 2 tokens, 5 Champion Legends, 10 Battlefields, and 5 starter decks, across all six domains. Included cards use their official costs, Might, Power, keywords, and behavior. It does not claim the complete card catalog, multiplayer, teams, or best-of-three. Kai'Sa, Evolutionary and Bandle Tree are currently excluded rather than approximated. See `memory-bank/design.md` for the rules contract.

## Run locally (no Cloudflare login needed)
```bash
npm install
```
```bash
npm run setup
```
Download the official card images to the Git-ignored local `public/cards/` directory (see [CARD_ASSETS.md](CARD_ASSETS.md)):
```bash
npm run cards
```
```bash
npm run dev
```
Open http://localhost:8787. To play yourself in one browser, open the friend link in a second tab with `?p=2` added.

`npm run setup` is needed when your own Node is older than 22: it repeats the install with the project's Node 22, which adds packages the first pass skips.

If `npm install` hangs, IPv6 is probably broken on your network. Use this instead:
```bash
NODE_OPTIONS=--dns-result-order=ipv4first npm install
```

## Put it online (free)
1. Log in once. A browser page opens where you approve access:
```bash
npm exec -- wrangler login
```
2. Check, build and publish:
```bash
npm run deploy
```
The first deploy may ask you to pick a `workers.dev` subdomain. The game is then at `https://riftcap.<your-subdomain>.workers.dev`.

- Undo a bad release: `npm exec -- wrangler rollback`
- Live server log: `npm exec -- wrangler tail`
- Take it offline: `npm exec -- wrangler delete` (also deletes running games)

Node 22 is installed inside the project as a dev dependency, so run Cloudflare's tool as `npm exec -- wrangler ...` and not a global `wrangler`.

## Cost
Runs on the Workers Free plan. Pages, scripts and styles are free and unlimited. The daily limits that matter are 100,000 requests and 100,000 stored row writes. Past a limit the game returns errors until 00:00 UTC; the free plan does not bill you.

## For developers and agents
See `AGENTS.md`.

## Licence
[WTFPL](LICENSE) applies to the project code only: do what the fuck you want to do with it. Official Riftbound card names, card images, and other Riot Games assets are not covered by this licence. Packages installed through npm keep their own licences.
