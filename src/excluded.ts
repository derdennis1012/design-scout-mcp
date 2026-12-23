/** Sources that were considered and deliberately not added. Listed in docs/SOURCES.md ("Considered and excluded"). */
export interface ExcludedSource {
  name: string;
  reason: string;
}

export const EXCLUDED_SOURCES: ExcludedSource[] = [
  { name: 'unDraw', reason: 'No documented public API. The illustrations are meant for download on the website, and a search would mean scraping it.' },
  { name: 'Storyset', reason: 'No documented public API, and the license requires attribution on every use, which a search result cannot guarantee.' },
  { name: 'Coolors', reason: 'No documented public API. The palette generator and library are offered through the website and apps; palettes are computed locally instead (generate_palette).' },
  { name: 'Cosmos', reason: 'No documented public API. The curated collections are offered in the app and on the website to signed-in users.' },
  { name: 'Savee', reason: 'No documented public API. The collections are offered in the app and on the website to signed-in users.' },
  { name: 'LottieFiles', reason: 'The animation files carry individual licenses and the API is meant for apps that publish through LottieFiles; it is out of scope for a design inspiration server.' },
  { name: 'GIPHY', reason: 'Animated GIFs are not design inspiration in the sense of this server, and the GIPHY API terms restrict how results may be used and displayed.' },
  { name: 'Tailwind UI', reason: 'A paid product (now Tailwind Plus) whose source code is licensed per purchase. Its content must not be redistributed, so it is not indexed here.' },
  { name: 'Apple Human Interface Guidelines', reason: 'No documented API or machine-readable index, and automated copying is not covered by the terms. Open developer.apple.com/design in a browser instead.' },
  { name: 'UI Catalogue (Danil0v3s/ui-catalogue)', reason: 'A full copy of the catalogue of the paid service Pixlpin, republished without the consent of Pixlpin or of the creators. The GPL covers its code, not the designs. Use Pixlpin or the Vibecode Design Library instead.' },
  { name: 'Flowscope', reason: 'Its screens are fictional sample designs, not screens of real apps, so it does not serve app screen research.' },
  { name: 'Inspo AI', reason: 'Focused on web design; the open-source studio is a self-hosted tool and no public data source with a documented, permitted access path was found.' },
];
