# @bongsu/web

## 0.15.0

### Patch Changes

- Updated dependencies [9195441]
- Updated dependencies [7044eda]
  - @bongsu/core@0.15.0

## 0.14.0

### Patch Changes

- @bongsu/core@0.14.0

## 0.13.0

### Minor Changes

- ff8e019: Each Reel chooses regular, Trial Reel only, or both; agents set `options.trial` to the mode
- 6c520eb: A published post can repeat on a cycle (every N days or weeks, until a date or a number of times): each copy arrives in Drafts three days ahead with the same texts and media and needs its own approval.
- dd96f9e: Share a read-only preview of a planned item from its page: a signed link that expires after 7 days and can be revoked. Visitors see the texts, media and time and can leave comments, shown on the item page and sent as a notification. The link never approves.
- 1e8d108: Reusable text snippets per workspace or account: manage them in the app's Settings and insert one at the cursor in a caption, first comment or YouTube title; agents read them with `list_snippets` (`GET /v1/snippets`, scope read). Inserting changes the text, so an approved post needs a new approval.

### Patch Changes

- 6849e43: The calendar and Today show a name you gave a post exactly as you typed it, like the queue and the post's page do.
- e12ef4f: Scheduling a draft shows each account's platform icon before its name, so the same username on two platforms can be told apart.
- 6849e43: "Next 3 days" on Today and the Queue list the videos and Shorts scheduled on YouTube itself too, as the calendar does.
- 6849e43: The notification for a Shorts comment that needs your approval opens the comment's page in the app, where you approve it, instead of YouTube Studio. The one for a posted comment still opens Studio, to pin it.
- 6849e43: A Shorts comment waiting for your approval is listed on Today under "Needs you" and at the top of the Queue, and counts in the Queue tab's badge. Before, it showed only on the video's own page.
- Updated dependencies [8c7d2cb]
- Updated dependencies [1bc5aa8]
- Updated dependencies [ff8e019]
- Updated dependencies [6c520eb]
- Updated dependencies [dd96f9e]
- Updated dependencies [6849e43]
- Updated dependencies [6849e43]
- Updated dependencies [1e8d108]
  - @bongsu/core@0.13.0

## 0.12.0

### Patch Changes

- Updated dependencies [6a4c274]
- Updated dependencies [aecf992]
  - @bongsu/core@0.12.0

## 0.11.3

### Patch Changes

- f5a7edd: The calendar marks YouTube Shorts and videos apart, its legend is under the month, and a long title no longer makes the
  page scroll sideways.
- 2c89948: The calendar and Today show a connected Instagram account's own posts, also those published some other way.
- Updated dependencies [fb644d3]
- Updated dependencies [2c89948]
- Updated dependencies [3116142]
  - @bongsu/core@0.11.3

## 0.11.2

### Patch Changes

- c8b5e26: The app's Accounts card shows each connection with its platform's icon, and connects a new account from one icon per platform. Platforms the instance hasn't set up are no longer mentioned there.
- 69412f7: Hovering over a chart with a mouse shows the point's date and values beside it. A chart's Total view fits its
  values instead of starting from zero, so small changes show.
- c8b5e26: Going from the app to the dashboard keeps the workspace you have open, instead of the one the dashboard was last in.
- 21ba7a2: The guides are only on the public site (https://nyt87.github.io/bongsu/docs/), published with each release: the app and the dashboard link there instead of carrying their own copy, so reading them needs internet access. Links to `/dashboard/docs/…` redirect to the same page. A fork with its own site sets `SITE_URL` when it builds.
- 9d545c0: Accounts are removed in one place, the dashboard's Accounts page, and their connection goes with them (and Bongsu's access) unless another account uses it. Connections only shows what is connected, with a link to each account, and an account without a connection reads **Not connected** and leaves the app's Stats when it has no history.
- c8b5e26: The app's Settings no longer has the Workspace dashboard card: on a wide screen the link is in the side menu.
- c8b5e26: The app's workspace picker marks the current workspace with its green border only, without a check icon, and its focus ring is no longer cut off at the corners.
- c8b5e26: In the app's Settings, the save buttons of the You card are icons to the right of their fields.
- Updated dependencies [9d545c0]
- Updated dependencies [33c75f4]
  - @bongsu/core@0.11.2

