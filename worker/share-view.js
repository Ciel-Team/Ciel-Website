import { previewHead } from './share-preview.js';

const styles = `
@font-face { font-family:"DM Sans"; font-weight:500; font-display:swap; src:url(/assets/dm-sans/DMSans_500Medium.ttf) format("truetype") }
@font-face { font-family:"DM Sans"; font-weight:800; font-display:swap; src:url(/assets/dm-sans/DMSans_800ExtraBold.ttf) format("truetype") }
* { box-sizing:border-box }
[hidden] { display:none !important }
body {
  margin:0; min-height:100vh; min-height:100svh; display:grid; place-items:center;
  padding:max(1.25rem,env(safe-area-inset-top)) max(7vw,env(safe-area-inset-right))
          max(1.25rem,env(safe-area-inset-bottom)) max(7vw,env(safe-area-inset-left));
  color:white; background:#1c2032; font:500 16px/1.3 "DM Sans",-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;
  -webkit-font-smoothing:antialiased;
}
.ambient,.ambient::after { position:fixed; inset:0; pointer-events:none }
.ambient { overflow:hidden; background:radial-gradient(ellipse at 30% 10%,#596691,#1c2032 80%) }
.ambient img { width:100%; height:100%; object-fit:cover; transform:scale(1.28); filter:blur(8vmax) saturate(1.5) }
.ambient::after { content:""; background:linear-gradient(#0008,#0005 26%,#0009 60%,#09090bd9 100%) }
.music { position:relative; width:min(26rem,86vw,max(15rem,53svh)); max-width:100%; min-width:0 }
header,.brand,.icon,#open,#browser { display:flex; align-items:center }
header { justify-content:space-between; margin:0 -.65rem clamp(1rem,3.5svh,2.25rem) -.45rem }
.brand { margin-right:auto; font-size:1.38rem; font-weight:800; letter-spacing:-.055em }
.brand img { width:2.5rem; height:2.5rem }
a,button { color:inherit; font:inherit; text-decoration:none; -webkit-tap-highlight-color:transparent }
button { border:0; background:none; cursor:pointer; padding:0 }
.icon,#open,#browser { justify-content:center; min-height:44px }
.icon { width:44px; border-radius:50%; margin-left:.24rem }
.icon svg { width:23px; height:23px; fill:none; stroke:currentColor; stroke-width:1.9; stroke-linecap:round; stroke-linejoin:round }
#share .send,#share.native .copy { display:none }
#share.native .send { display:block }
.sleeve {
  position:relative; aspect-ratio:1; overflow:hidden; border-radius:clamp(.625rem,3vw,.875rem);
  background:linear-gradient(145deg,#646f9a,#202536); box-shadow:0 12px 36px #0004,0 2px 5px #0002;
}
.sleeve::before { content:""; position:absolute; inset:20%; background:center/contain no-repeat url(/assets/ciel-mark-white.svg); opacity:.7 }
.sleeve img { position:relative; width:100%; height:100%; display:block; object-fit:cover }
.caption { margin:clamp(1.15rem,3svh,1.8rem) 0 clamp(1.5rem,4.5svh,2.8rem) }
h1,.byline { margin:0; overflow-wrap:anywhere; overflow:hidden; display:-webkit-box; -webkit-box-orient:vertical; -webkit-line-clamp:2 }
h1 { font-size:clamp(1.7rem,min(8vw,4.4svh),2.25rem); font-weight:800; line-height:1.12; letter-spacing:-.04em; padding-bottom:.14em }
.byline { margin-top:.12rem; color:#ffffffe0; font-size:clamp(1.1rem,4.6vw,1.3rem); letter-spacing:-.017em }
#open { gap:.56rem; color:#111; background:white; min-height:3.38rem; font-size:1.06rem; font-weight:800; border-radius:2rem }
#browser { margin:.45rem auto 0; width:fit-content; color:#ffffffdf; font-size:.94rem }
#status:not(:empty) { position:fixed; left:50%; transform:translateX(-50%); bottom:max(1rem,env(safe-area-inset-bottom)); padding:.6rem 1rem; border-radius:2rem; background:#171719; color:#fff }
:focus-visible { outline:3px solid white; outline-offset:4px }
@media (hover:hover) {
  .icon:hover { background:#ffffff1c }
  #open:hover { background:#f1f1f1 }
  #browser:hover { color:white; text-decoration:underline }
}
.icon:active,#open:active,#browser:active { opacity:.7 }
@media (max-height:660px) {
  .music { width:min(100%,max(14rem,45svh)) }
  header { margin-bottom:.7rem }
  .caption { margin:1rem 0 1.12rem }
}
`;

