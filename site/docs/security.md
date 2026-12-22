# Security

## Sign-in

- Everyone signs in with passkeys (WebAuthn). The relying party is `RP_ID`, the app's hostname. Passkeys are
  discoverable (the device finds its own for this site), so signing in lists none, with or without an email: nobody
  can ask the instance which passkeys it knows, or whether an email has an account.
- The first person on a new instance signs up with the `SETUP_TOKEN` and becomes the instance admin. The token is
  useless once a user exists. Anyone else joins through an invite (below).
- Later devices get a one-time code (15 minutes, stored hashed) from a signed-in session.
- Sessions are HTTP-only, `SameSite=Strict` cookies, one per app: the phone app's (`bongsu_session`, 30 days) works only
  on its routes (`/app-api`), the dashboard's (`bongsu_admin`, 12 hours) only on the dashboard's (`/admin-api`).
- Approving an item, resuming a paused scheduler and moving a YouTube release date each need a fresh assertion from
  the signed-in user's own passkey, not only a session.
- Revoking a passkey (Devices & passkeys) signs that person out everywhere else, in the dashboard and the app: a lost
  phone's session doesn't outlive its key. A recovery-code sign-in ends every earlier session the same way.
- A recovery code (stored hashed) signs in once when every passkey is lost; an email gets five tries in 15 minutes,
  right or wrong, so the codes can't be guessed.
- Asking to sign in (the passkey options) stores nothing: the challenge goes to the browser sealed with the instance's
  secret, and is recorded only once a passkey has answered it, so it can't be answered twice. Strangers can't fill the
  database with sign-in attempts.

## Approvals

An approval stores the account it was given for, the hashes of the caption, comments and alt texts and the store, id
and checksum of each media file. The scheduler checks them again before it creates the post, asks the plan again
(still there, same time, same account, released, the account enabled) before it publishes a container it made
earlier, and hashes the comments again before posting each one under the live post; any change means that part is not
published until it is approved again. A job whose item is put on hold is held aside (it keeps no slot of the tick's
few) and goes on, with a fresh container, once the item is released. A Shorts comment is approved the same way: its text, for its channel. Switching
to dry run stops every outside write, also for a job already under way.

## Roles

A person has a role in each workspace they belong to, and the instance has admins of its own:

| | Instance admin | Admin | Editor | Creator |
|---|---|---|---|---|
| Reaches | every workspace, as its admin | their workspaces | their workspaces | their workspaces |
| Workspaces, media stores, OAuth apps | yes | no | no | no |
| Members: invite, change role, remove | yes | yes | no | no |
| Connections, accounts, settings, agent keys (dashboard) | yes | yes | read accounts only | no |
| Connect their own accounts (app) | yes | yes | no | yes |
| Plan, texts, drafts, release dates | yes | yes | yes | yes |
| Approve, pause, resume | yes | yes | no | yes |
| Dashboard | yes | yes | yes | no, they use the app |

What a signed-in person's app session and CLI token carry comes from the role (`agent/auth.ts` `ROLE_SCOPES`):
approving and resuming need `approve` / `resume`, changing the plan `plan`. In the app, approving and resuming ask for
the person's own passkey. A person's CLI token approves exactly what it was shown (`bongsu approve`, [the CLI](cli.md))
with the rights of that person's role: an admin's or a creator's, in the token's workspace, or an instance admin's, in
whichever workspace they made it. No agent key ever approves or resumes: agent keys sit outside this table, one
workspace each, content only.

