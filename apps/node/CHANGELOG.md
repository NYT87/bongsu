# @bongsu/node

## 0.6.10

### Patch Changes

- Updated dependencies [07dd5c6]
- Updated dependencies [9195441]
- Updated dependencies [dd51dc0]
- Updated dependencies [7044eda]
  - @bongsu/api@0.15.0
  - @bongsu/core@0.15.0
  - @bongsu/schema@0.6.2

## 0.6.9

### Patch Changes

- Updated dependencies [6245c92]
  - @bongsu/api@0.14.0
  - @bongsu/core@0.14.0
  - @bongsu/schema@0.6.1

## 0.6.8

### Patch Changes

- Updated dependencies [8c7d2cb]
- Updated dependencies [1bc5aa8]
- Updated dependencies [6849e43]
- Updated dependencies [ff8e019]
- Updated dependencies [6c520eb]
- Updated dependencies [dd96f9e]
- Updated dependencies [6849e43]
- Updated dependencies [6849e43]
- Updated dependencies [1e8d108]
  - @bongsu/core@0.13.0
  - @bongsu/api@0.13.0
  - @bongsu/schema@0.6.0

## 0.6.7

### Patch Changes

- Updated dependencies [6a4c274]
- Updated dependencies [aecf992]
  - @bongsu/core@0.12.0
  - @bongsu/api@0.12.0
  - @bongsu/schema@0.5.9

## 0.6.6

### Patch Changes

- Updated dependencies [fb644d3]
- Updated dependencies [2c89948]
- Updated dependencies [3116142]
  - @bongsu/core@0.11.3
  - @bongsu/api@0.11.3
  - @bongsu/schema@0.5.8

## 0.6.5

### Patch Changes

- Updated dependencies [c8b5e26]
- Updated dependencies [9d545c0]
- Updated dependencies [33c75f4]
  - @bongsu/api@0.11.2
  - @bongsu/core@0.11.2
  - @bongsu/schema@0.5.7

## 0.6.4

### Patch Changes

