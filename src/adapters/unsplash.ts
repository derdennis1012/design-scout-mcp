import { baseStatus } from '../adapter.js';
import { SourceError, type Adapter, type Context, type InspirationItem, type SearchParams } from '../types.js';
import { SAFE_ID } from '../names.js';
import { obj, str, withUtm } from '../util.js';

const API = 'https://api.unsplash.com';

function authHeaders(ctx: Context): Record<string, string> {
  return { authorization: `Client-ID ${ctx.config.unsplashAccessKey}`, 'accept-version': 'v1' };
}

export function mapPhoto(raw: unknown): InspirationItem {
  const p = obj(raw);
  const urls = obj(p.urls);
  const links = obj(p.links);
  const user = obj(p.user);
  const userLinks = obj(user.links);
  const photographer = str(user.name) ?? 'Unknown photographer';
  const photoPage = str(links.html) ? withUtm(str(links.html) as string) : 'https://unsplash.com/';
  const profile = str(userLinks.html) ? withUtm(str(userLinks.html) as string) : 'https://unsplash.com/';
  const tags = Array.isArray(p.tags)
    ? p.tags.map((t) => str(obj(t).title)).filter((t): t is string => Boolean(t))
    : [];
  return {
    source: 'unsplash',
    kind: 'images',
    id: str(p.id),
    title: str(p.description) ?? str(p.alt_description) ?? 'Untitled photo',
    url: photoPage,
    image_url: str(urls.regular),
    thumbnail_url: str(urls.small),
    attribution: `Photo by ${photographer} (${profile}) on Unsplash (${withUtm('https://unsplash.com/')})`,
    license: { id: 'unsplash', name: 'Unsplash License', url: 'https://unsplash.com/license', commercial_use: true, attribution_required: false },
    tags,
    extra: {
      photographer,
      photographer_url: profile,
      color: str(p.color),
      width: p.width,
      height: p.height,
      likes: p.likes,
      download_location: str(links.download_location),
    },
  };
}

/** Unsplash photo ids are short, plain strings. Anything else never goes into a request path. */
function checkPhotoId(id: string): void {
  if (!SAFE_ID.test(id)) throw new SourceError('the photo id must be a plain Unsplash id (letters, digits, - and _, at most 64 characters)');
}

async function guard<T>(run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (err) {
    if (err instanceof SourceError && err.status === 403) {
      throw new SourceError('Unsplash answered 403: rate limit reached (demo apps allow 50 requests per hour) or the key lacks permission', 403);
    }
    throw err;
  }
}

export const unsplash: Adapter = {
  id: 'unsplash',
  name: 'Unsplash',
  kinds: ['images'],
  access: 'key',
  accessNote: 'Official API (key)',
  envVars: [
    { name: 'UNSPLASH_ACCESS_KEY', description: 'Unsplash API access key (photos).', secret: true },
  ],
  terms: 'https://unsplash.com/api-terms',
  license: 'Unsplash License. Photographer credit with UTM links is returned; call track_image_use when a photo is actually used.',
  rateLimits: 'Demo apps: 50 requests per hour; production apps 5000 per hour.',
  docs: 'https://unsplash.com/documentation',
  status(ctx) {
    const base = baseStatus(this);
    return ctx.config.unsplashAccessKey
      ? { ...base, state: 'active' }
      : {
          ...base,
          state: 'disabled',
          reason: 'UNSPLASH_ACCESS_KEY is not set.',
          setup: 'Create a free application at https://unsplash.com/oauth/applications and set its Access Key.',
        };
  },
  async search(params: SearchParams, ctx) {
    const url = new URL(`${API}/search/photos`);
    url.searchParams.set('query', params.query);
    url.searchParams.set('per_page', String(Math.min(params.limit, 30)));
    if (params.orientation) url.searchParams.set('orientation', params.orientation);
    if (params.color) url.searchParams.set('color', params.color);
    const body = await guard(() => ctx.http.getJson<{ results?: unknown[] }>(url.toString(), { headers: authHeaders(ctx) }));
    return (body.results ?? []).map(mapPhoto);
  },
  async getItem(id, ctx) {
    checkPhotoId(id);
    const photo = await guard(() =>
      ctx.http.getJson(`${API}/photos/${encodeURIComponent(id)}`, { headers: authHeaders(ctx) }),
    );
    return mapPhoto(photo);
  },
};

/**
 * Unsplash API guideline: call the photo's download_location when a photo is actually used.
 * Not cached on purpose, every call counts as one use. The location is checked to be an
 * https://api.unsplash.com URL before the key is sent to it.
 */
export async function trackUnsplashDownload(
  photoId: string,
  ctx: Context,
  downloadLocation?: string,
): Promise<{ tracked: true; photo_id: string }> {
  if (!ctx.config.unsplashAccessKey) throw new SourceError('UNSPLASH_ACCESS_KEY is not set.');
  checkPhotoId(photoId);
  let location = downloadLocation;
  if (!location) {
    const photo = await guard(() =>
      ctx.http.getJson<{ links?: { download_location?: string } }>(`${API}/photos/${encodeURIComponent(photoId)}`, {
        headers: authHeaders(ctx),
      }),
    );
    location = str(obj(obj(photo).links).download_location);
  }
  if (!location) throw new SourceError('Unsplash did not return a download_location for this photo');
  let parsed: URL;
  try {
    parsed = new URL(location);
  } catch {
    throw new SourceError('download_location is not a valid URL');
  }
  if (parsed.protocol !== 'https:' || parsed.hostname !== 'api.unsplash.com' || parsed.port || parsed.username || parsed.password) {
    throw new SourceError('download_location must be an https://api.unsplash.com URL; refusing to send the key elsewhere');
  }
  if (!/^\/photos\/[A-Za-z0-9_-]{1,64}\/download$/.test(parsed.pathname)) {
    throw new SourceError('download_location must point to /photos/<id>/download on api.unsplash.com; refusing to send the key to another path');
  }
  await guard(() => ctx.http.getJson(parsed.toString(), { headers: authHeaders(ctx), cache: false }));
  return { tracked: true, photo_id: photoId };
}
