/**
 * SSRF-guarded outbound fetch (specs/07-security-and-testing.md section 5).
 * All eleven rules: scheme allowlist, no credentials, resolve every address and
 * block loopback/private/link-local/CGNAT/multicast/metadata (including IPv4 and
 * IPv6 mapped forms), connect to a pinned IP with the Host header preserved,
 * re-validate every redirect hop (max 3), timeout, byte cap, content-type
 * allowlist, no cookies/Authorization/proxy/Range.
 */
import dns from "node:dns/promises";
import http from "node:http";
import https from "node:https";
import net from "node:net";
import { ApiError } from "../http/errors.js";

export const IMAGE_CONTENT_TYPES: readonly string[] = ["image/png", "image/jpeg", "image/webp", "image/gif"];

function ipv4ToInt(ip: string): number | null {
  const parts = ip.split(".");
  if (parts.length !== 4) return null;
  let value = 0;
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) return null;
    const octet = Number(part);
    if (octet > 255) return null;
    value = value * 256 + octet;
  }
  return value;
}

function inRange(value: number, cidrBase: string, bits: number): boolean {
  const base = ipv4ToInt(cidrBase);
  if (base === null) return false;
  const mask = bits === 0 ? 0 : Number((0xffffffffn << BigInt(32 - bits)) & 0xffffffffn);
  return (value & mask) >>> 0 === (base & mask) >>> 0;
}

function ipv4FromGroups(high: number, low: number): string {
  return `${(high >>> 8) & 0xff}.${high & 0xff}.${(low >>> 8) & 0xff}.${low & 0xff}`;
}

/** Expand any textual IPv6 address (including dotted-quad tails) into eight 16-bit groups. */
function ipv6Groups(raw: string): number[] | null {
  let text = raw;
  if (!net.isIPv6(text)) return null;
  const zone = text.indexOf("%");
  if (zone >= 0) text = text.slice(0, zone);
  const lastColon = text.lastIndexOf(":");
  const tail = lastColon >= 0 ? text.slice(lastColon + 1) : "";
  if (tail.includes(".")) {
    const value = ipv4ToInt(tail);
    if (value === null) return null;
    const hi = ((value >>> 16) & 0xffff).toString(16);
    const lo = (value & 0xffff).toString(16);
    text = `${text.slice(0, lastColon + 1)}${hi}:${lo}`;
  }
  const halves = text.split("::");
  if (halves.length > 2) return null;
  const parsePart = (part: string): number[] | null => {
    if (part === "") return [];
    const out: number[] = [];
    for (const piece of part.split(":")) {
      if (!/^[0-9a-f]{1,4}$/.test(piece)) return null;
      out.push(Number.parseInt(piece, 16));
    }
    return out;
  };
  const head = parsePart(halves[0] ?? "");
  const tailGroups = halves.length === 2 ? parsePart(halves[1] ?? "") : [];
  if (head === null || tailGroups === null) return null;
  if (halves.length === 1) return head.length === 8 ? head : null;
  const fill = 8 - head.length - tailGroups.length;
  if (fill < 1) return null;
  return [...head, ...new Array<number>(fill).fill(0), ...tailGroups];
}

function isBlockedIpv4(value: number): boolean {
  if (inRange(value, "0.0.0.0", 8)) return true;
  if (inRange(value, "127.0.0.0", 8)) return true;
  if (inRange(value, "10.0.0.0", 8)) return true;
  if (inRange(value, "172.16.0.0", 12)) return true;
  if (inRange(value, "192.168.0.0", 16)) return true;
  if (inRange(value, "169.254.0.0", 16)) return true;
  if (inRange(value, "100.64.0.0", 10)) return true;
  if (inRange(value, "224.0.0.0", 4)) return true;
  if (inRange(value, "240.0.0.0", 4)) return true;
  return false;
}

