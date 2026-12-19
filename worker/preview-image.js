import { canvasGif } from './canvas-gif.js';
import { coverUrl, publicClip } from './share-preview.js';

const cielClip = /^https:\/\/listen\.ciel\.party\/canvas\/(?:song\/[\w-]{11}|(?:album|artist)\/[\w-]{1,128})\.mp4$/;
const maxBytes = 10 * 1024 * 1024;

async function convert(src, media, signal) {
  // Workers supports manual redirects on the site's compatibility date. Reject 3xx via movie.ok.
  const movie = await fetch(src, { redirect: 'manual', signal });
  const size = Number(movie.headers.get('content-length'));
  if (!movie.ok || !movie.body || !/^video\/mp4\b/i.test(movie.headers.get('content-type')) ||
      !(size > 0 && size <= maxBytes)) {
    await movie.body?.cancel();
    return null;
  }
  return canvasGif(media, movie.body);
}

// The image is requested separately by the chat client. Opening the shared link never transcodes a movie.
export async function previewImage(request, url, media, ctx) {
  if (!['GET', 'HEAD'].includes(request.method)) return new Response(null, { status: 405, headers: { Allow: 'GET, HEAD' } });
  const src = url.searchParams.get('src');
  const still = coverUrl(url.searchParams.get('art')) || 'https://ciel.party/assets/ciel-social-card.webp';
  const fallback = () => Response.redirect(still, 302);
  if (!media || !(publicClip(src) || cielClip.test(src))) return fallback();

  // Cache by validated clip alone. A failed conversion must never cache another share's cover.
  const key = new Request('https://ciel.party/_ciel/canvas.gif?src=' + encodeURIComponent(src));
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
    const gif = await Promise.race([convert(src, media, controller.signal), timeout]);
    if (!gif) return fallback();
    const image = new Response(gif, { headers: {
      'content-type': 'image/gif', 'cache-control': 'public, max-age=21600', 'x-content-type-options': 'nosniff',
    } });
    if (cache) ctx.waitUntil(cache.put(key, image.clone()));
    return image;
  } catch (error) {
    console.warn('Canvas GIF unavailable', error?.code ?? error?.message);
    return fallback();
  } finally {
    clearTimeout(timer);
  }
}
