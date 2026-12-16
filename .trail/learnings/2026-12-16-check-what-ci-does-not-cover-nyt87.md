---
title: Check what CI does not cover before merging dependency update pull requests
author: NYT87
date: 2026-12-16
id: l-6c931bd7
scope: repo
status: active
src: agent
touches:
  - package.json
---

## Decided
Merge the production group first, then bring main into the development group's branch: both edit neighbouring lines, so the second one conflicts. Try all the updates together in a throwaway worktree before merging.

State the newer Node 22 minimum in the docs only. Raising the declared engine would make installs fail for self-hosters who never use wrangler.

In the code: the conflict is in the root `package.json` (`lefthook` next to `marked`). wrangler 4.173 needs Node 22.19 or later.

## Tried and ruled out
Running the whole Cloudflare suite locally at default concurrency: 56 tests failed in a 35-minute run, and the failures looked at were timeouts. Let the pull request's CI run it.

## Watch out
- CI does not build the Docker image: build and start it by hand for a base image bump. It exits without `PUBLIC_URL`.
- Dependabot's own pull requests skip commitlint, but the push to main after the merge does not. A long Docker title can pass 100 characters: give the squash a shorter subject.
- The Cloudflare tests fake the passkey verifiers. Only the browser smoke test (`apps/node/e2e`) runs the real library, for registration and sign-in.
