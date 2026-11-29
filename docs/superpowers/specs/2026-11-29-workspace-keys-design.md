# Item keys per workspace

Status: draft for the owner's approval, 2026-11-29. Issue #197.

## Intent

An item's key (`reel:<project folder>/<file>`, `makeKey` in `packages/core/src/data.ts`) is unique across the whole
instance today. Two workspaces can pick the same project and file names, and rows under one key can meet:

- `approvals` has no `workspace_id`, and every approval read looks up by key alone (`latestApprovals`,
  `waitingApproval`, the Content list's Needs approval filter).
- `keyTakenElsewhere` stops a second workspace creating a key another workspace holds ("that name is taken"). It finds
  approvals only through their account, so once that account is removed the key looks free, and the new item reads
  the old approvals.

The owner wants no chance of collision: wherever a key can meet another workspace's rows, the workspace identifies
the row too.

## Goals

- **B (first PR):** every approval belongs to a workspace. Every approval read and write is scoped to the caller's or
  the item's workspace, so another workspace's approval can never change what an item shows or whether it publishes.
- **A (second PR):** a post is identified by (workspace, key) everywhere. Two workspaces may plan the same key, and
  each publishes, records, measures and shows only its own rows. `keyTakenElsewhere` and its 409 go.
- Existing data keeps working: the migration is lossless, and no key text changes.

## Non-goals

- Changing the key's text or format (`reel:` / `post:` / `trial:` / `video:` / `comment:` prefixes stay). Links,
  push notifications, the CLI, agents and Drive folders keep the keys they hold.
- Changing how media is stored. Each workspace already has its own media store (migration 0022). Whether two
  workspaces sharing one store root can clash on folder names is checked, but not redesigned here (see "Left to the
  builder").
- The agent API's shape. REST, MCP and the CLI already address items by key within the caller's workspace.

## Anti-goals

- A workspace seeing, approving, publishing or recording anything under another workspace's key.
- Losing or merging rows in the migration.
- Approval rules loosened in any way: an approval still hashes texts and media, names its account, and is re-checked
  before publishing.
- SQLite-only SQL (`packages/core/test/portable-sql.test.ts`).

## Constraints (the code today)

- Tables with `item_key` (from `docs/schema.md`):
  - unique on the key alone: `plan_items` (PK), `posted` (PK), `jobs` (unique), `post_results` (PK) and
    `trial_posts` (PK);
  - indexed by key: `approvals` (`approvals_key (item_key, id)`), `post_metrics` (`post_metrics_item`),
    `media_cleanup` (`media_cleanup_item`), `comments` and `comment_polls`.
  - Every table except `approvals` and `media_cleanup` already has `workspace_id`.
- About 260 mentions of `item_key` in 18 source files (`packages/core/src`, `packages/api/src`, `apps/*/src`).
  `ON CONFLICT (item_key)` upserts are in `data.ts`, `results.ts`, `tick.ts` and `agent/ops.ts`.
- Migrations are written in `packages/schema/src/migrations/` and generated per database
  (`pnpm --filter @bongsu/schema generate`). A table rebuild on SQLite is a `sql` step with `apply`; 0011
  (`post_results`) and 0018 (`memberships`) are the precedent. D1 and better-sqlite3 run the SQLite SQL, Postgres its
  own.
- The scheduler's own runs (`tick.ts`) see every workspace; everything acting for a caller filters by
  `c.caller.workspaceId` (AGENTS.md). `apps/cloudflare/test/workspaces.test.ts` checks isolation.
- D1 limits bound parameters to 100 per query and caps the queries per invocation, so no per-row loops are added.

## Approaches

1. **Keys per workspace: (workspace, key) as the identity** (chosen by the owner, together with 2). The key's text
   stays; uniqueness and every lookup add the workspace. The largest change, but the only one that makes a collision
   impossible without breaking anything that holds a key.
2. **Close the approvals gap only** (chosen by the owner, shipped first). `workspace_id` on `approvals`, with every
   approval read scoped by it. Small and safe, but keys stay instance-wide, so "that name is taken" stays.
3. **The workspace inside the key** (`reel:<ws>/…`). Rejected: every stored key is rewritten across about 13 tables,
   and links, pushes, the CLI and agent scripts that hold keys break.

The owner chose "B and A together": B goes out first as its own PR, then A builds on it.

## Design

### B: approvals belong to a workspace (PR 1)

- **Migration `0032_approval_workspace`:**
  - Adds `approvals.workspace_id` (text, nullable) and `media_cleanup.workspace_id` (text, nullable).
  - Backfills each row's workspace from, in order: the approval's account (`accounts.workspace_id`); `posted`, then
    `jobs` (including `trial:<key>`) with that key; then the plan item with that key. *(My call, from the builder
    check: the plan item comes last, because after a collision it belongs to the newer workspace, while `posted` and
    `jobs` still name the old one.)*
  - A row none of these name keeps NULL. It can't be attributed, so no read ever matches it (a scoped read is
    `workspace_id = ?`). It is kept, not deleted.
  - Index `approvals_ws_key (workspace_id, item_key, id)` replaces `approvals_key`.
- **Writes:** `addApproval` (the insert, `data.ts:~516`) and `writeApproval` (`pwa/approve.ts:~377`) take the item's
  workspace and store it. Every caller passes it:
  approve in the app (`pwa/approve.ts`), the CLI token path, Shorts comments, and the trial copy.
- **Reads take a workspace:**
  - `latestApprovals(db, keys, workspaceId)`;
  - `waitingApproval`;
  - the Content list's Needs approval SQL (`content-list.ts`);
  - the tick's re-check before publishing (the job's workspace);
  - `snapshot` in `pwa/approve.ts`;
  - the raw `FROM`/`JOIN approvals` reads in `data.ts`;
  - `approvalsIn` (`media/manage.ts:~300`, which approvals removing a media store would void). For the shared
    instance store it groups by workspace and joins `posted` on the workspace too. *(My call.)*
  - The scheduler passes each item's own workspace.
