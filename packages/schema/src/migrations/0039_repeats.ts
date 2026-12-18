// A published post put back in the plan on a cycle (#247): each copy is made as a draft a few days ahead and approved
// on its own. `plan_items.repeat_of` marks a copy, so cleanup keeps the series' files in place until it ends.
import type { Step } from "../migrate";

export const steps: Step[] = [
  {
    createTable: "repeats",
    table: {
      description:
        "A published item put back in the plan on a cycle: each copy is made as a draft ahead of its time and needs its own approval.",
      columns: {
        workspace_id: { type: "text", notNull: true },
        item_key: { type: "text", notNull: true, description: "the source item" },
        every_days: { type: "int", notNull: true, between: [1, 365] },
        tz: { type: "text", notNull: true, description: "the zone the cycle keeps its local time in" },
        until_at: { type: "timestamp", description: "no copy due after it; NULL: no end date" },
        times: { type: "int", description: "copies in all; NULL: no count" },
        made: { type: "int", notNull: true, default: 0 },
        anchor_at: {
          type: "timestamp",
          notNull: true,
          description:
            "the first cycle's due time: every copy is placed from it, so a daylight-saving change never sticks",
        },
        next_at: { type: "timestamp", description: "the next copy's due time; NULL: ended" },
        created_by: { type: "text", description: "users.id" },
        created_at: { type: "timestamp", notNull: true },
        updated_at: { type: "timestamp", notNull: true },
      },
      primaryKey: ["workspace_id", "item_key"],
      indexes: [{ name: "repeats_next", columns: ["next_at"] }],
    },
  },
  {
    addColumn: {
      table: "plan_items",
      name: "repeat_of",
      column: {
        type: "text",
        description: "the source item (its key) a repeat copy was made from; NULL: not a copy",
      },
    },
  },
  {
    addColumn: {
      table: "drafts",
      name: "repeat_of",
      column: {
        type: "text",
        description: "the source item (its key) a repeat copy was made from; NULL: not a copy",
      },
    },
  },
];
