// Item keys repeat across workspaces (#197): each key table has a (workspace_id, key) unique index beside the old one.
import { describe, expect, it } from "vitest";
import { TABLES } from "../src/tables";

const idx = (table: string, name: string) => TABLES[table].indexes?.find((i) => i.name === name);

describe("workspace-and-key indexes", () => {
  it("every key table has a (workspace_id, item_key) unique index", () => {
    for (const [table, name] of [
      ["plan_items", "plan_items_ws_key"],
      ["posted", "posted_ws_key"],
      ["jobs", "jobs_ws_key"],
      ["post_results", "post_results_ws_key"],
      ["trial_posts", "trial_posts_ws_key"],
    ])
      expect(idx(table, name), name).toMatchObject({ columns: ["workspace_id", "item_key"], unique: true });
    expect(idx("shorts_comments", "shorts_comments_ws_video")).toMatchObject({
      columns: ["workspace_id", "video_id"],
      unique: true,
    });
    expect(idx("shorts_commented", "shorts_commented_ws_video")).toMatchObject({
      columns: ["workspace_id", "video_id"],
      unique: true,
    });
    expect(idx("comment_polls", "comment_polls_ws_media")).toMatchObject({
      columns: ["workspace_id", "media_id"],
      unique: true,
    });
  });

  it("post_metrics_item and media_cleanup_item lead with workspace_id", () => {
    expect(idx("post_metrics", "post_metrics_item")?.columns).toEqual(["workspace_id", "item_key", "taken_at"]);
    expect(idx("media_cleanup", "media_cleanup_item")?.columns).toEqual(["workspace_id", "item_key"]);
  });
});
