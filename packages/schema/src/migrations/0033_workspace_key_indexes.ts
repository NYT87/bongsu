// Item keys repeat across workspaces (#197): unique (workspace_id, key) indexes beside the old key-only constraints,
// so later steps move upserts and lookups onto (workspace, key) while the old constraints still hold. Keys are unique
// today, so no existing row can break them. Two lookup indexes now lead with the workspace.
import type { Step } from "../migrate";

const unique = (table: string, name: string, key: string): Step => ({
  createIndex: { table, index: { name, columns: ["workspace_id", key], unique: true } },
});

export const steps: Step[] = [
  unique("plan_items", "plan_items_ws_key", "item_key"),
  unique("posted", "posted_ws_key", "item_key"),
  unique("jobs", "jobs_ws_key", "item_key"),
  unique("post_results", "post_results_ws_key", "item_key"),
  unique("trial_posts", "trial_posts_ws_key", "item_key"),
  unique("shorts_comments", "shorts_comments_ws_video", "video_id"),
  unique("shorts_commented", "shorts_commented_ws_video", "video_id"),
  unique("comment_polls", "comment_polls_ws_media", "media_id"),
  { dropIndex: { table: "post_metrics", name: "post_metrics_item" } },
  {
    createIndex: {
      table: "post_metrics",
      index: { name: "post_metrics_item", columns: ["workspace_id", "item_key", "taken_at"] },
    },
  },
  { dropIndex: { table: "media_cleanup", name: "media_cleanup_item" } },
  {
    createIndex: {
      table: "media_cleanup",
      index: { name: "media_cleanup_item", columns: ["workspace_id", "item_key"] },
    },
  },
];
