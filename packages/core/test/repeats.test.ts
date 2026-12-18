import { describe, expect, it } from "vitest";
import { zoneStamp, zoneToUnix } from "../src/formats/time";
import { nextRepeat } from "../src/repeats";

const berlin = (d: string, t: string) => zoneToUnix(d, t, "Europe/Berlin")!;

describe("nextRepeat", () => {
  it("steps by the cycle and keeps the local wall time across a daylight-saving change", () => {
    const from = berlin("2026-03-22", "18:00"); // a Sunday, the week before the clocks go forward
    const next = nextRepeat(from, 7, "Europe/Berlin", from);
    expect(zoneStamp(next, "Europe/Berlin")).toBe("2026-03-29 18:00");
    expect(next - from).toBe(7 * 86400 - 3600); // an hour shorter, the same 18:00
    expect(zoneStamp(nextRepeat(from, 14, "Europe/Berlin", from), "Europe/Berlin")).toBe("2026-04-05 18:00");
  });

  it("places each occurrence from the first cycle, so a skipped hour doesn't stick", () => {
    const from = berlin("2026-03-22", "02:30");
    const dst = nextRepeat(from, 7, "Europe/Berlin", from); // 2026-03-29 02:30 doesn't exist: shifted
    const later = nextRepeat(from, 7, "Europe/Berlin", dst);
    expect(zoneStamp(later, "Europe/Berlin")).toBe("2026-04-05 02:30");
  });

  it("skips the occurrences up to `after`", () => {
    const from = berlin("2026-06-01", "09:30");
    const after = berlin("2026-06-20", "00:00");
    expect(zoneStamp(nextRepeat(from, 7, "Europe/Berlin", after), "Europe/Berlin")).toBe("2026-06-22 09:30");
  });
});