- 6c12523: Sign-in passkey options (the app's and the dashboard's) are limited to 30 requests per client in 10 minutes, so a flood of requests can't fill the database with challenges. On Node, the client's address comes from the connection, or from `X-Forwarded-For` when a local reverse proxy (such as the compose file's Caddy) forwards it.
- 8ef8708: Asking to sign in no longer writes anything: the passkey challenge goes to the browser sealed with `MEDIA_SIGNING_KEY` and is recorded only once a passkey has answered it, so requests from any number of addresses can't fill the database. This replaces the per-address limit on the sign-in options. `MEDIA_SIGNING_KEY` must now be at least 16 characters, or passkeys refuse to work. Instances set up with `bongsu deploy-secrets` or `openssl rand -hex 32` already have a long enough one.
- Updated dependencies [6c12523]
- Updated dependencies [6c12523]
- Updated dependencies [6c12523]
- Updated dependencies [8ef8708]
  - @bongsu/core@0.11.1
  - @bongsu/api@0.11.1
  - @bongsu/schema@0.5.6

## 0.6.3

### Patch Changes

- @bongsu/api@0.11.0
  - @bongsu/core@0.11.0
  - @bongsu/schema@0.5.5

## 0.6.2

### Patch Changes

- Updated dependencies [2f54b7c]
- Updated dependencies [e4c0bf7]
- Updated dependencies [2d4ce84]
- Updated dependencies [17a1da8]
  - @bongsu/core@0.10.0
  - @bongsu/api@0.10.0
  - @bongsu/schema@0.5.4

## 0.6.1

### Patch Changes

- c9baf17: The server's disk store is one for the process, so it remembers where files are and their checksums between requests: a video is no longer read in full and hashed again on every media link request and every inbox run.
- c9baf17: A second process with `SCHEDULES=off` (a replica) no longer frees the main process's locks when it starts or stops, so the main process's runs can't overlap.
- Updated dependencies [95a76fb]
- Updated dependencies [c9baf17]
- Updated dependencies [c9baf17]
- Updated dependencies [c9baf17]
- Updated dependencies [95a76fb]
- Updated dependencies [e01506d]
- Updated dependencies [ce269d5]
- Updated dependencies [c9baf17]
- Updated dependencies [95a76fb]
- Updated dependencies [c9baf17]
- Updated dependencies [c9baf17]
- Updated dependencies [f10eca2]
- Updated dependencies [a712dac]
- Updated dependencies [df8b115]
- Updated dependencies [c9baf17]
- Updated dependencies [2bb26f5]
- Updated dependencies [134f112]
- Updated dependencies [a64f69e]
- Updated dependencies [ec930bd]
- Updated dependencies [95a76fb]
  - @bongsu/api@0.9.0
  - @bongsu/core@0.9.0
  - @bongsu/schema@0.5.3

## 0.6.0

### Minor Changes

- 19db664: Changing a workspace's media folder renames it in place in Google Drive and on the server's disk, files and all, instead of starting an empty folder beside the old one: the files keep their ids, so approved posts, drafts and the inbox carry on. A name a store already has a folder for is refused (folders are never merged), and a rename that fails in one store is put back in the others. A bucket still gets a new folder, and the dashboard says so.

### Patch Changes

- Updated dependencies [37cba23]
- Updated dependencies [ee96ff0]
- Updated dependencies [da9d415]
- Updated dependencies [50efcdf]
- Updated dependencies [ef27c6f]
- Updated dependencies [1eb0dca]
- Updated dependencies [233aa37]
- Updated dependencies [bd3b3b9]
- Updated dependencies [19db664]
- Updated dependencies [d3de96e]
- Updated dependencies [ad92046]
- Updated dependencies [0d0f8b1]
- Updated dependencies [6a4a95f]
  - @bongsu/api@0.8.0
  - @bongsu/core@0.8.0
  - @bongsu/schema@0.5.2

## 0.5.1

### Patch Changes

- 3d5d29e: A Trial Reel copy that didn't go out (its switch was turned off first, or a dry run) says "not posted" on the item page, instead of "posting" forever. A name another workspace has used is refused with "that name is taken" and nothing more: the answer no longer tells whether it's planned there, and that workspace's old approval can't reach your item. On Node, the local media folder keeps one checksum per file, so its memory no longer grows with every change.
- Updated dependencies [8b158f8]
- Updated dependencies [f9387d8]
- Updated dependencies [b9e3c05]
- Updated dependencies [732e4aa]
- Updated dependencies [3d5d29e]
- Updated dependencies [1c1a340]
  - @bongsu/core@0.7.0
  - @bongsu/api@0.7.0
  - @bongsu/schema@0.5.1

## 0.5.0

### Minor Changes

- 9eea793: The scheduler is set at deploy time: `CRON_INSTAGRAM`, `CRON_SHORTS` and `CRON_UPKEEP` (five-field cron, UTC) set when
  each run happens, and `RUN_SUBREQUESTS` how many outgoing calls one run may make (50 on Cloudflare, `unlimited` on
  Node; `10000` suits the paid plan). Unset, everything runs as before. After your next Cloudflare deploy the cron Worker
  has one trigger, `* * * * *`, instead of three (`wrangler.cron.toml` changes; Cloudflare's free plan allows 5 per
  account). The inbox run is now called `upkeep` in the logs. On Node an invalid `CRON_*` stops startup, naming the
  variable, and an invalid `JOBS_PER_TICK` or `INBOX_WORKSPACES_PER_RUN` now falls back to Node's 20, not Cloudflare's
  default. The dashboard's Scheduler section shows each run's schedule, next time and last run, and the limits in use.

### Patch Changes

- Updated dependencies [0c8b191]
- Updated dependencies [e254342]
- Updated dependencies [c0b4e8b]
- Updated dependencies [9eea793]
- Updated dependencies [d0ea1b3]
  - @bongsu/core@0.6.0
  - @bongsu/api@0.6.0
  - @bongsu/schema@0.5.0

## 0.4.0

### Minor Changes

- 3d22c04: Switching workspaces and notifications per person (Phase 13, part 2).
  
  - **Switching.** Someone who can open more than one workspace switches in the dashboard's sidebar and in the app's
    header, which opens a bottom sheet. The two session routes are `POST /admin-api/session/workspace` and
    `POST /app-api/session/workspace` (a session cookie only: agent keys can't switch); `state` and `me` now carry
    `workspace` and `workspaces`. `POST /admin-api/workspaces/:id/open` stays as an alias until the next minor version.
  - **Pushes for every workspace.** A device's subscription belongs to its person and gets the notifications of every
    workspace they're a member of. Links carry `?w=<id>` and open in that workspace; a person no longer in it sees
    "You're no longer in that workspace." Tags are `<workspace>:<target>`, and when you can open more than one workspace
    the title starts with `Workspace name · `. Instance admins get pushes only from the workspaces they're members of
    (and the prefix, since they can open them all).
  - **Notification groups.** Five groups per person and workspace: **Needs you**, **Problems**, **Published and
    results**, **New drafts and comments** and **Daily digest**, set in the app's Settings → Notifications. Admins and
    creators get all five by default; editors get all but **Needs you**. Setting a group back to its default follows the
    role again. The workspace's ntfy topic and the audit log still get everything. Removing a member deletes their
    settings for that workspace, and their devices stop getting its pushes.
  
  Updating an existing instance (migration 0021 runs on its own):
  
  - Existing devices now get pushes from every workspace their person is in, not only the one they subscribed in.
  - Editors no longer get `needs_you` pushes (posts held past their time, and Shorts comments waiting for a working
    connection) by default; an editor who wants them turns **Needs you** on in Settings → Notifications.
  - The Workspaces page's **Open** still works; the sidebar's switcher does the same for anyone in several workspaces.
- aa8968a: A media folder, media stores and OAuth apps per workspace (Phase 13, part 3a).
  
  - **Media folder.** Each workspace has its own: the slug of the workspace's name (`demo-travel`) for one created since, `UPLOADS` for a workspace
    kept from before this release, editable by its admins in Settings → Media (Bongsu never moves files). Inside it: `inbox/<project>/`,
    `<project>/…`, `_posted/`, and the app's uploads in `_uploads/` (they were a top folder, "Bongsu app uploads").
  - **Stores.** Besides the instance's, a workspace's admins add their own S3 bucket or Google Drive in Settings → Media.
    A workspace's default is its own store if it has one, else the instance's. A file reference must be in the caller's
    workspace (its own store, or inside its folder in an instance store), else it's refused with "not in this
    workspace's media". S3 ids and paths with `.`, `..` or empty segments are refused, and a redirect from an S3
    endpoint is an error, never followed. A broken store of a workspace
    is told to that workspace and links to Settings → Media. Agent API `create_draft` file ids are in the key's
    workspace's default store.
  - **OAuth apps.** A workspace can set its own Meta and Google apps in Settings → OAuth apps; a connection uses it if
    set, else the instance's, and keeps the one it started with. The redirect URLs are the same.
  - **Inbox.** Scans each workspace's `<folder>/inbox` in its stores, at most `INBOX_WORKSPACES_PER_RUN` workspaces per
    run, in turn (default 3 on Cloudflare, 20 on Node, at most 100; set at deploy time). The "inbox workspace" picker on
    the Media page is gone.
  - **Scheduler.** The Workspaces page has a read-only Scheduler section for instance admins: the three runs and
    their times, `JOBS_PER_TICK`, `INBOX_WORKSPACES_PER_RUN`, the last inbox run, and whether the schedules are off
    (`SCHEDULES=off` on Node). Making the schedule tunable is #64.
  - **Dashboard.** Get started's media step needs an instance store (a workspace's own bucket doesn't count).
    Settings has General, Media and OAuth apps tabs (`/dashboard/settings`, `/settings/media`,
    `/settings/apps`).
  
  Updating an existing instance (the migrations run on their own):
  
  - Nothing moves: a workspace kept from before this release keeps `UPLOADS`, and the app's uploads from before stay in "Bongsu app uploads"
    where they are; new uploads go to `_uploads/`.
  - New workspaces get a folder named from their name: create it in the store (or change it in Settings → Media) before
    dropping files in its inbox.
  - The inbox workspace chosen on a store is no longer used: each workspace's inbox goes to that workspace.
  - Optionally set `INBOX_WORKSPACES_PER_RUN` (in `[vars]` of `wrangler.cron.toml`, or `.env` on Node).
- 6348d13: A workspace icon, and people's names per workspace (Phase 13, part 3b).
  
  - **Icon.** A workspace's admins set an optional icon in the dashboard's Settings: a square PNG, 192 to 1024 pixels,
    at most 200 KB (`PUT` and `DELETE /admin-api/settings/icon`). It shows beside the workspace's name in the dashboard's
    sidebar, in the app's header and workspace picker, and in its push notifications. It is served, public, at `/icon/<hash>.png`.
    The installed app's icon stays the instance's. `iconUrl` is now part of `state`, `me` and the settings.
  - **Names.** You set your own name in the app's Settings → You, and a name each workspace shows for you
    (`POST /app-api/me/name` and `/app-api/me/display-name`); an admin can edit a member's name for their workspace
    (`POST /admin-api/members/:userId/name`). Approvals ("Approved by"), pauses ("Paused by"), drafts, moved releases, the
    member list and the audit log name people this way. Agents see `paused_by`, `approval.approved_by` and each draft's
    `by`.
  
  Updating an existing instance (migration 0023 runs on its own): nothing to do. No workspace has an icon and nobody has
  a display name until someone sets one; people are shown by their name, else the start of their email, as before.
- c6add56: People, roles, invites and workspaces (Phase 13, part 1).
  
  - **Roles.** A person is an **admin**, an **editor** or a **creator** in each workspace, and the instance has **instance
    admins**. Admins run their workspace (connections, accounts, keys, settings, members); editors work on the plan,
    texts and drafts and read the rest, with no approving, pausing or connecting; creators use the app, where they plan,
    approve, pause, resume and connect their own accounts, and are pointed there when they sign in to the dashboard.
    Instance admins also get an **Instance** group: Workspaces, Media and OAuth apps.
  - **First run.** The setup token makes an instance admin, a user who belongs to no workspace, and the dashboard asks
    for the first workspace (a name, its time zone, its first admin: you or an email). Nothing lands in a workspace nobody
    chose: an inbox draft goes to the workspace whose plan has its project, else to the store's new **Inbox feeds**
    workspace (dashboard, Media), else it waits; a broken store is told to the instance admins.
  - **Members and invites.** A workspace's admins invite people by email with a role: a one-time link for 7 days, always
    shown to copy and emailed when a mailer is set. Admins and editors join in the dashboard, creators in the app, with
    a new passkey or the one they have. Admins change roles and remove members (cut off at once, and the invites they
    sent as an admin revoked); a workspace always keeps one admin. Instance admins make a member an instance admin, or
    stop them being one, from Members.
  - **Workspaces page.** Instance admins list, create, rename, archive and restore workspaces, add an admin and open one
    to work in it. An archived workspace stops completely (nothing publishes, keys and members are refused, no digest,
    no comments or metrics read). A workspace's own admins rename it in Settings. An instance admin in no workspace
    lands on the Instance pages.
  - **Audit.** A workspace's log shows only its own rows, each naming the person who acted, in the app as in the
    dashboard; instance admins also read the instance's (new workspaces, media stores, OAuth apps, instance admins).
  - **Connect from the app.** Admins and creators connect Instagram and YouTube from the app's Settings with the
    instance's OAuth apps; a connection lands in the workspace the flow started from.
  - **Connect flows stay in their browser.** Every OAuth flow (Instagram and YouTube from the dashboard or the app,
    Connect Google Drive) sets a short-lived cookie in the browser that started it, and the callback finishes it only in
    that browser: a provider link sent to someone else can no longer connect their account into your workspace. A flow
    someone started before the update is refused; start it again.
  - **Pause per workspace.** **Pause this workspace** and **Resume with passkey** act on one workspace; the others go on
    publishing. An agent key's `pause_scheduler` pauses its own workspace, and `get_status` and the digest say so.
  
  Updating an existing instance (migrations 0018, 0019 and 0020 run on their own):
  
  - Roles are converted: `owner` becomes `admin`, `approver` becomes `creator` and `viewer` becomes `editor`. People who
    were owners also become instance admins, so they keep Media, OAuth apps and the new Workspaces page; make anyone
    else an instance admin (**Make instance admin** in Members) only if they should have them.
  - Existing `approver`s become creators and so use the app, not the dashboard; if one needs the dashboard, change their
    role to editor or admin in Members.
  - The `default` workspace stays (it has your data), and so does its first admin. A fresh instance has no `default`
    workspace and no `owner` user: its first user is the one who signs up with the setup token.
  - The old instance-wide pause moves to the `default` workspace; any other workspace is not paused.
  - Each media store keeps feeding `default` from its inbox (**Inbox feeds**), as before; change it in the dashboard,
    Media, if another workspace should receive them.
  - Signed-in sessions keep working and open the person's first workspace. A person who belongs to several workspaces
    works in the first until a switcher arrives; an instance admin opens another from the Workspaces page.
  - Agent keys and CLI tokens are unchanged, except that a CLI token carries its person's new role.

### Patch Changes

- Updated dependencies [3d22c04]
- Updated dependencies [aa8968a]
- Updated dependencies [6348d13]
- Updated dependencies [c6add56]
  - @bongsu/core@0.5.0
  - @bongsu/api@0.5.0
  - @bongsu/schema@0.4.0

## 0.3.0

### Minor Changes

- 057bff6: The ntfy topic is a setting of each workspace: the dashboard's **Settings → Notifications (ntfy)** sets, tests and
  removes it, and only that workspace's notifications go there. It's stored encrypted (it needs `ENCRYPTION_KEY`) and
  the page shows only its server. Bongsu posts to it without following redirects and with a time limit.
  
  To update: `NOTIFY_URL` is gone. If you used it, paste the same topic in the dashboard's Settings (migration `0016`
  adds the column) and remove the variable or secret.
- de54272: Media stores are set up in the dashboard (**Media**), and there can be several side by side.
  
  - **S3-compatible buckets**: AWS S3, Cloudflare R2, Backblaze B2, MinIO. Instagram fetches the files from the bucket
    through presigned links and the app uploads straight to it ([S3-compatible buckets](site/docs/s3.md)).
  - **Connect Google Drive** with your Google app (the one YouTube uses): no service account any more
    ([Google Drive](site/docs/drive.md)).
  - One store of each kind, one of them the default; each file is read from the store it's in, the inbox is read in
    every store, and the app's upload page lets you pick the store. A weekly check marks a store that stopped answering.
  - Get started has a fifth step for it; the app's Settings and `/health` list the stores.
  
  To update: the `MEDIA_STORE`, `DRIVE_SA_JSON` and `DRIVE_OWNER_OAUTH` variables are gone. Set the store up again on the
  dashboard's Media page (Drive with **Connect Google Drive**; on Docker, **This server's disk** for the `local` store),
  and remove those secrets. Migration `0017` adds the `media_store` table. Signed media links now name their store
  (`/m/<store>/<id>`), so links made before the update stop working; they only last a few hours.

