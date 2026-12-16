// The project site's address, read at build time: the app and the dashboard link to its guides (src/guides.ts). A fork
// with a site of its own sets SITE_URL, the variable scripts/build-site.sh builds that site with.
export const DEFAULT_SITE_URL = "https://nyt87.github.io/bongsu";

export function siteUrl(env: Record<string, string | undefined>): string {
  const url = env.SITE_URL?.trim().replace(/\/+$/, "");
  return url && /^https?:\/\/\S+$/.test(url) ? url : DEFAULT_SITE_URL;
}
