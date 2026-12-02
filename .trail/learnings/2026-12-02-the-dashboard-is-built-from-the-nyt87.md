---
title: "The dashboard is built from the shared design system with its own app theme, and missing parts go into the design system first"
author: NYT87
date: 2026-12-02
branch: feat/dashboard-design-system
cost: { minutes: 105, tokens: 637747 }
id: l-7b9fa856
scope: repo
status: active
src: agent
touches:
  - package.json
  - pnpm-lock.yaml
  - scripts/build-docs.mjs
  - scripts/build-site.sh
  - scripts/docs-lib.mjs
  - scripts/docs-lib.test.mjs
  - site/docs.css
  - site/index.html
  - site/site.css
  - packages/dashboard/src/styles.css
---

## Decided
- The dashboard uses @nyt87/ui on @nyt87/tokens with the `bongsu-app` theme (<html data-accent="bongsu-app">): the creator app's slate and Go Green as a shared theme, so it looks as before. The owner chose this over the project site's Ember `bongsu` theme (2026-12-02).
- A part the dashboard needs that the design system lacks is added to the design-system repo first, released, then used from npm (text-style and quiet-danger buttons, stacked and wrapping tables, tabs as links, aria-disabled buttons, 44px touch targets came that way).
- styles.css keeps only the dashboard's own parts: the workspace switcher (ws-*), SecretOnce, the QR tile, the overview figures, small text helpers.

## Tried and ruled out
- Converting every <button> mechanically also hit the workspace switcher's menu items; those stay unstyled buttons with the ws-menu rules.

## Watch out
- To try unreleased design-system changes, point packages/dashboard's devDependencies at the design-system checkout with `link:` and switch back to the npm versions before committing; never commit a link: to it.
- The design-system release takes a few minutes to appear on npm after its Release run succeeds.

In the code: packages/dashboard/src/styles.css, packages/dashboard/src/ui.tsx, packages/dashboard/src/App.tsx (ds-app shell; the drawer under 860px), packages/dashboard/DESIGN.md.