### Patch Changes

- Updated dependencies [057bff6]
- Updated dependencies [de54272]
- Updated dependencies [18c6031]
  - @bongsu/core@0.4.0
  - @bongsu/api@0.4.0
  - @bongsu/schema@0.3.0

## 0.2.1

### Patch Changes

- eb0fd38: The Docker guide can run the published image: set `BONGSU_IMAGE=ghcr.io/nyt87/bongsu:<version>` in `.env`, then `docker compose pull bongsu` and `up -d`. Without it, compose builds from the checkout as before.
- @bongsu/api@0.3.0
  - @bongsu/core@0.3.0
  - @bongsu/schema@0.2.1

## 0.2.0

### Minor Changes

- 839cc12: Docker: a multi-stage, non-root image with the SQLite file on a volume and a health check on `/health`;
  `docker-compose.yml` with optional Caddy (HTTPS, profile `https`) and Mailpit (profile `mail`); `.env.example`;
  `node server.mjs backup <file>` for a consistent copy while it runs. Guide: `site/docs/self-hosting.md`.
- 839cc12: Moving an instance between databases: `node server.mjs export <file>` writes every table to neutral JSON, `import
  <file>` loads it into a fresh SQLite or Postgres database (all or nothing, same schema version only), and `load-sql
  <dump>` turns a `wrangler d1 export` into a SQLite file to export from. Walkthroughs for SQLite → Postgres and D1 →
  Postgres in docs/databases.md.
