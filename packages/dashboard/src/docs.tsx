// Links to the public guides (site/docs/), which live on the project site.
import { guideUrl } from "@bongsu/web/guides";
import { type ReactNode, useEffect } from "react";

/** The guide a provider names ("site/docs/youtube.md" → "youtube"). */
const guideName = (path: string) => /([\w-]+)\.md$/.exec(path)?.[1] ?? path;

/** A link to a guide, in a new tab so the form being filled stays where it is. */
export function GuideLink({ doc, children }: { doc: string; children?: ReactNode }) {
  return (
    <a href={guideUrl(guideName(doc))} target="_blank" rel="noopener noreferrer">
      {children ?? "Setup guide"}
    </a>
  );
}

/** /dashboard/docs/<name>, where the dashboard showed the guides itself: on to the same page (and section) of the site,
 *  so a link shared before still works. */
export function GuideMoved({ name }: { name?: string }) {
  const url = guideUrl(name && /^[\w-]+$/.test(name) ? name : undefined) + location.hash;
  useEffect(() => location.replace(url), [url]);
  return (
    <main className="docs">
      <p>
        The guides are on the project's site: <a href={url}>{url}</a>
      </p>
    </main>
  );
}
