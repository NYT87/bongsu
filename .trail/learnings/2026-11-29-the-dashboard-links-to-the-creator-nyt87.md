---
title: The dashboard links to the creator app instead of hosting its screens
author: NYT87
date: 2026-11-29
branch: refactor/drop-dashboard-content-mount
id: l-b042201f
scope: repo
status: active
src: agent
touches:
  - docs/superpowers/specs/2026-11-29-desktop-creator-view-design.md
---

## Decided
On 2026-11-29 the owner changed #145's course: the dashboard does not host the app's content screens. It gets a read-only Content list (filters, default "next to be posted") whose rows open `/?w=<ws>#/item/<key>` in the creator app, plain links both ways (sign in again on the other side), and the app gets a desktop layout. Design: docs/superpowers/specs/2026-11-29-desktop-creator-view-design.md.

## Tried and ruled out
Mounting every app content route at /admin-api/content behind the dashboard session (#153) and a host-configurable web package (#155: API base, brand, ./content export). Both were removed: they widened what the dashboard session could reach for a feature that no longer needs it. The content.tsx split and the per-workspace cache scope stayed.

## Watch out
Don't reintroduce a second host for the app's screens or a shared session between app and dashboard without asking the owner; the sessions stay separate (30 days vs 12 hours).
