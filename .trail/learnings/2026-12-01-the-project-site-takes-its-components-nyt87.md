---
title: "The project site takes its components from @nyt87/ui, as ordinary npm devDependencies"
author: NYT87
date: 2026-12-01
branch: feat/site-design-system
cost: { minutes: 7, tokens: 151798 }
id: l-79ebc8b5
scope: repo
status: active
src: agent
touches:
  - site/site.css
  - site/index.html
  - scripts/build-site.sh
---

## Decided
- The landing page (site/index.html) and the docs pages (pageHtml/navHtml in scripts/docs-lib.mjs) are built from @nyt87/ui + @nyt87/tokens with the bongsu theme. Bongsu's own art (phone, beacon relay, Ember icons) and the page layout stay in site.css.
- The packages are on public npm, so they are root devDependencies like any other: no token, no separate install.
- Links take --link, which the bongsu theme sets to its accent ink, so footer and body links match.
- The docs share the landing page's header and footer markup (copied, not generated); change both together.
- Navy brand surfaces use data-theme="dark" on the element (the tokens support it on any element), not hex in site.css.

In the code: scripts/build-site.sh copies node_modules/@nyt87/tokens/dist/{tokens.css,themes/bongsu.css} and @nyt87/ui/dist/{styles.css→ui.css,menu.js,copy.js} into public/ds/.

## Tried and ruled out
- A separate site/package.json + site/.npmrc installed with a GitHub token (packages: read in ci.yml/pages.yml): based on the wrong belief that @nyt87/* lives on GitHub Packages. It is on registry.npmjs.org; the design-system package.json still says npm.pkg.github.com in publishConfig, which misleads.
- <ds-theme-scope> for the navy hero: its module imports @nyt87/tokens/theme by bare specifier, so it needs a bundler; the static site has none.

## Watch out
- Missing or broken components get fixed in the design-system repo and released to npm first, then pinned here.
- The design-system checkout may be shared with other sessions: do its work in a separate git worktree, or uncommitted changes get swept into someone else's commit.
