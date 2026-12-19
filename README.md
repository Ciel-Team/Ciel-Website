# Ciel Website

Static multi-page Ciel website using the supplied waves identity and linking the player to https://web.ciel.party.

## Pages

- `/` — homepage
- `/docs/` — project quickstart and platform docs
- `/addon-docs/` — browser extension and deployment-specific source add-on notes
- `/privacy/` — privacy policy
- `/terms/` — terms of service
- `/releases/` — live GitHub Releases feed and direct-download detection
- `/license/` — GPL-3.0 information

`canvas/public/` is a separate static site for canvas.ciel.party: the Ciel Canvas upload form. It loads `site.css` and `site.js` from ciel.party and posts uploads to `listen.ciel.party/canvas`. `canvas/targets.test.mjs` covers the link parser.

## Download detection

`public/assets/site.js` checks the public GitHub Releases API for the newest published asset that matches the detected platform: Android APK, Windows EXE/MSI, macOS DMG/PKG, or Linux AppImage/DEB/RPM. It ignores model weights and source archives. When there is no matching package it links to all releases instead of inventing a download.

The repository currently publishes an AI model prerelease, not a stable app release, so no compatible app installer may appear until platform packages are attached to a release.

## Top songs and search metadata

The homepage cover grid loads `/api/top-songs` from the Worker (Apple Music's public US top 20, cached 6 hours); each cover opens `/play?q=`, which finds the song on YouTube Music and opens it on Ciel Web. When the API fails, the 9 built-in covers stay.

Every page carries JSON-LD (`@graph` linked by `@id`); `public/llms.txt` summarizes the site for AI crawlers, and `public/llms-full.txt` adds every page's content (rebuild it with `node llms-full.mjs` after copy changes). Keep them, and `sitemap.xml`'s `lastmod`, in step with page changes. See `CLAUDE.md` for the content rules.

## Worker

`worker/worker.js` is the `ciel-site` Worker behind `ciel.party`. Besides serving `public/`, it handles:

- `/.well-known/assetlinks.json`, built from the `ANDROID_CERT_SHA256` secret (comma-separated SHA-256 fingerprints of the
  release signing certificate, and of Play App Signing's if used). Without it the file is an empty list and Android
  will not verify the links.
- Shared-link landings: `/invite/<CODE>`, `/watch?v=`, `/playlist?list=`, `/browse/<id>`, `/channel/<id>` and `/open/…`.
  The landing tries the installed Ciel app, checks the matching page on Ciel Web, then opens the homepage if the player is unavailable. The same flow supports /search?q=. Android uses its app intent.
- `/api/top-songs`: the 20 most-played songs in the US from Apple Music's public chart feed (`title`, `artist`, `art`),
  validated and cached for 6 hours.
- `/api/suggest?q=`: the top 6 songs, albums and playlists for the search box (`kind`, `id`, `title`, `sub`, `art`),
  cached an hour per query.
- `/play?v=…`, `/play?list=OLAK5uy_…`, `/play?q=title artist` (optional `&album=MPREb_…`): opens one song on Ciel Web.
  The Worker opens the resolved public song link, falling back to an album or search when resolution fails.
- `/download`, `/web-player`, `/extension` and `/downloads/…` redirects.

The player must serve its Ciel HTML marker on SPA routes for the browser handoff to be enabled. Browsers may require a click to open the desktop protocol; the landing includes manual links.

Run `npm ci` and `npm test` to test the parsers (fixtures in `worker/fixtures/` are trimmed YouTube Music responses).

### Shared artwork

The Worker renders Open Graph and Twitter Card metadata in the first HTML response for songs, albums, artists and public playlists. Ciel clients send optional `title`, `by`, public still `art`, song `album` ID and public MP4 `clip` parameters. Some browse IDs also need a `kind` hint. The player handoff uses the original route without these hints. For older links, preview crawlers can get missing metadata from the exact YouTube Music item. They also get the album, year, song count or audience. Browser navigation only looks up a missing title or cover.

Link previews show a vertical 720 × 960 card as their image, served as a JPEG from `/_ciel/card.jpg` so chat apps accept its size. The text is the title and a details line such as `Glass Animals · Dreamland · Song · 2020`. X crops tall images, so it gets the square 640 px cover and the compact `summary` card. Links without a card also use the cover.

The Save image button downloads the same card as a PNG from `/_ciel/card.png`: artwork, title, credit and the Ciel mark on a background tinted by the cover. The opened link shows the same layout with Open in Ciel, Play in browser, save and share controls. It tries the app once and then stays on the page. The bundled DM Sans covers Latin text only, so titles in other scripts have no card to save. Emoji are left off the card.

With the `MEDIA` binding, Discord also gets an animated preview. The Worker prefers a matched public Spotify or Tidal clip, then checks Ciel Canvas for the item and, for songs, its album. Only a request for `/_ciel/canvas.gif` triggers conversion. The Worker accepts up to 10 MiB from specific public MP4 paths and converts a two-second spritesheet to a looping GIF. With the card's `kind`, `title` and `by` it is the 288 × 384 card, which link previews use. With only `art` it is a 240 px square, for titles the card cannot draw. It caches successful conversions for six hours. It is the only image in that preview, because Discord shows every image it is given. Failed conversions redirect to the still card, then to the cover.

The `CardRenderer` Durable Object draws the cards and GIFs, because one takes far more CPU time than a Worker request gets on the free plan. If it fails, the image redirects to the cover. Omit the `media` binding from `wrangler.jsonc` to use stills only. The GIF tests use a local JPEG sheet. To verify the live transformation after deployment, fetch a share link with a public clip as a preview crawler with a Discordbot user agent and check its first `og:image` for an animated `image/gif` response.

## Deploy

The site is plain HTML, CSS and JavaScript in `public/`; there is no build step. `wrangler.jsonc` deploys `public/` as
static assets with `worker/worker.js` as the `ciel-site` Worker on `ciel.party`. `run_worker_first` sends every request
through the Worker, which falls back to the assets and `404.html`.

From this folder:

```sh
npx wrangler deploy --dry-run   # check the config and bundle
npm run deploy                  # publish to ciel.party
npx wrangler secret put ANDROID_CERT_SHA256 --name ciel-site   # once; it stays between deploys
```

`public/` also works unchanged on any static host, but then the Worker routes above are lost.

## Branding and destinations

- Ciel icon/social art: supplied waves assets in `public/assets/`
- Web player: https://web.ciel.party
- GitHub repository: https://github.com/diimhaze/ciel
- Ko-fi: https://ko-fi.com/diimhaze
- GPLv3: https://www.gnu.org/licenses/gpl-3.0.html

All visible brand images link to the Ciel web player. The site contains no Discord or PayPal outbound links.
