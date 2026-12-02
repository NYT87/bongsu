---
title: "Passkey challenges are sealed, not stored, so asking to sign in writes nothing; an approval covers the location and cover frame"
author: NYT87
date: 2026-12-02
branch: fix/stateless-challenges
cost: { minutes: 56, tokens: 419784 }
id: l-bd418930
scope: repo
status: active
replaces: l-4acd3ac9
src: agent
touches:
  - ".changeset/approval-covers-options.md"
  - ".changeset/dashboard-signin-no-passkeys.md"
  - ".changeset/passkey-options-limit.md"
  - apps/cloudflare/test/approval-guards.test.ts
  - apps/cloudflare/test/security.test.ts
  - apps/cloudflare/test/world.ts
  - apps/node/src/main.ts
  - docs/platforms.md
---

## Decided
- An approval keeps `options_sha` (migration 0035): sha256 of canonical JSON `{location, coverMs}`. `verify()` in the tick compares it with the job's planned options right before publishing. NULL only means an approval from before it was kept; those aren't checked (like `trial`).
- The challenge id is the challenge itself sealed with AES-GCM (core's encryptSecret, key `challenge:` + MEDIA_SIGNING_KEY), holding purpose, bound data and expiry. Options write nothing. A challenge is recorded in `challenges` (id = the challenge) only after a passkey verifies it, with ON CONFLICT DO NOTHING, so each is answered once and only a real passkey causes a write.
- Sealed (encrypted), not just signed: the dashboard's bound user id would otherwise show whether an email has an account.
- MEDIA_SIGNING_KEY must be at least 16 characters, or sealing throws: with a weak key anyone could seal a challenge binding "add a passkey to user X".
- The dashboard's sign-in lists no passkeys (discoverable only).
- `ws` is lifted to 8.23.1 by a pnpm override: miniflare (even its latest) pins 8.21.0.

## Tried and ruled out
- A per-address limit on the options (shipped in #210, then removed): it writes a row per new address, so requests from many addresses still fill the database, and on Node behind a proxy every client shares one address.
- A global cap on outstanding challenges: one client could fill it and lock everyone out.

## Watch out
- A refused answer no longer uses up its challenge (that would be a write from a stranger); the right user's passkey can still answer it until it expires.
- Clearing `challenges` in a test doesn't cancel an outstanding challenge id: the id carries the challenge.
- Test environments need a MEDIA_SIGNING_KEY of 16+ characters (the vitest binding, the world's testEnv, the Node Postgres test).
