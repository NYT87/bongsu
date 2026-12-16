import { describe, expect, it } from "vitest";
import css from "../src/styles.css?raw";

const at = (selector: string) => css.indexOf(`\n${selector} {`);

describe("styles", () => {
  // No DOM here, so this pins the rule itself: a row in a list item (the Drafts page) once lost its gap ("Recovery
  // runReel") when a list rule made it a block; rows sit in ds-list__main now, and .row stays a flex row.
  it("keeps a row a flex row", () => {
    const row = at(".row");
    expect(row).toBeGreaterThan(-1);
    expect(css.slice(row, css.indexOf("}", row))).toMatch(/display:\s*flex/);
    expect(css).not.toMatch(/\.ds-list__main > \.row \{[^}]*display:\s*block/);
  });

  it("a long title can't widen a list of rows past its column", () => {
    expect(css).toMatch(/\n\.ds-list--cards,\n\.ds-list__main \{\n {2}grid-template-columns: minmax\(0, 1fr\);/);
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
    expect(rule("nav.ds-tabbar")).toMatch(/flex-direction:\s*column/);
    expect(rule("main")).toMatch(/max-width:\s*1200px/);
    expect(rule("nav .ds-tabbar__item.side-only")).toMatch(/display:\s*flex/);
    expect(rule(".cal-name")).toMatch(/-webkit-line-clamp:\s*2/); // shown (the base hides it), up to two lines
    expect(rule(".cal-wide")).toMatch(/grid-template-columns:\s*minmax\(0, 2fr\) minmax\(0, 1fr\)/); // the day beside the month
    expect(rule("body:has(nav)")).toMatch(/padding-left:\s*220px/);
    expect(rule(".action-bar")).toMatch(/left:\s*220px/);
    // below the breakpoint the side menu's extra entry and the cells' names stay hidden
    const narrow = css.slice(0, start);
    expect(narrow).toMatch(/\n\.side-only,\n\.cal-name \{\n {2}display: none;/);
  });
});
