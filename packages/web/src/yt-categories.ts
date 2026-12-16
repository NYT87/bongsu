// YouTube's common categories (videoCategories), for the app and the dashboard: the English names, as the app's text
// keys (i18n.ts), and the ids the videos store.

export const YT_CATEGORY_NAMES = {
  "yt.cat.1": "Film & Animation",
  "yt.cat.2": "Autos & Vehicles",
  "yt.cat.10": "Music",
  "yt.cat.15": "Pets & Animals",
  "yt.cat.17": "Sports",
  "yt.cat.19": "Travel & Events",
  "yt.cat.20": "Gaming",
  "yt.cat.22": "People & Blogs",
  "yt.cat.23": "Comedy",
  "yt.cat.24": "Entertainment",
  "yt.cat.25": "News & Politics",
  "yt.cat.26": "Howto & Style",
  "yt.cat.27": "Education",
  "yt.cat.28": "Science & Technology",
  "yt.cat.29": "Nonprofits & Activism",
} as const;

type Id<K> = K extends `yt.cat.${infer N}` ? N : never;
export type YtCategory = Id<keyof typeof YT_CATEGORY_NAMES>;

export const YT_CATEGORIES = Object.keys(YT_CATEGORY_NAMES).map((k) => k.slice("yt.cat.".length)) as YtCategory[];

export const isYtCategory = (id: string): id is YtCategory => `yt.cat.${id}` in YT_CATEGORY_NAMES;
