---
title: "An Instagram account's existing posts are read a month at a time, when someone opens the month"
author: NYT87
date: 2026-12-17
branch: feat/instagram-posts-in-calendar
cost: { minutes: 17, tokens: 429533 }
id: l-1f7b48cb
scope: repo
status: active
src: agent
touches:
  - ".changeset/calendar-marks-and-layout.md"
  - docs/brand-guidelines.md
  - packages/web/DESIGN.md
  - packages/web/src/Calendar.tsx
  - packages/web/src/common.tsx
  - packages/web/src/styles.css
  - packages/web/src/tokens.css
  - packages/web/test/screens.test.tsx
  - packages/web/test/styles.test.ts
  - site/docs/the-app.md
---

## Decided
The calendar shows posts an Instagram account published some other way. Instagram's list takes a date range, so each UTC month is read and stored on its own: kept an hour while the month runs, a day once it ended. Only a page someone opens reads it; the daily summary doesn't. A request reads at most 12 months, all accounts together.

Reels and photos are told apart without media_product_type, and a post's link is compared by its code, since the same post can be /p/ or /reel/.

In the code: packages/core/src/instagram-posts.ts, `posts()` on InstagramApi, the end of `calendar()`.

## Tried and ruled out
One growing list with a saved place, as for YouTube: needed there because YouTube only pages by position. Here a date range makes it unnecessary.

## Watch out
Instagram's reference marks captions as Facebook Login only. The read asks for them and goes on without if refused; a post is then named by its kind. Not yet confirmed with a real account on Instagram Login.
Stories aren't in the list, and posts another tool has scheduled don't exist on Instagram until they're out.
A post Bongsu just published isn't in `posted` until its comments are out, so the jobs' media ids are compared too.
