// @vitest-environment happy-dom
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ShareCard } from "../src/Item";
import { en } from "../src/i18n";
import { SharePage } from "../src/Share";
import { fakeApi } from "./fake-api";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const preview = {
  title: "Lisbon",
  label: "Reel",
  platform: "instagram",
  account: "demo_travel",
  format: "feed",
  due: "2026-10-20 18:00",
  due_at: "2026-10-20T18:00:00.000Z",
  zone: "UTC",
  caption: "A caption",
  comment: null,
  comment2: null,
  alt: "",
  youtube: null,
  media: [],
  comments: [{ id: "sc_1", name: null, text: "First", at: 1 }],
  expires: "2026-10-27 18:00",
};

describe("the preview page", () => {
  it("shows the item and its comments, sends a new one, and has no approve control", async () => {
    const calls = fakeApi({
      "GET share/tok": { body: preview },
      "POST share/tok/comments": { body: { comment: { id: "sc_2", name: "Ada", text: "Nice", at: 2 } } },
    });
    render(<SharePage token="tok" />);
    expect(await screen.findByText("A caption")).toBeTruthy();
    expect(screen.getByText("First")).toBeTruthy();
    expect(screen.queryByText(/approve/i)).toBeNull();
    await userEvent.type(screen.getByLabelText("Your name (optional)"), "Ada");
    await userEvent.type(screen.getByLabelText("Your comment"), "Nice");
    await userEvent.click(screen.getByRole("button", { name: "Send comment" }));
    expect(await screen.findByText("Nice")).toBeTruthy();
    expect(calls.find((c) => c.method === "POST")?.body).toEqual({ name: "Ada", text: "Nice" });
  });

  it("says so when the link doesn't work", async () => {
    fakeApi({ "GET share/tok": { status: 404, body: { error: "gone" } } });
    render(<SharePage token="tok" />);
    expect(await screen.findByText("This preview link doesn't work any more")).toBeTruthy();
  });

  it("doesn't call the link over when the server only failed", async () => {
    fakeApi({ "GET share/tok": { status: 500, body: { error: "the media store didn't answer" } } });
    render(<SharePage token="tok" />);
    expect(await screen.findByText(en["error.server"])).toBeTruthy();
    expect(screen.queryByText("This preview link doesn't work any more")).toBeNull();
  });
});

describe("the item page's preview links", () => {
  it("creates a link, shows its address and revokes it", async () => {
    let links: { id: string; url: string; expires_at: number }[] = [];
    const calls = fakeApi({
      "GET item/share?key=reel%3Ax%2Fshort1": () => ({
        body: { links, comments: [{ id: "sc_1", name: null, text: "Hi", at: 1 }] },
      }),
      "POST item/share": () => {
        links = [{ id: "sl_1", url: "https://x.example/#/share/tok", expires_at: 2000000000 }];
        return { body: links[0] };
      },
      "POST item/share/revoke": () => {
        links = [];
        return { body: { revoked: true } };
      },
    });
    render(<ShareCard keyId="reel:x/short1" />);
    expect(await screen.findByText("Hi")).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Create a preview link" }));
    expect(((await screen.findByLabelText("Preview link address")) as HTMLInputElement).value).toBe(
      "https://x.example/#/share/tok",
    );
    await userEvent.click(screen.getByRole("button", { name: "Revoke" }));
    await waitFor(() => expect(screen.queryByLabelText("Preview link address")).toBeNull());
    expect(calls.filter((c) => c.method === "POST").map((c) => c.path)).toEqual(["item/share", "item/share/revoke"]);
  });
});
