---
title: "Item keys are per workspace: every table and query matches the workspace with the key"
author: NYT87
date: 2026-11-30
branch: feat/workspace-keys
id: l-b7f1086b
scope: repo
status: active
replaces: l-36c93e57
src: agent
touches:
  - apps/cloudflare/test/metrics.test.ts
  - apps/cloudflare/test/tick.test.ts
  - apps/cloudflare/test/workspaces.test.ts
  - apps/node/test/postgres.test.ts
  - docs/schema.md
  - packages/api/src/agent/ops.ts
  - packages/api/src/pwa/approve.ts
  - packages/api/src/pwa/schedule.ts
  - packages/core/src/comments.ts
  - packages/core/src/content-list.ts
---

## Decided
- (workspace_id, key) is the identity of every table keyed by an item key or a platform id: plan_items, posted, post_results and trial_posts (primary key), jobs (unique; its id stays the primary key), shorts_comments and shorts_commented (video id), comment_polls (media id) and comments (comment id). Two workspaces may plan, approve and publish the same project and file name; the old "that name is taken" guard (keyTakenElsewhere) is gone.
- Every lookup, join, update, delete and ON CONFLICT names the workspace with the key. The scheduler carries each job's workspace; agent and app routes use the caller's.
- metrics_failed stamps are named `<workspace>:<key>`.

## Watch out
- A query by key alone now silently mixes two workspaces' rows (or upserts the wrong one): always add `workspace_id`. ON CONFLICT must name the whole pair, or Postgres and SQLite refuse it.
- A job that reaches `done` still never comes back, and a dry-run job still blocks the real one (unchanged).
- Rebuilding a table on SQLite drops its indexes: recreate the lookup ones after the rename.

In the code: packages/schema/src/migrations/0034_workspace_keys.ts; packages/core/src/data.ts (getItem, isPosted, recordPosted); packages/core/src/tick.ts (claims, reopens, queueTrial); packages/core/src/comments.ts; packages/core/src/metrics.ts (stampOf).
