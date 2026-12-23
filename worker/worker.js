import { linkLanding, playerAvailability, webDestination, webRoute } from "./ciel-links.js";
import { resolvePreview } from "./share-preview.js";
import { drawnImage } from "./preview-image.js";

export { CardRenderer } from "./preview-image.js";

// ciel.party: the site, and the landing for every link Ciel shares.
//
// A shared link (party invite, song, album, playlist, artist) uses YouTube
// Music's paths on this host. With the app installed, Android App Links open it
// before the browser ever asks for the page (see /.well-known/assetlinks.json).
// A browser only gets here when the app is missing or not yet verified: on
// Android the page asks the app to open the link once more and falls back to the
// home page; everywhere else it goes straight to the home page.
const PACKAGE = "app.ciel.haze";
const LINK = /^\/(invite\/[A-Za-z0-9]{6}|watch|playlist|search|browse\/[^/]+|channel\/[^/]+|open(\/.*)?|pair)$/;

function assetLinks(env) {
  const prints = (env.ANDROID_CERT_SHA256 || "").split(",").map((s) => s.trim()).filter(Boolean);
  const body = prints.length
    ? [{ relation: ["delegate_permission/common.handle_all_urls"], target: { namespace: "android_app", package_name: PACKAGE, sha256_cert_fingerprints: prints } }]
    : [];
  return new Response(JSON.stringify(body), { headers: { "content-type": "application/json", "cache-control": "max-age=3600" } });
}

function handOff(url, preview) {
  if (webRoute(url)) {
    const fallback = new URL(url);
    fallback.searchParams.set("ciel_fallback", "web");
    const intent = `intent://${url.host}${url.pathname}${url.search}#Intent;scheme=https;package=${PACKAGE};S.browser_fallback_url=${encodeURIComponent(fallback.href)};end`;
    return linkLanding(url, intent, preview);
  }
  const home = new URL("/", url).toString();
  const intent = `intent://${url.host}${url.pathname}${url.search}#Intent;scheme=https;package=${PACKAGE};S.browser_fallback_url=${encodeURIComponent(home)};end`;
  const html = `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Opening Ciel…</title>
<meta name="robots" content="noindex"><style>body{background:#000;color:#fff;font:16px system-ui;display:grid;place-items:center;height:100vh;margin:0}</style>
<p>Opening Ciel…</p>
<script>
const home=${JSON.stringify(home)};
if(/Android/i.test(navigator.userAgent)){location.replace(${JSON.stringify(intent)});setTimeout(()=>location.replace(home),1500);}
else location.replace(home);
</script><noscript><meta http-equiv="refresh" content="0;url=/"></noscript>`;
  return new Response(html, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } });
}

// Search art (YouTube Music) and singles' own playlists, for the suggestions and /play.
const COVER = /^https:\/\/(yt3|lh3)\.googleusercontent\.com\/[\w-]+=w\d+-h\d+/;
const ALBUM = /^MPREb_[\w-]+$/;
const SINGLE_LIST = /^OLAK5uy_[\w-]+$/;

// The first value pick() returns anywhere inside o.
function find(o, pick) {
  let found = null;
  const walk = (x) => {
    if (found || !x || typeof x !== "object") return;
    found = pick(x) || null;
    if (!found) for (const v of Array.isArray(x) ? x : Object.values(x)) walk(v);
  };
  walk(o);
  return found;
}
// A single's own playlist (OLAK5uy_…), from its play button; a song's album (MPREb_…), from its "Go to album" menu.
const singleList = (r) => find(r, (o) => (SINGLE_LIST.test(o.watchPlaylistEndpoint?.playlistId || "") ? o.watchPlaylistEndpoint.playlistId : null));
const songAlbum = (r) => find(r, (o) => (ALBUM.test(o.browseEndpoint?.browseId || "") ? o.browseEndpoint.browseId : null));

// The homepage cover field: Apple Music's public US "Top Songs" chart (top 20, refreshed daily; the page shows a random 9), cut to safe fields.
const ARTWORK = /^https:\/\/is\d-ssl\.mzstatic\.com\/image\/thumb\/[\w/.-]+\/100x100bb\.jpg$/;

