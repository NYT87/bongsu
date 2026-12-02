---
"@bongsu/api": patch
"@bongsu/node": patch
---

Asking to sign in no longer writes anything: the passkey challenge goes to the browser sealed with `MEDIA_SIGNING_KEY` and is recorded only once a passkey has answered it, so requests from any number of addresses can't fill the database. This replaces the per-address limit on the sign-in options. `MEDIA_SIGNING_KEY` must now be at least 16 characters, or passkeys refuse to work. Instances set up with `bongsu deploy-secrets` or `openssl rand -hex 32` already have a long enough one.
