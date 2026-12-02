---
"@bongsu/api": patch
"@bongsu/node": patch
---

Sign-in passkey options (the app's and the dashboard's) are limited to 30 requests per client in 10 minutes, so a flood of requests can't fill the database with challenges. On Node, the client's address comes from the connection, or from `X-Forwarded-For` when a local reverse proxy (such as the compose file's Caddy) forwards it.
