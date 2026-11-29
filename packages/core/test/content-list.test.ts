import { describe, expect, it } from "vitest";
import { itemStatus } from "../src/content-list";
import type { Approval } from "../src/formats/approved";

const NOW = 1_800_000_000;
const approval = (dueAt: number | null) => ({ dueAt }) as Approval;
const item = (o: Partial<Parameters<typeof itemStatus>[0]> = {}) => ({
  posted: false,
  jobFailed: false,
  hold: false,
  dueAt: NOW + 3600,
  approval: undefined,
  ...o,
});

describe("itemStatus", () => {
  it("each item gets one status", () => {
    expect(itemStatus(item({ hold: true }), NOW)).toBe("held");
    expect(itemStatus(item({ jobFailed: true, dueAt: NOW - 60, hold: true }), NOW)).toBe("failed");
    expect(itemStatus(item({ dueAt: NOW - 60, approval: approval(NOW - 60) }), NOW)).toBe("missed");
    expect(itemStatus(item({ hold: true, dueAt: NOW - 60 }), NOW)).toBe("held");
    expect(itemStatus(item({ approval: approval(NOW + 60) }), NOW)).toBe("needs_approval");
    expect(itemStatus(item({ approval: approval(null) }), NOW)).toBe("needs_approval");
    expect(itemStatus(item(), NOW)).toBe("needs_approval");
    expect(itemStatus(item({ approval: approval(NOW + 3600) }), NOW)).toBe("approved");
    expect(itemStatus(item({ posted: true, jobFailed: true, hold: true, dueAt: NOW - 60 }), NOW)).toBe("posted");
  });
});
