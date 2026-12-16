---
title: "Take console screenshots from the owner's own browser, swapping real details for demo ones on the page first"
author: NYT87
date: 2026-12-16
branch: docs/meta-console-screenshots
id: l-e608dd99
scope: repo
status: active
src: agent
touches:
  - site/docs/instagram-graph.md
---

## Decided
Capture the provider consoles in the owner's signed-in browser through its debug port, in a new tab. Just before each shot, replace names, ids, emails and addresses in the page itself and grey out photos, then look at every image before it enters the repo. Nothing is saved, added or created in the console.

In the code: images in `site/docs/assets/meta/`, used by `site/docs/instagram-graph.md`. Playwright's `connectOverCDP` on port 9222 works with the version the repo already has. Cropped and reduced to 128 colours, each image is about 115 KB or less.

## Tried and ruled out
- Covering the profile photo with a fixed square: it lands beside the photo. Greying the image itself works.
- Clicking the setup page's side tabs: the click times out. Open each tab's own address instead.

## Watch out
- The Instagram login setup Bongsu uses is marked legacy by Meta (seen 2026-12-16): new features go to Unified login, which needs a business portfolio.
- The tester invite screenshot is still missing: the tab shows only on an invited account, and once accepted it has no Accept button. To get a pending invite again, remove the tester and add it back; Meta asks the owner for their Facebook password.
- `pnpm check-personal` can't read images, and a new worktree has no `.personal-strings`, so it checks nothing there until you copy that file in.
