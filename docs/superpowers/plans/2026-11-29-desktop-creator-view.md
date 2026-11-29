# The creator app on desktop, and a content list in the dashboard: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or
> superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Remove the code written only for the dashboard to host the app's screens. Add a read-only Content list to
the dashboard whose rows open in the creator app. Add links both ways between the dashboard and the app, and give
the app a desktop layout.

**Architecture:** A core query returns one page of the workspace's items for a filter. A dashboard route
(`GET /admin-api/content`) shapes it in the caller's zone, and a dashboard page shows it as a table of links to
`/?w=<ws>#/item/<key>`, the address push notifications already use. The app's shell gets a side menu from a desktop
breakpoint, made in CSS and the shell only.

**Tech Stack:** TypeScript, Hono, React + Vite, Vitest (Cloudflare pool, happy-dom), Biome.

**Spec:** `docs/superpowers/specs/2026-11-29-desktop-creator-view-design.md`

## Global Constraints

- Node 22 (`export PATH=$HOME/.nvm/versions/node/v22.14.0/bin:$PATH`). Run only the touched test files locally, one
  command at a time, in the foreground. CI runs the full suite.
- Work in a worktree from `origin/main`. After `git worktree add`, run
  `git update-index --skip-worktree .trail/cache/.cache/trail-branches.json` there.
- Each PR: Conventional Commit title, `Refs #145` in its commits, and `pnpm check && pnpm typecheck` green. Never
  push or merge without the owner's say-so.
