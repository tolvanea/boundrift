# Decisions
- 2026-12-24 Original game instead of a Riftbound clone: Riot owns those characters, texts and art, and the site is public.
- 2026-12-24 Alternating single actions with deterministic clashes: interactive without a reaction stack, so it plays well over a network.
- 2026-12-24 Later rounds give more light: a comeback stays possible.
- 2026-12-24 Workers + Durable Objects on the free plan. Exceeding limits gives errors, not charges.
- 2026-12-24 Node 22 as npm dev dependency: wrangler needs >= 22.19, the machine has 18.
- 2026-12-24 Anonymous identity (random token in localStorage): no accounts, no personal data.
- 2026-12-24 On this machine IPv6 is broken: run npm with `NODE_OPTIONS=--dns-result-order=ipv4first`, otherwise it hangs. Never use bare `npx`/`npm exec` for a tool that is not installed: it waits for a prompt.
- 2026-12-24 `npm run setup` must follow a first `npm install` on Node 18: npm skips rolldown's native binding there, and an npm script runs under the project's Node 22.
- 2026-12-24 API limited to 60 requests/min per address through the `ratelimits` binding. Cloudflare advises against IP keys, but players are anonymous so there is no other key. Its docs do not state free-plan availability: if the first deploy rejects it, delete `ratelimits` from wrangler.jsonc (the code tolerates its absence).
