import { describe, expect, it } from "vitest";
import { draftKind, followUpRule } from "../src/follow-ups";

const repost = { metric: "views", threshold: 10000, withinHours: 48, action: "repost", to: "demo_running", since: 5 };
const rule = (followUp: unknown) => followUpRule({ settings: { followUp } });

describe("followUpRule", () => {
  it("reads a repost rule and a comment rule", () => {
    expect(rule(repost)).toEqual(repost);
    const c = { ...repost, action: "comment", text: " Thanks! ", to: undefined };
    expect(rule(c)).toMatchObject({ action: "comment", text: "Thanks!" });
  });

  it.each([
    ["no rule", undefined],
    ["off", null],
    ["an unknown metric", { ...repost, metric: "reach" }],
    ["a zero threshold", { ...repost, threshold: 0 }],
    ["a negative threshold", { ...repost, threshold: -3 }],
    ["a fractional threshold", { ...repost, threshold: 1.5 }],
    ["a string threshold", { ...repost, threshold: "100" }],
    ["no hours", { ...repost, withinHours: 0 }],
    ["more than a week", { ...repost, withinHours: 169 }],
    ["a repost without a target", { ...repost, to: undefined }],
    ["a comment without text", { ...repost, action: "comment", to: undefined }],
    ["no start", { ...repost, since: undefined }],
  ])("is off for %s", (_, followUp) => {
    expect(rule(followUp)).toBeNull();
  });
});

describe("draftKind", () => {
  it("is a reel for a video, a carousel for several files, else a photo", () => {
    expect(draftKind("video", 1)).toBe("reel");
    expect(draftKind(null, 3)).toBe("carousel");
    expect(draftKind(null, 1)).toBe("photo");
    expect(draftKind("image", 1)).toBe("photo");
  });
});
