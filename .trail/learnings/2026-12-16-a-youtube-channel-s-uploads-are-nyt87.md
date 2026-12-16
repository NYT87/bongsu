---
title: "A YouTube channel's uploads are one growing list, read from the top and extended on demand"
author: NYT87
date: 2026-12-16
branch: fix/youtube-older-uploads
cost: { minutes: 70, tokens: 613296 }
id: l-98a110c8
scope: repo
status: active
src: agent
touches:
  - ".changeset/config.json"
  - ".changeset/accounts-as-cards.md"
  - ".changeset/accounts-card-icons.md"
  - ".changeset/dashboard-keeps-workspace.md"
  - ".changeset/members-empty-state.md"
  - ".changeset/row-fields-aligned.md"
  - ".changeset/settings-no-dashboard-card.md"
  - ".changeset/videos-search-filter-sort.md"
  - ".changeset/workspace-menu-over-content.md"
  - ".changeset/workspace-sheet-mark.md"
---

## Decided
The hourly refresh reads only the 50 latest videos and puts them in front of what was read before, so its cost (4 calls, 3 quota units) doesn't grow. Older pages are read when the calendar, the Videos page or the stats sampler needs them, and stay in the list.

In the code: `packages/core/src/uploads.ts`; settings keys `yt_uploads:<account>` (the list) and `yt_more:<account>` (where to go on).

## Tried and ruled out
Following every page back to 90 days on each refresh: two more calls per 50 videos on every refresh, out of the 50 calls a Cloudflare run has. A second list for old months: the same video in two places, and every reader merging them.

## Watch out
- A page token is a position in the list. When videos were deleted it points past one nobody read, so the next read starts from the top and passes over the videos it knows.
- A scheduled video is dated by its release, not its upload, so one old date isn't proof the rest are older: the last ten must be.
