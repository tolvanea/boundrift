# Riftcap — instructions for coding agents
Browser card game: Preact client, Cloudflare Worker + Durable Objects server, shared pure TypeScript engine.

## Start of every session
1. Read `memory-bank/status.md` (where we are, what is next), then `memory-bank/architecture.md`.
2. Read `memory-bank/design.md` only for gameplay work, `memory-bank/decisions.md` before reversing a choice.
3. Skim the newest file in `logs/`. Do not read all logs.

## Memory bank (`memory-bank/`) — the truth now
| file | holds | update when |
|---|---|---|
| status.md | done / in progress / next / known issues, under 60 lines | end of every task |
| architecture.md | modules, data flow, contracts, commands | structure changes |
| design.md | rules, keywords, orders, look | a rule changes (same change as the code) |
| decisions.md | dated choice + reason, append-only | a non-obvious choice is made |

Rewrite stale statements; never pile corrections on top. Facts readable from the code do not belong here. No secrets.

## Logs (`logs/YYYY-MM-DD.md`) — what happened
Append one entry per task: `## HH:MM role — title`, then what changed, how it was verified (command and result), what is left. Max ~15 lines. Never rewrite old entries. Failures are logged as plainly as successes.

## Orchestration
- The orchestrator owns contracts (`src/shared/types.ts`, `src/shared/protocol.ts`, `src/shared/api.md`), the memory bank and integration. It delegates large builds and keeps only summaries in its context.
- Each subagent gets: goal, files it owns, files it must read, checks to pass. It returns under 200 words and writes detail to the log.
- One writer per file at a time. Need a contract change? Report it, do not make it.
- Subagents may spawn helpers for separable read-heavy or test-heavy work; two levels at most.
- After a context reset, resume from `memory-bank/status.md`.

## Commands (Node 22 is a project dev dependency, so run tools through npm scripts or `npm exec`)
`npm run dev` build + local Cloudflare runtime on :8787 · `npm run typecheck` · `npm test` · `npm run sim` balance simulation · `npm run check` all · `npm run deploy` (needs the user's OK)

## Rules
- Server is authoritative; hidden information (hands, deck order, rng) never leaves it. Validate every message.
- Engine is pure and deterministic. All numbers live in `src/shared/rules.ts`.
- Engine tests accompany every rules or card change.
- The user explicitly requested an exact Riftbound clone on 2026-12-25. Use official Riftbound names, terminology, rules, and card behavior. Riot-owned card images are downloaded locally by `npm run cards` and must never be committed; see `CARD_ASSETS.md`.
- Stay in the Cloudflare free tier: SQLite Durable Objects, WebSocket Hibernation, no timers that keep an object awake, few row writes.
- Keep commands under a minute: run independent checks in parallel, never skip them.
- Commit all completed work before finishing every task; do not wait for a separate commit request or leave changes uncommitted.
- Do not deploy or push unless the user asked.
