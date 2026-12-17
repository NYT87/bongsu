---
title: "YouTube can leave videos out of a channel's list, so Bongsu compares its list with YouTube's own count"
author: NYT87
date: 2026-12-17
branch: fix/youtube-incomplete-uploads
cost: { minutes: 1, tokens: 1490 }
id: l-48bbd4c5
scope: repo
status: active
src: agent
touches:
  - packages/core/src/uploads.ts
---

## Decided
- YouTube's uploads list can repeat videos across pages and leave out as many others, while its total stays right. Seen on a real channel: 75 entries, 71 different videos. So the total is kept with the list, and the difference is shown once the list is read to the end.
- Only the count is shown. A known gap never starts another read: a second read from the top gave the same list.

In the code: `total` in the `yt_more:<account>` setting, `leftOut` in packages/core/src/uploads.ts. A place saved without `total` is read once more from the top.

## Tried and ruled out
- Spotting the gap by repeated videos alone: one upload between two reads also shifts the pages and repeats a video.
- Smaller pages as the cure: 25, 20 and 10 gave repeats and gaps too, in other places. 20 found 3 of 4 missing videos, so joining page sizes may help but isn't proven.

## Watch out
- The answer seems to depend on who asks: another account's token got one channel's list complete where Bongsu's lacked 10.
- Testing this against the real API through a shared connection ran into its daily quota, which resets at midnight Pacific.
