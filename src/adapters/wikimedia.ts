import { activeStatus } from '../adapter.js';
import type { Adapter, InspirationItem } from '../types.js';
import { SourceError } from '../types.js';
import { TRANSIENT_HINT, ccFlags, createSerial, obj, str, stripHtml, truncate } from '../util.js';

const API = 'https://commons.wikimedia.org/w/api.php';
/** Wikimedia API etiquette: serial requests and a pause between them. */
const MIN_INTERVAL_MS = 1000;
const serial = createSerial();

/** Error codes that mean "busy right now" and come with HTTP 200: replica lag (maxlag) and an overloaded search cluster. */
const BUSY_CODES = new Set(['maxlag', 'cirrussearch-too-busy-error']);

function busyCode(text: string): string | undefined {
  // Cheap pre-check so normal answers are not parsed twice.
  if (!text.includes('"error"')) return undefined;
  try {
    const code = str(obj(obj(JSON.parse(text)).error).code);
    return code && BUSY_CODES.has(code) ? code : undefined;
  } catch {
    return undefined; // not JSON: the normal error path reports it
  }
}

function meta(ext: Record<string, unknown>, key: string): string | undefined {
  return stripHtml(str(obj(ext[key]).value));
}

export function mapPage(raw: unknown): InspirationItem | undefined {
  const page = obj(raw);
  const info = obj(Array.isArray(page.imageinfo) ? page.imageinfo[0] : undefined);
  const ext = obj(info.extmetadata);
  const landing = str(info.descriptionurl);
  if (!landing) return undefined;
  const file = (str(page.title) ?? '').replace(/^File:/, '');
  const title = meta(ext, 'ObjectName') ?? file.replace(/\.[a-z0-9]+$/i, '');
  const artist = meta(ext, 'Artist');
  const license = meta(ext, 'LicenseShortName') ?? 'license not stated';
  const licenseUrl = meta(ext, 'LicenseUrl');
  const required = meta(ext, 'AttributionRequired')?.toLowerCase() === 'true';
  const nonFree = meta(ext, 'NonFree')?.toLowerCase() === 'true';
  const restrictions = meta(ext, 'Restrictions');
  const attribution =
    `"${title}"${artist ? ` by ${artist}` : ''}, ${license}${licenseUrl ? ` (${licenseUrl})` : ''}, via Wikimedia Commons (${landing}).` +
    (required ? ' Attribution is required by the license.' : '') +
    (nonFree ? ' Marked as non-free: use is restricted.' : '') +
    (restrictions ? ` Restrictions: ${restrictions}.` : '');
  return {
    source: 'wikimedia',
    kind: 'images',
    id: str(page.title),
    title,
    url: landing,
    image_url: str(info.url),
    thumbnail_url: str(info.thumburl),
    attribution,
    license: {
      name: license,
      ...(licenseUrl ? { url: licenseUrl } : {}),
      // Commons only hosts free files, so the license decides unless a file carries the non-free flag or an NC term.
      commercial_use: license === 'license not stated' ? 'unknown' : !(nonFree || ccFlags(license).nonCommercial),
      attribution_required: required,
    },
    tags: [...(required ? ['attribution-required'] : []), ...(nonFree ? ['non-free'] : [])],
    description: truncate(meta(ext, 'ImageDescription')),
    extra: { license, license_url: licenseUrl, artist, attribution_required: required, non_free: nonFree, usage_terms: meta(ext, 'UsageTerms'), credit: meta(ext, 'Credit') },
  };
}

export const wikimedia: Adapter = {
  id: 'wikimedia',
  name: 'Wikimedia Commons',
  kinds: ['images'],
  access: 'keyless',
  accessNote:
    'MediaWiki Action API of Wikimedia Commons (no key). Follows the Wikimedia API etiquette: descriptive user agent with the repository URL, one request at a time, one per second, maxlag. Robots.txt disallows /w/ for crawlers; the API is the documented way to access Commons programmatically.',
  envVars: [],
  docs: 'https://commons.wikimedia.org/w/api.php',
  terms: 'https://foundation.wikimedia.org/wiki/Policy:Terms_of_Use',
  license: 'Files carry individual licenses (CC BY, CC BY-SA, CC0, public domain and others). Artist and license are returned with a ready attribution; AttributionRequired and non-free flags are evaluated. HTML in the Artist field is removed.',
  rateLimits: 'Wikimedia robot policy: at most one request at a time (enforced) and one per second; maxlag=5 is sent. Answers with 429 report Retry-After. Busy answers (maxlag, cirrussearch-too-busy-error) are retried twice with backoff, then reported as temporarily unavailable.',
  status() {
    return activeStatus(this);
  },
  async search(params, ctx) {
    const url = new URL(API);
    const q = new URLSearchParams({
      action: 'query',
      format: 'json',
      formatversion: '2',
      generator: 'search',
      gsrsearch: `${params.query} filetype:bitmap|drawing`,
      gsrnamespace: '6',
      gsrlimit: String(Math.min(params.limit, 50)),
      prop: 'imageinfo',
      iiprop: 'url|extmetadata',
      iiurlwidth: '300',
      maxlag: '5',
    });
    url.search = q.toString();
    const body = obj(await serial(() => ctx.http.getJson(url.toString(), { minIntervalMs: MIN_INTERVAL_MS, isBusy: (text) => busyCode(text) !== undefined })));
    const error = obj(body.error);
    const code = str(error.code);
    if (code && BUSY_CODES.has(code)) throw new SourceError(`Wikimedia Commons is busy (${code}). ${TRANSIENT_HINT}`, undefined, undefined, true);
    if (code) throw new SourceError(`Wikimedia Commons: ${str(error.code)}: ${str(error.info) ?? ''}`.trim());
    const pages = obj(body.query).pages;
    if (!Array.isArray(pages)) return [];
    return (pages as unknown[])
      .sort((a, b) => Number(obj(a).index ?? 0) - Number(obj(b).index ?? 0))
      .map(mapPage)
      .filter((i): i is InspirationItem => Boolean(i))
      .slice(0, params.limit);
  },
};
