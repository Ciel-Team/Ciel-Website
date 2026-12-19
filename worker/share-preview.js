const SITE = 'https://ciel.party';
const CANVAS = 'https://listen.ciel.party/canvas';
const imageHosts = new Set([
  'lh3.googleusercontent.com', 'yt3.googleusercontent.com', 'yt3.ggpht.com',
  'i.ytimg.com', 'img.youtube.com', 'i.scdn.co', 'resources.tidal.com',
]);
const types = { song: 'music.song', album: 'music.album', artist: 'profile', playlist: 'music.playlist' };
const label = value => typeof value === 'string'
  ? value.replace(/[\s\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, 120).replace(/[\ud800-\udbff]$/, '') : '';

// These links can be edited by anyone. Never reflect an arbitrary image, origin or signed URL.
export function coverUrl(raw, kind) {
  // YouTube's own thumbnails can need their public size signature. No other query is allowed.
  if (!raw || raw.length > 512 || !/^https:\/\/(?:[^\s?#\\]+|i\.ytimg\.com\/[^\s?#\\]+\?sqp=[\w%=-]+&rs=[\w%=-]+)$/.test(raw)) return null;
  let url;
  try { url = new URL(raw); } catch { return null; }
  if (url.port || url.username || url.password || !/^\/[\w~.%!=,/+()-]+$/.test(url.pathname)) return null;
  if (!imageHosts.has(url.hostname) && !/^is\d+-ssl\.mzstatic\.com$/.test(url.hostname)) return null;
  if (/\.(mp4|m3u8|webm|mov|m4v)$/i.test(url.pathname)) return null;
  if (kind && kind !== 'artist' && /\.(googleusercontent|ggpht)\.com$/.test(url.hostname)) {
    // Same high-resolution square variant the player requests. Leave artist banners uncropped.
    url.pathname = url.pathname.replace(/=w\d+-h\d+[^/]*$/, '=w1200-h1200-l90-rj');
  }
  return url.href;
}

export function publicClip(raw) {
  if (!raw || raw.length > 256 || /\/\.{1,2}\//.test(raw)) return null;
  if (/^https:\/\/(?:canvaz|video)\.scdn\.co\/[\w/-][\w./-]*\.cnvs\.mp4$/.test(raw) ||
      /^https:\/\/resources\.tidal\.com\/videos\/[\da-fA-F/-]+\/1280x1280\.mp4$/.test(raw)) return raw;
  return null;
}

/** webRoute already validated the public ID. Hints describe the item, never select the player route. */
export function previewItem(url, route) {
  if (!route) return null;
  const q = url.searchParams;
  const song = route.startsWith('/watch?');
  const [, page, browseId] = route.split('/');
  const id = song ? q.get('v') : browseId;
  let kind = song ? 'song' : page;
  if (kind === 'browse' && ['artist', 'album'].includes(q.get('kind'))) kind = q.get('kind');
  if (kind === 'playlist' && url.pathname.startsWith('/browse/VLOLAK') && q.get('kind') === 'album') kind = 'album';
  if (!Object.hasOwn(types, kind)) return null;
  const path = url.pathname.replace(/\/+$/, '');
  return {
    kind, id: kind === 'playlist' ? id.replace(/^VL/, '') : id,
    canonical: SITE + (song ? route : path === '/playlist' ? `/playlist?list=${id}` : path),
    title: label(q.get('title')), by: kind === 'artist' ? '' : label(q.get('by')),
    art: coverUrl(q.get('art'), kind),
    album: song && /^MPREb_[\w-]{1,122}$/.test(q.get('album')) ? q.get('album') : null,
    clip: song ? publicClip(q.get('clip')) : null,
  };
}

const isRelease = id => /^(VL)?OLAK5uy_/.test(id);
const isYear = /^\d{4}$/;
const text = field => label(field?.runs?.map(run => run.text).join(''));

// Older, ID-only links use the same public YouTube Music catalogue as the homepage.
// Never use a neighbouring track in a radio queue as the cover for a song.
function catalogueItem(data, { kind, id }) {
  if (kind !== 'song' && !isRelease(id)) {
    const info = data?.microformat?.microformatDataRenderer;
    const header = data?.contents?.twoColumnBrowseResultsRenderer?.tabs?.[0]?.tabRenderer?.content
      ?.sectionListRenderer?.contents?.[0]?.musicResponsiveHeaderRenderer;
    const year = text(header?.subtitle).split(' • ').find(part => isYear.test(part));
    const count = text(header?.secondSubtitle).split(' • ').find(part => /^[\d,]+ (song|track)s?$/.test(part));
    const audience = text(data?.header?.musicImmersiveHeaderRenderer?.monthlyListenerCount);
    return { title: label(info?.title), art: coverUrl(info?.thumbnail?.thumbnails?.at(-1)?.url, kind),
      by: kind === 'artist' ? '' : label(info?.description?.split(' • ')[1]),
      details: { album: ['Album', year, count], artist: ['Artist', audience],
        playlist: ['Playlist', count?.replace('track', 'song')] }[kind] };
  }
  const queue = data?.contents?.singleColumnMusicWatchNextResultsRenderer?.tabbedRenderer
    ?.watchNextTabbedResultsRenderer?.tabs?.[0]?.tabRenderer?.content?.musicQueueRenderer
    ?.content?.playlistPanelRenderer?.contents;
  const track = queue?.find(row => isRelease(id) || row.playlistPanelVideoRenderer?.videoId === id)?.playlistPanelVideoRenderer;
  // Songs read "Artist • Album • 2020". Videos have view counts there instead.
  const credits = text(track?.longBylineText).split(' • ');
  const released = credits.length === 3 && isYear.test(credits[2]);
  if (isRelease(id)) {
    // An album's song list has no page of its own. Its first song names the album.
    return released ? { title: credits[1], by: credits[0], details: ['Album', credits[2]],
      art: coverUrl(track.thumbnail?.thumbnails?.at(-1)?.url, kind) } : {};
  }
  return { title: text(track?.title), by: text(track?.shortBylineText),
    art: coverUrl(track?.thumbnail?.thumbnails?.at(-1)?.url, kind),
    details: released ? [credits[1], 'Song', credits[2]] : ['Song'] };
}

async function catalogue(item, ctx) {
  const key = new Request(`${SITE}/_ciel/catalogue/4/${item.kind}/${item.id}`);
  const cache = globalThis.caches?.default;
  const cached = await cache?.match(key);
  if (cached) return cached.json();
  const song = item.kind === 'song', release = isRelease(item.id);
  const response = await fetch(`https://music.youtube.com/youtubei/v1/${song || release ? 'next' : 'browse'}?prettyPrint=false`, {
    method: 'POST', redirect: 'manual', signal: AbortSignal.timeout(1500),
    headers: { 'content-type': 'application/json', origin: 'https://music.youtube.com' },
    body: JSON.stringify({
      context: { client: { clientName: 'WEB_REMIX', clientVersion: '1.20251201.01.00', hl: 'en', gl: 'US' } },
      ...(song ? { videoId: item.id } : release ? { playlistId: item.id.replace(/^VL/, '') } : { browseId: item.kind === 'playlist' ? 'VL' + item.id : item.id }),
    }),
  });
  if (!response.ok) return null;
  const result = catalogueItem(await response.json(), item);
  if (cache && result.art && result.title) {
    ctx.waitUntil(cache.put(key, Response.json(result, { headers: { 'cache-control': 'public, max-age=21600' } })));
  }
  return result;
}

async function findClip(item) {
  if (item.clip) return item.clip;
  if (item.kind === 'playlist' || item.id.length > 128) return null;
  const candidates = [`${CANVAS}/${item.kind}/${item.id}.mp4`];
  if (item.album) candidates.push(`${CANVAS}/album/${item.album}.mp4`);
  const signal = AbortSignal.timeout(750);
  for (const src of candidates) {
    const response = await fetch(src, { method: 'HEAD', redirect: 'manual', signal,
      cf: { cacheTtlByStatus: { '200': 1800, '404': 300 } } });
    if (response.ok && response.headers.get('content-type')?.startsWith('video/mp4')) return src;
  }
  return null;
}

/**
 * Chat apps get the full details line. Opening a link only needs a lookup when its title or art is missing.
 * Only Discord animates a GIF in a preview, so other apps never wait for the Canvas lookup.
 */
export async function resolvePreview(request, url, route, media, ctx) {
  const item = previewItem(url, route);
  if (!item) return null;
  // Avoid propagating metadata into Android intents, nested protocol URLs and browser fallbacks.
  for (const key of ['title', 'by', 'art', 'album', 'clip', 'kind']) url.searchParams.delete(key);
  const navigating = request.headers.get('sec-fetch-mode') === 'navigate';
  const [info, clip] = await Promise.all([
    (navigating && item.title && item.art) || !request.headers.has('user-agent') ? null : catalogue(item, ctx).catch(() => null),
    media && /Discordbot/i.test(request.headers.get('user-agent')) ? findClip(item).catch(() => null) : null,
  ]);
  item.title ||= info?.title;
  item.by ||= info?.by;
  // A public playlist's own cover is better than the first song's, which apps send for custom covers.
  item.art = (item.kind === 'playlist' && info?.art) || item.art || info?.art;
  item.details = info?.details?.filter(Boolean);
  const card = cardFields(item);
  if (card) item.poster = cardUrl(card);
  if (clip) item.gif = cardUrl(card || { art: squareCover(item).url }, clip);
  // X crops tall images to a strip, so it keeps the square cover. Telegram's user agent also mentions TwitterBot.
  item.square = /^Twitterbot/i.test(request.headers.get('user-agent'));
  return item;
}

// Characters in the bundled DM Sans. Other scripts would be missing from the image, so those links keep the plain cover.
const drawable = /^[ -~\u00a0-\u00ac\u00ae-\u0107\u010a-\u011b\u011e-\u0123\u0126-\u0133\u0136\u0137\u0139-\u0148\u014a-\u015b\u015e-\u0165\u0168-\u017e\u0218-\u021b\u1e80-\u1e85\u1e9e\u1ef2\u1ef3\u2013\u2014\u2018-\u201a\u201c-\u201e\u2020-\u2022\u2026\u20ac\u2122]*$/;

// The font has no emoji either, but a title still reads well without them.
const cardText = value => label(value).normalize('NFC')
  .replace(/(?![©®™])[\p{Extended_Pictographic}\p{Emoji_Modifier}\p{Regional_Indicator}]|[\u200d\ufe0f\u20e3]/gu, '').replace(/ +/g, ' ').trim();

// Normalize again at the public image endpoints. Only these fields affect rendered pixels.
export function cardFields({ art, kind, title, by }) {
  const image = coverUrl(art);
  const heading = cardText(title);
  const credit = kind === 'artist' ? '' : cardText(by);
  if (!image || !Object.hasOwn(types, kind) || !heading || !drawable.test(heading + credit)) return null;
  return { art: image, kind, title: heading, by: credit };
}

export function cardUrl(fields, clip = null) {
  const params = new URLSearchParams(fields);
  if (clip) params.set('src', clip);
  return `${SITE}/_ciel/${clip ? 'canvas.gif' : 'card.png'}?${params}`;
}

export const jpegCard = poster => poster.replace('/card.png?', '/card.jpg?');

const stillImage = item => item.art || (item.kind === 'song'
  ? `https://i.ytimg.com/vi/${item.id}/hqdefault.jpg` : `${SITE}/assets/ciel-social-card.webp`);

// For X, and for links without a card.
function squareCover(item) {
  const url = stillImage(item);
  const square = url
    .replace(/^(https:\/\/\w+\.(?:googleusercontent|ggpht)\.com\/.*)=(?:w\d+-h|s)\d+[^/]*$/, `$1=w640-h640${item.kind === 'artist' ? '-p' : ''}-l90-rj`)
    .replace(/^(https:\/\/is\d+-ssl\.mzstatic\.com\/.*)\/\d+x\d+bb\.(jpg|png)$/i, '$1/640x640cc.$2');
  return { url: square, sized: square !== url || /[=/]w?640(-h|x)640/.test(url) };
}

// The card is the preview image. Discord gets the moving card alone, since it shows every image it is given.
function linkImage(item) {
  if (item.gif) return { url: item.gif, size: item.poster ? [288, 384] : [240, 240], type: 'image/gif' };
  if (item.poster && !item.square) return { url: jpegCard(item.poster), size: [720, 960], type: 'image/jpeg' };
  const { url, sized } = squareCover(item);
  return { url, size: sized && [640, 640] };
}

export function previewHead(item, escape) {
  if (!item) return '<title>Open Ciel</title>';
  const label = item.kind[0].toUpperCase() + item.kind.slice(1);
  const title = escape(item.title || label);
  const description = escape([item.by, ...(item.details || [label])].filter(Boolean).join(' · '));
  const image = linkImage(item);
  const art = escape(image.url);
  const alt = item.kind === 'artist' ? `Artist artwork for ${title}` : `Cover art for ${title}`;
  return `<title>${title} on Ciel</title>
<link rel="canonical" href="${escape(item.canonical)}">
<meta name="description" content="${description}">
<meta property="og:site_name" content="Ciel">
<meta property="og:type" content="${types[item.kind]}">
<meta property="og:url" content="${escape(item.canonical)}">
<meta property="og:title" content="${title}">
<meta property="og:description" content="${description}">
<meta property="og:image" content="${art}">
${image.type ? `<meta property="og:image:type" content="${image.type}">` : ''}
${image.size ? `<meta property="og:image:width" content="${image.size[0]}"><meta property="og:image:height" content="${image.size[1]}">` : ''}
<meta property="og:image:alt" content="${alt}">
<meta name="twitter:card" content="${image.type ? 'summary_large_image' : 'summary'}">
<meta name="twitter:title" content="${title}">
<meta name="twitter:description" content="${description}">
<meta name="twitter:image" content="${art}">
<meta name="twitter:image:alt" content="${alt}">`;
}
