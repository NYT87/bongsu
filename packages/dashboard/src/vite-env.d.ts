/// <reference types="vite/client" />

/** The build's version (web/version.ts, defined in vite.config.ts). */
declare const __APP_VERSION__: { version: string; commit: string; built: string };
/** The project site, where the guides are (web/site-url.ts). */
declare const __SITE_URL__: string;
