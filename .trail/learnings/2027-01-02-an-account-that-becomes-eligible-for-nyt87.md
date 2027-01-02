---
title: An account that becomes eligible for Trial Reels keeps them off until the owner turns them on
author: NYT87
date: 2027-01-02
branch: fix/279-trial-eligibility
id: l-360c47e4
scope: repo
status: active
src: agent
touches:
  - apps/cloudflare/test/account-metrics.test.ts
  - apps/cloudflare/test/connect.test.ts
  - packages/core/src/account-metrics.ts
  - packages/core/src/accounts.ts
  - packages/core/src/connections.ts
  - packages/core/src/providers/instagram-graph.ts
  - site/docs/configuration.md
  - site/docs/instagram-graph.md
---

## Decided
- The minimum is 200 followers: Instagram's help page (help.instagram.com/1013292530224018) says 200 for professional accounts, 1,000 for personal ones. It fits what was seen: 660 accepted, 167 refused.
- The daily follower sample updates `capabilities.trialReels` both ways. When it changes, `withTrialCapable` writes the account's previous behaviour into `settings.trialReels` unless the owner already chose. A reconnect follows the same rule; only a new account starts with trials on.

## Tried and ruled out
- Letting the default (on) apply once eligible: approvals record whether a trial copy was covered (`approvals.trial`), so Reels approved before would no longer match their approval, and later ones would get copies nobody chose.

## Watch out
- A hidden or missing follower count (null) in the daily sample must leave the capability alone.
