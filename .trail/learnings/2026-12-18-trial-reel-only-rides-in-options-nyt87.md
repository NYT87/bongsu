---
title: "Trial Reel only rides in options_sha, no migration"
author: NYT87
date: 2026-12-18
branch: feat/249-reel-trial-mode
id: l-0313870d
scope: repo
status: active
src: agent
touches:
  - apps/cloudflare/test/approval-guards.test.ts
  - apps/cloudflare/test/content.test.ts
  - apps/cloudflare/test/phase13.test.ts
  - apps/cloudflare/test/workspaces.test.ts
  - apps/cloudflare/test/world.ts
  - docs/PLAN.md
  - docs/architecture.md
  - packages/api/src/agent/ops.ts
  - packages/api/src/agent/tools.ts
  - packages/api/src/pwa/approve.ts
---

## Decided
A Reel's Trial Reels mode lives in plan_items.options.trial (regular | trial | both; true/false still read as both/regular). A Trial Reel only rides in approvals.options_sha (hashed only when the mode is trial, so old hashes stay), approvals.trial still means "a copy follows" (both). No migration.

## Watch out
- Never pass Resolved straight to optionsSha: r.trial is the copy boolean, not the mode.
- A NULL options_sha never covers a Trial Reel only.
- trialFor().on still means "a copy follows"; a Trial Reel only queues no copy.
