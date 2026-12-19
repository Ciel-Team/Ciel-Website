import { canvasGif } from './canvas-gif.js';
import { renderCard } from './share-card.js';
import { cardFields, cardUrl, coverUrl, jpegCard, publicClip } from './share-preview.js';

const cielClip = /^https:\/\/listen\.ciel\.party\/canvas\/(?:song\/[\w-]{11}|(?:album|artist)\/[\w-]{1,128})\.mp4$/;
const maxBytes = 10 * 1024 * 1024;

async function convert(src, media, signal, renderFrame) {
  // Workers supports manual redirects on the site's compatibility date. Reject 3xx via movie.ok.
  const movie = await fetch(src, { redirect: 'manual', signal });
  const size = Number(movie.headers.get('content-length'));
  if (!movie.ok || !movie.body || !/^video\/mp4\b/i.test(movie.headers.get('content-type')) ||
      !(size > 0 && size <= maxBytes)) {
    await movie.body?.cancel();
    return null;
  }
  return canvasGif(media, movie.body, renderFrame);
}

const methodNotAllowed = () => new Response(null, { status: 405, headers: { Allow: 'GET, HEAD' } });
const imageResponse = (body, type) => new Response(body, { headers: {
  'content-type': type, 'cache-control': 'public, max-age=21600', 'x-content-type-options': 'nosniff',
} });
const stillCover = url => coverUrl(url.searchParams.get('art')) || 'https://ciel.party/assets/ciel-social-card.webp';

/** The vertical still card: PNG to save, or a JPEG small enough for chat apps. Anything it cannot draw redirects to the plain cover. */
async function cardImage(request, url, assets, ctx) {
  if (!['GET', 'HEAD'].includes(request.method)) return methodNotAllowed();
  const card = cardFields(Object.fromEntries(url.searchParams));
  if (!card) return Response.redirect(stillCover(url), 302);
  const jpeg = url.pathname.endsWith('.jpg');
  const key = new Request(jpeg ? jpegCard(cardUrl(card)) : cardUrl(card));
  const cache = globalThis.caches?.default;
  try {
    const hit = await cache?.match(key);
    if (hit) return hit;
    const image = imageResponse(await renderCard(card, assets, null, jpeg), jpeg ? 'image/jpeg' : 'image/png');
    if (cache) ctx.waitUntil(cache.put(key, image.clone()));
    return image;
  } catch (error) {
    console.warn('Share card unavailable', error?.message);
    return Response.redirect(card.art, 302);
  }
}

// The image is requested separately by the chat client. Opening the shared link never transcodes a movie.
async function previewImage(request, url, { MEDIA: media, ASSETS: assets }, ctx) {
  if (!['GET', 'HEAD'].includes(request.method)) return methodNotAllowed();
  const src = url.searchParams.get('src');
  const card = cardFields(Object.fromEntries(url.searchParams));
  const still = card ? cardUrl(card) : stillCover(url);
  const fallback = () => Response.redirect(still, 302);
  if (!media || !(publicClip(src) || cielClip.test(src))) return fallback();

  // Cache by validated clip and card text. A failed conversion is never cached.
  const key = new Request(cardUrl(card || {}, src));
  const cache = globalThis.caches?.default;
  const controller = new AbortController();
  let timer;
  try {
    const hit = await cache?.match(key);
    if (hit) return hit;
    const timeout = new Promise((_, reject) => {
      timer = setTimeout(() => {
        controller.abort();
        reject(Error('Canvas timed out'));
      }, 4000);
    });
    const gif = await Promise.race([convert(src, media, controller.signal,
      card && (sheet => renderCard(card, assets, sheet))), timeout]);
    if (!gif) return fallback();
    const image = imageResponse(gif, 'image/gif');
    if (cache) ctx.waitUntil(cache.put(key, image.clone()));
    return image;
  } catch (error) {
    console.warn('Canvas GIF unavailable', error?.code ?? error?.message);
    return fallback();
  } finally {
    clearTimeout(timer);
  }
}

/** Draws the images, because a Worker request on the free plan has too little CPU time. It stores nothing. */
export class CardRenderer {
  constructor(ctx, env) {
    this.ctx = ctx;
    this.env = env;
  }

  fetch(request) {
    const url = new URL(request.url);
    return url.pathname.startsWith('/_ciel/canvas.gif')
      ? previewImage(request, url, this.env, this.ctx) : cardImage(request, url, this.env.ASSETS, this.ctx);
  }
}

/** One object per image, so cards are drawn in parallel. If it fails or a limit is hit, the link still shows its cover. */
export async function drawnImage(request, url, { CARDS: cards }) {
  try {
    return await cards.get(cards.idFromName(url.href)).fetch(request);
  } catch (error) {
    console.warn('Card renderer unavailable', error?.message);
    return Response.redirect(stillCover(url), 302);
  }
}
