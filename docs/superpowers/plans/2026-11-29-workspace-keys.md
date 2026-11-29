# Item keys per workspace: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or
> superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Approvals belong to a workspace (B, PR 1), and a post is identified by (workspace, key) everywhere, so two
workspaces never share rows under a key (A, PR 2).

**Architecture:**
- B adds `workspace_id` to `approvals` and `media_cleanup`, backfilled, and scopes every approval read and write.
- A goes in three steps, so the tests stay green after each task:
  1. Add a `(workspace_id, item_key)` unique index beside each key-only constraint.
  2. Move every query, join and upsert onto `(workspace_id, item_key)`.
  3. Rebuild the tables without the key-only constraints, drop the cross-workspace guard, and prove two workspaces
     can share a key.

**Tech Stack:** TypeScript, Hono, D1/SQLite (better-sqlite3), Postgres (PGlite in tests), `@bongsu/schema` migrations,
Vitest (Cloudflare pool).

**Spec:** `docs/superpowers/specs/2026-11-29-workspace-keys-design.md`

## Global Constraints

- Node 22 (`export PATH=$HOME/.nvm/versions/node/v22.14.0/bin:$PATH`). Run only the touched test files, one command
  at a time, in the foreground. CI runs the full suite.
- Migrations are written in `packages/schema/src/migrations/NNNN_name.ts` (registered in its `index.ts`), then
  `pnpm --filter @bongsu/schema generate` writes `migrations/sqlite/`, `migrations/postgres/` and `docs/schema.md`.
  `packages/schema/test/{generated,sqlite,postgres}.test.ts` must pass.
