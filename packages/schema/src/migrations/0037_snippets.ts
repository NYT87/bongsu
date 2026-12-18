// Reusable text (Phase: snippets): a snippet is copied into a text when it is inserted and never linked to it, so an
// approval never depends on one and editing or deleting a snippet leaves posts already made from it alone.
import type { Step } from "../migrate";

export const steps: Step[] = [
  {
    createTable: "snippets",
    table: {
      description: "A reusable text (sign-off, hashtag set, call to action) of a workspace, or of one of its accounts.",
      columns: {
        id: { type: "text", primaryKey: true, description: "sn_ + 16 hex" },
        workspace_id: { type: "text", notNull: true },
        account: { type: "text", description: "accounts.id; NULL: every account of the workspace" },
        name: { type: "text", notNull: true },
        body: { type: "text", notNull: true, description: "the text inserted" },
        created_at: { type: "timestamp", notNull: true },
        updated_at: { type: "timestamp", notNull: true },
      },
      indexes: [{ name: "snippets_ws", columns: ["workspace_id", "name"] }],
    },
  },
];
