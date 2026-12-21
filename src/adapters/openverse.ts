import { activeStatus } from '../adapter.js';
import type { Adapter, InspirationItem } from '../types.js';
import { SourceError } from '../types.js';
import { ccFlags, ccLicense, obj, str, truncate } from '../util.js';

const API = 'https://api.openverse.org/v1/images/';
const MAX_ANON_PAGE_SIZE = 20;

export function mapImage(raw: unknown): InspirationItem | undefined {
  const r = obj(raw);
  const landing = str(r.foreign_landing_url);
  if (!landing) return undefined;
  const license = str(r.license);
  const version = str(r.license_version);
  const flags = ccFlags(license);
  const tags = Array.isArray(r.tags) ? r.tags.map((t) => str(obj(t).name)).filter((t): t is string => Boolean(t)) : [];
  const licenseLabel = license ? `${license.toUpperCase()}${version ? ` ${version}` : ''}` : 'license not stated';
  const warnings = [
    flags.nonCommercial ? 'NON-COMMERCIAL ONLY (NC)' : undefined,
    flags.noDerivatives ? 'NO DERIVATIVES (ND): do not modify or crop' : undefined,
  ].filter((w): w is string => Boolean(w));
  return {
    source: 'openverse',
    kind: 'images',
    id: str(r.id),
    title: str(r.title) ?? 'Untitled image',
    url: landing,
    image_url: str(r.url),
    thumbnail_url: str(r.thumbnail),
    attribution: `${str(r.attribution) ?? `Image by ${str(r.creator) ?? 'unknown'}, ${licenseLabel}`}${warnings.length ? ` Warning: ${warnings.join('; ')}.` : ''} Found through Openverse (https://openverse.org).`,
    license: ccLicense(license, version, str(r.license_url)),
    tags: [...tags.slice(0, 8), ...(flags.nonCommercial ? ['non-commercial'] : []), ...(flags.noDerivatives ? ['no-derivatives'] : [])],
    description: truncate(str(r.creator) ? `By ${str(r.creator)}` : undefined),
    extra: {
      license,
      license_version: version,
      license_url: str(r.license_url),
      provider: str(r.provider),
      creator: str(r.creator),
      creator_url: str(r.creator_url),
      commercial_use_ok: !flags.nonCommercial,
      derivatives_ok: !flags.noDerivatives,
      width: r.width,
      height: r.height,
    },
  };
}

export const openverse: Adapter = {
  filtersCommercialUpstream: true,
  id: 'openverse',
  name: 'Openverse',
  kinds: ['images'],
  access: 'keyless',
  accessNote:
    'Openverse API, anonymous access (no key). The API host disallows crawlers in robots.txt; this documented API is used as intended for programmatic access, with the anonymous page size limit.',
  envVars: [],
  docs: 'https://api.openverse.org/v1/',
  terms: 'https://docs.openverse.org/terms_of_service.html',
  license: 'Openverse only indexes openly licensed or public-domain works. License, version, license URL and the ready-made attribution text are returned; NC and ND licenses are flagged. Use commercial=true to restrict to commercially usable licenses.',
  rateLimits: 'Anonymous: 100 requests per minute and 1,000 per day, 20 results per page. Rate-limit answers are reported with Retry-After.',
  status() {
    return activeStatus(this);
  },
  async search(params, ctx) {
    const url = new URL(API);
    url.searchParams.set('q', params.query);
    url.searchParams.set('page_size', String(Math.min(params.limit, MAX_ANON_PAGE_SIZE)));
    if (params.commercial) url.searchParams.set('license_type', 'commercial');
    if (params.orientation === 'landscape') url.searchParams.set('aspect_ratio', 'wide');
    else if (params.orientation === 'portrait') url.searchParams.set('aspect_ratio', 'tall');
    else if (params.orientation === 'squarish') url.searchParams.set('aspect_ratio', 'square');
    const body = obj(await ctx.http.getJson(url.toString(), { minIntervalMs: 700 }));
    if (!Array.isArray(body.results)) throw new SourceError('Openverse returned an unexpected answer (no results list)');
    return body.results.map(mapImage).filter((i): i is InspirationItem => Boolean(i));
  },
};
