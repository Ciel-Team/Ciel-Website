import { previewHead, previewItem } from './share-preview.js';

/** Public links shared by Ciel and the desktop/browser handoff. */
const idPattern = /^[A-Za-z0-9_-]{1,200}$/;
const videoPattern = /^[A-Za-z0-9_-]{11}$/;
const HOME = 'https://ciel.party/';
const WEB = 'https://web.ciel.party';

export function webRoute(url) {
  const path = url.pathname.replace(/\/+$/, '');
  const parts = path.split('/').filter(Boolean);
  const id = parts[1];
  if (parts.length === 2 && parts[0] === 'invite' && /^[A-Za-z0-9]{6}$/.test(id)) {
    const query = new URLSearchParams();
    if (url.searchParams.has('server')) query.set('server', url.searchParams.get('server'));
    return `/invite/${id.toUpperCase()}${query.size ? '?' + query : ''}`;
  }
  if (parts.length === 2 && ['browse', 'channel'].includes(parts[0]) && idPattern.test(id)) {
    const type = parts[0] === 'channel' || id.startsWith('UC') ? 'artist'
      : id.startsWith('MPREb_') ? 'album' : id.startsWith('VL') ? 'playlist' : 'browse';
    return `/${type}/${id}`;
  }
  if (path === '/playlist') {
    const list = url.searchParams.get('list')?.replace(/^VL/, '');
    return list && idPattern.test(list) ? `/playlist/${list}` : null;
  }
  if (path === '/watch') {
    const video = url.searchParams.get('v');
    return video && videoPattern.test(video) ? `/watch?v=${video}` : null;
  }
  if (path === '/search') {
    const query = url.searchParams.get('q')?.trim().slice(0, 200);
    return query ? `/search?q=${encodeURIComponent(query)}` : null;
  }
  return null;
}

const escape = (value) => value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const js = (value) => JSON.stringify(value).replace(/</g, '\\u003c');
const headers = { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' };

/** Resolve only public Ciel links to a fixed, trusted web-player origin. */
export function webDestination(raw) {
  let target;
  try { target = new URL(raw || ''); } catch { return null; }
  if (target.origin !== 'https://ciel.party' || target.username || target.password) return null;
  const route = webRoute(target);
  return route ? WEB + route : null;
}

/** Check the fixed web-player origin from the worker before sending users there. */
export async function playerAvailability(url, fetchPlayer = fetch) {
  const destination = webDestination(url.searchParams.get('url'));
  if (!destination) return Response.json({ available: false });
  try {
    const response = await fetchPlayer(destination, {
      method: 'GET', redirect: 'manual', signal: AbortSignal.timeout(3000),
    });
    const isHtml = response.ok && (response.headers.get('content-type') || '').includes('text/html');
    // A generic 200 or an error page is insufficient. The player build includes this marker.
    const available = isHtml && /<meta\s+name=["']ciel-player["']\s+content=["']1["']\s*\/?\s*>/i.test(await response.text());
    if (!isHtml) await response.body?.cancel();
    return Response.json({ available }, { headers: { 'cache-control': 'no-store' } });
  } catch {
    return Response.json({ available: false }, { headers: { 'cache-control': 'no-store' } });
  }
}

export function linkLanding(url, androidIntent, preview) {
  const route = webRoute(url);
  if (!route) {
    // Android-only links such as pairing can still be handled by the mobile app.
    const html = `<!doctype html><meta charset="utf-8"><title>Open Ciel</title>
<script>
if (/Android/i.test(navigator.userAgent) && ${js(url.searchParams.get('ciel_fallback') !== 'web')}) {
  setTimeout(() => location.replace(${js(HOME)}), 1800);
  try { location.href = ${js(androidIntent)}; } catch {}
} else location.replace(${js(HOME)});
</script><noscript><a href="${HOME}">Ciel home</a></noscript>`;
    return new Response(html, { headers });
  }
  const publicUrl = new URL(url.pathname + url.search, HOME).href;
  const appUrl = 'ciel://open?url=' + encodeURIComponent(publicUrl);
  const webUrl = WEB + route;
  const checkUrl = '/_ciel/player-available?url=' + encodeURIComponent(publicUrl);
  const browserUrl = '/_ciel/open-web?url=' + encodeURIComponent(publicUrl);
  const skipApp = url.searchParams.get('ciel_fallback') === 'web';
  const item = preview ?? previewItem(url, route);
  const art = item?.art
    ? `<img src="${escape(item.art)}" alt="" referrerpolicy="no-referrer" onerror="this.hidden=true">` : '';
  const heading = item?.title
    ? `<h1>${escape(item.title)}</h1><p>${item.by ? escape(item.by) + ' · ' : ''}Opening in Ciel…</p>`
    : '<h1>Open in Ciel</h1><p>Opening your link…</p>';
  const html = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex">
${previewHead(item, escape)}
<style>
body{background:#10131b;color:#fff;font:16px system-ui;display:grid;place-items:center;min-height:100vh;margin:0}
main{text-align:center;padding:2rem 1rem;max-width:38rem;min-width:0;overflow-wrap:anywhere}
img{max-width:min(100%,24rem);max-height:36vh;border-radius:1rem;box-shadow:0 12px 48px #0006}
h1{margin:1.2rem 0 .35rem;font-size:clamp(1.5rem,5vw,2rem)}p{margin:0 0 1.5rem;color:#c4cee1}
a{display:inline-block;margin:.4rem;padding:.8rem 1.2rem;border:1px solid #8794af;border-radius:2rem;color:inherit;text-decoration:none}
a:first-of-type{background:#fff;color:#111}
</style></head>
<body><main>${art}${heading}
<a href="${escape(appUrl)}">Open desktop app</a><a id="browser" href="${escape(browserUrl)}">Continue in browser</a><a href="${HOME}">Ciel home</a></main>
<script>
(() => {
  const appUrl = ${js(appUrl)}, webUrl = ${js(webUrl)}, checkUrl = ${js(checkUrl)}, home = ${js(HOME)};
  let timer, left = false, blurredAt = 0;
  const stop = () => { left = true; clearTimeout(timer); };
  const fallback = async () => {
    if (left || document.hidden) return;
    try {
      const response = await fetch(checkUrl, { signal: AbortSignal.timeout(4500), cache: 'no-store' });
      const result = response.ok && await response.json();
      if (!left && !document.hidden) location.replace(result && result.available ? webUrl : home);
    } catch { if (!left && !document.hidden) location.replace(home); }
  };
  document.addEventListener('visibilitychange', () => { if (document.hidden) stop(); });
  window.addEventListener('pagehide', stop);
  window.addEventListener('blur', () => { blurredAt = Date.now(); clearTimeout(timer); });
  window.addEventListener('focus', () => {
    if (!blurredAt || left) return;
    if (Date.now() - blurredAt > 3000) { stop(); return; }
    blurredAt = 0;
    timer = setTimeout(fallback, 1500);
  });
  // Explicit navigation must remain usable after a desktop protocol prompt
  // has blurred the page or stopped the automatic fallback.
  document.getElementById('browser').addEventListener('click', stop);
  if (${js(skipApp)}) { timer = setTimeout(fallback, 0); return; }
  const android = /Android/i.test(navigator.userAgent);
  timer = setTimeout(fallback, 1800);
  try { location.href = android ? ${js(androidIntent)} : appUrl; } catch { /* The fallback remains active. */ }
})();
</script></body></html>`;
  return new Response(html, { headers });
}
