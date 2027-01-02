# @bongsu/api

## 0.15.0

### Minor Changes

- 9195441: Agents can read Shorts comments back with `list_shorts_comments`: each one's text and whether it is waiting for approval, approved or posted.
- dd51dc0: Agents can plan a post with files they uploaded: `plan_add` takes `media`, the ids from `start_upload`. The owner still approves it with a passkey.
- 7044eda: Trial Reels are available from 200 followers (Instagram's minimum for professional accounts), not 1,000, and an account that gets there after connecting no longer needs a reconnect. They stay off on such an account until you turn them on.
  
  The dashboard's **Trial Reels by default** now wins over that minimum: you can turn it on for an account with fewer followers, though Instagram may refuse its Trial Reels.

### Patch Changes

- 07dd5c6: An item scheduled from an agent's draft keeps the draft's title as its name, instead of showing the draft's id.
- Updated dependencies [9195441]
- Updated dependencies [7044eda]
  - @bongsu/core@0.15.0

## 0.14.0

### Minor Changes

- 6245c92: Agents can rename a planned item with `plan_update`'s `title`: the name shown in the app changes and the approval stays.

### Patch Changes

- @bongsu/core@0.14.0

## 0.13.0

### Minor Changes

- 1bc5aa8: Per account, a follow-up rule (metric, threshold, hours, repost or YouTube comment) proposes a draft when a post's collected stats cross it; the owner approves it as usual. Set it in the dashboard's Accounts page.
- ff8e019: Each Reel chooses regular, Trial Reel only, or both; agents set `options.trial` to the mode
- 6c520eb: A published post can repeat on a cycle (every N days or weeks, until a date or a number of times): each copy arrives in Drafts three days ahead with the same texts and media and needs its own approval.
- dd96f9e: Share a read-only preview of a planned item from its page: a signed link that expires after 7 days and can be revoked. Visitors see the texts, media and time and can leave comments, shown on the item page and sent as a notification. The link never approves.
- 1e8d108: Reusable text snippets per workspace or account: manage them in the app's Settings and insert one at the cursor in a caption, first comment or YouTube title; agents read them with `list_snippets` (`GET /v1/snippets`, scope read). Inserting changes the text, so an approved post needs a new approval.

### Patch Changes

- 8c7d2cb: The dashboard's Content page opens on a new **All content** list: everything planned or posted, newest first. Its filters no longer sit right against the table.
- 6849e43: "Next 3 days" on Today and the Queue list the videos and Shorts scheduled on YouTube itself too, as the calendar does.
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

### Minor Changes

- 6a4c274: Agents and the CLI can upload media for a draft: `start_upload` (`POST /v1/uploads`, scope `draft`) answers where to
  send a file in the workspace's `_uploads/` folder, and `bongsu upload <files>` sends them and prints their ids for
  `create_draft`. Uploads no draft or plan item uses move to `_unused/` after 7 days; nothing is deleted.

### Patch Changes

- Updated dependencies [6a4c274]
- Updated dependencies [aecf992]
  - @bongsu/core@0.12.0

## 0.11.3

### Patch Changes

- fb644d3: Uploading stats takes any video of the workspace's YouTube channels, not only the ones Bongsu has listed, and adds it to
  the calendar and the Videos page.
- 3116142: The calendar and the Videos page say when YouTube left older videos of a channel out of its list, instead of showing the
  list as complete.
- Updated dependencies [fb644d3]
- Updated dependencies [2c89948]
- Updated dependencies [3116142]
  - @bongsu/core@0.11.3

## 0.11.2

### Patch Changes

- c8b5e26: The app's Accounts card shows each connection with its platform's icon, and connects a new account from one icon per platform. Platforms the instance hasn't set up are no longer mentioned there.
- 9d545c0: Accounts are removed in one place, the dashboard's Accounts page, and their connection goes with them (and Bongsu's access) unless another account uses it. Connections only shows what is connected, with a link to each account, and an account without a connection reads **Not connected** and leaves the app's Stats when it has no history.
- 33c75f4: YouTube videos older than a channel's 50 latest are no longer missing: the calendar reads an older month when you open it, the dashboard's Videos page has **Load older**, and the stats follow every video for its 90 days.
- Updated dependencies [9d545c0]
- Updated dependencies [33c75f4]
  - @bongsu/core@0.11.2

## 0.11.1

### Patch Changes

