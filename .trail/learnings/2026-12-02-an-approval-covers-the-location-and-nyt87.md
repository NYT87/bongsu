---
title: An approval covers the location and cover frame; sign-in options are limited per client address
author: NYT87
date: 2026-12-02
branch: fix/approval-covers-options
cost: { minutes: 32, tokens: 185136 }
id: l-4acd3ac9
scope: repo
status: active
src: agent
touches:
  - package.json
  - pnpm-lock.yaml
  - ".changeset/dashboard-signin-no-passkeys.md"
  - apps/cloudflare/test/security.test.ts
  - packages/api/src/dashboard/routes.ts
  - site/docs/security.md
  - ".changeset/passkey-options-limit.md"
  - apps/node/src/client-ip.ts
  - apps/node/src/main.ts
  - apps/node/test/client-ip.test.ts
---

## Decided
- An approval keeps `options_sha` (migration 0035): sha256 of canonical JSON `{location, coverMs}` (`optionsSha` in formats/approved.ts). `verify()` in tick.ts compares it with the job's planned options right before publishing. It is always a hash for new approvals, so NULL only means an approval from before; those aren't checked (like `trial`).
- The app's and the dashboard's passkey options share one budget per client address: 30 in 10 minutes (`withinChallenges` in agent/auth.ts). `withinAttempts` reads before it writes, so a flood past the limit costs reads only.
- The client address is `cf-connecting-ip`. On Node, main.ts sets it from the socket, or from the last `X-Forwarded-For` entry when the socket is private or loopback (a local proxy like the compose file's Caddy): apps/node/src/client-ip.ts.
- The dashboard's sign-in lists no passkeys (discoverable only), so a known and an unknown email get the same answer.
- `ws` is lifted to 8.23.1 by a pnpm override: miniflare (even its latest) pins 8.21.0.

## Tried and ruled out
- A global cap on outstanding challenges: one client could fill it and lock everyone out of sign-in.
- Trusting `X-Forwarded-For` always on Node: port 8787 is published even with Caddy, so a direct client could pick its own bucket.

## Watch out
- Tests calling the options endpoints send no address and share one bucket: more than 30 calls in a file within 10 minutes get 429 unless the test clears `rate_limits` or sends `cf-connecting-ip`.
- The test world's `approve()` writes no `options_sha` unless given `options`, as an older approval would.