The instance admin is a flag on a user, not a membership. The first person has it; an instance admin can give it to
another person or take it away (**Instance admins** on the admin dashboard's Workspaces page, or **Make instance
admin** on a workspace's Members page, with their passkey), never from the last one. Instance admins aren't listed as a
workspace's members and don't count toward its admins. A workspace's admins invite people with a one-time link (7
days; it's looked up by its hash, and kept only encrypted with `ENCRYPTION_KEY` so an admin can copy it again while
it's pending), change roles and remove members; a removed member's sessions, CLI tokens, the agent keys they made and devices in
that workspace go at once, and a workspace always keeps one admin of its own. Accepting an invite never says whether its email
already has an account. Someone in no workspace can delete their account (a fresh passkey check, their email typed
again): their personal data and sign-in methods go, and the users row stays as a nameless tombstone so the audit log
keeps its history. Archiving a workspace (its admins, or the instance admins; only an instance admin restores one) stops it completely: nothing publishes, its keys and
members are refused, its comments and metrics are no longer read, and its data stays. A workspace's audit log shows
only its own rows; the instance's (new workspaces, media stores, OAuth apps, instance admins) only its instance admins
read.

## Agents

API keys are stored as sha256 only, have scopes, a rate limit (60/min) and can be revoked. No scope allows approving,
resuming or managing keys. The `reschedule` scope, which no default set includes, lets a key move the release date of
a scheduled YouTube video. It never makes a video public (the privacy setting is not touched), the new time must be at
least an hour ahead and later than the current one, and each move is audited (`release_move`) and notified. A video Bongsu uploads is its plan item:
moving it also needs the `plan` scope and voids its approval. Bongsu never deletes a video you published or
scheduled by hand on YouTube: it is kept. See [the API reference](api-reference.md).
The `metrics` scope, also in no default set, lets a key upload metrics samples (`ingest_metrics`, audited): numbers
only, at least an hour old, into the series the charts read; it reaches nothing an approval covers.

## Connecting accounts

Connect Instagram, Connect YouTube (from the dashboard or the app) and Connect Google Drive are OAuth flows with your
own OAuth apps, whose client secrets are stored encrypted. Each flow keeps its `state` (hashed) and PKCE verifier on
the server, single use, for 15 minutes. It also belongs to the browser that started it: the start sets a random,
HTTP-only cookie (`bongsu_oauth`, `SameSite=Lax`, sent only to that flow's callback, 15 minutes) and keeps its hash, and
the callback finishes the flow only when the cookie comes back and matches, compared in constant time, before the
provider's code is exchanged; it clears the cookie either way. So a provider link sent to someone else connects nothing:
their browser has no cookie, the code is never spent and the flow can still be finished where it started. A flow
started before this check existed is refused; start it again. The connection lands in the workspace the flow started
from, if its starter may still connect there.

## Media links

Instagram downloads media from `/m/<drive id>?exp=<unix time>&sig=<HMAC-SHA256>`. Links expire (6 hours) and are
checked in constant time with `MEDIA_SIGNING_KEY`. The Drive files stay private. The local store (Node) never reads
outside its folder: a path is checked as written and where it really leads, so a symlink planted there exposes
nothing.

## Preview links

A preview link (`/#/share/<id>.<expiry>.<signature>`) shows one planned Reel or post to someone without an account. The
signature is an HMAC with `MEDIA_SIGNING_KEY`, checked in constant time, and the link also has a row that can be
revoked, so it works only until its 7-day expiry or a revoke (removing the item revokes its links too). Media addresses
a visitor already loaded keep working for up to 6 hours after that. It is
read-only and sets no session or cookie: it shows the texts, the media, the time, the account's name and the comments
left through that link, and never the approval state, checks, options, who wrote the texts or another workspace's
data. Visitors can only add comments (up to 2000 characters, 50 per link). A link never approves, resumes or
pauses. Changing `MEDIA_SIGNING_KEY` ends every link.

## Workspaces

Every row of plan data carries its workspace, and the app, the API and the MCP server act within the caller's: items,
drafts, jobs, accounts, the comments inbox and replies, manual post records. Account ids are unique across the
instance. Pausing is per workspace too.

Media is kept apart the same way. Each workspace has its own media folder, in its own store or in the instance's. The
inbox scans each workspace's `<folder>/inbox` and drafts into that workspace only. A file reference (an agent's
`create_draft`, a draft from the app, a schedule) must be in the caller's workspace: in its own store, or inside its
folder in an instance store. Anything else is refused with "not in this workspace's media". The `/m` links stay signed
per store and file.

## Secrets

Only in Cloudflare's secret store (`wrangler secret put`), never in the repository or the wrangler files. `/health`
shows which are missing, by name only.

## Audit

Actions by people (approve, passkey added, setup code, pause/resume, members, workspaces…) are written to the `audit`
table, kept 180 days. A row names people by id (`user:<id>`, an invite as `invite:<id>`), never by email: the
dashboard's Audit page shows the name or email from the live account or invite, and every write masks anything shaped
like an email (`[email]`), so an email doesn't outlive the account it belongs to.

## Reporting a vulnerability

Report a vulnerability as described in [SECURITY.md](../../SECURITY.md): a private report on GitHub.
