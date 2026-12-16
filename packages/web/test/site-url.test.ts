import { describe, expect, it } from "vitest";
import { DEFAULT_SITE_URL, siteUrl } from "../site-url";
import { guideUrl } from "../src/guides";

describe("where the guides are", () => {
  it("is the project's site, or the one the build names", () => {
    expect(siteUrl({})).toBe(DEFAULT_SITE_URL);
    expect(siteUrl({ SITE_URL: "" })).toBe(DEFAULT_SITE_URL); // an unset workflow variable or compose argument
    expect(siteUrl({ SITE_URL: "docs.example.com" })).toBe(DEFAULT_SITE_URL);
    expect(siteUrl({ SITE_URL: " https://docs.example.com/bongsu/ " })).toBe("https://docs.example.com/bongsu");
  });

  it("links a guide by its name, and the list of them without one", () => {
    expect(guideUrl("youtube")).toBe(`${DEFAULT_SITE_URL}/docs/youtube/`);
    expect(guideUrl()).toBe(`${DEFAULT_SITE_URL}/docs/`);
    expect(guideUrl("README")).toBe(`${DEFAULT_SITE_URL}/docs/`);
  });
});
