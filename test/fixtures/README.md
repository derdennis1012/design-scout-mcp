# Fixtures

Offline test data. No network is used by the unit tests.

## Recorded from the real service

Every fixture in the table at the bottom was recorded with `node scripts/record-fixture.mjs <url> <name>` and
trimmed (arrays cut to a few items, long strings shortened). The table lists the URL and the date of the recording,
so a changed upstream format can be compared against the date. To refresh one, run the script again and rerun the tests.
`manifest.json` holds the same data for tools. Key-free sources only use recorded fixtures, never handwritten ones.

## Older fixtures

- `arena-contents.json`, `componentgallery-*.html`, `material3-sitemap.xml`: trimmed copies of real responses (recorded 2026-12-02).
- `refero-*.json`: shaped exactly like the examples in the Refero MCP documentation.
- `unsplash-search.json`, `dribbble-shots.json`: hand-written from the official API documentation.
- `siteinspire-search.json`: hand-written. Siteinspire does not publish its result schema, so this is an assumption that the mapper tolerates (see `src/adapters/siteinspire.ts`).
- `landbook-section.html`: hand-written. Land-book serves a bot challenge to non-browser clients, so its real markup could not be recorded. `landbook-challenge.html` is a trimmed copy of that challenge page.
- `wikimedia-busy.json`: the HTTP 200 answer Wikimedia sends when the search cluster is overloaded (`cirrussearch-too-busy-error`), written from the failure seen in the live check (issue #6) and the MediaWiki API error format.

## Hand-written because a key or token is required

These sources need credentials that cannot be recorded in a public repository. The fixtures follow the official
documentation and were written on 2026-12-02; the mappers ignore unknown fields.

- `pexels-search.json` (https://www.pexels.com/api/documentation/)
- `pixabay-search.json` (https://pixabay.com/api/docs/)
- `figma-team-components.json`, `figma-team-styles.json`, `figma-file-components.json` (https://www.figma.com/developers/api)
- `lazyweb-search.json`: shape assumed, because the tool schemas are only known at runtime. The adapter reads the real schema from `tools/list` and maps defensively. The 21st.dev tests use inline answers for the same reason.

<!-- recorded:start -->
| Fixture | Source URL | Recorded | Trimmed |
| --- | --- | --- | --- |
| `aceternity-components.json` | https://ui.aceternity.com/api/components | 2026-12-02 | yes |
| `artic-search.json` | https://api.artic.edu/api/v1/artworks/search?q=poster&query[bool][filter][0][term][is_public_domain]=true&query[bool][filter][1][exists][field]=image_id&limit=5&fields=id,title,artist_display,date_display,image_id,is_public_domain,thumbnail,style_titles,classification_titles,api_link | 2026-12-21 | yes |
| `clevelandart-search.json` | https://openaccess-api.clevelandart.org/api/artworks/?q=poster&cc0&has_image=1&limit=5&fields=id,title,url,images,creators,creation_date,share_license_status,culture,type | 2026-12-21 | no |
| `colormind-result.json` | https://colormind.io/api/ (POST) | 2026-12-02 | no |
| `fontshare-search.json` | https://api.fontshare.com/v2/fonts?q=satoshi | 2026-12-02 | yes |
| `fontsource-fonts.json` | https://api.fontsource.org/v1/fonts | 2026-12-02 | yes |
| `foreign-registry.json` | https://animate-ui.com/r/registry.json | 2026-12-02 | yes |
| `googlefonts-metadata.json` | https://fonts.google.com/metadata/fonts | 2026-12-02 | yes |
| `iconify-collection.json` | https://api.iconify.design/collection?prefix=lucide&info=true | 2026-12-02 | yes |
| `iconify-icon.svg` | https://api.iconify.design/lucide/arrow-right.svg | 2026-12-02 | no |
| `iconify-search-brand.json` | https://api.iconify.design/search?query=github&limit=4&prefixes=simple-icons | 2026-12-02 | no |
| `iconify-search.json` | https://api.iconify.design/search?query=arrow&limit=6&prefixes=lucide,tabler,simple-icons | 2026-12-02 | yes |
| `lospec-pico-8.json` | https://lospec.com/palette-list/pico-8.json | 2026-12-02 | no |
| `magicui-marquee.json` | https://magicui.design/r/marquee.json | 2026-12-02 | no |
| `magicui-registry.json` | https://magicui.design/r/registry.json | 2026-12-02 | yes |
| `met-object-399123.json` | https://collectionapi.metmuseum.org/public/collection/v1/objects/399123 | 2026-12-21 | yes |
| `met-object-433565.json` | https://collectionapi.metmuseum.org/public/collection/v1/objects/433565 | 2026-12-21 | yes |
| `met-object-483207.json` | https://collectionapi.metmuseum.org/public/collection/v1/objects/483207 | 2026-12-21 | yes |
| `met-search.json` | https://collectionapi.metmuseum.org/public/collection/v1.1/search?q=poster&hasImages=true&isPublicDomain=true | 2026-12-21 | yes |
| `nasa-search.json` | https://images-api.nasa.gov/search?q=nebula&media_type=image&page_size=5 | 2026-12-21 | no |
| `openmoji-index.json` | https://cdn.jsdelivr.net/npm/openmoji@latest/data/openmoji.json | 2026-12-21 | yes |
| `openverse-images-mixed.json` | https://api.openverse.org/v1/images/?q=sunset&page_size=3 | 2026-12-02 | no |
| `openverse-images.json` | https://api.openverse.org/v1/images/?q=sunset&page_size=6&license_type=commercial | 2026-12-02 | yes |
| `polyhaven-assets.json` | https://api.polyhaven.com/assets?t=all | 2026-12-21 | yes |
| `rijksmuseum-object-200102787.json` | https://id.rijksmuseum.nl/200102787 | 2026-12-21 | yes |
| `rijksmuseum-object-200107959.json` | https://id.rijksmuseum.nl/200107959 | 2026-12-21 | yes |
| `rijksmuseum-object-200109293.json` | https://id.rijksmuseum.nl/200109293 | 2026-12-21 | yes |
| `rijksmuseum-search.json` | https://data.rijksmuseum.nl/search/collection?title=windmill&imageAvailable=true | 2026-12-21 | yes |
| `shadcn-button.json` | https://ui.shadcn.com/r/styles/new-york-v4/button.json | 2026-12-02 | no |
| `shadcn-index.json` | https://ui.shadcn.com/r/index.json | 2026-12-02 | yes |
| `shadcn-registries.json` | https://ui.shadcn.com/r/registries.json | 2026-12-02 | yes |
| `svgl-search-google.json` | https://api.svgl.app?search=google&limit=3 | 2026-12-21 | no |
| `svgl-search.json` | https://api.svgl.app?search=github | 2026-12-21 | no |
| `wikimedia-search.json` | https://commons.wikimedia.org/w/api.php?action=query&format=json&formatversion=2&generator=search&gsrsearch=sunset%20filetype:bitmap%7Cdrawing&gsrnamespace=6&gsrlimit=3&prop=imageinfo&iiprop=url%7Cextmetadata&iiurlwidth=300&maxlag=5 | 2026-12-02 | no |
<!-- recorded:end -->
