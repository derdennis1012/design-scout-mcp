# Fixtures

Offline test data. No network is used by the unit tests.

- `arena-contents.json`, `componentgallery-*.html`, `material3-sitemap.xml`: trimmed copies of real responses.
- `refero-*.json`: shaped exactly like the examples in the Refero MCP documentation.
- `unsplash-search.json`, `dribbble-shots.json`: hand-written from the official API documentation.
- `siteinspire-search.json`: hand-written. Siteinspire does not publish its result schema, so this is an assumption that the mapper tolerates (see `src/adapters/siteinspire.ts`).
- `landbook-section.html`: hand-written. Land-book serves a bot challenge to non-browser clients, so its real markup could not be recorded. `landbook-challenge.html` is a trimmed copy of that challenge page.
