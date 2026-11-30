// Addresses a workspace admin can make the server send requests to (a bucket's endpoint, an ntfy topic) and then hear
// how they went: only public names over https, so the server can't be pointed at its own private network.

/** Names only a private network resolves (or this machine). */
const PRIVATE_NAME = /(^|\.)(localhost|local|internal|lan|localdomain|home\.arpa)$/;

/** Why the server mustn't send a workspace's requests to this address, or null. Not an IP address (the URL parser
 *  writes every IPv4 form as dotted quads, IPv6 in brackets), not localhost, not a one-label or private network's
 *  name. */
export function publicHostProblem(u: URL): "https" | "ip" | "private" | null {
  const host = u.hostname.toLowerCase().replace(/\.$/, "");
  if (u.protocol !== "https:") return "https";
  if (host.startsWith("[") || /^\d+(\.\d+){3}$/.test(host)) return "ip";
  if (!host.includes(".") || PRIVATE_NAME.test(host)) return "private";
  return null;
}
