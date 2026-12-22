---
title: "A Shorts comment waiting for approval is listed by the same rule the scheduler refuses it by, and has a page of its own"
author: NYT87
date: 2026-12-22
branch: fix/calendar-names
cost: { minutes: 17, tokens: 218652 }
id: l-98667a5b
scope: repo
status: active
src: agent
touches:
  - ".changeset/calendar-set-names.md"
  - packages/web/src/Calendar.tsx
  - packages/web/test/screens.test.tsx
  - packages/core/src/data.ts
  - packages/api/src/pwa/routes.ts
  - packages/web/src/Video.tsx
---

## Decided
- A Shorts comment is not a plan item and has no date, so lists built on the queue or the calendar can't show it. The app reads a separate list of waiting comments, and "waiting" is the scheduler's own verdict (no text, no approval, other channel, changed text), so the app and the scheduler can't disagree.
- The rows open a page of the comment's own. The video's page needs the date its video has in the calendar, which the list doesn't know, and it can't open a video the calendar lacks.
- Titles come from the stored uploads list: the waiting list loads with every screen, so it must not spend YouTube quota.

## Tried and ruled out
- Leaving the comments out when a Queue filter is chosen: the filter is remembered, so the badge would count a comment the Queue hides.

## Watch out
- A count or list built on plan items alone, such as the dashboard's, leaves these comments out.

In the code: waitingShorts and shortsVerdict in packages/core/src/data.ts, /app-api/shorts/waiting in packages/api/src/pwa/routes.ts, CommentPage in packages/web/src/Video.tsx.