## 0.11.1

### Patch Changes

- Updated dependencies [6c12523]
  - @bongsu/core@0.11.1

## 0.11.0

### Minor Changes

- 400ef7f: More of the app comes from the shared design system: the rows, cards, filters and choice chips, the tab bar and its counts, the Approve bar, the workspace sheet (a centred dialog on wide screens), the disclosures, the switches and the upload progress.
- 6c7ca4d: The app's buttons, text fields, status badges and notices are now the shared design system's (`@nyt87/ui` with the `bongsu-app` theme): the same colours, with notices marked by a coloured edge.

### Patch Changes

- d962b03: The app's top bar, its inline confirmations, the workspace picker's list and its remaining buttons now come from the shared design system too.
- @bongsu/core@0.11.0

## 0.10.0

### Minor Changes

- 28e0f5c: The app uses a wide screen: a side menu, wider pages, and a calendar with the day beside the month. Admins and editors get a link to the dashboard.

### Patch Changes

- Updated dependencies [2f54b7c]
- Updated dependencies [2d4ce84]
- Updated dependencies [17a1da8]
  - @bongsu/core@0.10.0

## 0.9.0

### Patch Changes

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
- Updated dependencies [a712dac]
- Updated dependencies [df8b115]
- Updated dependencies [c9baf17]
- Updated dependencies [2bb26f5]
- Updated dependencies [134f112]
- Updated dependencies [a64f69e]
- Updated dependencies [95a76fb]
  - @bongsu/core@0.9.0

## 0.8.0

### Minor Changes

- bd3b3b9: A member can leave a workspace themselves: **Leave this workspace** on the dashboard's Devices & passkeys page, and **Settings → Leave <workspace>** in the app. They're cut off from it at once and stay signed in, in their next workspace. A workspace's last admin can't leave.
- 407cb62: Every instance serves a privacy page at `/privacy/`, in the app's name and colour: the privacy policy link Google asks for before a Google app with Drive or YouTube access can be published. It says what the instance keeps, what it does with Google user data, and how to withdraw access.
- e853642: Every instance serves a terms of service page at `/terms/`, in the app's name and colour, for the Google consent screen's terms link: how the instance is used, that connected accounts follow their platform's terms (with the YouTube Terms of Service and the Google Privacy Policy linked, as YouTube's API Services ask), and the software's lack of warranty. The privacy page links it and the Google Privacy Policy.
- ad92046: Settings shows the version: the dashboard's Settings page gets a Version card with the app's release and commit beside the server's, and the app's Settings adds the server's line under its own. `pnpm run deploy` and the Docker image pass the commit (`BONGSU_COMMIT`).

### Patch Changes

- 6a411ef: The workspace switcher's role pill and the dashboard's filled red buttons (in dark mode) now reach WCAG AA contrast. In
  the app, a button that asks before it acts moves the focus to Cancel when it asks and back to itself after, so the
  keyboard doesn't lose its place.
- c2bcd19: The privacy policy lists the cookies and browser storage the instance uses (only what signing in and the app need, no
  trackers) and how long it keeps things. `BONGSU_OPERATOR_NAME` and `BONGSU_OPERATOR_CONTACT` (build inputs) put who
  runs the instance and how to reach them on the privacy and terms pages. Both pages are linked from the sign-in screens
  and Settings, in the app and the dashboard, and the project site's footer says where an instance's policy lives.
- 094b577: Switching workspace in the app now opens the new workspace on Today, its home, instead of the Queue.
- Updated dependencies [ee96ff0]
- Updated dependencies [da9d415]
- Updated dependencies [50efcdf]
- Updated dependencies [ef27c6f]
- Updated dependencies [1eb0dca]
- Updated dependencies [233aa37]
- Updated dependencies [19db664]
  - @bongsu/core@0.8.0

## 0.7.0

