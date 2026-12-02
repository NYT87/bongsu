import { describe, expect, it } from "vitest";
import { clientIp } from "../src/client-ip";

describe("clientIp", () => {
  it("takes a direct client's own address, whatever it claims", () => {
    expect(clientIp("203.0.113.9", "198.51.100.1")).toBe("203.0.113.9");
    expect(clientIp("::ffff:203.0.113.9", null)).toBe("203.0.113.9");
  });

  it("takes the address a local proxy added last", () => {
    expect(clientIp("172.18.0.3", "198.51.100.1, 203.0.113.9")).toBe("203.0.113.9");
    expect(clientIp("::1", "203.0.113.9")).toBe("203.0.113.9");
    expect(clientIp("::ffff:127.0.0.1", null)).toBe("127.0.0.1");
  });
});