- 6b61b80: How many publishing jobs a run advances is now a setting, `JOBS_PER_TICK`: Cloudflare keeps 4 (the free plan's subrequest limit), Node and Docker default to 20 since they have no such limit, and either can set it (up to 100). The configuration guide explains how items due at the same minute go out.
- 839cc12: Bongsu runs on Node: `apps/node` serves the app, the dashboard and the APIs, runs the three schedules with node-cron
  and keeps everything in one SQLite file (migrations applied at start). New: a `local` media store (a directory,
  `MEDIA_STORE=local`, `MEDIA_DIR`) and an `smtp` mailer on Node. The schedules now live in one place
  (`core/schedules.ts`), shared with the Cloudflare cron Worker; `/health` asks only for the secrets the media store in
  use needs.
- 839cc12: Postgres: on Node and Docker, `DATABASE_URL=postgres://…` runs Bongsu on Postgres (the compose file's `postgres`
  profile starts one); the tables come from `migrations/postgres/`, seed rows included. The app's SQL now works on both:
  the database-specific bits live in `core/sql.ts`, and the queries Postgres rejected (untyped `IS NULL` parameters,
  ambiguous names in upserts, the reserved `window`) are fixed.

### Patch Changes

- 839cc12: The database schema is written once (`packages/schema`) and generated per database: `migrations/sqlite/` (the existing
  0001–0009, unchanged, so current databases need nothing) and `migrations/postgres/`, plus `docs/schema.md` and
  `schema.json`. Wrangler, the Node runner and the image now read `migrations/sqlite/`.
- 839cc12: Updates nodemailer to 10.1.7 for its security fixes (the `smtp` mailer).
- Updated dependencies [839cc12]
- Updated dependencies [839cc12]
- Updated dependencies [839cc12]
- Updated dependencies [839cc12]
- Updated dependencies [839cc12]
- Updated dependencies [839cc12]
- Updated dependencies [839cc12]
- Updated dependencies [839cc12]
- Updated dependencies [839cc12]
- Updated dependencies [839cc12]
- Updated dependencies [839cc12]
- Updated dependencies [839cc12]
- Updated dependencies [839cc12]
- Updated dependencies [839cc12]
- Updated dependencies [839cc12]
- Updated dependencies [6b61b80]
- Updated dependencies [839cc12]
- Updated dependencies [839cc12]
- Updated dependencies [839cc12]
- Updated dependencies [839cc12]
- Updated dependencies [839cc12]
- Updated dependencies [839cc12]
- Updated dependencies [839cc12]
- Updated dependencies [839cc12]
- Updated dependencies [839cc12]
- Updated dependencies [839cc12]
- Updated dependencies [839cc12]
- Updated dependencies [839cc12]
- Updated dependencies [839cc12]
- Updated dependencies [839cc12]
- Updated dependencies [839cc12]
- Updated dependencies [839cc12]
- Updated dependencies [0af344f]
- Updated dependencies [839cc12]
- Updated dependencies [839cc12]
- Updated dependencies [839cc12]
- Updated dependencies [839cc12]
  - @bongsu/core@0.2.0
  - @bongsu/api@0.2.0
  - @bongsu/schema@0.2.0