### Minor Changes

- b9e3c05: Cross-posting: schedule a draft to several accounts at once, on any networks. Each account gets its own item to approve; a caption over a network's limit is shortened for that account, and the app opens it so you can check it. If one account can't take the draft, nothing is scheduled and you're told which.

### Patch Changes

- 3d5d29e: A Trial Reel copy that didn't go out (its switch was turned off first, or a dry run) says "not posted" on the item page, instead of "posting" forever. A name another workspace has used is refused with "that name is taken" and nothing more: the answer no longer tells whether it's planned there, and that workspace's old approval can't reach your item. On Node, the local media folder keeps one checksum per file, so its memory no longer grows with every change.
- Updated dependencies [8b158f8]
- Updated dependencies [f9387d8]
- Updated dependencies [732e4aa]
- Updated dependencies [3d5d29e]
- Updated dependencies [1c1a340]
  - @bongsu/core@0.7.0

## 0.6.0

### Minor Changes

- 9eea793: The scheduler is set at deploy time: `CRON_INSTAGRAM`, `CRON_SHORTS` and `CRON_UPKEEP` (five-field cron, UTC) set when
  each run happens, and `RUN_SUBREQUESTS` how many outgoing calls one run may make (50 on Cloudflare, `unlimited` on
  Node; `10000` suits the paid plan). Unset, everything runs as before. After your next Cloudflare deploy the cron Worker
  has one trigger, `* * * * *`, instead of three (`wrangler.cron.toml` changes; Cloudflare's free plan allows 5 per
  account). The inbox run is now called `upkeep` in the logs. On Node an invalid `CRON_*` stops startup, naming the
  variable, and an invalid `JOBS_PER_TICK` or `INBOX_WORKSPACES_PER_RUN` now falls back to Node's 20, not Cloudflare's
  default. The dashboard's Scheduler section shows each run's schedule, next time and last run, and the limits in use.
