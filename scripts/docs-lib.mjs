// The public docs site's renderer: Markdown guides in, pages out. Pure (no file system), so scripts/build-docs.mjs does
// the reading and writing and the tests run on strings. `base` is "../" for a page at /docs/<name>/ and "" for the
// index at /docs/, so every link stays relative and the site works under any path (GitHub Pages project sites).
import { Marked } from "marked";

/** Inline tags out of a heading's text, repeated until none is left (nested or broken markup leaves no tag behind). */
const stripTags = (text) => {
  let out = text;
  for (let prev; prev !== out; ) {
    prev = out;
    out = out.replace(/<[^>]*>/g, "");
  }
  return out;
};

/** GitHub's heading anchors ("2. A refresh token" → "2-a-refresh-token", "Keys & tokens" → "keys--tokens"), so links
 *  written for the repo view still land. */
export const slug = (text) =>
  stripTags(text)
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s_-]/gu, "")
    .trim()
    .replace(/\s/g, "-");

const escapeHtml = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/**
 * Where a link in a guide goes on the site: another page (and its section), a section of this one, an asset, a web page,
 * a guide that isn't a page (the repository's copy). Anything else in the repo returns null: it renders as text.
 */
export function rewriteLink(href, pages, blobUrl, base) {
  if (href.startsWith("#") || /^https?:/.test(href)) return href;
  const guide = /^([\w-]+)\.md(#.*)?$/.exec(href);
  if (guide) {
    if (pages.includes(guide[1])) return `${base}${guide[1]}/${guide[2] ?? ""}`;
    return `${blobUrl}/docs/${guide[1]}.md${guide[2] ?? ""}`;
  }
  const repoGuide = /^(?:\.\.\/\.\.\/)?docs\/([\w-]+)\.md(#.*)?$/.exec(href);
  if (repoGuide) return `${blobUrl}/docs/${repoGuide[1]}.md${repoGuide[2] ?? ""}`;
  const rootFile = /^\.\.\/\.\.\/([A-Za-z_]+\.md)$/.exec(href);
  if (rootFile) return `${blobUrl}/${rootFile[1]}`;
  if (href.startsWith("assets/")) return `${base}${href}`;
  return null;
}

/** Bare `x.md` links in a guide whose x is not a public page: they must be written `../../docs/x.md`. */
export function bareGuideLinks(markdown, pages) {
  const found = [...markdown.matchAll(/\]\(([\w-]+)\.md(?:#[^)\s]*)?\)/g)].map((m) => m[1]);
  return [...new Set(found)].filter((n) => !pages.includes(n)).map((n) => `${n}.md`);
}

/**
 * Checks every in-site link of the rendered pages ({ name: html }, "" for the index) against the pages and their
 * heading ids. Returns one message per problem.
 */
export function checkLinks(pages) {
  const urlOf = (name) => `http://h/docs/${name ? `${name}/` : ""}`;
  const idsOf = (html) => new Set([...html.matchAll(/<h[1-6] id="([^"]*)"/g)].map((m) => m[1]));
  const ids = Object.fromEntries(Object.entries(pages).map(([name, html]) => [name, idsOf(html)]));
  const problems = [];
  for (const [name, html] of Object.entries(pages)) {
    for (const [, href] of html.matchAll(/<a href="([^"]*)"/g)) {
      if (/^[a-z]+:/i.test(href) || href.startsWith("{{")) continue;
      const to = new URL(href, urlOf(name));
      const m = /^\/docs\/([\w-]*)\/?$/.exec(to.pathname);
      if (!m) continue; // outside the docs (landing page, brand files, assets)
      const label = name || "index";
      if (!(m[1] in ids)) {
        if (m[1] !== "assets") problems.push(`${label}: link ${href} goes to a page that does not exist`);
        continue;
      }
      const anchor = decodeURIComponent(to.hash.slice(1));
      if (anchor && !ids[m[1]].has(anchor))
        problems.push(`${label}: link ${href} has no anchor "${anchor}" on ${m[1] || "index"}`);
    }
  }
  return problems;
}

/**
 * The in-site images of the rendered pages ({ name: html }) whose file is missing: `exists` answers for a path relative
 * to the docs root ("assets/x.png"). A missing image would ship as a broken picture, so the build fails instead.
 */
export function missingImages(pages, exists) {
  const problems = [];
  for (const [name, html] of Object.entries(pages)) {
    for (const [, src] of html.matchAll(/<img src="([^"]*)"/g)) {
      if (/^[a-z]+:/i.test(src) || src.startsWith("{{")) continue;
      const path = new URL(src, `http://h/docs/${name ? `${name}/` : ""}`).pathname;
      if (!path.startsWith("/docs/")) continue;
      if (!exists(decodeURIComponent(path.slice("/docs/".length))))
        problems.push(`${name || "index"}: image ${src} does not exist`);
    }
  }
  return problems;
}

/** The sidebar: a heading per section that has pages, a link per page. */
export function navHtml(nav, titles, current, base) {
  const sections = nav
    .filter((s) => s.pages.length > 0)
    .map((s) => {
      const items = s.pages
        .map((page) => {
          const aria = page === current ? ' aria-current="page"' : "";
          return `<li><a class="ds-nav__link" href="${base}${page}/"${aria}>${escapeHtml(titles[page] ?? page)}</a></li>`;
        })
        .join("");
      return `<h2 class="ds-nav__heading">${escapeHtml(s.section)}</h2><ul class="ds-nav">${items}</ul>`;
    })
    .join("");
  return `<nav class="docs-nav" aria-label="Docs">${sections}</nav>`;
}

/** The plain text of inline tokens (links and code lose their markup). */
const textOf = (tokens) => tokens.map((t) => (t.tokens ? textOf(t.tokens) : (t.text ?? t.raw))).join("");

const cap = (s, max) => (s.length <= max ? s : `${s.slice(0, max - 1).trimEnd()}…`);

export function renderPage(markdown, { name, pages, blobUrl, base }) {
  const md = new Marked({
    gfm: true,
    renderer: {
      heading({ tokens, depth, text }) {
        return `<h${depth} id="${slug(text)}">${this.parser.parseInline(tokens)}</h${depth}>\n`;
      },
      link({ href, tokens }) {
        const inner = this.parser.parseInline(tokens);
        const to = rewriteLink(href, pages, blobUrl, base);
        if (to === null) return inner;
        if (/^https?:/.test(to)) return `<a href="${to}" target="_blank" rel="noopener noreferrer">${inner}</a>`;
        return `<a href="${to}">${inner}</a>`;
      },
      // Images follow the same path rule as links (assets/ is relative to the docs root, not to the page); a src that
      // rewriteLink drops stays as written.
      image({ href, title, text }) {
        const src = rewriteLink(href, pages, blobUrl, base) ?? href;
        const t = title ? ` title="${escapeHtml(title)}"` : "";
        return `<img src="${src}" alt="${escapeHtml(text)}"${t}>`;
      },
    },
  });
  const tokens = md.lexer(markdown);
  const h1 = tokens.find((t) => t.type === "heading" && t.depth === 1);
  const para = tokens.find((t) => t.type === "paragraph");
  return {
    title: h1 ? textOf(h1.tokens).trim() : name,
    description: para ? cap(textOf(para.tokens).replace(/\s+/g, " ").trim(), 160) : "",
    html: md.parser(tokens),
  };
}

/** The GitHub mark for the header's source link, named for screen readers. */
const GITHUB_ICON =
  '<svg viewBox="0 0 16 16" width="22" height="22" fill="currentColor" aria-hidden="true"><path d="M8 0c4.42 0 8 3.58 8 8a8.013 8.013 0 0 1-5.45 7.59c-.4.08-.55-.17-.55-.38 0-.27.01-1.13.01-2.2 0-.75-.25-1.23-.54-1.48 1.78-.2 3.65-.88 3.65-3.95 0-.88-.31-1.59-.82-2.15.08-.2.36-1.02-.08-2.12 0 0-.67-.22-2.2.82-.64-.18-1.32-.27-2-.27-.68 0-1.36.09-2 .27-1.53-1.03-2.2-.82-2.2-.82-.44 1.1-.16 1.92-.08 2.12-.51.56-.82 1.28-.82 2.15 0 3.06 1.86 3.75 3.64 3.95-.23.2-.44.55-.51 1.07-.46.21-1.61.55-2.33-.66-.15-.24-.6-.83-1.23-.82-.67.01-.27.38.01.53.34.19.73.9.82 1.13.16.45.68 1.31 2.69.94 0 .67.01 1.3.01 1.49 0 .21-.15.45-.55.38A7.995 7.995 0 0 1 0 8c0-4.42 3.58-8 8-8Z" /></svg><span class="ds-sr-only">Source on GitHub</span>';

/**
 * The whole document, from @nyt87/ui like the landing page (site/index.html: same header and footer). {{REPO_URL}},
 * {{BLOB_URL}} and {{VERSION}} stay for build-site.sh's sed, like the landing page's own links.
 */
export function pageHtml({ title, description, html, nav, base }) {
  const root = `${base}../`;
  const links = [
    [root, "Home"],
    [base || "./", "Documentation"],
    ["{{REPO_URL}}", GITHUB_ICON],
  ]
    .map(([href, text]) => `<a class="ds-header__link" href="${href}">${text}</a>`)
    .join("\n            ");
  return `<!doctype html>
<html lang="en" data-accent="bongsu">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
    <title>${escapeHtml(title)} · Bongsu docs</title>
    <meta name="description" content="${escapeHtml(description)}" />
    <meta name="theme-color" content="#131f2a" />
    <link rel="icon" href="${root}brand/favicon.ico" sizes="any" />
    <link rel="stylesheet" href="${root}ds/tokens.css" />
    <link rel="stylesheet" href="${root}ds/bongsu.css" />
    <link rel="stylesheet" href="${root}ds/ui.css" />
    <link rel="stylesheet" href="${root}docs.css" />
    <script type="module" src="${root}ds/menu.js"></script>
  </head>
  <body>
    <a class="ds-skip" href="#main">Skip to content</a>
    <header class="ds-header ds-header--sticky" data-theme="dark">
      <div class="ds-container ds-header__bar">
        <a class="ds-brand" href="${root}"><span class="ds-brand__name"><img src="${root}brand/lockup.svg" alt="Bongsu (봉수)" width="170" height="34" /></span></a>
        <nav class="ds-header__nav" aria-label="Main">
            ${links}
        </nav>
        <div class="ds-header__actions">
          <button class="ds-header__menu" type="button" aria-expanded="false" aria-controls="nav-menu" aria-label="Open navigation menu" data-label-open="Open navigation menu" data-label-close="Close navigation menu"><span class="ds-header__burger" aria-hidden="true"></span></button>
        </div>
      </div>
      <nav id="nav-menu" class="ds-header__panel" aria-label="Main (menu)" hidden>
        <div class="ds-container">
            ${links}
        </div>
      </nav>
    </header>
    <div class="docs-layout ds-container">
      ${nav}
      <main id="main">
        <article class="ds-prose">
${html}
        </article>
      </main>
    </div>
    <footer class="ds-footer">
      <div class="ds-container">
        <div class="ds-footer__bar">
          <a class="ds-brand" href="${root}" aria-label="Bongsu home"><span class="ds-brand__mark" aria-hidden="true"><img src="${root}brand/mark-small.svg" alt="" width="24" height="24" /></span></a>
          <nav class="ds-footer__row" aria-label="Legal">
            <a class="ds-footer__link" href="{{BLOB_URL}}/LICENSE">MIT License</a>
            <p class="ds-footer__credit">&copy; 2026 Bongsu from <a class="ds-footer__link ds-footer__link--inline" href="https://nyt87.github.io/" target="_blank" rel="noopener noreferrer">nyt87</a> &middot; <a class="ds-footer__link ds-footer__link--inline" href="${base}changelog/">Version {{VERSION}}</a></p>
          </nav>
        </div>
      </div>
    </footer>
    <script>
      // The sticky sidebar ends where the footer starts, rather than sliding up under the sticky header
      const nav = document.querySelector(".docs-nav");
      const footer = document.querySelector(".ds-footer");
      const fit = () => {
        const style = getComputedStyle(nav);
        if (style.position !== "sticky") return nav.style.removeProperty("max-height");
        const bottom = Math.min(innerHeight, footer.getBoundingClientRect().top);
        nav.style.maxHeight = Math.max(0, bottom - parseFloat(style.top)) + "px";
      };
      addEventListener("scroll", fit, { passive: true });
      addEventListener("resize", fit);
      fit();
    </script>
  </body>
</html>
`;
}
