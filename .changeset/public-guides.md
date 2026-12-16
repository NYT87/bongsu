---
"@bongsu/web": patch
"@bongsu/dashboard": patch
---

The guides are only on the public site (https://nyt87.github.io/bongsu/docs/), published with each release: the app and the dashboard link there instead of carrying their own copy, so reading them needs internet access. Links to `/dashboard/docs/…` redirect to the same page. A fork with its own site sets `SITE_URL` when it builds.