- d0ea1b3: YouTube uploads: Bongsu uploads Shorts and videos as private 6 hours ahead of the planned time and makes them public
  at that time once you approve them with your passkey. A video has a title, a language, tags, translations, subtitle
  files and a thumbnail (translations need the video's language), from the app, the inbox, the API or
  `bongsu texts set --title/--language/--translation`; `bongsu texts get` shows a video's description and comments too; progress shows in
  the app ("Uploading, 40%", "YouTube is processing", "Ready: goes public at 18:00"), and a Google project that hasn't
  passed YouTube's audit is explained. Set `YOUTUBE_UPLOAD_MODE=chunk` on the cron Worker to upload in 8 MiB pieces.
  
  **Breaking (agents):** `get_item`'s provenance field `texts` (`{ at, by, repo_files }`) is now `texts_source`; `texts`
  carries a YouTube video's title, tags and translations (`null` for Instagram).

### Patch Changes

- Updated dependencies [0c8b191]
- Updated dependencies [e254342]
- Updated dependencies [c0b4e8b]
- Updated dependencies [9eea793]
- Updated dependencies [d0ea1b3]
  - @bongsu/core@0.6.0

## 0.5.0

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

## 0.4.0

### Minor Changes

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

## 0.3.0

### Minor Changes

- 67038ba: `pnpm brand <mark.svg>` makes the app's seven icons from one SVG on `BONGSU_THEME_COLOR`, and the app's build stops with the name of any icon that is missing or at the wrong size. The project site reads its brand files from `BRAND_DIR`.

### Patch Changes

- ff958db: Every string in the app goes through the translation catalogue (`i18n.ts`), with no wording change; a test fails on English text left in the app's JSX or on a key the catalogue doesn't have.

## 0.2.0

### Minor Changes

- 839cc12: Each account's page. The inbox run samples every account's follower (subscriber) count once a day into a new
  `account_metrics` series (migration 0013); an instance with imported nightly snapshots gets their history once. An
  account's page in the app (Stats → an account) charts its followers (Total | Daily) and its posts' views per day over
  7, 30 or 90 days, and ranks the posts and videos that brought followers. The Stats page reads followers from the
  series. The Stats and reviews routes now show only the caller's workspace's snapshots and reviews (they showed every
  workspace's).
- 839cc12: Accounts and connections live in the database instead of `config.ts`: workspaces, users, memberships, connections (Composio, encrypted credentials or a named secret) and accounts, with the Trial Reels default in each account's settings. The calendar shows any number of YouTube channels.
- 839cc12: The dashboard at `/dashboard`, for setting up and managing an instance without a terminal. The first person signs up with the `SETUP_TOKEN` secret and a passkey (and gets recovery codes); after that, sign-in is an email and a passkey. Its sections: an overview of what needs attention, connections, OAuth apps, accounts (Trial Reels default, rename, disable), phones and passkeys (add a phone with a QR code), agent keys (created with scopes, shown once) and an audit log. Changes to who can do what ask for the passkey again after 10 minutes.
  
  Accounts are connected from it: bring your own Meta and Google apps (the page shows the redirect URLs to register; their secrets are stored encrypted), then **Connect** Instagram (Instagram Login) or YouTube (Google, with PKCE). Bongsu finds which accounts the grant reaches and creates them, or takes over the ones it has, so a reconnect keeps each account's plan. An Instagram token or a Composio connected-account id can be pasted instead. Removing a connection revokes Google's grant and keeps the accounts.
- 839cc12: The followers a post or video brought. The metrics series gains Instagram's `follows` and `profile_visits`
  (migration 0012; NULL for samples taken before and for media types without them) and, for YouTube, the subscribers a
  video gained through the YouTube Analytics API. The connect flow now asks for the `yt-analytics.readonly` scope:
  add it to your Google app's consent screen and enable the YouTube Analytics API, then **Reconnect** each channel
  from the dashboard; until then a video's Results view says the subscriber numbers aren't available. The 24 h
  notification and the Results view show "+12 followers · 85 profile visits" (a Trial Reel copy its own), and the
  metric picker gains Followers and Profile visits (Subscribers for a video).
- 839cc12: Results over time: the inbox cron samples each published Instagram post (and its Trial Reel copy) and each public
  YouTube upload into a new `post_metrics` series, every 6 hours for 3 days, daily to day 30, weekly to day 90, a few
  per run (YouTube through `videos.list`, 1 quota unit per channel per run). A published item's page splits into
  **Results | Post** (a YouTube video's into **Results | Video**): the 24 h numbers, now the sample nearest 24 hours
  after publishing, and a line chart, Total or Daily, of views, reach, likes, comments, saves or shares, with the Trial
  Reel as a second line. The 24 h notification's **Open results** opens it. New routes `GET /app-api/item/metrics` and
  `GET /app-api/video/metrics`.
  
  Needs migration 0011, which adds `post_metrics` and drops the six count columns from `post_results`, keeping only the
  median and the marker that the 24 h notification went out. Each earlier 24 h result becomes that post's first sample
  (taken when it was fetched), so posts keep their numbers through the upgrade.
- 839cc12: A scheduled YouTube video's release date can be moved from the app (with the passkey), from the dashboard's new Videos
  page and from the API, where the opt-in `reschedule` scope allows it. The app's name, theme colour and icons come from
  build inputs (`BONGSU_APP_NAME`, `BONGSU_THEME_COLOR`). The app reads its texts through `t()` from an English catalogue,
  with the workspace's locale on `/app-api/me`.
- 839cc12: Every notification's wording lives in one file (`core/texts/notifications.ts`). The PWA's empty screens point to the
  dashboard's setup and the provider guides when no account is connected, and say where posts come from when there's
  nothing planned. Caption checks can be tuned per account in the dashboard's Accounts page (hashtag cap, first-line
  length, language checks on or off); approving uses the account's rules.
- 839cc12: The app names posts the way each platform does: platforms declare `labels` ("Reel", "Short", "Post") and an account noun, the new `/app-api/platforms` serves them, and the app takes every name, dot and Instagram-only control (cover frame, location, Trial Reel) from it. Calendar events carry `platform`, `format` and `label` instead of `kind`; queue items and the item page carry `platform` and `label`; `list_accounts` says what each account's platform calls its formats, plus its options and features. The daily digest counts per platform.
- 0af344f: The Stats tab reads only what Bongsu collects or receives: each account's followers from the account series, then the last 7 days' posts and videos, most viewed first, each opening its Results or video page. The snapshot Performance page and the review pages are gone with their routes (`/app-api/performance`, `/app-api/report`), and migration 0015 drops the `reports` table (export it first if an instance imported reviews). The `snapshots` table stays: it backfills the account series once.
- 839cc12: Times are stored in UTC (migration 0003: `plan_items.due_at`, `approvals.due_at`, `posted.published_at`); time zones only apply when showing and entering them. Each user can pick their own zone in Settings (the workspace's is the default, and agent keys use it). The API returns `due` on the caller's clock plus `due_at` in ISO 8601 UTC, `plan_add`/`plan_update` also take `at` (an instant with its zone), and the queue returns `until` instead of `until_kst`.
- 839cc12: Plan dates and times follow the workspace's time zone (daylight saving included) instead of one fixed zone; the daily digest is sent from the workspace's digest hour. API times now end with the zone name, and `get_status` returns `today` and `timezone`.

### Patch Changes

- 839cc12: New icons, rebuilt from the vector mark: app icons (any and maskable), Apple touch icon and favicon, plus an SVG
  favicon for browsers that support it. The browser tab shows a simplified mark drawn for small sizes.
- 839cc12: The product is "Bongsu" everywhere: the app's sign-in, notifications and passkey prompts no longer say "Bongsu
  scheduler". The small mark heads both apps and sits above the dashboard's sign-in. The dashboard's overview puts
  "Needs you" first on phones with the numbers in two columns, names each to-do's action, and lines up its cards; status
  pills read "Connected", "Expiring", "Broken"; Remove and Revoke turn red only on hover or focus.
- 839cc12: The Drafts page puts the kind and account beside the draft's title again, instead of running them into it.
- 839cc12: Media goes through a `MediaStore` interface (Drive is the first store; `docs/media-stores.md`). Migration 0004 turns media references into `{store, id, checksum}` (approvals, queued jobs, plan items, drafts) and keys `inbox_seen` and `media_cleanup` (was `drive_cleanup`) by store and id; existing Drive references keep their id and md5, so approvals stay valid. Drafts made by agents take file ids in the instance's store.
- 839cc12: The app no longer adds devices or sets an account's Trial Reels default: both live in the dashboard (Devices &
  passkeys, Accounts). The dashboard's Accounts page shows what each account publishes.
- 839cc12: `GET /app-api/me` answers the signed-in role's scopes, and the app shows a scheduled YouTube video's Release date card only to someone who can move it (owners and admins); other roles no longer see a card that answers 403.
- 839cc12: Security review fixes. Approvals now name the account they were given for (migration 0010 fills it in for existing
  ones); a Shorts comment needs the owner's approval of its text, from the Short's page in the app, before the scheduler
  posts it; the comments under a live post are hashed again before posting and skipped when they changed after
  approval; the plan is asked again (still there, same time, same account, released, account enabled) before a container
  made earlier is published (a job whose item is on hold is held, without taking one of the tick's slots, and goes on
  once released), and dry run stops a job already under way. The comments inbox, replies, manual post records and Trial
  Reel records stay within the caller's workspace; account ids are unique across the instance. A member's role now gates
  approving, resuming, pausing and plan changes in the app, and instance changes in the dashboard take an owner or admin.
  The local media store refuses symlinks leading outside its folder; an Instagram post whose permalink lookup fails
  keeps its media id instead of being published again.

## 0.1.0

### Minor Changes

- First version of Bongsu, generalized from a working personal deployment: scheduled Instagram Reels, posts, carousels, stories and Trial Reels, YouTube Shorts comments, passkey approvals, the agent API (REST and MCP), the Drive inbox and the phone app, as a pnpm monorepo (core, api, web, cloudflare).