export function parseTopSongs(feed, limit = 20) {
  return (feed?.feed?.results || [])
    .filter((r) => typeof r?.name === "string" && typeof r.artistName === "string" && ARTWORK.test(r.artworkUrl100 || ""))
    .slice(0, limit)
    .map((r) => ({ title: r.name.slice(0, 200), artist: r.artistName.slice(0, 200), art: r.artworkUrl100.replace(/100x100bb\.jpg$/, "600x600bb.jpg") }));
}

async function topSongs(request, ctx) {
  const key = new Request(new URL("/api/top-songs", request.url));
  const hit = await caches.default.match(key);
  if (hit) return hit;
  const feed = await fetch("https://rss.marketingtools.apple.com/api/v2/us/music/most-played/25/songs.json").then((r) => (r.ok ? r.json() : null)).catch(() => null);
  const items = parseTopSongs(feed);
  if (!items.length) return new Response("[]", { status: 502, headers: { "content-type": "application/json", "cache-control": "no-store" } });
  const res = new Response(JSON.stringify(items), { headers: { "content-type": "application/json", "cache-control": "public, max-age=21600" } });
  ctx.waitUntil(caches.default.put(key, res.clone()));
  return res;
}

// GitHub data for the site (releases, download and star counts, contributors), fetched here and cached so visitors
// never spend their own GitHub rate limit (60/hr per IP). An optional GITHUB_TOKEN secret raises the Worker's limit.
const OWNER = "diimhaze";
const RELEASE_REPOS = ["Ciel", "Ciel-PC", "Ciel-Web"]; // Android/TV, desktop, then the older Electron desktop builds
const AVATAR = /^https:\/\/avatars\.githubusercontent\.com\/u\/\d+\?v=\d+$/;

// Both repos' releases, newest first, trimmed to what the site shows. null when neither feed answered.
export function mergeReleases(lists) {
  if (!lists.some(Array.isArray)) return null;
  return lists.flatMap((l) => (Array.isArray(l) ? l : []))
    .filter((r) => !r.draft) // a token with repo access would also list drafts
    .map((r) => ({
      name: r.name, tag_name: r.tag_name, html_url: r.html_url, body: r.body || "", prerelease: !!r.prerelease,
      published_at: r.published_at || r.created_at || null,
      assets: (r.assets || []).map((a) => ({ name: a.name, size: a.size, browser_download_url: a.browser_download_url, download_count: a.download_count || 0 })),
    }))
    .sort((a, b) => new Date(b.published_at || 0) - new Date(a.published_at || 0));
}

// Downloads across every release, stars across every Ciel repo, and the public repo's human contributors.
export function siteStats(releases, repos, people) {
  const body = {};
  // shortcut: counts each repo's newest 100 releases; page through them once there are more.
  if (releases) body.downloads = releases.reduce((sum, r) => sum + r.assets.reduce((n, a) => n + a.download_count, 0), 0);
  if (Array.isArray(repos)) body.stars = repos.filter((r) => /^ciel/i.test(r.name)).reduce((n, r) => n + (r.stargazers_count || 0), 0);
  body.contributors = (Array.isArray(people) ? people : [])
    .filter((p) => p?.type === "User" && typeof p.login === "string" && p.login.toLowerCase() !== "codex" && AVATAR.test(p.avatar_url || ""))
    .map((p) => ({ login: p.login, avatar: p.avatar_url }));
  return body;
}

const gh = (env, path) => fetch(`https://api.github.com${path}`, {
  headers: { accept: "application/vnd.github+json", "user-agent": "ciel-site", ...(env.GITHUB_TOKEN ? { authorization: `Bearer ${env.GITHUB_TOKEN}` } : {}) },
}).then((r) => (r.ok ? r.json() : null)).catch(() => null);
const releaseFeeds = (env) => Promise.all(RELEASE_REPOS.map((repo) => gh(env, `/repos/${OWNER}/${repo}/releases?per_page=100`)));

// Serves build() as JSON from the edge cache. Only complete answers are cached, so a GitHub hiccup is retried next visit.
async function cachedJson(request, ctx, maxAge, build) {
  const key = new Request(new URL(new URL(request.url).pathname, request.url));
  const hit = await caches.default.match(key);
  if (hit) return hit;
  const { body, complete } = await build();
  const res = new Response(JSON.stringify(body), {
    status: body ? 200 : 502,
    headers: { "content-type": "application/json", "cache-control": complete ? `public, max-age=${maxAge}` : "no-store" },
  });
  if (complete) ctx.waitUntil(caches.default.put(key, res.clone()));
  return res;
}

