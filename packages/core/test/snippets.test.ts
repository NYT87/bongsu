import { describe, expect, it } from "vitest";
import { snippetProblem } from "../src/snippets";

const ok = { name: "Sign-off", text: "Thanks for watching", account: null };

describe("snippetProblem", () => {
  it("accepts a valid snippet, for one account or all", () => {
    expect(snippetProblem(ok)).toBeNull();
    expect(snippetProblem({ ...ok, account: "demo_travel" })).toBeNull();
    expect(snippetProblem({ name: "x", text: "y" })).toBeNull();
  });
  it("refuses a bad name", () => {
    expect(snippetProblem({ ...ok, name: "" })).not.toBeNull();
    expect(snippetProblem({ ...ok, name: "   " })).not.toBeNull();
    expect(snippetProblem({ ...ok, name: "a".repeat(61) })).not.toBeNull();
    expect(snippetProblem({ ...ok, name: 5 })).not.toBeNull();
  });
  it("refuses a bad text", () => {
    expect(snippetProblem({ ...ok, text: "" })).not.toBeNull();
    expect(snippetProblem({ ...ok, text: "a".repeat(2201) })).not.toBeNull();
    expect(snippetProblem({ ...ok, text: "a".repeat(2200) })).toBeNull();
  });
  it("refuses a null body and an empty id", () => {
    expect(snippetProblem(null as never)).not.toBeNull();
    expect(snippetProblem({ ...ok, id: "" })).not.toBeNull();
    expect(snippetProblem({ ...ok, id: "sn_1" })).toBeNull();
  });
  it("refuses a non-string account", () => {
    expect(snippetProblem({ ...ok, account: 3 })).not.toBeNull();
  });
});