/** The app gets its ordinary deep link. The browser keeps the artwork and never auto-navigates away. */
export function musicView(item, { appUrl, webUrl, browserUrl, androidIntent, skipApp }, escape, js) {
  const kind = { song: 'Song', album: 'Album', artist: 'Artist', playlist: 'Playlist' }[item.kind];
  const art = item.art || (item.kind === 'song' ? `https://i.ytimg.com/vi/${item.id}/hqdefault.jpg` : null);
  const image = alt => art ? `<img src="${escape(art)}" alt="${escape(alt)}" referrerpolicy="no-referrer" onerror="this.hidden=true">` : '';
  const poster = item.poster && new URL(item.poster, item.canonical);
  return `<!doctype html>
<html lang="en"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="robots" content="noindex"><meta name="referrer" content="no-referrer">
<link rel="icon" href="/assets/ciel-mark-white.svg" type="image/svg+xml">
<link rel="alternate" href="${escape(webUrl)}">
${previewHead(item, escape)}
<style>${styles}</style></head>
<body>
<div class="ambient" aria-hidden="true">${image('')}</div>
<main class="music">
  <header>
    <div class="brand"><img src="/assets/ciel-mark-white.svg" width="40" height="40" alt="">Ciel</div>
    ${poster ? `<a id="save" href="${escape(poster.pathname + poster.search)}" download="Ciel.png" class="icon" aria-label="Save image" title="Save image">
      <svg aria-hidden="true" viewBox="0 0 24 24"><path d="M12 3v12m-5-5 5 5 5-5M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4"/></svg>
    </a>` : ''}
    <button id="share" class="icon" aria-label="Copy link" title="Copy link" hidden>
      <svg class="send" aria-hidden="true" viewBox="0 0 24 24"><path d="M12 15V2m-5 5 5-5 5 5M7 10H5a1 1 0 0 0-1 1v9a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-9a1 1 0 0 0-1-1h-2"/></svg>
      <svg class="copy" aria-hidden="true" viewBox="0 0 24 24"><path d="M10 14a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.8 1.8M14 10a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.8-1.8"/></svg>
    </button>
  </header>
  <div class="sleeve">${image(item.kind === 'artist' ? `Artist artwork for ${item.title || kind}` : `Cover art for ${item.title || kind}`)}</div>
  <div class="caption" dir="auto"><h1>${escape(item.title || kind)}</h1>
    <p class="byline" dir="auto">${escape(item.by || (item.title ? kind : 'Ciel'))}</p>
  </div>
  <a id="open" href="${escape(appUrl)}">
    <svg aria-hidden="true" viewBox="0 0 20 20" width="18" height="18"><path fill="currentColor" d="M4 3a1.4 1.4 0 0 1 2.1-1.2l12 7a1.4 1.4 0 0 1 0 2.4l-12 7A1.4 1.4 0 0 1 4 17Z"/></svg>Open in Ciel
  </a>
  <a id="browser" href="${escape(browserUrl)}">Play in browser</a>
  <div id="status" role="status"></div>
</main>
<script>
(() => {
  const link = new URL(location.href);
  link.searchParams.delete('ciel_fallback');
  const share = document.getElementById('share');
  const status = document.getElementById('status');
  const data = { title: document.title, url: link.href };
  const native = typeof navigator.share === 'function';
  if (native) {
    share.className = 'icon native';
    share.title = 'Share link';
    share.setAttribute('aria-label', share.title);
  }
  let timer;
  share.addEventListener('click', async () => {
    if (native) {
      try { await navigator.share(data); return; }
      catch (error) { if (error.name === 'AbortError') return; }
    }
    try {
      await navigator.clipboard.writeText(data.url);
      status.textContent = 'Link copied';
      clearTimeout(timer);
      timer = setTimeout(() => { status.textContent = ''; }, 2200);
    } catch { window.prompt('Copy this link', data.url); }
  });
  share.hidden = false;
  const open = document.getElementById('open');
  if (/Android/i.test(navigator.userAgent)) {
    link.searchParams.set('ciel_fallback', 'web');
    open.href = ${js(androidIntent)}.replace(/;S[.]browser_fallback_url=[^;]+;end$/, ';S.browser_fallback_url=' + encodeURIComponent(link.href) + ';end');
  } else open.href = ${js(appUrl)};
  if (!${js(skipApp)}) {
    try { location.href = open.href; } catch { /* The card and browser action stay available. */ }
  }
})();
</script>
</body></html>`;
}