const releasesApi = (request, env, ctx) => cachedJson(request, ctx, 600, async () => {
  const lists = await releaseFeeds(env);
  return { body: mergeReleases(lists), complete: lists.every(Array.isArray) };
});

const statsApi = (request, env, ctx) => cachedJson(request, ctx, 3600, async () => {
  const [lists, repos, people] = await Promise.all([
    releaseFeeds(env), gh(env, `/users/${OWNER}/repos?per_page=100`), gh(env, `/repos/${OWNER}/ciel/contributors?per_page=10`),
  ]);
  const body = siteStats(mergeReleases(lists), repos, people);
  return { body, complete: lists.every(Array.isArray) && Array.isArray(repos) && Array.isArray(people) };
});

// Homepage search suggestions (the form itself submits to web.ciel.party/search).
const VIDEO = /^[\w-]{11}$/;
const PLAYLIST = /^VL[\w-]+$/;
const KINDS = { Song: "song", Album: "album", Single: "album", EP: "album", Playlist: "playlist" };
const NOISE = /^(\d+:\d+(:\d+)?|\d{4}|.*\bviews?|.*\bplays?)$/;

// Songs, albums and playlists from a YouTube Music search, cut to safe fields. Episodes, videos and artists are left
// out; art is optional. The page links them like the covers: /watch?v=, /album/MPREb_…, /playlist/VL….
export function parseSuggestions(data, limit = 6) {
  const out = [];
  const text = (col) => (col?.musicResponsiveListItemFlexColumnRenderer?.text?.runs || []).map((x) => x.text).join("");
  const walk = (o) => {
    if (out.length >= limit || !o || typeof o !== "object") return;
    const r = o.musicResponsiveListItemRenderer;
    if (r) {
      const title = text(r.flexColumns?.[0]);
      const [label, ...rest] = text(r.flexColumns?.[1]).split(" • ");
      const kind = KINDS[label];
      const id = kind === "song" ? r.playlistItemData?.videoId : r.navigationEndpoint?.browseEndpoint?.browseId;
      const ok = kind === "song" ? VIDEO.test(id || "") : kind === "album" ? ALBUM.test(id || "") : PLAYLIST.test(id || "");
      const art = r.thumbnail?.musicThumbnailRenderer?.thumbnail?.thumbnails?.at(-1)?.url || "";
      if (kind && ok && title) {
        const play = label === "Single" ? singleList(r) : null;
        const album = kind === "song" ? songAlbum(r) : null;
        out.push({ kind, id, title, sub: [label, ...rest.filter((x) => !NOISE.test(x.trim()))].join(" · "), art: COVER.test(art) ? art.replace(/=w\d+-h\d+/, "=w120-h120") : null, ...(play && { play }), ...(album && { album }) });
      }
      return;
    }
    for (const x of Array.isArray(o) ? o : Object.values(o)) walk(x);
  };
  walk(data);
  return out;
}

async function ytSearch(q) {
  const yt = await fetch("https://music.youtube.com/youtubei/v1/search?prettyPrint=false", {
    method: "POST",
    headers: { "content-type": "application/json", origin: "https://music.youtube.com" },
    body: JSON.stringify({ context: { client: { clientName: "WEB_REMIX", clientVersion: "1.20251201.01.00", hl: "en", gl: "US" } }, query: q }),
  });
  return yt.ok ? yt.json() : null;
}

// Search-as-you-type for the homepage: the top 6 songs, albums and playlists, cached an hour per query.
async function suggest(request, url, ctx) {
  const q = (url.searchParams.get("q") || "").trim().toLowerCase().replace(/\s+/g, " ").slice(0, 100);
  const json = (body, cache) => new Response(JSON.stringify(body), { headers: { "content-type": "application/json", "cache-control": cache } });
  if (q.length < 2) return json([], "no-store");
  const key = new Request(`${url.origin}/api/suggest?v=3&q=${encodeURIComponent(q)}`);
  const hit = await caches.default.match(key);
  if (hit) return hit;
  let items = [];
  try { items = parseSuggestions(await ytSearch(q)); } catch {}
  if (!items.length) return json([], "no-store");
  const res = json(items, "public, max-age=3600");
  ctx.waitUntil(caches.default.put(key, res.clone()));
  return res;
}

