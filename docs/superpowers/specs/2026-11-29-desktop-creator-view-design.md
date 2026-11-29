# The creator app on desktop, and a content list in the dashboard

Status: draft for the owner's approval, 2026-11-29. Issue #145. Replaces phases 3–5 of
`2026-11-27-dashboard-content-design.md` (its phases 1 and 2, #153 and #155, are merged and stay).

## Intent

Admins and editors want to manage a workspace's content from a desktop. Instead of rebuilding the app's content screens
inside the dashboard, the owner wants two views of the same instance, with links between them:

- the **workspace dashboard** (`/dashboard`) for setting a workspace up, plus a read-only **Content** list of
  everything the workspace has planned or posted;
- the **creator app** (`/`), which is where content is edited, approved and rescheduled, and which should work on a
  desktop screen as well as a phone.

The Content list is for seeing what's coming and finding a post. Every row opens that post's page in the creator app.

## Goals

- From the dashboard, admins and editors reach the creator app with a **Creator view** link. From the app, admins and
  editors reach the dashboard with a **Workspace dashboard** link. Both are plain links.
- The dashboard has a **Content** page: one list of the workspace's items across every account and platform, with
  filters, opening on **Next to be posted**.
- Each row of that list opens the item's page in the creator app, in the dashboard's workspace, even when the person
  first has to sign in to the app.
- On a wide screen the creator app uses the width: the screens aren't held to a phone column.

## Non-goals

- Editing, approving, holding or rescheduling from the dashboard. The list is read-only; the app is where content
  changes, so each feature has one implementation.
- Carrying the sign-in across. Switching asks for a passkey when the person isn't signed in on the other side
  (decided by the owner: the app and dashboard sessions stay separate, 30 days and 12 hours).
- Phases 3–5 of the 2026-11-27 design: the content screens inside the dashboard, account pages, and removing the
  Videos page. The Videos page stays as it is.
- Changing the agent REST API, MCP or the CLI.
- Changing the app on a phone.

## Anti-goals

- A dashboard session reaching the app's routes, or an app session reaching the dashboard's.
- The list showing another workspace's items.
- A creator getting the dashboard link or the Content page (the dashboard already refuses creators).
- A second place where content is edited.

## Constraints (the code today)

- **Item links already exist.** A push opens `/?w=<workspace>#/item/<key>` (`withWorkspace`, `packages/core/src/notify.ts:48`).
  The app takes `w` off the address before routing, keeps it through a sign-in, then switches the session to that
  workspace (`packages/web/src/App.tsx:28-65`, `packages/web/src/workspace-link.ts`). A workspace the person isn't in
  shows "gone".
- **The list's data.** `ops.queue` (`packages/api/src/agent/ops.ts:224`) returns only upcoming items (1–120 days) with
  `hold`, `approved` and `approval_matches_schedule`. Drafts come from `ops.listDrafts`, failures from jobs
  (`state = 'failed'`), and posted items from the posted rows (`ops.export` reads them all, with no paging). No single
  operation covers every status.
- **Routes.** The content routes are registered once in `appRoutes` (`packages/api/src/pwa/routes.ts:154`) and mounted
  at `/app-api` and at `/admin-api/content` (dashboard session, creators refused, the session's workspace), with the
  `NEEDS` table and `ROLE_SCOPES` deciding access.
- **The dashboard** routes by path (`SECTIONS`, `packages/dashboard/src/App.tsx:49`) and calls `/admin-api/<path>`.
- **The app** caps `main` and sheets at 720px (`packages/web/src/styles.css:152,221`) and has bottom tabs (`TABS`,
  `App.tsx:21`).
- AGENTS.md: portable SQL, workspace filters on every query (`workspaces.test.ts` extended), times in UTC with
  `due`/`due_at` in the caller's zone, component tests for UI changes, `core`/`api` runtime-independent.

## Approaches (for the list)

1. **One new list operation, served to the dashboard** (chosen by the owner). A server function returns the workspace's
   items for one filter, account and platform, a page at a time, at `/admin-api/content`. One request per view,
   filtered and paged on the server.
2. Assemble it in the browser from queue, drafts, jobs and export. No server work, but four answer shapes to merge,
   and export loads the whole history for the Posted filter.
3. Reuse the app's Queue screen in the dashboard (phase 2 made it possible). It's a phone layout, and its rows open
   inside the dashboard rather than in the app.

## Design

### Links between the two views

- **Dashboard → app:** a **Creator view** link in the dashboard's header (or the sidebar's foot: builder's call) to
  `withWorkspace("/", <dashboard workspace>)`, so the app opens in the workspace the dashboard is showing. It isn't
  shown to an instance admin who isn't in a workspace.
- **App → dashboard:** a **Workspace dashboard** link for admins and editors only (`me.role`), to `/dashboard`. On a
  wide screen it goes in the side menu (below). On a phone it goes in Settings, so the bottom tabs don't change.
- Both are ordinary links in the same tab. Without a session on the other side, that side's own sign-in shows.

### The creator app on a wide screen

The owner asked for the app "on desktop". This part is my proposal, and the owner hasn't corrected it:

- From a breakpoint (about 1024px), the bottom tabs become a side menu (the same entries plus the dashboard link), and
  `main` takes the remaining width with a readable cap (about 1200px) instead of 720px.
- The Calendar (already a month) puts the chosen day's list beside the grid instead of below it, and the grid's cells
  show the posts' names, not only marks. The other screens keep their layout in the wider column. *(My call.)*
- The workspace picker stays in the header at every width: it is one click away there, and a second trigger for the
  same sheet would add nothing. *(Controller's call.)*
- Below the breakpoint, nothing changes. CSS and the shell only: the screens themselves don't fork.

### The dashboard's Content page

- A **Content** section at `/dashboard/content`, first in `SECTIONS`, for admins and editors.
- **Filters** (kept in the address's query, so a view can be bookmarked or reloaded):
  - **Show:** *Next to be posted* (default), *Needs approval*, *On hold*, *Missed*, *Failed*, *Posted*, *Drafts*
    (*Missed* chosen by the owner over listing misses at the top of *Next to be posted*).
  - **Account:** all, or one of the workspace's accounts.
  - **Platform:** all, or one of the platforms it has accounts on.
- **Rows:** due date and time (the caller's zone), account, platform and format label, title or caption start, and a
  status pill. Each row is a link to `withWorkspace("/#/item/<key>", <workspace>)`. A draft opens `#/drafts` the same
  way, since a draft has no item page yet.
- **Paging:** 50 rows, with "Show more".
- **Empty state:** "Nothing next to be posted" (or for the chosen filter), plus the Creator view link.

What each filter means:

| Show | Items | Order |
|---|---|---|
| Next to be posted | due from now on, not posted (held and unapproved included, with their pill) | soonest first |
| Needs approval | due from now on, not posted, no approval or an approval that doesn't match the schedule | soonest first |
| On hold | not posted, on hold | soonest first |
| Failed | the latest job failed and the item isn't posted | newest failure first |
| Posted | posted | newest first |
| Missed | due before now, not posted, not held, and not failed (never approved in time, refused, or stuck) | most recent first |
| Drafts | the workspace's open drafts | newest first |

*(My calls, from the reviewer's questions:)*

- **Needs approval** leaves out held items, which have their own filter.
- **The pill** is a single status, the first that applies: *Posted*, *Failed*, *On hold*, *Missed*, *Needs approval*
  (none, or one that doesn't match the schedule), *Approved*. Drafts show *Draft*. `status` in the answer takes the
  same values (`posted`, `failed`, `held`, `missed`, `needs_approval`, `approved`, `draft`).
- **Posted** lists plan items that have been posted (`plan_items` joined to `posted`), shows and sorts by the posting
  time, and pages on it. Posts recorded by hand or imported with no plan row aren't listed: they'd have no item page
  to open.
- **YouTube Shorts comments** (`shorts_comments`) aren't plan items and stay out of the list.

### Removing what only the old plan needed (first, in its own pull request)

The owner asked for the code written only for the dashboard to host the content screens to go:

- **Phase 1 (#153):** the dashboard's mount of every content route (`appRoutes(…, CONTENT_HOST)` in
  `packages/api/src/dashboard/routes.ts`), the host parameter of `appRoutes` (`AppHost`, `CONTENT_HOST`, the app-only
  routes list, `owner@dashboard`, `notCreator`), `apps/cloudflare/test/dashboard-content.test.ts`, its additions to
  `workspaces.test.ts`, and the docs that describe it (`docs/architecture.md`, `site/docs/security.md`). Serving
  every content route to the dashboard session widens what that session can reach, which this design no longer needs.
  `readCookie` naming its cookie on each call stays: it's safer either way.
- **Phase 2 (#155):** what only a second host needed: `ContentHost`'s `apiBase` and `brand`, `setApiBase` and
  `setBrand`, the host part of the cache scope (the workspace part stays, so two workspaces never share cached
  answers), and the `./content` export of `@bongsu/web`. The split of the app's shell into `content.tsx` stays: it's
  how the app is put together now, and undoing it would be churn with no gain.
- **Docs:** the 2026-11-27 spec and plan get a line saying they're superseded by this design.

### Server

- A core function `contentList(db, workspaceId, now, { show, account, platform, cursor })`
  (`packages/core/src/content-list.ts`), filtered by workspace, in portable SQL, with keyset paging on (time, key).
  The dashboard doesn't use the agent `ops`, so the route shapes the rows itself. Drafts reuse `listDrafts`.
- It is a dashboard route, `/admin-api/content`, in `adminRoutes`, for admins and editors in the dashboard
  session's workspace (creators are already refused there).
- Not exposed to agents or the app in this change.

### Tests

- `apps/cloudflare/test`: each filter returns the right items in the right order; account and platform filters;
  paging; a creator's dashboard session and an app session are refused; `workspaces.test.ts` gets the route (another
  workspace's items never appear).
- `packages/dashboard/test`: the Content page opens on Next to be posted, filters change the request and the address,
  and each row links to `/?w=<ws>#/item/<key>`.
- `packages/web/test`: the dashboard link shows for an admin and an editor, not for a creator; the side menu shows at
  desktop width.

### Docs

- `site/docs` (the dashboard and app guides): the Content page, the two links, and the app on desktop.
- `docs/PLAN.md` and issue #145: phases 3–5 replaced by this design; the old spec gets a line pointing here.

## Left to the builder

Where exactly each link sits, the breakpoint and caps, the pill colours (from the tokens), and paging details.