/** Pure address classifier. Returns a reason code when the address is blocked. */
export function blockReasonForAddress(ip: string): string | null {
  const normalized = ip.trim().toLowerCase().replace(/^\[|\]$/g, "");

  if (net.isIPv4(normalized)) {
    const value = ipv4ToInt(normalized);
    if (value === null) return "address";
    return isBlockedIpv4(value) ? "address" : null;
  }

  if (net.isIPv6(normalized)) {
    const g = ipv6Groups(normalized);
    if (g === null) return "address";
    // :: and ::1 (unspecified / loopback)
    if (g.every((value) => value === 0)) return "address";
    if (g.slice(0, 7).every((value) => value === 0) && g[7] === 1) return "address";
    // IPv4-mapped ::ffff:0:0/96 (both ::ffff:7f00:1 and ::ffff:127.0.0.1 forms)
    if (g.slice(0, 5).every((value) => value === 0) && g[5] === 0xffff) {
      return isBlockedIpv4(((g[6] as number) << 16) | (g[7] as number)) ? "address" : null;
    }
    // IPv4-compatible ::/96 (deprecated, still routable on some stacks)
    if (g.slice(0, 6).every((value) => value === 0)) {
      return isBlockedIpv4(((g[6] as number) << 16) | (g[7] as number)) ? "address" : null;
    }
    // IPv4-translated ::ffff:0:0:0/96
    if (g.slice(0, 4).every((value) => value === 0) && g[4] === 0xffff && g[5] === 0) {
      return isBlockedIpv4(((g[6] as number) << 16) | (g[7] as number)) ? "address" : null;
    }
    // NAT64 64:ff9b::/96 and local-use 64:ff9b:1::/48
    if (g[0] === 0x0064 && g[1] === 0xff9b) {
      if (g.slice(2, 6).every((value) => value === 0)) {
        return isBlockedIpv4(((g[6] as number) << 16) | (g[7] as number)) ? "address" : null;
      }
      return "address";
    }
    // 6to4 2002::/16 embeds an IPv4 address in groups 1 and 2.
    if (g[0] === 0x2002) {
      const embedded = ipv4FromGroups(g[1] as number, g[2] as number);
      const value = ipv4ToInt(embedded);
      if (value !== null && isBlockedIpv4(value)) return "address";
    }
    // Teredo 2001:0000::/32
    if (g[0] === 0x2001 && g[1] === 0x0000) return "address";
    // Unique local fc00::/7
    if (((g[0] as number) & 0xfe00) === 0xfc00) return "address";
    // Link-local fe80::/10 and deprecated site-local fec0::/10
    if (((g[0] as number) & 0xffc0) === 0xfe80) return "address";
    if (((g[0] as number) & 0xffc0) === 0xfec0) return "address";
    // Multicast ff00::/8
    if (((g[0] as number) & 0xff00) === 0xff00) return "address";
    // AWS IMDSv2 IPv6 endpoint fd00:ec2::254
    if (g[0] === 0xfd00 && g[1] === 0x0ec2 && g[2] === 0 && g[3] === 0 && g[4] === 0 && g[5] === 0 && g[6] === 0 && g[7] === 0x0254) {
      return "address";
    }
    return null;
  }

  return "address";
}

export function parseGuardedUrl(raw: string): URL {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new ApiError("ssrf_blocked", "url is not parsable", { reason: "scheme" });
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new ApiError("ssrf_blocked", "only http and https are allowed", { reason: "scheme" });
  }
  if (url.username !== "" || url.password !== "") {
    throw new ApiError("ssrf_blocked", "credentials are not allowed in the url", { reason: "credentials" });
  }
  if (url.hostname === "") {
    throw new ApiError("ssrf_blocked", "url has no host", { reason: "scheme" });
  }
  return url;
}

export type HostResolver = (hostname: string) => Promise<string[]>;

export const defaultResolver: HostResolver = async (hostname: string) => {
  if (net.isIP(hostname) !== 0) return [hostname];
  const records = await dns.lookup(hostname, { all: true, verbatim: true });
  return records.map((record) => record.address);
};

export async function assertHostAllowed(hostname: string, resolver: HostResolver = defaultResolver): Promise<string[]> {
  let addresses: string[];
  try {
    addresses = await resolver(hostname);
  } catch {
    throw new ApiError("ssrf_blocked", "host could not be resolved", { reason: "address" });
  }
  if (addresses.length === 0) {
    throw new ApiError("ssrf_blocked", "host resolved to no address", { reason: "address" });
  }
  for (const address of addresses) {
    const reason = blockReasonForAddress(address);
    if (reason !== null) {
      throw new ApiError("ssrf_blocked", "resolved address is blocked", { reason });
    }
  }
  return addresses;
}

export interface GuardedFetchOptions {
  timeoutMs: number;
  maxBytes: number;
  maxRedirects?: number;
  allowedContentTypes?: readonly string[] | null;
  resolveHost?: HostResolver;
  userAgent?: string;
  validateHop?: (url: URL) => void;
  /** test seam: perform a single request to an already validated url + pinned ip */
  requestOnce?: (url: URL, pinnedIp: string, timeoutMs: number, maxBytes: number) => Promise<SingleResponse>;
}

export interface SingleResponse {
  status: number;
  headers: Record<string, string | string[] | undefined>;
  body: Uint8Array;
}

function headerString(headers: Record<string, string | string[] | undefined>, name: string): string | null {
  const value = headers[name.toLowerCase()] ?? headers[name];
  if (Array.isArray(value)) return value[0] ?? null;
  return typeof value === "string" ? value : null;
}