- Portable SQL only (`packages/core/test/portable-sql.test.ts`). No per-row query loops (D1's query cap).
- No key text changes. No approval rule loosens: approvals still hash texts and media, name their account, and are
  re-checked before publishing.
- A row the backfill can't attribute keeps `workspace_id` NULL. It is never deleted, and no scoped read matches it.
- Demo data only. `Refs #197` in commits. The PR that finishes A says `Closes #197`.
- Changesets: B `@bongsu/core` + `@bongsu/api` patch ("Approvals are kept per workspace"). A `@bongsu/core` +
  `@bongsu/api` minor ("Workspaces can use the same project and file names").

## Review Focus

1. **A key removed from workspace A, then created in B, where A's account is gone.** B's item shows "Needs
   approval", not "Approved", everywhere. (Task 1 test.)
2. **Two workspaces with the same key, both due at the same minute.** The tick publishes each exactly once, in its
   own account. (Task 5 test.)
3. **`record_posted` for key K in B while A has K planned.** A's item stays unposted. (Task 5 test.)
4. **A trial copy (`trial:<key>`) under a shared key.** Each workspace's trial job is its own. (Task 5 test.)
5. **An existing database with every kind of row.** It migrates with row counts unchanged on SQLite and Postgres.
   (Tasks 1, 2 and 5 migration tests.)

---

## PR 1 (B): approvals belong to a workspace

### Task 1: Approvals and media_cleanup carry their workspace

**Files:**
- Create: `packages/schema/src/migrations/0032_approval_workspace.ts`
- Modify: `packages/schema/src/migrations/index.ts`, the generated SQL and `docs/schema.md`
- Modify: `packages/core/src/data.ts` (`latestApprovals` ~456, `waitingApproval` ~477, `addApproval` ~492,
  `keyTakenElsewhere` ~545), `packages/core/src/content-list.ts` (the Needs approval SQL),
  `packages/core/src/media/manage.ts` (`approvalsIn` ~298), `packages/core/src/tick.ts` (~489, ~1489),
  `packages/core/src/cleanup.ts` (~70), `packages/core/src/calendar.ts`
- Modify: `packages/api/src/pwa/approve.ts` (`writeApproval` ~377, `snapshot`), `packages/api/src/agent/ops.ts`,
  `packages/api/src/agent/routes.ts`, `packages/api/src/pwa/routes.ts`, `packages/api/src/dashboard/routes.ts`
  (every caller of the functions below)
- Modify: `media_cleanup` writers (`grep -rn "media_cleanup" packages/core/src`)
- Test: `apps/cloudflare/test/workspaces.test.ts`, `packages/schema/test/sqlite.test.ts` and `postgres.test.ts` (or a
  new `approval-workspace` migration test beside them), plus callers' existing tests updated for the new signatures

**Interfaces (produced):**
- `addApproval(db, a: { …existing; workspaceId: string })`: inserts `workspace_id`.
- `latestApprovals(db: Db, workspaceId: string, keys: string[]): Promise<Map<string, Approval>>`: only that
  workspace's rows.
- `latestApprovalsFor(db: Db, refs: { workspaceId: string; key: string }[]): Promise<Map<string, Approval>>`: for the
  scheduler's cross-workspace runs. The map is keyed by `approvalRef(workspaceId, key)`.
- `approvalRef(workspaceId: string, key: string): string` (`${workspaceId}\n${key}`). One query: pairs bound as one
  JSON parameter (the `jsonList` pattern), never one parameter per pair.
- `writeApproval(env, s, now, userId, approvedBy)`: unchanged signature, but `s` (`Snapshot`) carries `workspaceId`.

- [ ] **Step 1: Failing tests.**
  - `workspaces.test.ts`: `"a removed account no longer frees its approvals' key"`. Workspace A plans and approves
    key K, then K and A's account are removed. B creating K through the agent API gets 409 "that name is taken".
    Today it succeeds, because the guard reads approvals through the account.
  - `workspaces.test.ts`: `"another workspace's approval never counts for an item with the same key"`. Set up as
    above, then insert B's K directly (the state an instance reached before this fix).
    - Expect B's item to be not approved in the queue (`approved: false`) and on the item page.
    - Expect it listed under `/admin-api/content?show=approval` and counted in the Overview's waiting count.
    - Expect the tick not to publish B's K.
  - The same file: `"the approval workspace backfill"`. Insert pre-migration-shaped rows through raw SQL (one
    attributable by account, one by `posted`, one by `jobs`, one by `trial:` job, one by plan item, one by nothing),
    run the backfill SQL from the migration, and expect workspaces in that order of precedence. The unattributable row
    stays NULL and is still present.
- [ ] **Step 2: Run them.** `pnpm --filter @bongsu/cloudflare exec vitest run test/workspaces.test.ts --testTimeout 120000 --maxWorkers=2`.
  Expected: FAIL.
- [ ] **Step 3: Write migration 0032.**
  - `addColumn approvals.workspace_id` (text, nullable) and `media_cleanup.workspace_id` (text, nullable).
  - A `sql` step per dialect with the backfill: `COALESCE` of the account's workspace, `posted`, the `jobs` row for
    the key or `trial:<key>`, then `plan_items`. The same for `media_cleanup` from `plan_items`, then `posted`.
  - `dropIndex approvals_key`, then `createIndex approvals_ws_key (workspace_id, item_key, id)`.
  - Generate.
- [ ] **Step 4: Scope every approval read and write** with the Interfaces above.
  - The scheduler uses `latestApprovalsFor` (tick ~489 candidates carry `workspaceId`; ~1489 Shorts use the
    channel's workspace).
  - `waitingApproval` and the content-list SQL add `AND ap.workspace_id = p.workspace_id` (or the bound workspace).
  - `approvalsIn` selects `(workspace_id, item_key)`, matches the latest approval per pair, and joins `posted` on both.
  - `keyTakenElsewhere`'s approvals branch becomes `SELECT 1 FROM approvals WHERE item_key = ?1 AND workspace_id !=
    ?3`.
  - `media_cleanup` inserts write `workspace_id`.
- [ ] **Step 5: Run** the two new tests, then the callers' suites one at a time: `content-list`, `dashboard`,
  `security`, `media-folders`, `media-stores`, `youtube-uploads`, `youtube-videos`, `tick`, `app`, `scenario`.
  Then `pnpm --filter @bongsu/schema exec vitest run`, `pnpm --filter @bongsu/core exec vitest run`, and
  `pnpm check && pnpm typecheck`. Expected: PASS.
- [ ] **Step 6: Changeset (B), and commit** `fix(core,api,schema): keep approvals per workspace`.

## PR 2 (A): (workspace, key) everywhere

### Task 2: Workspace-and-key unique indexes beside the old constraints

**Files:** create `packages/schema/src/migrations/0033_workspace_key_indexes.ts`, plus the generated output; tests in
`packages/schema/test`.

- [ ] **Step 1: Failing test.** `"every key table has a (workspace_id, item_key) unique index"`: the generated
  schema has unique indexes `plan_items_ws_key`, `posted_ws_key`, `jobs_ws_key`, `post_results_ws_key` and
  `trial_posts_ws_key`, plus `shorts_comments_ws_video (workspace_id, video_id)`, `shorts_commented_ws_video` and
  `comment_polls_ws_media (workspace_id, media_id)`. `post_metrics_item` and `media_cleanup_item` lead with
  `workspace_id`.
- [ ] **Step 2: Run it**, expect FAIL. **Step 3: Write the migration** (createIndex / dropIndex steps only), generate.
  **Step 4: Run** the schema tests and `portable-sql`, expect PASS. **Step 5: Commit**
  `feat(schema): unique (workspace, key) indexes`.

### Task 3: Core queries on (workspace, key)

**Files:** `packages/core/src/data.ts`, `calendar.ts`, `release.ts`, `results.ts`, `content-list.ts`, `cleanup.ts`,
`media/manage.ts`, `youtube-videos.ts`, and any other core file `grep -n "item_key" packages/core/src --include='*.ts'`
lists, except `tick.ts` (Task 4).

**Interfaces:**
- Every exported core function that takes a key also takes the workspace, unless it already does. For example
  `isPosted(db, workspaceId, key)` and `recordPosted(db, { …, workspaceId })`.
- Callers in `packages/api` are updated in this task, so typecheck stays green.

- [ ] **Step 1: Failing test** in `apps/cloudflare/test/workspaces.test.ts`:
  `"a posted row in another workspace doesn't mark an item posted"`. Raw-insert `posted` (workspace A, key K, which
  the old key-only PK allows because A has no K planned), then plan K in B through the agent API. Use the test helper
  that bypasses `keyTakenElsewhere` (call the insert directly), because the guard goes only in Task 5. Expect B's
  queue to list K as upcoming, and the calendar and the content list to show it unposted.
- [ ] **Step 2: Run it**, expect FAIL.
- [ ] **Step 3: Implement.**
  - Every `WHERE item_key = ?` gets `AND workspace_id = ?`.
  - Every join on `item_key` also joins `workspace_id`.
  - Every `ON CONFLICT (item_key)` becomes `ON CONFLICT (workspace_id, item_key)` (the Task 2 indexes back it).
- [ ] **Step 4: Run** `workspaces`, `content-list`, `stats`, `metrics`, `release`, `media-folders` and
  `media-stores`, then `pnpm --filter @bongsu/core exec vitest run` and `pnpm check && pnpm typecheck`. Expect PASS.
- [ ] **Step 5: Commit** `refactor(core,api): look items up by workspace and key`.

### Task 4: The scheduler on (workspace, key)

**Files:** `packages/core/src/tick.ts` (claims, re-checks, recording posted, results, metrics, trials, YouTube
uploads `video:<id>`, Shorts `comment:<id>`, cleanup), `packages/core/src/notify.ts` (the ntfy `click` and buttons
through `withWorkspace`).

- [ ] **Step 1: Failing tests.**
  - `apps/cloudflare/test/tick.test.ts`: `"a job in another workspace under the same key is not this item's"`. Raw
    jobs row in A for K with `state = 'done'`, then B plans and approves K at a due time. The tick publishes B's K
    once.
  - `apps/cloudflare/test/ntfy.test.ts`: `"ntfy links open the item's workspace"`. The click and button URLs contain
    `?w=<ws>`.
- [ ] **Step 2: Run them**, expect FAIL. **Step 3: Implement.** Every job, item, approval, posted, results, trial and
  Shorts lookup in the tick carries the row's `workspace_id`. **Step 4: Run** `tick`, `ntfy`, `youtube-uploads`,
  `youtube-videos`, `scenario`, `pause` and `schedules`, then check and typecheck. Expect PASS.
- [ ] **Step 5: Commit** `fix(core): the scheduler keeps each workspace's rows apart`.

### Task 5: Drop the key-only constraints and the guard; two workspaces share a key

**Files:**
- Create: `packages/schema/src/migrations/0034_workspace_keys.ts`. It rebuilds on SQLite: `plan_items`, `posted`,
  `post_results` and `trial_posts` with `PRIMARY KEY (workspace_id, item_key)`, and `jobs` with
  `UNIQUE (workspace_id, item_key)`. It also gives `shorts_comments` and `shorts_commented` a `(workspace_id,
  video_id)` PK, and `comment_polls` a `(workspace_id, media_id)` PK. The Task 2 indexes it replaces are dropped.
  Postgres drops and adds constraints. Follow 0011's rebuild pattern with `apply`.
- Modify: `packages/core/src/data.ts` (delete `keyTakenElsewhere`), `packages/api/src/agent/ops.ts` and
  `packages/api/src/pwa/schedule.ts` (remove the 409 "that name is taken"; keep "already planned" within the
  workspace).
- Modify: `.trail/learnings/2026-11-26-item-keys-are-shared-by-every-nyt87.md`. Replace it through
  `trail note --replaces l-36c93e57` with a learning saying keys are per workspace.
- Modify: `site/docs` lines saying a name is taken across workspaces (`grep -rn "taken" site/docs`).
- Changeset (A).
- Tests: `apps/cloudflare/test/workspaces.test.ts` and the schema tests.

- [ ] **Step 1: Failing tests** in `workspaces.test.ts`:
  - `"two workspaces plan, approve and publish the same key"`. A and B each plan `reel:LISBON/short1` (same folder and
    name) on their own accounts, each approves, and the tick publishes both, each once in its own account. Each
    workspace's queue, item, calendar, content list, results and posted show only its own.
  - `"record_posted in one workspace doesn't post another's item"`.
  - `"a trial copy under a shared key stays in its workspace"`.
  - `"removing an item leaves the other workspace's same key untouched"`.
  - Schema tests: `"0034 keeps every row"`, with row counts before and after on SQLite and Postgres.
- [ ] **Step 2: Run them**, expect FAIL (409 "that name is taken", or a PK conflict).
- [ ] **Step 3: Implement** the migration, generate, and remove the guard.
- [ ] **Step 4: Run** `workspaces`, `app`, `tick`, `scenario` and the schema tests, then core, then check and
  typecheck. Expect PASS.
- [ ] **Step 5: Commit** `feat(core,api,schema): workspaces can use the same names`. The PR body says
  `Closes #197`.
