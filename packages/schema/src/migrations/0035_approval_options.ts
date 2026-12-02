// The post options an approval covered (Instagram's location and cover frame): changing them afterwards must not
// change what goes out without a new approval.
import type { Step } from "../migrate";

export const steps: Step[] = [
  {
    addColumn: {
      table: "approvals",
      name: "options_sha",
      column: {
        type: "text",
        description:
          "sha256 of the approved location and cover frame (canonical JSON); NULL: approved before this was kept",
      },
    },
  },
];