- 6c12523: An approval now covers an Instagram post's location and cover frame: changing either after approval (in the app or by an agent) sends the post back for approval instead of publishing it with the new value. Approvals given before this update don't record them, so approve again any upcoming post whose location or cover you want held to what you approved.
- 6c12523: The dashboard's sign-in no longer lists the passkeys of the email entered, so it answers the same for an email with an account and one without. Your device offers its own passkey for the site, as in the app.
- 6c12523: Sign-in passkey options (the app's and the dashboard's) are limited to 30 requests per client in 10 minutes, so a flood of requests can't fill the database with challenges. On Node, the client's address comes from the connection, or from `X-Forwarded-For` when a local reverse proxy (such as the compose file's Caddy) forwards it.
- 8ef8708: Asking to sign in no longer writes anything: the passkey challenge goes to the browser sealed with `MEDIA_SIGNING_KEY` and is recorded only once a passkey has answered it, so requests from any number of addresses can't fill the database. This replaces the per-address limit on the sign-in options. `MEDIA_SIGNING_KEY` must now be at least 16 characters, or passkeys refuse to work. Instances set up with `bongsu deploy-secrets` or `openssl rand -hex 32` already have a long enough one.
- Updated dependencies [6c12523]
  - @bongsu/core@0.11.1

## 0.11.0

### Patch Changes

- @bongsu/core@0.11.0

## 0.10.0

### Minor Changes

- e4c0bf7: The dashboard lists the workspace's content, opening on what's next to be posted; each post opens in the app.
- 17a1da8: Workspaces can use the same project and file names: each plans, approves and publishes its own post under the name, and sees only its own. "That name is taken" is gone.

### Patch Changes

- 2f54b7c: Approvals are kept per workspace: an approval given in one workspace never counts for another workspace's post with the same name.
- Updated dependencies [2f54b7c]
- Updated dependencies [2d4ce84]
- Updated dependencies [17a1da8]
  - @bongsu/core@0.10.0

## 0.9.0

### Minor Changes

- 95a76fb: A workspace's admins can archive it themselves: **Settings → Archive this workspace**, with a confirm and a fresh passkey check. It stops completely and nothing is deleted; only an instance admin restores it, from the Workspaces page. The dashboard then opens the person's next workspace, or none.

### Patch Changes

- f10eca2: The app's sign-in no longer lists the instance's passkeys to someone signed out: the device offers its own. New passkeys are always discoverable (a passkey on a phone or a computer always is; an old hardware key that can't store one is refused when it's added).
- ec930bd: Revoking a passkey now signs that person out everywhere else (a lost phone's app session no longer keeps working for 30 days), and a recovery-code sign-in ends every earlier session. Two revokes at once can no longer remove both of your last passkeys.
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

- 37cba23: The admin dashboard gets an Audit page: the instance's own log by default, or any workspace's, picked from a list. The workspace's Audit page shows only that workspace's log (its instance switch moved there).
- ee96ff0: The instance settings move to an admin dashboard (`/dashboard/admin/`): Workspaces, Media and OAuth apps leave the workspace sidebar, and instance admins reach them from an **Admin dashboard** link at the bottom of it, with a link back to the workspace. Anyone else who opens an admin page is sent back to their workspace. Old links (`/dashboard/media`, `/dashboard/apps`, `/dashboard/workspaces`) still work.
- da9d415: Emails say why they were sent. An alert email (a connection or a media store that broke) ends with the role that brought
  it and a link to turn these emails off; an invite ends with who sent it and that ignoring it does nothing (the link
  expires in 7 days). Each person turns alert emails off in the dashboard (Devices & passkeys → Alert emails, new
  `users.alert_mail` column, on by default); the push and the dashboard notice still go out.
- 50efcdf: The audit log no longer stores emails: invites are named `invite:<id>` and people `user:<id>`, the Audit page shows their name or email from the live rows, and every audit write masks anything shaped like an email. Migration 0028 rewrites the old rows.
- ef27c6f: Google Drive gets a root folder: type a folder's name or paste its link on the Media page (or a workspace's Settings → Media) before Connect Google Drive, and every workspace's folder, with its inbox, is made inside it; Save the root folder moves to another later. Bongsu now makes a workspace's folder itself in each store when the store is connected, the workspace is made or its folder changes, instead of failing when it's missing. A new workspace's folder is named after its id, so renaming the workspace never changes it. Run the migrations (0026 adds `oauth_states.flow_settings`).
- 233aa37: A pending invite's link can be copied again from Members (**Copy link**) until it's used, expires or is revoked. The link is kept encrypted with `ENCRYPTION_KEY` (migration 0027 adds `invites.token_enc`); invites made before, or without the key, still show their link once.
- bd3b3b9: A member can leave a workspace themselves: **Leave this workspace** on the dashboard's Devices & passkeys page, and **Settings → Leave <workspace>** in the app. They're cut off from it at once and stay signed in, in their next workspace. A workspace's last admin can't leave.
- 19db664: Changing a workspace's media folder renames it in place in Google Drive and on the server's disk, files and all, instead of starting an empty folder beside the old one: the files keep their ids, so approved posts, drafts and the inbox carry on. A name a store already has a folder for is refused (folders are never merged), and a rename that fails in one store is put back in the others. A bucket still gets a new folder, and the dashboard says so.
- d3de96e: A page of your own in the dashboard: click your name at the bottom of the sidebar to change your name and see every workspace you belong to with your role there, and leave any of them (the last admin can't). It replaces the Leave card on Devices & passkeys.
- ad92046: Settings shows the version: the dashboard's Settings page gets a Version card with the app's release and commit beside the server's, and the app's Settings adds the server's line under its own. `pnpm run deploy` and the Docker image pass the commit (`BONGSU_COMMIT`).
- 0d0f8b1: Creating a workspace picks its admin from a list: you, an account already on the instance (its admin right away, no invite), or someone new invited by email. The misaligned "Me / Someone else" radios are gone.
- 6a4a95f: A workspace's own Google Drive now needs the workspace's own Google app (set once in Settings → OAuth apps): until it has one, Settings → Media points there instead of offering **Add Google Drive**. Drives already connected keep working. The Connections page sends a workspace admin to the workspace's own OAuth apps, not the admin dashboard.

### Patch Changes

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

- f9387d8: Bluesky: connect an account by pasting its handle and an app password, then publish text posts and posts with up to 4 images (with alt texts), with the first and second comment as replies. A text over 300 characters, or an image over 1 MB, can't be approved.
- b9e3c05: Cross-posting: schedule a draft to several accounts at once, on any networks. Each account gets its own item to approve; a caption over a network's limit is shortened for that account, and the app opens it so you can check it. If one account can't take the draft, nothing is scheduled and you're told which.
- 1c1a340: Threads: connect a profile with your Threads app (or a pasted token), then publish text posts, images, videos and carousels of up to 20 items, with alt texts, and the first and second comment as replies. Its replies show in the app's comments and its results (views, likes, replies, shares) are recorded. A text over 500 characters, or an image over 8 MB, can't be approved.

### Patch Changes

- 8b158f8: A post that went through a dry run publishes for real once it's approved again. A Trial Reel copy goes out only when the approval covered it: turning the switch on afterwards asks for a new approval. A name another workspace already used (a post it recorded, or a job it left) can't be planned again: you're asked to pick another, instead of the post being skipped without a word.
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

### Patch Changes

- Updated dependencies [3d22c04]
- Updated dependencies [aa8968a]
- Updated dependencies [6348d13]
- Updated dependencies [c6add56]
  - @bongsu/core@0.5.0

## 0.4.0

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

- 18c6031: Push notifications go only to the members of the workspace they're about: a device belongs to the user who turned
  notifications on and the workspace they did it in, and stops getting them when that user leaves it. **Send a test**
  reaches only your own devices. Push subscriptions are only taken for the browsers' push services, and Bongsu sends to
  them without following redirects and with a time limit. A device subscribed before this update keeps working for the
  default workspace's owner; others turn notifications on again in Settings.
- Updated dependencies [057bff6]
- Updated dependencies [de54272]
- Updated dependencies [18c6031]
  - @bongsu/core@0.4.0

## 0.3.0

### Patch Changes

- @bongsu/core@0.3.0

## 0.2.0

### Minor Changes

- 839cc12: Each account's page. The inbox run samples every account's follower (subscriber) count once a day into a new
  `account_metrics` series (migration 0013); an instance with imported nightly snapshots gets their history once. An
  account's page in the app (Stats → an account) charts its followers (Total | Daily) and its posts' views per day over
  7, 30 or 90 days, and ranks the posts and videos that brought followers. The Stats page reads followers from the
  series. The Stats and reviews routes now show only the caller's workspace's snapshots and reviews (they showed every
  workspace's).
- 839cc12: Accounts and connections live in the database instead of `config.ts`: workspaces, users, memberships, connections (Composio, encrypted credentials or a named secret) and accounts, with the Trial Reels default in each account's settings. The calendar shows any number of YouTube channels.
- 839cc12: Stats for agents. Three read tools, MCP and REST at once: `get_metrics` (a post's or video's series with its 24 h
  numbers), `get_account_metrics` (an account's followers and views per day) and `list_performance` (the posts and videos
  of a window, ranked by any count). `ingest_metrics` (`POST /v1/metrics`) uploads samples collected elsewhere into the
  same series, behind a new `metrics` scope: opt-in on an agent key, part of the owner's and admin's rights. The CLI gains
  `bongsu stats` and `bongsu ingest`. Migration 0014 drops the unused `labels` and `manual_stats` tables: an instance that
  imported data from an earlier deployment loses what they held, so take a backup first if you want it.
- 839cc12: CLI tokens: in **Keys & tokens**, each person can make tokens for the `bongsu` command line (30, 90 or 365 days, with a
  passkey check). A token acts as its person with their role's rights, read on every request; it stops at expiry, on
  revoke or when the person leaves the workspace. Needs migration 0009.
- 839cc12: The `bongsu` command line (`npx bongsu`): `login` with a CLI token, `status`, `queue`, `texts get|set`, `approve`
  (shows what you approve first; only owner, admin and approver tokens can), `export --format json|csv`, `mcp` (a stdio
  bridge to `/mcp`), `schema --dialect sqlite|postgres` and `deploy-secrets`, which replaces `setup-secrets.sh`. The API
  gets two REST-only routes for it, `GET /v1/approve/<key>` with `POST /v1/approve`, and `GET /v1/export`; agent keys
  still can't approve. Messages and the app point to the app or the CLI.
- 839cc12: Providers declare how an account connects (token, OAuth with its endpoints and scopes, or Composio), listed in `/app-api/platforms`, and how their connections stay alive. The weekly check now covers YouTube too: a revoked refresh token marks the channel `broken` and notifies once, instead of failing at the next Shorts comment.
- 839cc12: Platform-neutral content: a planned item has a `format` (one of its platform's formats, or none: decided by its media) and `options` (Instagram's location, cover frame and trial switch moved there; migration 0006). Platforms and providers are registries (`platforms/`, `providers/`): the tick publishes through any provider with resumable start/check/finish steps. `plan_add` / `plan_update` take `format` and `options` (the older `kind` and `location` still work); queue items carry `format` and `options`. Item keys are opaque ids.
- 839cc12: The dashboard at `/dashboard`, for setting up and managing an instance without a terminal. The first person signs up with the `SETUP_TOKEN` secret and a passkey (and gets recovery codes); after that, sign-in is an email and a passkey. Its sections: an overview of what needs attention, connections, OAuth apps, accounts (Trial Reels default, rename, disable), phones and passkeys (add a phone with a QR code), agent keys (created with scopes, shown once) and an audit log. Changes to who can do what ask for the passkey again after 10 minutes.
  
  Accounts are connected from it: bring your own Meta and Google apps (the page shows the redirect URLs to register; their secrets are stored encrypted), then **Connect** Instagram (Instagram Login) or YouTube (Google, with PKCE). Bongsu finds which accounts the grant reaches and creates them, or takes over the ones it has, so a reconnect keeps each account's plan. An Instagram token or a Composio connected-account id can be pasted instead. Removing a connection revokes Google's grant and keeps the accounts.
- 839cc12: The followers a post or video brought. The metrics series gains Instagram's `follows` and `profile_visits`
  (migration 0012; NULL for samples taken before and for media types without them) and, for YouTube, the subscribers a
  video gained through the YouTube Analytics API. The connect flow now asks for the `yt-analytics.readonly` scope:
  add it to your Google app's consent screen and enable the YouTube Analytics API, then **Reconnect** each channel
  from the dashboard; until then a video's Results view says the subscriber numbers aren't available. The 24 h
  notification and the Results view show "+12 followers · 85 profile visits" (a Trial Reel copy its own), and the
  metric picker gains Followers and Profile visits (Subscribers for a video).
- 839cc12: Media goes through a `MediaStore` interface (Drive is the first store; `docs/media-stores.md`). Migration 0004 turns media references into `{store, id, checksum}` (approvals, queued jobs, plan items, drafts) and keys `inbox_seen` and `media_cleanup` (was `drive_cleanup`) by store and id; existing Drive references keep their id and md5, so approvals stay valid. Drafts made by agents take file ids in the instance's store.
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
- 839cc12: Agent keys work within their workspace: plan items, drafts, jobs, the Shorts list and accounts of other workspaces are invisible to them. New `list_accounts` tool (`GET /v1/accounts`); `shorts_add` takes the comment's text without needing a file. Approvals and the audit log record the user.
- 839cc12: Plan dates and times follow the workspace's time zone (daylight saving included) instead of one fixed zone; the daily digest is sent from the workspace's digest hour. API times now end with the zone name, and `get_status` returns `today` and `timezone`.

### Patch Changes

- 839cc12: The product is "Bongsu" everywhere: the app's sign-in, notifications and passkey prompts no longer say "Bongsu
  scheduler". The small mark heads both apps and sits above the dashboard's sign-in. The dashboard's overview puts
  "Needs you" first on phones with the numbers in two columns, names each to-do's action, and lines up its cards; status
  pills read "Connected", "Expiring", "Broken"; Remove and Revoke turn red only on hover or focus.
- 839cc12: Get started: after sign-up the dashboard opens a four-step checklist (time zone and digest hour, OAuth apps, a
  connection, the device you approve on), each ticked from what's actually set up; the overview links back to it until
  all four are done.
- 839cc12: `/health` asks for a connection kind's secret only when such a connection exists: `COMPOSIO_CONSUMER_KEY` with a Composio connection, `ENCRYPTION_KEY` with an instagram-graph one. An instance on Instagram's own API needs no Composio key.
- 839cc12: Bongsu runs on Node: `apps/node` serves the app, the dashboard and the APIs, runs the three schedules with node-cron
  and keeps everything in one SQLite file (migrations applied at start). New: a `local` media store (a directory,
  `MEDIA_STORE=local`, `MEDIA_DIR`) and an `smtp` mailer on Node. The schedules now live in one place
  (`core/schedules.ts`), shared with the Cloudflare cron Worker; `/health` asks only for the secrets the media store in
  use needs.
- 839cc12: The dashboard overview's "Waiting for approval" now counts what the app's Needs you lists: upcoming items with no
  approval and those approved for another time (re-approve), not only the never-approved ones.
- 839cc12: A passkey only confirms its own user's action. Approving, resuming and moving a YouTube release in the app (and the
  dashboard's fresh passkey check) now refuse another member's passkey registered on the same device, and the app only
  offers the signed-in user's passkeys for them.
- 839cc12: Postgres: on Node and Docker, `DATABASE_URL=postgres://…` runs Bongsu on Postgres (the compose file's `postgres`
  profile starts one); the tables come from `migrations/postgres/`, seed rows included. The app's SQL now works on both:
  the database-specific bits live in `core/sql.ts`, and the queries Postgres rejected (untyped `IS NULL` parameters,
  ambiguous names in upserts, the reserved `window`) are fixed.
- 839cc12: The app no longer adds devices or sets an account's Trial Reels default: both live in the dashboard (Devices &
  passkeys, Accounts). The dashboard's Accounts page shows what each account publishes.
- 839cc12: Recovery-code sign-in in the dashboard allows five tries per email in 15 minutes, right or wrong, so the codes can't
  be guessed.
- 839cc12: `GET /app-api/me` answers the signed-in role's scopes, and the app shows a scheduled YouTube video's Release date card only to someone who can move it (owners and admins); other roles no longer see a card that answers 403.
- 839cc12: Accounts can be removed from the dashboard once disabled and with nothing left to publish; published history stays.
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
- 839cc12: The dashboard and the app work as the signed-in user, in their workspace: accounts, connections, agent keys, settings,
  the audit log, items, drafts and approvals. Connecting saves to that workspace; approvals record the user.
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
  - @bongsu/core@0.2.0

## 0.1.0

### Minor Changes

- First version of Bongsu, generalized from a working personal deployment: scheduled Instagram Reels, posts, carousels, stories and Trial Reels, YouTube Shorts comments, passkey approvals, the agent API (REST and MCP), the Drive inbox and the phone app, as a pnpm monorepo (core, api, web, cloudflare).

### Patch Changes

- Updated dependencies
  - @bongsu/core@0.1.0
