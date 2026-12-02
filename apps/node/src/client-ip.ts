// The client's address for the per-client limits (passkey options), as Cloudflare's cf-connecting-ip gives it.
import { BlockList, isIPv6 } from "node:net";

// Where a reverse proxy on this host or its Docker network connects from (Caddy in docker-compose.yml)
const local = new BlockList();
for (const [net, bits] of [
  ["10.0.0.0", 8],
  ["172.16.0.0", 12],
  ["192.168.0.0", 16],
  ["127.0.0.0", 8],
] as const)
  local.addSubnet(net, bits, "ipv4");
local.addSubnet("fc00::", 7, "ipv6");
local.addAddress("::1", "ipv6");

/** The socket's address, or, when it is a local proxy's, the last address that proxy added to X-Forwarded-For. A
 *  client reaching the port directly from outside can't choose its own. */
export function clientIp(socket: string | undefined, forwardedFor: string | null): string {
  const addr = (socket ?? "").replace(/^::ffff:/, "");
  if (!addr || !local.check(addr, isIPv6(addr) ? "ipv6" : "ipv4")) return addr;
  return forwardedFor?.split(",").pop()?.trim() || addr;
}
