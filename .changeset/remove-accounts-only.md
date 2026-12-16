---
"@bongsu/core": patch
"@bongsu/api": patch
"@bongsu/dashboard": patch
"@bongsu/web": patch
---

Accounts are removed in one place, the dashboard's Accounts page, and their connection goes with them (and Bongsu's access) unless another account uses it. Connections only shows what is connected, with a link to each account, and an account without a connection reads **Not connected** and leaves the app's Stats when it has no history.
