// The public guides (site/docs/), on the project site: the app and the dashboard link there and carry no copy.

/** A guide's page by its file's name ("youtube"); README, or none, is the list of them all. */
export const guideUrl = (name = "README") => `${__SITE_URL__}/docs/${name === "README" ? "" : `${name}/`}`;
