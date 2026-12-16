---
title: "The guides live only on the public site, published with each release"
author: NYT87
date: 2026-12-16
branch: feat/public-guides
cost: { minutes: 51, tokens: 468495 }
id: l-9e390bc9
scope: repo
status: active
src: agent
touches:
  - ".changeset/remove-accounts-only.md"
  - apps/cloudflare/test/connect.test.ts
  - apps/cloudflare/test/dashboard.test.ts
  - apps/cloudflare/test/stats.test.ts
  - apps/cloudflare/test/workspaces.test.ts
  - packages/api/src/agent/ops.ts
  - packages/api/src/dashboard/routes.ts
  - packages/core/src/connections.ts
  - packages/dashboard/src/pages/Accounts.tsx
  - packages/dashboard/src/pages/Connections.tsx
---

## Decided
The app and the dashboard link to the guides on the project's site and carry no copy, so reading them needs internet access (the owner's choice). The site describes the released version, so the release publishes it, not every push to main. This replaces the part of the October learning that had the dashboard bundle the same files.

In the code: `packages/web/src/guides.ts`, `SITE_URL` at build time, `.github/workflows/pages.yml` called by `release.yml`.

## Tried and ruled out
Publishing on GitHub's "release" event: releases made with the workflow's own token don't start other workflows.

## Watch out
- A guide corrected on main is public only after the next release, or after running the Pages workflow by hand with "Publish main as it is now" ticked. It takes no free ref: CodeQL flags building any ref with access to main's cache.
- A link to a guide that doesn't exist no longer fails the build: `scripts/guide-links.test.mjs` is what catches it.
