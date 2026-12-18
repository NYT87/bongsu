---
title: "Agents upload media with the draft scope, and unused uploads are moved aside, never deleted"
author: NYT87
date: 2026-12-18
branch: feat/agent-uploads
cost: { minutes: 34, tokens: 147763 }
id: l-25191d78
scope: repo
status: active
src: agent
touches:
  - ".changeset/youtube-find-left-out-videos.md"
  - apps/cloudflare/test/uploads.test.ts
  - apps/cloudflare/test/world.ts
  - packages/core/src/uploads.ts
  - site/docs/the-app.md
  - site/docs/youtube.md
  - packages/cli/src/commands/upload.ts
  - packages/core/src/unused-uploads.ts
  - packages/api/src/agent/ops.ts
---

## Decided
- Uploading from an agent key or a CLI token needs the `draft` scope, not a new opt-in one (the owner's choice): the file lands only in the caller's workspace folder under `_uploads/`, in its default store, up to 1 GB, and the key can't pick another folder, store or workspace.
- A tool call can't carry a video, so `start_upload` only answers where to send the bytes (the app's own upload start); the MCP client or `bongsu upload` sends them straight to Drive or S3.
- Uploads no open draft or plan item names are moved to `<folder>/_unused/` after 7 days. The owner first chose deleting them; it became a move because the guides promise "Bongsu moves media and never deletes it", as with `_posted/`.

## Tried and ruled out
- The move as its own upkeep step: every step keeps calls reserved after the inbox, so a new step took 4 calls of the inbox's room and it drafted fewer files a run (upkeep-budget test). It runs inside the cleanup step instead, on what moving posted media leaves.

## Watch out
- Whether a file is used is a LIKE on the draft payload and the plan item's media JSON: `_` in an id matches any character, so at worst a file stays that could have moved, never the other way.
- Each workspace is looked at once a day (`unused_uploads:<workspace>` in settings); a workspace cut short by the run's calls is looked at again next run.

In the code: packages/core/src/unused-uploads.ts, startAgentUpload in packages/api/src/agent/ops.ts, packages/cli/src/commands/upload.ts.
