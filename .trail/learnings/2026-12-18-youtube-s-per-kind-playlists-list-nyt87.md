---
title: "YouTube's per-kind playlists list a channel's videos whole where its uploads list leaves some out"
author: NYT87
date: 2026-12-18
branch: fix/find-left-out-videos
cost: { minutes: 99, tokens: 350974 }
id: l-002c860e
scope: repo
status: active
src: agent
touches:
  - apps/cloudflare/CHANGELOG.md
  - apps/cloudflare/package.json
  - apps/node/CHANGELOG.md
  - apps/node/package.json
  - packages/api/CHANGELOG.md
  - packages/api/package.json
---

## Decided
When a channel's uploads playlist (`UU…`) comes back with fewer different videos than its `totalResults`, Bongsu reads the channel's playlist of long videos (`UULF…`) and of Shorts (`UUSH…`) and adds the videos it lacks. Measured on 2026-12-18 on two real channels (75 and 76 videos) with each channel's own OAuth: the uploads list gave 71 and 66 different videos (repeats in place of the rest); `UULF` + `UUSH` together gave all of them with no repeats, at 1 unit a page. `search.list?forMine=true` also gave all of them but costs 100 units a page.

## Tried and ruled out
- Reading the uploads list again, or with pages of 25/20/10: the same kind of gaps, in other places.
- `search.list` with `forMine`: complete, but 100 units a page against 1.
- The fault isn't the caller's: the channel's own token and another account's token both got it.

## Watch out
- These playlists aren't documented. A channel without Shorts or long videos answers 404 `playlistNotFound`; `UULV…` (lives) was 404 on both channels tested, so lives aren't looked for.
- The look is kept to once per `totalResults` (`yt_more.sought`), so a gap the lists can't fill doesn't cost calls every hour.

In the code: `extendUploads` and `kindLists` in packages/core/src/uploads.ts.