- **Guard:** `keyTakenElsewhere`'s approvals branch uses `ap.workspace_id` instead of the account join, so a removed
  account no longer frees the key. This is temporary: A removes the guard.
- **Tests:**
  - In `apps/cloudflare/test/workspaces.test.ts`: an approval in workspace A under key K is invisible to B's item K in
    the queue, the item page, the Content list, the Overview count and the publish check. Setup: A's account is
    removed and B creates K.
  - A migration test: rows backfill from each source in order, and an unattributable row stays NULL and is ignored.
  - Portable SQL.

### A: (workspace, key) everywhere (PR 2)

- **Migration `0033_workspace_keys`:**
  - On SQLite, rebuilds `plan_items`, `posted`, `post_results` and `trial_posts` with `PRIMARY KEY (workspace_id,
    item_key)`, and `jobs` with `UNIQUE (workspace_id, item_key)`.
  - On Postgres, swaps the constraints in place.
  - `post_metrics_item`, `media_cleanup_item` and the key indexes on `comments` and `comment_polls` lead with
    `workspace_id`.
  - The same account or channel may be connected in two workspaces: `accounts` is unique on (workspace, platform,
    handle). So the tables keyed by a platform id are keyed per workspace too: `shorts_comments` and
    `shorts_commented` get `(workspace_id, video_id)`, and `comment_polls` gets `(workspace_id, media_id)`. Their
    queries and upserts follow. *(My call, from the builder check.)*
  - The migration is lossless: keys are unique today, so every existing row fits the new constraint.
  - The neutral schema and `docs/schema.md` are updated to match (generated).
- **Queries:**
  - Every lookup, update and delete by `item_key` also matches `workspace_id`.
  - Every join on `item_key` also joins on `workspace_id`. These include the `LEFT JOIN posted x ON x.item_key =
    p.item_key` joins in `data.ts`, `calendar.ts`, `release.ts`, `results.ts` and `pwa/routes.ts`, and the content
    list.
  - Every `ON CONFLICT (item_key)` becomes `ON CONFLICT (workspace_id, item_key)`.
  - `trial:<key>` and `video:<id>` / `comment:<id>` job keys follow the same rule.
- **The scheduler** carries each job's and item's workspace through `tick.ts`: claims, re-checks, recording posted,
  results, metrics, trials and cleanup. It never looks a key up without one.
- **`recordManualPost`** (agent `record_posted`) records under the caller's workspace. It may still record a key that
  isn't planned yet (unchanged), but only in that workspace.
- **Links:**
  - Push messages already open `/?w=<workspace>#/item/<key>` (`withWorkspace`, `notify.ts`), so a key in two
    workspaces opens the right one.
  - The ntfy click URL and its buttons don't add it yet, so they will (`notify.ts`, the `abs(a.url)` call).
  - Mail has no item links. *(My call, from the builder check.)*
- **The guard goes:**
  - `keyTakenElsewhere` and its 409 are removed from `agent/ops.ts` and `pwa/schedule.ts`.
  - "Already planned" stays, within the workspace.
  - The `.trail` learning "Item keys are shared by every workspace…" is replaced with a note that keys are per
    workspace.
- **Tests:**
  - In `workspaces.test.ts`, two workspaces plan the same key (same project and file names), each approves and
    publishes through the tick (fake world), and each sees only its own: queue, item, calendar, Content list,
    results and metrics, posted, the job, and a trial copy.
  - `record_posted` in B doesn't mark A's item posted.
  - Removing A's item leaves B's untouched.
  - Migration test: an existing database migrates with every row kept.
  - Portable SQL.

### Docs

- `docs/schema.md` (generated) and `docs/architecture.md` if it names key uniqueness.
- `site/docs` wherever it says a name is taken across workspaces (check `what-agents-can-do.md` and
  `api-reference.md`).
- Changesets: B is a fix (`@bongsu/core`, `@bongsu/api`: patch). A is a minor, since workspaces can reuse names.

## Left to the builder

- The exact backfill SQL per dialect.
- Whether a helper builds the `(workspace_id, item_key)` conditions.
- The order of the A work within its PR.
- How to split the tests across files.
- Whether two workspaces whose media stores share one root folder can clash on project folder names. If they can,
  report it rather than redesign it.
