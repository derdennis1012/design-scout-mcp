// Cleaning for third-party data that ends up in the page: SVG markup from Iconify and Simple Icons, font family names
// and links. Used at build time (scripts/fragments.mjs) and in the browser (playground.js), tested by
// scripts/sanitize.test.mjs. Everything here is an allowlist: what is not listed is dropped.

const ELEMENTS = new Set([
  'svg', 'g', 'path', 'circle', 'ellipse', 'line', 'polyline', 'polygon', 'rect', 'defs', 'clipPath', 'mask',
  'linearGradient', 'radialGradient', 'stop',
]);
const ATTRS = new Set([
  'xmlns', 'viewBox', 'width', 'height', 'd', 'fill', 'fill-rule', 'fill-opacity', 'clip-rule', 'clip-path', 'mask',
  'stroke', 'stroke-width', 'stroke-linecap', 'stroke-linejoin', 'stroke-miterlimit', 'stroke-dasharray',
  'stroke-dashoffset', 'stroke-opacity', 'opacity', 'transform', 'cx', 'cy', 'r', 'rx', 'ry', 'x', 'y', 'x1', 'y1',
  'x2', 'y2', 'points', 'id', 'offset', 'stop-color', 'stop-opacity', 'gradientUnits', 'gradientTransform',
  'maskUnits', 'maskContentUnits', 'clipPathUnits', 'color', 'pathLength', 'vector-effect', 'preserveAspectRatio',
  'xmlns:xlink', 'fx', 'fy', 'spreadMethod', 'shape-rendering',
]);
// Attribute values may reference ids in the same SVG (url(#a)) and otherwise only contain plain values. Ids get a
// prefix per SVG, so icons cannot collide with each other or with ids of the page. <use> is not allowed at all.
const URL_REF = /url\(\s*['"]?#([\w.-]+)['"]?\s*\)/g;
let svgCount = 0;
const XMLNS = new Set(['http://www.w3.org/2000/svg', 'http://www.w3.org/1999/xlink']);

const escAttr = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const decode = (s) => s.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (m, e) => {
  const k = e.toLowerCase();
  if (k[0] === '#') {
    const cp = k[1] === 'x' ? parseInt(k.slice(2), 16) : Number(k.slice(1));
    return !Number.isInteger(cp) || cp > 0x10ffff || (cp >= 0xd800 && cp <= 0xdfff) ? '\uFFFD' : String.fromCodePoint(cp);
  }
  return { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }[k];
});

function cleanValue(name, raw, prefix) {
  const v = decode(raw).trim();
  if (/[<>]/.test(v) || /[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(v)) return null;
  if (name === 'xmlns' || name === 'xmlns:xlink') return XMLNS.has(v) ? v : null;
  if (name === 'id') return /^[\w.-]{1,64}$/.test(v) ? `${prefix}${v}` : null;
  // Anything that looks like a link, an expression or a script after removing the local url(#id) references is refused.
  if (/[:\\(){};@]|expression|javascript/i.test(v.replace(URL_REF, ''))) return null;
  return v.replace(URL_REF, (_, id) => `url(#${prefix}${id})`);
}

const TOKEN = /<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>|<[!?][^>]*>|<\/\s*([A-Za-z][\w:.-]*)\s*>|<([A-Za-z][\w:.-]*)((?:\s+[^\s"'<>/=]+(?:\s*=\s*(?:"[^"]*"|'[^']*'))?)*)\s*(\/?)>|[^<]+/gy;
const ATTR = /([^\s"'<>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'))?/g;

/**
 * Rebuilds an SVG from allowed elements and attributes only. Returns '' if the input is not a single well-formed
 * <svg> element. Text, comments, processing instructions, <script>, <style>, <foreignObject>, event handlers and
 * external references are removed.
 */
export function sanitizeSvg(markup, extra = {}) {
  const src = String(markup ?? '').trim();
  if (!/^<svg[\s>/]/i.test(src) || src.length > 200000) return '';
  const prefix = `ds${++svgCount}-`;
  const out = [];
  const stack = [];
  let skip = 0; // depth inside a dropped element
  let rootClosed = false;
  TOKEN.lastIndex = 0;
  let m;
  let pos = 0;
  while (pos < src.length) {
    TOKEN.lastIndex = pos;
    m = TOKEN.exec(src);
    if (!m) return ''; // stray "<" or broken tag
    pos = TOKEN.lastIndex;
    const [tok, close, open, attrs, selfClose] = m;
    if (rootClosed) {
      if (tok.trim()) return '';
      continue;
    }
    if (close) {
      const name = stack.pop();
      if (name === undefined || name.tag !== close) return '';
      if (name.dropped) skip--;
      else out.push(`</${close}>`);
      if (!stack.length) rootClosed = true;
      continue;
    }
    if (open) {
      const allowed = !skip && ELEMENTS.has(open) && (stack.length > 0 || open === 'svg');
      if (!stack.length && open !== 'svg') return '';
      if (allowed) {
        const kept = [];
        if (!stack.length) for (const [k, v] of Object.entries(extra)) kept.push(`${k}="${escAttr(String(v))}"`);
        for (const [, name, dq, sq] of attrs.matchAll(ATTR)) {
          if (!ATTRS.has(name) || (dq ?? sq) === undefined) continue;
          if (!stack.length && name in extra) continue;
          const v = cleanValue(name, dq ?? sq, prefix);
          if (v !== null) kept.push(`${name}="${escAttr(v)}"`);
        }
        out.push(`<${open}${kept.length ? ' ' + kept.join(' ') : ''}${selfClose ? '/' : ''}>`);
      }
      if (!selfClose) {
        stack.push({ tag: open, dropped: !allowed });
        if (!allowed) skip++;
      } else if (!stack.length) rootClosed = true;
      continue;
    }
    // Text, comments, CDATA, doctype and processing instructions: whitespace is kept, everything else dropped.
    if (!skip && /^\s+$/.test(tok)) out.push(' ');
  }
  if (stack.length || !rootClosed) return '';
  return out.join('');
}

/** Font family names go into CSS (@font-face, font-family); anything outside this set is refused. */
export const safeFamily = (s) => (typeof s === 'string' && /^[A-Za-z0-9 .'-]{1,64}$/.test(s) ? s : null);
/** A family as a quoted CSS string; the apostrophe is the only character of the allowed set that needs escaping. */
export const cssFamily = (s) => {
  if (safeFamily(s) === null) throw new Error('cssFamily: family name outside the allowed characters');
  return `'${s.replace(/'/g, "\\'")}'`;
};

/** Fontsource ids and recorded file names end up in URLs and selectors. */
export const safeId = (s) => (typeof s === 'string' && /^[a-z0-9][a-z0-9.-]{0,80}$/.test(s) ? s : null);

/** Only absolute http(s) links are kept; returns the normalised URL or null. */
export function safeUrl(u) {
  if (typeof u !== 'string' || !u.trim()) return null;
  try {
    const url = new URL(u.trim());
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : null;
  } catch {
    return null;
  }
}

/** A CSS hex color or null. */
export const safeHex = (s) => (typeof s === 'string' && /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(s) ? s : null);
