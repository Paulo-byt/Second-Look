import { BlockList, isIP } from "node:net";

/**
 * SSRF guard: which IP addresses a tool may connect to. Only public unicast
 * addresses pass. Checked on every DNS answer and every redirect hop.
 */
const v4Blocked = new BlockList();
for (const [net, prefix] of [
  ["0.0.0.0", 8], // "this network"
  ["10.0.0.0", 8], // private
  ["100.64.0.0", 10], // carrier-grade NAT
  ["127.0.0.0", 8], // loopback
  ["169.254.0.0", 16], // link-local, incl. cloud metadata 169.254.169.254
  ["172.16.0.0", 12], // private
  ["192.0.0.0", 24], // IETF protocol assignments
  ["192.0.2.0", 24], // documentation
  ["192.88.99.0", 24], // 6to4 relay
  ["192.168.0.0", 16], // private
  ["198.18.0.0", 15], // benchmarking
  ["198.51.100.0", 24], // documentation
  ["203.0.113.0", 24], // documentation
  ["224.0.0.0", 4], // multicast
  ["240.0.0.0", 4], // reserved + broadcast
] as const) {
  v4Blocked.addSubnet(net, prefix, "ipv4");
}

/** IPv6: only global unicast (2000::/3) is public, minus the special blocks inside it. */
const v6Global = new BlockList();
v6Global.addSubnet("2000::", 3, "ipv6");
const v6Blocked = new BlockList();
for (const [net, prefix] of [
  ["2001::", 23], // IETF protocol assignments (incl. Teredo 2001::/32)
  ["2001:db8::", 32], // documentation
  ["2002::", 16], // 6to4: can embed a private IPv4 address
  ["3fff::", 20], // documentation
] as const) {
  v6Blocked.addSubnet(net, prefix, "ipv6");
}

/** true only for a public unicast IPv4/IPv6 address. Anything unparseable is not public. */
export function isPublicIp(address: string): boolean {
  const ip = address.replace(/^\[|\]$/g, "").split("%")[0];
  const family = isIP(ip);
  if (family === 4) return !v4Blocked.check(ip, "ipv4");
  if (family === 6) return v6Global.check(ip, "ipv6") && !v6Blocked.check(ip, "ipv6");
  return false;
}

export function isIpLiteral(host: string): boolean {
  return isIP(host.replace(/^\[|\]$/g, "")) !== 0;
}
