import { describe, expect, it } from "vitest";
import css from "../src/styles.css?raw";

const at = (selector: string) => css.indexOf(`\n${selector} {`);

describe("styles", () => {
  // No DOM here, so this pins the rule itself: `.list li > div { display: block }` outranks `.row`, and a row that
  // sits right in a list item (the Drafts page) lost its gap ("Recovery runReel").
  it("keeps a row straight in a list item a flex row", () => {
    expect(at(".list li > div")).toBeGreaterThan(-1);
    const row = at(".list li > .row");
    expect(row).toBeGreaterThan(-1);
    expect(css.slice(row, css.indexOf("}", row))).toMatch(/display:\s*flex/);
  });

  // happy-dom evaluates no media queries, so this reads the wide-screen block itself (screens.test.tsx checks the markup)
  it("the desktop breakpoint turns the tabs into a side menu", () => {
    const start = css.indexOf("@media (min-width: 1024px) {");
    expect(start).toBeGreaterThan(-1);
    const wide = css.slice(start);
    const rule = (selector: string) => {
      const i = wide.indexOf(`\n  ${selector} {`);
      expect(i, selector).toBeGreaterThan(-1);
      return wide.slice(i, wide.indexOf("}", i));
    };
    expect(rule("nav")).toMatch(/flex-direction:\s*column/);
    expect(rule("main")).toMatch(/max-width:\s*1200px/);
    expect(rule("dialog.sheet")).toMatch(/margin:\s*auto;/); // centred; the 720px cap is the phone rule's
    expect(rule("nav a.side-only")).toMatch(/display:\s*flex/);
    expect(rule(".cal-name")).toMatch(/-webkit-line-clamp:\s*2/); // shown (the base hides it), up to two lines
    expect(rule(".cal-wide")).toMatch(/grid-template-columns:\s*minmax\(0, 2fr\) minmax\(0, 1fr\)/); // the day beside the month
    expect(rule("body:has(nav)")).toMatch(/padding-left:\s*220px/);
    expect(rule(".action-bar")).toMatch(/left:\s*220px/);
    // below the breakpoint the side menu's extra entry and the cells' names stay hidden
    const narrow = css.slice(0, start);
    expect(narrow).toMatch(/\n\.side-only,\n\.cal-name \{\n {2}display: none;/);
  });
});
