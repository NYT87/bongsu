// The app and the dashboard link to the guides by name, and the guides are on another site: a name with no page would
// only show as a 404 there.
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
// doc="youtube", doc="site/docs/youtube.md", docs: "site/docs/youtube.md", guideUrl("youtube")
const LINK = /(?:\bdoc=|\bdocs: |\bguideUrl\()"(?:site\/docs\/)?([\w-]+)(?:\.md)?"/g;

test("every guide the code links to has a page", () => {
  const found = [];
  for (const pkg of ["core", "web", "dashboard"])
    for (const file of readdirSync(join(root, "packages", pkg, "src"), { recursive: true }))
      if (/\.tsx?$/.test(file))
        for (const m of readFileSync(join(root, "packages", pkg, "src", file), "utf8").matchAll(LINK))
          found.push({ pkg, file, name: m[1] });
  // each of the three still has links this test can see
  assert.deepEqual([...new Set(found.map((f) => f.pkg))], ["core", "web", "dashboard"]);
  assert.deepEqual(
    found.filter((f) => !existsSync(join(root, "site/docs", `${f.name}.md`))),
    [],
  );
});