- Portable SQL only (`packages/core/test/portable-sql.test.ts`). Every query filters by `workspace_id`.
- Times: stored as unix seconds. Answers give `due` (caller's zone, `zoneStamp`) and `due_at` (`utcIso`).
- `core` and `api` stay free of Cloudflare and Node types.
- Demo data only (`demo_travel`, `demo_running`, `example.com`).
- Changesets: PR 2 and PR 3 (users notice them). PR 1 is removal of unreleased-to-users plumbing: no changeset.

## Review Focus

1. **The workspace in the link differs from the app's current one.** The app must switch before it opens the item.
   This is already covered by `workspace-link.test.ts`. Task 4 asserts the dashboard row's `href` carries `?w=`.
2. **A dashboard session asking for another workspace's items.** It gets none (Task 2 `workspaces.test.ts`).
3. **An item that is both held and unapproved, or both failed and missed.** It gets exactly one pill, by the
   precedence order (Task 2 test `"each item gets one status"`).
4. **Paging across items with the same due time.** No item is repeated or skipped; the cursor is (time, key)
   (Task 2 test `"pages don't repeat or skip ties"`).
5. **An editor on the Content page.** The editor sees it. A creator is refused with `app: true` (Task 2).

---

## PR 1: remove what only the old plan needed

### Task 1: Remove the dashboard's mount of the content routes and the second host

**Files:**
- Modify: `packages/api/src/pwa/routes.ts:124-176` (remove `AppHost`, `PWA_HOST`, `CONTENT_HOST`, `APP_ONLY`; `appRoutes(fetcher, verifiers = realVerifiers)` with `P = "/app-api"`; `BY` back to the constant `"owner@app"`; `sessionWorkspace(c.env.DB, s)` with no options; `readCookie(…, "pwa")` / `validSession(…, "pwa")` at the two session reads)
- Modify: `packages/api/src/dashboard/routes.ts:109,742-745` (the import and the mount with its comment)
- Delete: `apps/cloudflare/test/dashboard-content.test.ts`
- Modify: `apps/cloudflare/test/workspaces.test.ts:~436-450` (the `/admin-api/content` block)
- Modify: `packages/web/src/content.tsx`, `packages/web/src/api.ts:1-23`, `packages/web/src/common.tsx:105-130,536-541`, `packages/web/src/App.tsx:8,15,66`, `packages/web/package.json` (`./content` export)
- Modify: `packages/web/test/content.test.tsx`, `packages/web/test/fake-api.ts:8`
- Modify: `docs/architecture.md:15`, `site/docs/security.md:~45-48`
- Modify: `docs/superpowers/specs/2026-11-27-dashboard-content-design.md`, `docs/superpowers/plans/2026-11-27-dashboard-content.md` (a superseded line at the top of each)

**Interfaces:**
- Produces: `appRoutes(fetcher: typeof fetch, verifiers?: Verifiers): Hono<Vars>`, used only by the app.
  `applyContent(me: Me, platforms: PlatformInfo[]): void` sets zone, locale, platforms and
  `setCacheScope(me.workspace?.id ?? "")`.
- Kept: `readCookie(header, app)` with an explicit app; `setCacheScope` (workspace only); `content.tsx`'s
  `useSharedState`, `contentRoute`, `ContentProviders`.

- [ ] **Step 1: Server.** Make the routes.ts and dashboard/routes.ts edits above. Delete `dashboard-content.test.ts`
  and the `/admin-api/content` block in `workspaces.test.ts`.
- [ ] **Step 2: Add a regression test** in `apps/cloudflare/test/security.test.ts`:
  `"the dashboard session doesn't reach the app's content routes"`: with an admin's dashboard session,
  `GET /admin-api/content/queue` → 404, and `GET /app-api/queue` with only the dashboard cookie → 401.
- [ ] **Step 3: Web.** Remove `ContentHost`, `setApiBase` (the base is the constant `"/app-api"`), `setBrand`
  (`BRAND = __APP_BRAND__` again), the `./content` export, and the comments that name the dashboard as a host. Make
  `applyContent(me, platforms)` set the cache scope to the workspace id. In `content.test.tsx`, drop the API-base and
  brand tests. Keep `"two workspaces never read each other's cache"` (`setCacheScope("w_a")` / `"w_b"`). Restore
  `fake-api.ts`'s comment and default base to `/app-api`.
- [ ] **Step 4: Search for what's left.**
  Run: `grep -rn "CONTENT_HOST\|AppHost\|APP_ONLY\|setApiBase\|setBrand\|ContentHost\|owner@dashboard\|admin-api/content" packages apps site docs --exclude-dir=node_modules --exclude-dir=dist | grep -v "docs/superpowers/"`
  Expected: only `APP_ONLY` in `packages/dashboard/src` (the dashboard's own "creators use the app" event, unrelated).
- [ ] **Step 5: Docs.** Restore `docs/architecture.md:15` to its pre-#153 line. Remove the dashboard-content
  paragraph from `site/docs/security.md`. Add `Superseded on 2026-11-29 by 2026-11-29-desktop-creator-view-design.md
  (phases 3–5 dropped; the dashboard's content mount removed).` to the old spec and plan.
- [ ] **Step 6: Verify.**
  Run: `pnpm check && pnpm typecheck`, then
  `pnpm --filter @bongsu/cloudflare exec vitest run test/security.test.ts test/workspaces.test.ts test/app.test.ts --testTimeout 120000 --maxWorkers=2`,
  then `pnpm --filter @bongsu/web exec vitest run`.
  Expected: all pass.
- [ ] **Step 7: Commit** `refactor(api,web): drop the dashboard's mount of the app's content routes` (body: why, and
  `Refs #145`), and commit the new spec and this plan with it as `docs(docs): …`. Open the PR when the owner says so.

## PR 2: the dashboard's Content list

### Task 2: The list query and route

**Files:**
- Create: `packages/core/src/content-list.ts`
- Test: `packages/core/test/content-list.test.ts` (pure `itemStatus`), `apps/cloudflare/test/content-list.test.ts`
- Modify: `packages/api/src/dashboard/routes.ts` (AREAS `content: {}`, the route), `apps/cloudflare/test/workspaces.test.ts`

**Interfaces:**
- Produces (core):
  - `type ContentShow = "next" | "approval" | "held" | "missed" | "failed" | "posted"`
  - `type ContentStatus = "posted" | "failed" | "held" | "missed" | "needs_approval" | "approved"`
  - `itemStatus(i: { posted: boolean; jobFailed: boolean; hold: boolean; dueAt: number | null; approval: Approval | undefined }, now: number): ContentStatus`.
    Precedence: posted, failed, held, missed (`dueAt < now`), needs_approval (`approvalState` ≠ `"approved"`),
    approved.
  - `contentList(db: Db, workspaceId: string, now: number, q: { show: ContentShow; account?: string; platform?: string; cursor?: string; limit?: number }): Promise<{ rows: ContentRow[]; next: string | null }>`
  - `ContentRow = { key, account, platform, format, title, name, at: number, status: ContentStatus }`. `at` is the
    posting time for `posted`, the latest failure time for `failed`, and otherwise `due_at`.
- Produces (route): `GET /admin-api/content?show=&account=&platform=&cursor=` →
  `{ timezone, rows: { key, account, platform, label, title, due, due_at, status, href }[], next }`, where
  `href = withWorkspace("/#/item/" + encodeURIComponent(key), ws)`. `show=drafts` answers from `listDrafts` with
  `status: "draft"` and `href = withWorkspace("/#/drafts", ws)`.

Filter → rows and order (from the spec):

| show | where | order |
|---|---|---|
| next | not posted, `due_at >= now` | `due_at`, key ascending |
| approval | as `next`, not held, `itemStatus` = needs_approval | ascending |
| held | not posted, `hold` | ascending |
| missed | not posted, not held, `due_at < now`, latest job not `failed` | descending |
| failed | not posted, job `state = 'failed'` | `jobs.updated_at` descending |
| posted | joined to `posted` | `COALESCE(published_at, posted.at)` descending |

- [ ] **Step 1: Failing core test** `content-list.test.ts`: `"each item gets one status"`. Held and unapproved →
  `held`. Failed and past due → `failed`. Past due, not held → `missed`. An approval whose `dueAt` ≠ `dueAt` →
  `needs_approval`. A matching approval → `approved`. Posted beats everything.
- [ ] **Step 2: Run it.** `pnpm --filter @bongsu/core exec vitest run test/content-list.test.ts`. Expected: FAIL
  (module missing).
- [ ] **Step 3: Implement** `itemStatus` and `contentList` in `content-list.ts`. One SQL per filter in the portable
  subset, `LIMIT ?`. Keyset cursor `"<at>:<key>"`, compared as `(at > ?) OR (at = ? AND key > ?)` (mirrored for
  descending). `account` filters `p.account`. `platform` filters through `accounts.platform` (join on `accounts.id`
  in the same workspace). `approval` reads `latestApprovals` and filters in code, fetching further pages until
  `limit` rows or none remain. Default `limit` 50, max 100.
- [ ] **Step 4: Run the core test.** Expected: PASS.
- [ ] **Step 5: Failing integration tests** `apps/cloudflare/test/content-list.test.ts`, with seeded items across two
  accounts and platforms:
  - `"opens on next to be posted, soonest first"`
  - `"each filter lists its own items"` (one assertion per `show`, including `drafts`)
  - `"account and platform narrow the list"`
  - `"pages don't repeat or skip ties"` (3 items at the same `due_at`, `limit=2`)
  - `"rows link to the item in the creator app, in this workspace"` (`href === "/?w=<ws>#/item/<key>"`)
  - `"an editor reads it, a creator is sent to the app"` (editor 200, creator 403 `app: true`)
  - `"a bad show or cursor is refused"` (400)
  - In `workspaces.test.ts`: workspace B's session never sees A's items for any `show`.
- [ ] **Step 6: Implement the route** in `adminRoutes`: `AREAS.content = {}` (any member; creators are refused
  above). Validate `show` against the list (400 otherwise) and `account` with the existing filter pattern. Zone from
  `callerZone`. Map rows with `formatLabel`, `zoneStamp`, `utcIso`, `withWorkspace`.
- [ ] **Step 7: Run** `vitest run test/content-list.test.ts test/workspaces.test.ts` (cloudflare filter, flags as
  above). Expected: PASS.
- [ ] **Step 8: Commit** `feat(core,api): list a workspace's content for the dashboard`.

### Task 3: The dashboard's Content page

**Files:**
- Create: `packages/dashboard/src/pages/Content.tsx`
- Modify: `packages/dashboard/src/App.tsx:49` (`["content", "Content", Content]` first in `SECTIONS`; the Overview
  stays the default route)
- Test: `packages/dashboard/test/pages.test.tsx`

**Interfaces:**
- Consumes: `GET /admin-api/content` (Task 2).

- [ ] **Step 1: Failing tests** in `pages.test.tsx`:
  - `"Content opens on next to be posted"`: the first request is `content?show=next`, and rows render.
  - `"filters change the request and the address"`: choosing Missed requests `show=missed`, and `location.search`
    has `show=missed`. Loading `/dashboard/content?show=posted&account=demo_travel` requests both.
  - `"each row opens the item in the creator app"`: the row link's `href` is the answer's `href`.
  - `"show more loads the next page"`: `cursor=<next>` is requested and the rows are appended.
  - `"an empty filter says so"`: "Nothing next to be posted" and a Creator view link.
- [ ] **Step 2: Run** `pnpm --filter @bongsu/dashboard exec vitest run test/pages.test.tsx`. Expected: FAIL.
- [ ] **Step 3: Implement `Content.tsx`.** It has three selects: Show (labels: Next to be posted, Needs approval,
  On hold, Missed, Failed, Posted, Drafts), Account (from `/admin-api/accounts`) and Platform (the distinct platforms
  of those accounts). The table columns are When, Account, Type, Title and Status (a pill from the tokens). Each row
  is an `<a href={row.href}>` in the same tab. Show more uses `next`. Use the dashboard's existing table and pill
  classes.
- [ ] **Step 4: Run the tests.** Expected: PASS. Then run the axe check the dashboard tests already use on the page.
- [ ] **Step 5: Changeset** (`@bongsu/dashboard`, `@bongsu/api`: minor): "The dashboard lists the workspace's
  content, opening on what's next to be posted; each post opens in the app."
- [ ] **Step 6: Commit** `feat(dashboard): a Content page listing the workspace's posts`.

## PR 3: the links between the two views, and the app on desktop

### Task 4: The links both ways

**Files:**
- Modify: `packages/dashboard/src/App.tsx` (header or sidebar foot: Creator view)
- Modify: `packages/web/src/App.tsx` (side menu entry), `packages/web/src/Settings.tsx` (phone), `packages/web/src/i18n.ts` (`nav.dashboard` in every locale)
- Test: `packages/dashboard/test/pages.test.tsx`, `packages/web/test/screens.test.tsx`

- [ ] **Step 1: Failing tests.**
  - Dashboard: `"Creator view opens the app in this workspace"`: a link with `href === "/?w=<ws>"`, and none for an
    instance admin in no workspace.
  - Web: `"admins and editors get the dashboard link, creators don't"`: Settings shows a link to `/dashboard` for
    `me.role` admin and editor, and none for creator.
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement** both links as plain `<a>`s. Use `withWorkspace`'s address shape (the dashboard can't
  import core: build `"/?w=" + encodeURIComponent(ws)` and comment that it matches `core/notify.ts`).
- [ ] **Step 4: Run them.** Expected: PASS.
- [ ] **Step 5: Commit** `feat(web,dashboard): links between the dashboard and the app`.

### Task 5: The app on a wide screen

**Files:**
- Modify: `packages/web/src/styles.css`, `packages/web/src/App.tsx` (the tab bar's markup, if a wrapper is needed),
  `packages/web/src/Calendar.tsx` (the wide layout's day beside the grid, with names in cells)
- Test: `packages/web/test/styles.test.ts`, `packages/web/test/screens.test.tsx`

**Interfaces:**
- Breakpoint `@media (min-width: 1024px)`. `main` max-width `1200px` there. Below the breakpoint nothing changes.

- [ ] **Step 1: Failing tests.**
  - `styles.test.ts` `"the desktop breakpoint turns the tabs into a side menu"`: the CSS has a `min-width: 1024px`
    block that positions the tab bar as a column and lifts `main`'s cap to 1200px.
  - `screens.test.tsx` `"the dashboard link sits in the side menu"`: an admin's tab bar contains the dashboard link,
    hidden below the breakpoint with a class the CSS hides.
  - `screens.test.tsx` `"the calendar's cells name their posts"`: a cell with an event renders its title, in a
    `cal-name` element the phone CSS hides.
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement it in CSS** (and the minimal markup): the side menu, `main`'s width, sheets (`dialog.sheet`)
  centred and capped at 720px, and the calendar grid with the day's list in two columns.
- [ ] **Step 4: Run** `pnpm --filter @bongsu/web exec vitest run`, including `a11y` and `contrast`. Expected: PASS.
- [ ] **Step 5: Look at it.** Run `pnpm build` and the app locally at 1280px and 390px wide (the `run` skill). Check
  that the phone view is unchanged.
- [ ] **Step 6: Changeset** (`@bongsu/web`: minor): "The app uses a wide screen: a side menu, wider pages, and a
  calendar with the day beside the month. Admins and editors get a link to the dashboard."
- [ ] **Step 7: Commit** `feat(web): the app on a desktop screen`.

## PR 4: docs

### Task 6: Guides, plan and issue

**Files:**
- Modify: `site/docs/` (the dashboard guide: the Content page and Creator view; the app guide: desktop and the
  dashboard link), `docs/PLAN.md` (#145's line), `docs/architecture.md` (the `/admin-api/content` list route).
- Screenshots: `pnpm --filter @bongsu/dashboard build` first, then `pnpm screenshots` for the Content page and the
  app at desktop width.

- [ ] **Step 1:** Write the guide sections, regenerate the screenshots, and tick #145's box in `PLAN.md`.
- [ ] **Step 2:** Run `pnpm check`. Expected: PASS.
- [ ] **Step 3: Commit** `docs(docs): the Content page and the app on desktop`. The PR body says `Closes #145`. Edit
  #145's body (phases 3–5 replaced by PRs 2–4) when the owner says so.