function defaultRequestOnce(url: URL, pinnedIp: string, timeoutMs: number, maxBytes: number, userAgent = "3d-control-plane"): Promise<SingleResponse> {
  const isHttps = url.protocol === "https:";
  const mod = isHttps ? https : http;
  const hostname = url.hostname.replace(/^\[|\]$/g, "");
  return new Promise<SingleResponse>((resolve, reject) => {
    const request = mod.request(
      {
        host: pinnedIp,
        family: net.isIPv6(pinnedIp) ? 6 : 4,
        port: url.port === "" ? (isHttps ? 443 : 80) : Number(url.port),
        path: `${url.pathname}${url.search}`,
        method: "GET",
        headers: {
          Host: url.host,
          Accept: "*/*",
          "User-Agent": userAgent,
          Connection: "close",
        },
        servername: net.isIP(hostname) === 0 ? hostname : undefined,
        timeout: timeoutMs,
      },
      (response) => {
        const chunks: Buffer[] = [];
        let size = 0;
        response.on("data", (chunk: Buffer) => {
          size += chunk.length;
          if (size > maxBytes) {
            request.destroy();
            reject(new ApiError("payload_too_large", "response body exceeded the byte cap", { reason: "too_large" }));
            return;
          }
          chunks.push(chunk);
        });
        response.on("end", () => {
          resolve({
            status: response.statusCode ?? 0,
            headers: response.headers as Record<string, string | string[] | undefined>,
            body: Buffer.concat(chunks),
          });
        });
        response.on("error", (err) => reject(err));
      },
    );
    request.on("timeout", () => {
      request.destroy();
      reject(new ApiError("timeout", "outbound fetch timed out", { reason: "timeout" }));
    });
    request.on("error", (err) => reject(err));
    request.end();
  });
}

export interface GuardedFetchResult {
  finalUrl: string;
  contentType: string | null;
  body: Uint8Array;
  status: number;
}

export async function fetchGuarded(rawUrl: string, options: GuardedFetchOptions): Promise<GuardedFetchResult> {
  const maxRedirects = options.maxRedirects ?? 3;
  const resolver = options.resolveHost ?? defaultResolver;
  const requestOnce = options.requestOnce ?? ((u: URL, ip: string, t: number, m: number) => defaultRequestOnce(u, ip, t, m, options.userAgent));
  let current = parseGuardedUrl(rawUrl);
  options.validateHop?.(current);

  for (let hop = 0; hop <= maxRedirects; hop += 1) {
    const hostname = current.hostname.replace(/^\[|\]$/g, "");
    const addresses = await assertHostAllowed(hostname, resolver);
    const pinnedIp = addresses[0] as string;
    const response = await requestOnce(current, pinnedIp, options.timeoutMs, options.maxBytes);

    if (response.status >= 300 && response.status < 400) {
      const location = headerString(response.headers, "location");
      if (location === null) {
        throw new ApiError("ssrf_blocked", "redirect without a location header", { reason: "redirect" });
      }
      if (hop === maxRedirects) {
        throw new ApiError("ssrf_blocked", "too many redirects", { reason: "redirect" });
      }
      let next: URL;
      try {
        next = new URL(location, current);
      } catch {
        throw new ApiError("ssrf_blocked", "redirect target is not parsable", { reason: "redirect" });
      }
      try {
        current = parseGuardedUrl(next.toString());
      options.validateHop?.(current);
      } catch (err) {
        if (err instanceof ApiError) {
          throw new ApiError("ssrf_blocked", "redirect target is blocked", { reason: "redirect" });
        }
        throw err;
      }
      continue;
    }

    const contentTypeRaw = headerString(response.headers, "content-type");
    const contentType = contentTypeRaw === null ? null : (contentTypeRaw.split(";")[0] ?? "").trim().toLowerCase();
    if (options.allowedContentTypes && options.allowedContentTypes.length > 0) {
      if (contentType === null || !options.allowedContentTypes.includes(contentType)) {
        throw new ApiError("unsupported_media_type", "response content-type is not allowed", {
          allowed: options.allowedContentTypes,
        });
      }
    }
    if (response.status < 200 || response.status >= 300) {
      throw new ApiError("bad_request", "outbound fetch returned a non-2xx status", { status: response.status });
    }
    if (response.body.byteLength > options.maxBytes) {
      throw new ApiError("payload_too_large", "response body exceeded the byte cap", { reason: "too_large" });
    }
    return { finalUrl: current.toString(), contentType, body: response.body, status: response.status };
  }

  throw new ApiError("ssrf_blocked", "too many redirects", { reason: "redirect" });
}

/** Magic-byte validation (specs/07 section 5 rule 9). Returns the detected mime or null. */
export function sniffImageMime(bytes: Uint8Array): string | null {
  if (bytes.length >= 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) {
    return "image/png";
  }
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  if (bytes.length >= 6) {
    const header = Buffer.from(bytes.subarray(0, 6)).toString("latin1");
    if (header === "GIF87a" || header === "GIF89a") return "image/gif";
  }
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return "image/webp";
  }
  return null;
}