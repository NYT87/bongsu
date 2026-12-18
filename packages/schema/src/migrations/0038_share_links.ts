// Preview links (#245): a read-only link to one plan item for people without an account, and the comments they leave.
import type { Step } from "../migrate";

export const steps: Step[] = [
  {
    createTable: "share_links",
    table: {
      description:
        "A read-only preview link to one plan item, for people without an account; signed, expires, revocable.",
      columns: {
        id: { type: "id", notNull: true },
        workspace_id: { type: "id", notNull: true, references: "workspaces.id" },
        item_key: { type: "text", notNull: true },
        created_by: { type: "text", description: "the person who made it (user id)" },
        created_at: { type: "timestamp", notNull: true },
        expires_at: { type: "timestamp", notNull: true },
        revoked_at: { type: "timestamp", description: "NULL: the link is live" },
      },
      primaryKey: ["id"],
    },
  },
  {
    createIndex: { table: "share_links", index: { name: "share_links_item", columns: ["workspace_id", "item_key"] } },
  },
  {
    createTable: "share_comments",
    table: {
      description: "A comment a visitor left through a share link.",
      columns: {
        id: { type: "id", notNull: true },
        workspace_id: { type: "id", notNull: true, references: "workspaces.id" },
        item_key: { type: "text", notNull: true },
        link_id: { type: "id", notNull: true, references: "share_links.id" },
        name: { type: "text", description: "what the visitor typed; NULL: none" },
        body: { type: "text", notNull: true },
        created_at: { type: "timestamp", notNull: true },
      },
      primaryKey: ["id"],
    },
  },
  {
    createIndex: {
      table: "share_comments",
      index: { name: "share_comments_item", columns: ["workspace_id", "item_key", "created_at"] },
    },
  },
];
