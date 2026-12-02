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
      current.agents.push(value.toLowerCase());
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
  const specific = groups.filter((g) => g.agents.some((a) => a !== '*' && token.includes(a)));
  const chosen = specific.length ? specific : groups.filter((g) => g.agents.includes('*'));
  return { rules: chosen.flatMap((g) => g.rules), contentSignals };
}

function patternToRegExp(pattern: string): RegExp {
  const anchored = pattern.endsWith('$');
  const body = anchored ? pattern.slice(0, -1) : pattern;
  const escaped = body.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*');
  return new RegExp('^' + escaped + (anchored ? '$' : ''));
}

/** `pathAndQuery` is the URL path plus query string, for example "/design/landing-page". */
export function isAllowed(rules: RobotsRules, pathAndQuery: string): boolean {
  let best: { allow: boolean; length: number } | undefined;
  for (const rule of rules.rules) {
    if (!rule.pattern) continue;
    if (!patternToRegExp(rule.pattern).test(pathAndQuery)) continue;
    const length = rule.pattern.length;
    if (!best || length > best.length || (length === best.length && rule.allow)) {
      best = { allow: rule.allow, length };
    }
  }
  return best ? best.allow : true;
}
