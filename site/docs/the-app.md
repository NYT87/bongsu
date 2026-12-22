# The phone app

The app is where you check what goes out, approve it and stop it. It is built for a phone, one thumb, a few seconds at
a time, and it works in a desktop browser too. This guide goes through it in the order you meet things.

## Installing it

Open your instance's address on the phone, or scan the QR code from the dashboard. In the dashboard, go to **Devices &
passkeys** and press **Add a device**: it shows a QR code and a code that works once. Scan the QR code with the phone's
camera, open the link and create the passkey when the phone asks. The app's own screen, **Set up this device**, takes
the same code in its **Setup code** field if you type it instead; **Create passkey** finishes it. An attempt that
fails doesn't use the code up.

Then add the app to the home screen, which is also what lets it send notifications. Next time, **Sign in with
passkey**. To add a second phone, use **Add a device** again; **Devices & passkeys** lists every passkey.

If a workspace's admin invited you as a **creator**, you start from their invite link instead: it opens the app, and you
make a passkey (or sign in with the one you already have) and join the workspace. The link works once, for 7 days; ask
for a new one if it has run out. Admins and editors get their links to the [dashboard](the-dashboard.md#members).

## What your role allows

You have a role in each workspace. **Admins** and **creators** do everything in the app: plan, edit texts, drafts and
release dates, approve, pause and resume, connect their accounts. **Editors** do the same except approving, pausing,
resuming and connecting; they leave those to someone else. Either way, approving and resuming ask for your own
passkey. See [Security](security.md#roles).

## Switching workspaces

If you're a member of more than one workspace, the header names the one you're in under the title, and tapping it opens
a sheet from the bottom listing your workspaces with your role in each. Choose one and the app reloads there. With a
single workspace there's no picker. A notification link opens the workspace it came from; if you're no longer a
member of it, the app says "You're no longer in that workspace."

A workspace can have an icon, set by its admins in the [dashboard](the-dashboard.md#settings). When it has one, the
app shows it beside the workspace's name in the header and in the picker, and in the notifications from that workspace.
The icon on your home screen stays the app's own.

## Your name

**Settings → You** has two fields. **Name** is your name everywhere in Bongsu; leave it empty and the start of your
email address is used. **Shown in** *workspace* **as** is how the people of the workspace you're in see you: on the
approvals, pauses and drafts you make, and in its member list. It only applies there, so you can be "Jo" in one
workspace and "Jo Park, shop" in another. Leave it empty to be shown by your name. Each field saves on its own, and a
name can be up to 60 characters.

In the picker, a workspace that shows you by another name than your own says so under it: "Shown as Jo Park, shop".

## Today and "Needs you"

Today opens first. At the top is **Needs you**, and only when something waits on you:

- items that are **overdue**: their time passed and they haven't gone out;
- items to approve or approve again in the next 7 days;
- a link to the open drafts, to schedule or refuse;
- a line for items on hold: "won't go out until you release it".

When nothing waits, the block isn't shown. Under it come **Today**, **Next 3 days** and **Recent activity**, a
collapsed list of the latest notifications. Today and Next 3 days list what the calendar does for those days, the videos
you scheduled on YouTube itself included.

![Today](assets/app/today-light.png)

Every list uses the same row: a title, then the time with its zone, the channel and the account. The row's border says
the state: green for approved, posted and public, amber for **Needs approval**, **Re-approve** and **On hold**, red
for failed. The tab bar at the bottom has Today, Calendar, Queue, Drafts and Stats; Queue and Drafts carry a count of
what needs you. The top bar has Comments and Settings.

## On a computer

On a screen about 1024 pixels wide or more, the tab bar becomes a menu down the left side, with the same entries, and
the pages use more of the width. The Calendar shows the chosen day beside the month instead of below it, and each day
names its posts. Narrower screens, phones included, are unchanged.

Admins and editors also get a link to the [workspace dashboard](the-dashboard.md): **Dashboard** in the side menu, on
a wide screen. On a phone, open `/dashboard/` on the same address instead. The link opens in the workspace you have open in the app, and the dashboard's
**Creator view** link brings you back the same way. Each side signs you in
with its own passkey session, so a link may ask you to sign in.

![The calendar on a computer](assets/app/calendar-desktop-light.png)

## Calendar

A month grid with a coloured dot for each item on a day, and a ring around a dot that needs approval. The marks are named under
the grid: a YouTube Short and a longer video have their own. Tap a day to list it below. The calendar shows your planned items, and
what your connected YouTube channels and Instagram accounts published some other way. Those are read from YouTube and
Instagram, again every hour; **Check for new posts** reads them at once. An older month is read the first
time you open it, so it can take a few seconds; if a channel has more videos than one read covers, the page says how far
back it got, and **Check for new posts** goes on from there. If it says older videos are missing, YouTube
[left them out of its list](youtube.md#quota) and Bongsu couldn't find them elsewhere.

An Instagram post that wasn't planned in Bongsu shows its caption's first line, and its icon opens it on Instagram. Stories
published elsewhere don't show: Instagram doesn't list them. Neither do posts another tool has scheduled, until they're out.

![Calendar](assets/app/calendar-light.png)

## Queue

The next 60 days, grouped by day. **All** and **Needs approval** (each with a count) switch the list, and the two
selects filter by channel and project. Tap a row to open the item. The videos and Shorts you scheduled on YouTube itself
are listed too, under **All** with no filter chosen: they need no approval here and belong to no project.

![Queue](assets/app/queue-light.png)

## Drafts

Drafts are things that arrived and aren't scheduled: files dropped into Drive's inbox, proposals from an agent, ones an
account's follow-up rule proposes (shown as by the follow-up rule), and what you add yourself. Each shows its media and its texts, with **Refuse** (it asks once, and a refused draft can't be
brought back) and, once it has media, **Schedule…**. A draft without media, such as a proposal from an agent that
hasn't attached any yet, can only be refused.

Scheduling asks for the account, the date and time in your zone, a name, and the texts: **Caption**, **Self-comment**,
**Second comment** and, for images, **Alt texts**. A single image or video can be published as a Reel or Post, or as a
**Story**. If another item already holds that hour on the account, you are told, and free hours appear as buttons to
pick. **Schedule** opens the item's page, where you approve it. Nothing in Drafts is published before that.

**Several accounts at once (cross-posting):** tap more than one account (the icon before each name is its platform).
Each gets its own item, named after the draft plus the account (`photo.demo_running`), and each is approved on its own.
The texts are the same for all, except that a caption longer than a network allows is shortened for that account:
Schedule then opens that item so you can check or rewrite it, else the queue. If one account can't take the draft (too
many files for that network, its hour already taken), nothing is scheduled and you're told which account it was.

**New draft** adds one from the phone: choose files, a project, a name and the texts, then **Upload and create
draft**. The files go from the phone straight to Drive, so the button only appears when uploads are set up (see
[Google Drive](drive.md)). They land in the workspace's media folder, under `_uploads/`, and the page names the folder to drop files in for the inbox.
An upload no draft ends up using (a draft refused, say) moves to `_unused/` after 7 days.

![Drafts](assets/app/drafts-light.png)

## The item page

An item's page shows what will be published, as it will be: the target line (channel, account, day, time and zone),
the caption, the self-comment, the second comment, the alt texts and the media. For a video you can also choose the
**Cover frame**. The pencil next to the name sets a display name used by the app, the calendar and the daily summary.

If the caption has warnings, a **Caption check** notice lists them; they don't block. Problems that do block are listed
under **Fix before approving:**. Both come from the checks in [Captions and checks](captions-and-checks.md).

On an Instagram account that can post Trial Reels, a Reel's page has **How this Reel goes out**: **Regular**,
**Trial Reel only** or **Both** (the regular Reel, then the same video as a Trial Reel). The line under it says what the
account's default is, and **Use the default** goes back to it. Changing the choice after approving needs a new approval.

![An item waiting for approval](assets/app/item-light.png)

### Share a preview

On the page of a Reel or post, **Create a preview link** makes an address anyone can open without an account. They
see the texts, the media and the time, read-only, and can leave comments (with an optional name). A link works for 7
days; **Revoke** ends it at once, and so does removing the item from the plan. Comments appear on the item page, and
a notification in the "inbox" group tells you there is a new one. The link never approves: only you do, with your passkey. Media
addresses a visitor already loaded keep working for up to 6 hours after a revoke.

### Approving

The approve bar at the bottom repeats the target and says what will happen: **Approve: publish** and the time. Tap it
and confirm with your passkey. Approving binds exactly what you saw: the texts, the media and the time. The bar then
turns into a confirmation, **Approved.**, with **Done** and **Hold it instead…**.

The page may open on a saved copy, so the button reads **Checking for changes…** until the current version has loaded.
If the item changed while you were looking, the approval is refused, the page reloads the new version and says so;
you approve that one. A button that reads **Fix 2 problems first** stays disabled until the listed problems are fixed.

![An approved item](assets/app/item-approved-light.png)

An approved item says who approved it: "Approved by Jo, 18 Oct 09:12, exactly as shown", with the name the workspace
shows for that person. Someone who has since left the workspace is still named, by their own name.

### After a change

Change a text, the media or the time, whether you, an agent or a file replaced in Drive did it, and the item needs your
approval again: it is marked **Re-approve** and the bar returns. If only the comments changed, the bar says **Approve
comments** and the post itself stays approved.

### Change date

The **Release date** card shows when the item goes out. **Change date** opens a date and time in place; **Save new
date** moves it. For an approved item the app tells you: "It needs approving again for the new time." A time that
clashes with another item on the account is refused, with free hours offered.

### Hold this item

An approved item that hasn't gone out has a **Stop just this one** card with **Hold this item**. It asks once ("Hold this
item?"), needs no passkey and keeps the approval. The item shows **On hold** and won't go out until you press **Release
hold** on the card, which now carries that title. Reach for this before pausing everything.

### Repeat a published post

A published Instagram post made in the app (not a YouTube video, not a Story) has a **Repeat this post** card: every N
days or weeks, until a date or a number of times (one of the two is needed, so a series always ends). Each copy arrives in
**Drafts** 3 days before its time, with the same texts and media; **Schedule** it there and approve it with your passkey
like any item: a copy is never approved for you. A Reel's own Trial Reel choice goes with it; the
original's location and cover frame don't: set them on the copy if you want them. Instagram may show an exact repost to fewer people, so change the
caption. The files of a post in a series stay out of `_posted/` until a day after its last copy is posted (or, after **Stop repeating**, the last one made). A post repeated later than a day after it was published has its files in `_posted/` already: don't empty that folder while it repeats. On an S3 store a post whose files were already moved to `_posted/` (a day after it was published) can't be repeated: upload it again as a new draft.

An approved item whose time passed by more than 6 hours (for instance because the instance was down) isn't posted late.
It waits for you: post it by hand, or move the date and approve again.

## A YouTube video's page

A YouTube row opens the video's page: the channel, Short or Video, the day and time, its state, and **Open on
YouTube**. A video Bongsu uploads opens as an item like a post, with its title, translations, subtitles and thumbnail
and its own **Approve** button (see [YouTube](youtube.md#uploading-videos)); the rest of this section is about videos
uploaded elsewhere. Bongsu doesn't publish those, but a scheduled one has a **Release date** card: **Change date**, pick the
date and time, **Save new date**, then confirm with your passkey. For a Short there is also the **Comment** Bongsu posts
as your channel once the video is public, with its **Approve the comment** button. A comment waiting for your approval is
also listed under **Needs you** on Today and at the top of the Queue. See [YouTube](youtube.md).

![A scheduled Short](assets/app/video-light.png)

## Results

A published Instagram item's page has two views under the target line, **Results | Post**. **Post** is the page as
it was published; **Results** opens first once the post has its 24 h numbers, and the 24 h notification's **Open
results** button lands there. At the top is the 24 h line: views, then how they compare with the account's usual views
("1.4× usual"), likes, comments, saves, shares and reach, then the followers and profile visits the post brought
("+12 followers · 85 profile visits") when Instagram reports them, with the time the sample was taken. A Reel with a
Trial Reel copy also shows the copy's own 24 h line, compared with the regular Reel ("×the regular Reel"), with its
own followers: the point of a Trial Reel is the people who didn't follow you yet.

Under it is a chart of the post's samples (see [How it works](how-it-works.md#results-and-comments) for when they are
taken). **Total | Daily** switches between the running totals and what each day added: a sampled day's growth since
the previous sample, with a gap for a day without one (from day 30, one point a week). The metric picker
chooses **Views** (the default), **Reach**, **Likes**, **Comments**, **Saves**, **Shares**, **Followers** or
**Profile visits**. The Trial Reel copy is a second line, with its own marker. The line under the legend reads out one point: the latest at first, then the one
you tap or drag to, or pick with the arrow keys. With a mouse, hover over the chart to see a point's values beside it. Before the first sample the view says "No results yet: the 24 h
numbers arrive a day after publishing."

A public YouTube upload's page gets **Results | Video** the same way once it has samples, with views, likes and
comments (YouTube gives no reach, saves or shares) and, when the channel was connected with the analytics scope, the
**Subscribers** it gained. A channel connected before that scope existed shows "Subscribers gained: not available
until the channel is reconnected with analytics" instead: see [YouTube](youtube.md#2-connect-the-channel-from-the-dashboard).

![The Results view of a Reel and its Trial Reel](assets/app/results-light.png)

## Stats and the channel page

The **Stats** tab lists each account with its follower (or subscriber) count and the change since a day before (an
account that lost its connection stays while it has a history, marked **Not connected**), then
**Last 7 days, most viewed**: the posts and videos published in the last week with their views, likes and comments,
each opening its Results or video page. Bongsu samples every account's count once a day; an instance that imported
the nightly snapshots of an earlier collector starts with their history. Tap an account for its page: the big count, then a period (**7 days**,
**30 days** or **90 days**), a chart of its followers (**Total | Daily**), a chart of the views its posts added per
day, and **What brought followers**: its posts and videos ranked by the followers they brought in the period, with
each one's share of the period's gain. A row opens the post's Results or the video's page. YouTube's subscriber count
is rounded by YouTube (three significant figures above 1,000), so a channel's daily changes are coarse; the videos'
subscribers need the analytics scope (see [YouTube](youtube.md#2-connect-the-channel-from-the-dashboard)).

## Connecting accounts

Admins and creators connect their own accounts from **Settings → Accounts**: under **Connect new account**, the
Instagram or YouTube icon signs in with the account and brings you back to Settings, where it is listed with its
platform's icon.
**Reconnect** signs in again when a connection is marked "needs reconnecting". The accounts belong to the workspace
you're in. If a platform's icon is missing, ask the instance admin to set it up: the Meta and Google apps are added once
for the whole instance ([The dashboard](the-dashboard.md#oauth-apps)). Editors don't see this.

If connecting from the app installed on your home screen says to start again, your phone probably opened the sign-in in
a separate browser. Open Bongsu in the phone's browser (Safari on iPhone) and connect from there.

## Pausing a workspace and resuming

**Settings → Publishing** has **Pause this workspace**: "Stops this workspace's Reels, posts and Shorts comments until
you resume. Approvals are kept; other workspaces keep publishing." It asks once. While paused, a red banner,
"Publishing is paused.", sits under the top bar on every screen with a **Resume** link, and the approve button reads
**Approve (held while paused)**. A person resumes, with **Resume with passkey**: approved items go out at their time
again, and any overdue ones go out now (within the 6-hour window). Agents may be allowed to pause (their own
workspace), never to resume.

The banner says who paused it: "Paused by Jo. Nothing goes out until you resume." A pause by an agent key names the
key. Drafts you upload from the app, and the drafts list, name the person who made them too.

A pause holds one workspace only, and resuming releases only that one. Admins and creators may pause and resume;
editors may not.

![Settings](assets/app/settings-light.png)

## Notifications and the daily digest

**Settings → Notifications**: **Turn on for this device**, then **Send a test** to check it. They cover your workspaces'
notifications on that device; you choose which below. If the browser had been told to block them, the app shows the
steps to allow them again. Each push carries up to two buttons, such as **Open in app**; the optional ntfy topic gets
the same buttons. A device gets the notifications of every workspace you're a member of, and they open in their
workspace; when you can open more than one workspace, each title starts with the workspace's name
(`Workspace name · `). **Send a test** goes to your own devices only.

Below the device switch, **What <workspace> sends you** sets what you get from the workspace you're in, in five groups:
**Needs you** (posts held past their time, and Shorts comments waiting for a working connection), **Problems**
(failed, refused or stuck posts, and accounts that need reconnecting), **Published and results** (what went out, Trial
Reels and comments included, and each post's 24 h results), **New drafts and comments** (drafts from the inbox, others'
comments on your posts, and moved release dates) and **Daily digest** (one summary a day). Admins and creators start
with all five; editors start with all but **Needs you**. Each is per workspace, and setting a group back to its
default follows your role again if it changes. Removing you from a workspace deletes these settings there, and your
devices stop getting its notifications. Instance admins get notifications only from the workspaces they're a member
of; in another, the page says they get none from it. A workspace can also post its notifications to an ntfy topic, set
in the dashboard's **Settings** ([The dashboard](the-dashboard.md#settings)): only that workspace's go there.
Approving always happens in the app.

Once a day, at the digest hour set in the dashboard's **Settings**, one message lists today's items and their state,
what needs approval in the next 3 days and what failed since yesterday. See [How it works](how-it-works.md).

## Comments and replies

The Comments icon in the top bar lists comments on the last two weeks' Instagram posts and YouTube Shorts, per post,
checked at each upkeep run (every 15 minutes by default); new ones are highlighted. **Reply** opens a field and **Send reply** posts it straight away.
There is no approval for replies: you write them, so they go out as you wrote them.

![Comments](assets/app/comments-light.png)

## Offline and old data

When the app can't reach the instance it shows what it saved last, in an amber notice: "Showing what was saved at
08:07 GMT+9. Offline: couldn't reach the scheduler." with **Try again**. You can read the plan this way, but an item
can only be approved once its current version has loaded. **Settings → Version** says whether the app is current; if a
newer one is deployed, **Update now** reloads it.

## Snippets

Settings has a **Snippets** card for reusable text: a sign-off, a hashtag set, a call to action. Give each a name and the text, for every account of the workspace or for one. When you edit an item's texts or schedule a draft, a picker under the caption (or description), the first comment and a YouTube title inserts the snippet where your cursor is.

Inserting a snippet changes the text, so an approved item needs approving again. A snippet is copied in, not linked: editing or deleting it later never changes the posts it was already inserted into. Agents can read snippets (`list_snippets`) but not change them.

## Time zone

Every time is shown with its zone. **Settings → Time zone** picks the one the app shows and takes times in: the
workspace's, or your own ("Use this device's…"). Plans are stored in UTC, so changing it moves nothing. **Back to the
workspace's** undoes it.

## Theme

**Settings → Theme**: **System** (the default) follows your device's light or dark setting; **Light** or **Dark** keeps
one. It changes at once, and it's yours: the dashboard and every device you sign in on use the same choice.

## Leaving a workspace

**Settings → Leave \<workspace\>** (it asks first) takes you out of the workspace the app works in: its posts and
notifications stop at once, in the app and the dashboard. The app opens on Today in your next workspace, or says you're
in none. A workspace's last admin can't leave: make someone else admin first. An admin can invite you again.
