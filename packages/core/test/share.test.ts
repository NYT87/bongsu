import { describe, expect, it } from "vitest";
import { hmacHex, signedLink } from "../src/media";
import { linkUrl, shareFor } from "../src/share";
import { previewComment } from "../src/texts/notifications";

describe("preview link tokens", () => {
  it("signedLink is unchanged by sharing the HMAC", async () => {
    const hex = await hmacHex("secret", "drive/abc.100");
    expect(hex).toMatch(/^[0-9a-f]{64}$/);
    expect(await signedLink("https://x.example/", "secret", "drive", "abc", "mp4", 100)).toBe(
      `https://x.example/m/drive/abc.mp4?exp=100&sig=${hex}`,
    );
  });

  it("rebuilds a token from its row, and rejects bad ones before touching the database", async () => {
    const id = `sl_${"a".repeat(32)}`;
    const url = await linkUrl("secret", "https://x.example", { id, expires_at: 2000 });
    const token = url.split("#/share/")[1];
    expect(url).toBe(`https://x.example/#/share/${id}.2000.${await hmacHex("secret", `share/${id}.2000`)}`);
    // a db that fails the test if reached
    const db = {
      prepare: () => {
        throw new Error("reached the database");
      },
    } as never;
    expect(await shareFor(db, "secret", token, 3000)).toBeNull(); // expired
    expect(await shareFor(db, "other", token, 1000)).toBeNull(); // another key
    expect(await shareFor(db, "secret", `${id}.2001.${token.split(".")[2]}`, 1000)).toBeNull(); // changed expiry
    expect(await shareFor(db, "secret", "garbage", 1000)).toBeNull();
  });

  it("tells of a visitor's comment on the item's page, without its words", () => {
    expect(previewComment("reel:a/b", "Lisbon")).toMatchObject({
      group: "inbox",
      title: "New comment on the preview of Lisbon",
      target: "reel:a/b",
    });
  });
});
