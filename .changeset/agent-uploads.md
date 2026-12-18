---
"@bongsu/core": minor
"@bongsu/api": minor
"bongsu": minor
---

Agents and the CLI can upload media for a draft: `start_upload` (`POST /v1/uploads`, scope `draft`) answers where to
send a file in the workspace's `_uploads/` folder, and `bongsu upload <files>` sends them and prints their ids for
`create_draft`. Uploads no draft or plan item uses move to `_unused/` after 7 days; nothing is deleted.
