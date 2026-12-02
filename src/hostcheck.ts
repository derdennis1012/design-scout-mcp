import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import { SourceError, type Context } from './types.js';

function v4Private(ip: string): boolean {
  const [a, b, c] = ip.split('.').map(Number) as [number, number, number, number];
  return (
    a === 0 ||
    a === 10 ||
    a === 127 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 0 && c === 0) ||
    (a === 192 && b === 168) ||
    (a === 198 && (b === 18 || b === 19)) ||
    a >= 224
  );
}

/** Expands an IPv6 address to its eight 16-bit groups. */
function groups(ip: string): number[] {
  let text = ip.toLowerCase().split('%')[0] as string;
  const tail = /(\d+\.\d+\.\d+\.\d+)$/.exec(text)?.[1];
  if (tail) {
    const [a, b, c, d] = tail.split('.').map(Number) as [number, number, number, number];
    text = text.slice(0, -tail.length) + ((a << 8) | b).toString(16) + ':' + ((c << 8) | d).toString(16);
  }
  const [head, rest] = text.split('::');
  const left = head ? head.split(':') : [];
  const right = rest ? rest.split(':') : [];
  const fill = text.includes('::') ? Array(8 - left.length - right.length).fill('0') : [];
  return [...left, ...fill, ...right].map((g) => parseInt(g || '0', 16));
}

/** True for loopback, private, link-local, unique-local, multicast, unspecified and other non-public addresses (IPv4 and IPv6). */
export function isNonPublicIp(ip: string): boolean {
  const kind = isIP(ip);
  if (kind === 4) return v4Private(ip);
  if (kind !== 6) return true;
  const g = groups(ip);
  const v4 = `${(g[6]! >> 8) & 255}.${g[6]! & 255}.${(g[7]! >> 8) & 255}.${g[7]! & 255}`;
  const head = g.slice(0, 6);
  // ::, ::1, IPv4-mapped (::ffff:a.b.c.d), IPv4-compatible and NAT64 (64:ff9b::/96) forms follow the embedded IPv4 address.
  if (head.slice(0, 5).every((x) => x === 0) && (head[5] === 0xffff || head[5] === 0)) return g[6] === 0 && g[7]! <= 1 ? true : v4Private(v4);
  if (g[0] === 0x64 && g[1] === 0xff9b && head.slice(2).every((x) => x === 0)) return v4Private(v4);
  return (
    (g[0]! & 0xfe00) === 0xfc00 || // unique local fc00::/7
    (g[0]! & 0xffc0) === 0xfe80 || // link-local fe80::/10
    (g[0]! & 0xff00) === 0xff00 || // multicast
    (g[0] === 0x2001 && g[1] === 0x0db8) // documentation
  );
}

export async function resolveAll(host: string): Promise<string[]> {
  const bare = host.replace(/^\[|\]$/g, '');
  if (isIP(bare)) return [bare];
  return (await lookup(bare, { all: true })).map((a) => a.address);
}

/**
 * Third-party registry hosts come from a foreign list. Before one is fetched, every address it resolves
 * to must be public, so a registry entry cannot point this server at the local machine or the internal network.
 */
export async function assertPublicHost(ctx: Pick<Context, 'resolveHost'>, host: string): Promise<void> {
  const name = host.replace(/:\d+$/, '');
  let addresses: string[];
  try {
    addresses = await (ctx.resolveHost ?? resolveAll)(name);
  } catch (err) {
    throw new SourceError(`could not resolve ${name}: ${err instanceof Error ? err.message : String(err)}`);
  }
  if (!addresses.length || addresses.some(isNonPublicIp)) {
    throw new SourceError(`${name} resolves to a private, loopback or link-local address; not fetching it`);
  }
}
