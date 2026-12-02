/** Minimal robots.txt evaluation (RFC 9309 matching: longest rule wins, allow wins ties). */

interface Rule {
  allow: boolean;
  pattern: string;
}

export interface RobotsRules {
  rules: Rule[];
  contentSignals: Record<string, string>;
}

export const ROBOTS_PRODUCT_TOKEN = 'design-scout-mcp';

export function parseRobots(text: string, productToken = ROBOTS_PRODUCT_TOKEN): RobotsRules {
  interface Group {
    agents: string[];
    rules: Rule[];
  }
  const groups: Group[] = [];
  let current: Group | undefined;
  let lastWasAgent = false;
  const contentSignals: Record<string, string> = {};

  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/#.*$/, '').trim();
    if (!line) continue;
    const idx = line.indexOf(':');
    if (idx < 0) continue;
    const field = line.slice(0, idx).trim().toLowerCase();
    const value = line.slice(idx + 1).trim();
    if (field === 'user-agent') {
      if (!current || !lastWasAgent) {
        current = { agents: [], rules: [] };
        groups.push(current);
      }
      // An empty user-agent line names nobody and is ignored.
      if (value) current.agents.push(value.toLowerCase());
      lastWasAgent = true;
      continue;
    }
    lastWasAgent = false;
    if (field === 'allow' || field === 'disallow') {
      current?.rules.push({ allow: field === 'allow', pattern: value });
    } else if (field === 'content-signal') {
      for (const part of value.split(',')) {
        const [k, v] = part.split('=').map((s) => s.trim());
        if (k && v && current?.agents.includes('*')) contentSignals[k] = v;
      }
    }
  }

  const token = productToken.toLowerCase();
  // Exact product-token match: "design" must not match "design-scout-mcp".
  const specific = groups.filter((g) => g.agents.includes(token));
  const chosen = specific.length ? specific : groups.filter((g) => g.agents.includes('*'));
  return { rules: chosen.flatMap((g) => g.rules), contentSignals };
}

/** Uppercases percent escapes, decodes unreserved characters and makes sure the path starts with "/". */
export function normalizePath(path: string, isPattern = false): string {
  const fixed = path.replace(/%([0-9a-fA-F]{2})/g, (_m, hex: string) => {
    const ch = String.fromCharCode(parseInt(hex, 16));
    return /[A-Za-z0-9\-._~]/.test(ch) ? ch : `%${hex.toUpperCase()}`;
  });
  return isPattern || fixed.startsWith('/') ? fixed : `/${fixed}`;
}

/**
 * Matches a robots.txt pattern ("*" is any run of characters, a trailing "$" anchors the end) without a
 * regular expression, so a hostile pattern such as "*a*a*a*a*b" cannot make the match take exponential time.
 */
export function matchesPattern(pattern: string, path: string): boolean {
  const anchored = pattern.endsWith('$');
  const parts = (anchored ? pattern.slice(0, -1) : pattern).split('*');
  const first = parts[0] as string;
  if (parts.length === 1) return anchored ? path === first : path.startsWith(first);
  if (!path.startsWith(first)) return false;
  let pos = first.length;
  for (const part of parts.slice(1, -1)) {
    const at = path.indexOf(part, pos);
    if (at < 0) return false;
    pos = at + part.length;
  }
  const last = parts[parts.length - 1] as string;
  if (anchored) return path.length - last.length >= pos && path.endsWith(last);
  return path.indexOf(last, pos) >= 0;
}

/** `pathAndQuery` is the URL path plus query string, for example "/design/landing-page". */
export function isAllowed(rules: RobotsRules, rawPathAndQuery: string): boolean {
  const pathAndQuery = normalizePath(rawPathAndQuery);
  let best: { allow: boolean; length: number } | undefined;
  for (const rule of rules.rules) {
    if (!rule.pattern) continue;
    if (!matchesPattern(normalizePath(rule.pattern, true), pathAndQuery)) continue;
    const length = rule.pattern.length;
    if (!best || length > best.length || (length === best.length && rule.allow)) {
      best = { allow: rule.allow, length };
    }
  }
  return best ? best.allow : true;
}