// The first track of a watch queue (YouTube Music "next" for a playlist).
export function parseFirstTrack(data) {
  let id = null;
  const walk = (o) => {
    if (id || !o || typeof o !== "object") return;
    const v = o.playlistPanelVideoRenderer?.videoId;
    if (VIDEO.test(v || "")) { id = v; return; }
    for (const x of Array.isArray(o) ? o : Object.values(o)) walk(x);
  };
  walk(data);
  return id;
}

// Resolve homepage links to public Ciel routes so the desktop handoff also works here.
async function play(url, ctx) {
  const arg = (k) => url.searchParams.get(k) || "";
  const v = arg("v"), list = arg("list"), album = arg("album");
  const q = arg("q").trim().replace(/\s+/g, " ").slice(0, 200);
  const go = (path) => Response.redirect(new URL(path, url.origin).href, 302);
  const fallback = ALBUM.test(album) ? `/browse/${album}` : q ? `/search?q=${encodeURIComponent(q)}` : "/";
  if (VIDEO.test(v)) return go(`/watch?v=${v}`);
  const single = SINGLE_LIST.test(list);
  if (!single && !q) return go(fallback);
  const key = new Request(`${url.origin}/play?links=2&${single ? 'list=' + list : 'q=' + encodeURIComponent(q.toLowerCase())}`);
  const hit = await caches.default.match(key);
  if (hit) return hit;
  let id = null;
  try {
    if (single) {
      const yt = await fetch("https://music.youtube.com/youtubei/v1/next?prettyPrint=false", {
        method: "POST",
        headers: { "content-type": "application/json", origin: "https://music.youtube.com" },
        body: JSON.stringify({ context: { client: { clientName: "WEB_REMIX", clientVersion: "1.20251201.01.00", hl: "en", gl: "US" } }, playlistId: list }),
      });
      id = yt.ok ? parseFirstTrack(await yt.json()) : null;
    } else {
      id = parseSuggestions(await ytSearch(q), 20).find((i) => i.kind === "song")?.id;
    }
  } catch {}
  if (!id) return go(fallback);
  const res = new Response(null, { status: 302, headers: { location: new URL(`/watch?v=${id}`, url.origin).href, "cache-control": "public, max-age=86400" } });
  ctx.waitUntil(caches.default.put(key, res.clone()));
  return res;
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    let path = url.pathname;
    while (path.length > 1 && path.endsWith("/")) path = path.slice(0, -1);
    if (path === "/.well-known/assetlinks.json") return assetLinks(env);
    if (/^\/_ciel\/(canvas\.gif|card\.(png|jpg))$/.test(path)) return drawnImage(request, url, env);
    if (path === "/_ciel/player-available") return playerAvailability(url);
    if (path === "/_ciel/open-web") {
      // An explicit click should navigate even if the automatic availability
      // probe is slow or temporarily fails.
      const target = webDestination(url.searchParams.get("url"));
      return Response.redirect(target || "https://ciel.party/", 302);
    }
    if (path === "/api/top-songs") return topSongs(request, ctx);
    if (path === "/api/stats") return statsApi(request, env, ctx);
    if (path === "/api/releases") return releasesApi(request, env, ctx);
    if (path === "/api/suggest") return suggest(request, url, ctx);
    if (path === "/play") return play(url, ctx);
    if (LINK.test(path)) {
      const preview = await resolvePreview(request, url, webRoute(url), env.MEDIA, ctx);
      return handOff(url, preview);
    }
    let destination = null;
    if (path === "/download") {
      const android = /Android/i.test(request.headers.get("user-agent") || "");
      destination = android
        ? "https://github.com/diimhaze/Ciel/releases/latest"
        : "https://github.com/diimhaze/Ciel-PC/releases/latest";
    }
    else if (path === "/web-player") destination = "https://web.ciel.party/";
    else if (path === "/extension") destination = new URL("/app.html", url).toString();
    else if (path.startsWith("/downloads/")) destination = "https://web.ciel.party/extension";
    if (destination) {
      const target = new URL(destination);
      target.search = url.search;
      return Response.redirect(target.toString(), 302);
    }
    return env.ASSETS.fetch(request);
  },
};
