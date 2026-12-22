// @vitest-environment happy-dom
// Snippets: the Settings card manages them, and the texts form inserts one at the cursor.
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cachePrune } from "../src/common";
import { TextsForm } from "../src/Drafts";
import { SnippetsCard } from "../src/Settings";
import { fakeApi } from "./fake-api";

afterEach(() => {
  cleanup();
  cachePrune(true); // useLoad's cache would carry the snippets into the next test
  vi.unstubAllGlobals();
});

const snippets = [
  { id: "sn_1", name: "Sign-off", text: " Thanks for watching!", account: null },
  { id: "sn_2", name: "Running tags", text: "#running", account: "demo_running" },
];
const answer = { snippets, accounts: ["demo_travel", "demo_running"] };

describe("the Snippets card", () => {
  it("saves a new one for an account", async () => {
    const calls = fakeApi({ "GET snippets": { body: answer }, "POST snippets": { body: answer } });
    render(<SnippetsCard />);
    expect(await screen.findByText("Sign-off")).toBeTruthy();
    const user = userEvent.setup();
    await user.type(screen.getByLabelText("Name"), "Travel tags");
    await user.selectOptions(screen.getByLabelText("For"), "demo_travel");
    await user.type(screen.getByLabelText("Text"), "#travel");
    await user.click(screen.getByRole("button", { name: "Save snippet" }));
    await waitFor(() => expect(calls.some((c) => c.method === "POST")).toBe(true));
    expect(calls.find((c) => c.method === "POST")).toEqual({
      method: "POST",
      path: "snippets",
      body: { name: "Travel tags", text: "#travel", account: "demo_travel" },
    });
  });

  it("changes one by its id, and deletes one after asking", async () => {
    const calls = fakeApi({
      "GET snippets": { body: answer },
      "POST snippets": { body: answer },
      "DELETE snippets/sn_2": { body: answer },
    });
    render(<SnippetsCard />);
    await screen.findByText("Sign-off");
    const user = userEvent.setup();
    await user.click(screen.getAllByRole("button", { name: "Edit" })[0]);
    await user.type(screen.getByLabelText("Text"), " Bye");
    await user.click(screen.getByRole("button", { name: "Save snippet" }));
    await waitFor(() => expect(calls.some((c) => c.method === "POST")).toBe(true));
    expect(calls.find((c) => c.method === "POST")?.body).toEqual({
      id: "sn_1",
      name: "Sign-off",
      text: " Thanks for watching! Bye",
      account: null,
    });
    await user.click(screen.getAllByRole("button", { name: "Delete" })[1]);
    await user.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Delete" }));
    await waitFor(() => expect(calls.some((c) => c.method === "DELETE")).toBe(true));
  });

  it("leaves an edit without saving, so the next one is new; the fields wait while it saves", async () => {
    let answerPost = (_: Response) => {};
    fakeApi({ "GET snippets": { body: answer } });
    render(<SnippetsCard />);
    await screen.findByText("Sign-off");
    const user = userEvent.setup();
    expect(screen.queryByRole("button", { name: "Cancel" })).toBeNull();
    await user.click(screen.getAllByRole("button", { name: "Edit" })[0]);
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    const name = screen.getByLabelText("Name") as HTMLInputElement;
    expect(name.value).toBe("");
    await user.type(name, "New");
    await user.type(screen.getByLabelText("Text"), "Hi");
    const post = vi.fn((_url: unknown, _init?: RequestInit) => new Promise<Response>((r) => (answerPost = r)));
    vi.stubGlobal("fetch", post);
    await user.click(screen.getByRole("button", { name: "Save snippet" }));
    expect(JSON.parse(String(post.mock.calls[0][1]?.body))).toEqual({ name: "New", text: "Hi", account: null });
    expect(name.disabled).toBe(true);
    answerPost(new Response(JSON.stringify(answer)));
    await waitFor(() => expect([name.disabled, name.value]).toEqual([false, ""]));
  });

  it("shows the server's refusal inline", async () => {
    fakeApi({ "GET snippets": { body: answer }, "POST snippets": { status: 400, body: { error: "name: 1 to 60" } } });
    render(<SnippetsCard />);
    await screen.findByText("Sign-off");
    await userEvent.setup().click(screen.getByRole("button", { name: "Save snippet" }));
    expect((await screen.findByRole("alert")).textContent).toBe("name: 1 to 60");
  });
});

describe("inserting a snippet into the texts", () => {
  const form = (extra: Partial<Parameters<typeof TextsForm>[0]> = {}) => {
    const onSubmit = vi.fn(async () => {});
    render(
      <TextsForm
        accounts={["demo_travel"]}
        alt={false}
        initial={{ caption: "Lisbon turbines!", comment: "", comment2: "", alt: "" }}
        submit="Save"
        onSubmit={onSubmit}
        onCancel={() => {}}
        {...extra}
      />,
    );
    return onSubmit;
  };

  it("puts the text at the cursor, offers only the workspace's and the item's account's, and saves the result", async () => {
    fakeApi({ "GET snippets": { body: answer } });
    const onSubmit = form();
    const picker = (await screen.findAllByLabelText("Insert snippet…"))[0];
    expect(Array.from(picker.querySelectorAll("option")).map((o) => o.textContent)).toEqual([
      "Insert snippet…",
      "Sign-off",
    ]);
    const caption = screen.getByLabelText(/Caption/) as HTMLTextAreaElement;
    fireEvent.focus(caption);
    caption.setSelectionRange(7, 7);
    fireEvent.change(picker, { target: { value: "sn_1" } });
    expect(caption.value).toBe("Lisbon  Thanks for watching!turbines!");
    await userEvent.setup().click(screen.getByRole("button", { name: "Save" }));
    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({ caption: "Lisbon  Thanks for watching!turbines!" }),
      null,
    );
  });

  it("shows no picker when the snippets can't be loaded", async () => {
    fakeApi({});
    form();
    await screen.findByLabelText(/Caption/);
    expect(screen.queryAllByLabelText("Insert snippet…")).toEqual([]);
  });

  it("offers the picker under a YouTube title too", async () => {
    fakeApi({ "GET snippets": { body: answer } });
    form({
      youtube: {
        initial: {
          texts: { title: "Hello" },
          settings: { madeForKids: false, privacy: "public", category: "22" },
        },
        files: { subtitles: [], thumbnail: null },
      },
    });
    const pickers = await screen.findAllByLabelText("Insert snippet…");
    const title = screen.getByLabelText(/^Title/) as HTMLInputElement;
    title.setSelectionRange(0, 0);
    fireEvent.change(pickers[0], { target: { value: "sn_1" } });
    expect(title.value).toBe("Hello Thanks for watching!");
  });
});
