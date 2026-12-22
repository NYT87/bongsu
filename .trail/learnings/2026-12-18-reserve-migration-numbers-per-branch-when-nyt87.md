---
title: Reserve migration numbers per branch when several branches add migrations at once
author: NYT87
date: 2026-12-18
branch: feat/246-text-snippets
id: l-10f7d9b7
scope: repo
status: active
src: agent
touches:
  - packages/schema/src/migrations/index.ts
---

## Decided
- When features are built in parallel branches off the same main, each branch gets its own reserved migration number up front (here 0036-0040 for #245-#249), so two branches never claim the same number.
- Gaps are fine: the Node, Postgres and D1 runners apply any unapplied file in name order.

## Watch out
- The migration list must stay in numeric order: the export's schema version comes from its last entry. Whichever branch merges later must put its entry in order and regenerate the SQL and docs.
- In the code: packages/schema/src/migrations/index.ts (MIGRATIONS), packages/core/src/transfer.ts, `pnpm --filter @bongsu/schema generate`.
