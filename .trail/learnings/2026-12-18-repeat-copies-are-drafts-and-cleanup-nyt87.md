---
title: "Repeat copies are drafts, and cleanup holds a series' media in place"
author: NYT87
date: 2026-12-18
branch: feat/247-repeat-posts
id: l-cf33199a
scope: repo
status: active
src: agent
touches:
  - apps/cloudflare/test/app.test.ts
  - apps/cloudflare/test/inbox.test.ts
  - apps/cloudflare/test/workspaces.test.ts
  - apps/cloudflare/test/world.ts
  - docs/PLAN.md
  - docs/architecture.md
  - docs/media-stores.md
  - docs/schema.md
  - packages/api/src/pwa/routes.ts
  - packages/api/src/pwa/schedule.ts
---

## Decided
A repeat rule (table `repeats`) makes each copy as a plain draft 3 days ahead (upkeep step `repeats`, database only), never a plan item, so it needs scheduling and a passkey approval like any draft. The first copy is due beyond the lead window so re-saving a rule never remakes a copy. `plan_items.repeat_of` marks a scheduled copy; `cleanMedia` skips the source and its copies while the rule is active.

## Watch out
S3 and local stores give a moved file a new id, so moving the source's files to `_posted/` would break every later copy: the cleanup hold is load-bearing. `drafts.source` has a CHECK (api/pwa/drive/pc), so copies use 'pwa'.
