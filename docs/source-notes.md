# Source notes

What has and has not been verified against the live services, and quirks of individual sources. The full per-source reference is generated into [SOURCES.md](SOURCES.md).

## Honest status

Verified against the live service on 2026-12-02 (see `npm run test:live`): Iconify, Fontsource, Google Fonts metadata,
Fontshare, Openverse, Wikimedia Commons, the Art Institute of Chicago, The Met, the Cleveland Museum of Art, the Rijksmuseum, NASA, Poly Haven, SVGL, OpenMoji, shadcn/ui and its registry directory, Magic UI, Aceternity UI index, Lospec,
Colormind, the design system `llms.txt` files (the 15 added on 2026-12-21 were checked with curl for status, host and robots.txt, not with the live test suite), The Component Gallery, Material 3 and Are.na public channels.
Fixtures for these were recorded from the real responses (`test/fixtures/README.md` lists URL and date).

Tested with fixtures written from the official documentation only, because they need an account: Pexels, Pixabay,
Figma, Unsplash, Refero, Siteinspire, Dribbble, Are.na search. **Lazyweb** and **21st.dev** are remote MCP servers that
require a key; their tool names and argument schemas are read from `tools/list` at runtime and their answers are mapped
defensively, but the mapping has not been verified against the live service. Please report mismatches.

Notes on individual sources:

- **Font style words.** The font sources know only family names and a category. When no family matches the query as typed,
  style words are mapped to a category (the whole table is `src/font-styles.ts`, no outside data): geometric, grotesk,
  grotesque, humanist, neutral, sans -> sans-serif; serif, slab, didone, garalde, transitional, oldstyle -> serif; mono,
  monospace, coding, code, typewriter -> monospace; display, decorative, headline, poster -> display; handwriting,
  script, cursive, brush, calligraphy -> handwriting. "geometric sans" therefore lists sans-serif fonts, not only
  geometric ones. Other words ("friendly") cannot be searched; an empty result says so.
- **Google Fonts** uses an undocumented metadata file of the Google Fonts website. It may change without notice; the
  error is then reported per source and Fontsource lists the same fonts. The file is 2.7 MB, so this one endpoint has a
  raised size limit (8 MB instead of the 2 MB default).
- **Lospec** only offers the documented single-palette JSON, so it finds a palette by its name (`pico-8`), not by
  searching. The undocumented search endpoint is not used.
- **Colormind** is opt-in (`DESIGN_SCOUT_ENABLE_COLORMIND=1`) and for non-commercial use only.
- **Aceternity UI**: only title, link and install command are returned. Its license terms are not clear, so no
  code is delivered. **21st.dev** component code is only fetched through `get_code_component` with `source: "21st"` and
  counts against your 21st quota.
- **Pixabay** image URLs are for temporary display only (they expire after 24 hours). Download an image before using it.
- **Openverse** returns NC (non-commercial) and ND (no derivatives) licenses too; they are flagged, and
  `commercial: true` restricts the search to commercially usable licenses. Wikimedia Commons files need attribution
  (`AttributionRequired` is evaluated).
- **Art Institute of Chicago** and **The Met** return public-domain museum works only (CC0, images as links, nothing
  is downloaded). The Chicago search filters public domain and image on the server. The Met's v1.1 search ignores the
  `isPublicDomain` flag and returns ids only, so up to 36 object records are looked up (six at a time, stopping early)
  and non-public-domain objects, objects without an image and ids whose record is gone (HTTP 404) are dropped. A
  query can therefore return fewer results than the limit. The retired `/v1/search` endpoint is not used.
- **Cleveland Museum of Art** returns CC0 items with an image only: the `cc0` and `has_image` flags filter on the server
  and `share_license_status` is checked again for every item. One request carries hits, license and image links
  (`web` as preview, `print` as image).
- **Rijksmuseum** returns images whose own rights statement is Public Domain Mark 1.0 or CC0. The Linked Art search
  (`title` and `imageAvailable=true`) returns object ids only, so up to 20 objects are resolved at
  `data.rijksmuseum.nl/{id}` (four at a time, stopping early). The rights of the image are read per object: photographs
  under copyright (`rightsstatements.org/vocab/InC`) and CC BY items are dropped, so a query can return fewer results than
  the limit. No rate limit is published, hence the small lookup budget. The service sends no CORS headers, so it is
  not part of the website search. Titles and creators prefer the English entries.
- **NASA Image and Video Library** (`images-api.nasa.gov`, images only) is the official keyless API. NASA-produced images
  are generally not copyrighted, but some items carry third-party copyright and the NASA logo and astronaut likenesses are
  restricted (media usage guidelines). The license is stated as such in every result, the credit (`secondary_creator`) and
  the NASA center are part of the attribution, and items whose credit names no NASA source carry the tag `check rights`.
  The medium rendition (1280 px) is the image link when it exists, otherwise the original. The API allows browser requests
  (CORS), but the website demo keeps its single Openverse photo search, so NASA is not added there.
- **Poly Haven** (kind `3d-assets`, tool `search_3d_assets`) returns CC0 HDRIs, PBR textures and 3D models as metadata,
  a preview link and the asset page. The API has no text filter that matches names, so the whole catalog (one answer of
  about 2.5 MB, `maxBytes` raised to 4 MB, cached for 3 minutes) is fetched once and filtered locally: every query word
  must appear in name, tags, categories or description, name matches first. The API terms ask for an identifying
  User-Agent (sent) and a visible credit for live API content (part of every attribution). The website terms forbid
  scraping, so only the API is used. The search endpoint (`/search`) is semantic and returns hundreds of loose hits, so
  it is not used.
- **SVGL** (kind `icons`, answers `search_icons` next to Iconify) is a documented public API for programmatic use
  (`https://svgl.app/docs/api`, no key, abuse rate limit only, caching for a few minutes recommended). The repository is
  MIT, which does not cover the brands: every result carries the trademark notice and the brand's own site and guidelines
  link (`brandUrl`, not present for every logo). A search without a match is HTTP 404 with an error text and is returned
  as an empty result. Results are links to the SVG files; `get_icon_svg` serves Iconify icons only. The website demo leaves
  brand logos out, so SVGL is not added there.
- **OpenMoji** (kind `emoji`, tool `search_emoji`) reads the static index `data/openmoji.json` of the npm package from
  jsDelivr (about 2.2 MB, `maxBytes` raised to 4 MB, cached for 3 minutes) and filters it locally: every query word must
  appear in name, keywords or group, name matches first, skin-tone variants are skipped. The URL uses `@latest`; the
  package fields are mapped defensively. Graphics are CC BY-SA 4.0 (ShareAlike): the credit line of the project and the
  designer of the emoji are part of every attribution, and `share_alike` is set in `extra`. jsDelivr answers its
  `robots.txt` with HTTP 400, which counts as no restrictions. CORS is open, but the website demo has no emoji search.
- **Icon sets** have individual licenses; the license and author are part of every result. Brand logo sets (for
  example Simple Icons) carry a trademark notice: the file license does not give you rights to the brand.
- **Siteinspire:** the MCP requires an OAuth sign-in. This server cannot run the browser flow, so it accepts an access
  token in `SITEINSPIRE_TOKEN`. Siteinspire documents tool names but not their schemas; the result mapping is best effort.
- **Land-book:** a query needs a section or category keyword (hero, pricing, landing page ...), otherwise nothing is
  requested. Cloudflare serves a bot challenge to many non-browser clients; the source then reports an error and does
  not try to get around it.
- **One Page Love:** no endpoint is guessed. The adapter reports its status until the API is documented.
