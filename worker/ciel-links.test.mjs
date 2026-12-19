import test from 'node:test';
import assert from 'node:assert/strict';
import { runInNewContext } from 'node:vm';
import { webRoute, webDestination, linkLanding, playerAvailability } from './ciel-links.js';
import worker from './worker.js';

test('routes public Ciel links to player pages', () => {
  assert.equal(webRoute(new URL('https://ciel.party/watch?v=abcdefghijk')), '/watch?v=abcdefghijk');
  assert.equal(webRoute(new URL('https://ciel.party/browse/MPREb_123')), '/album/MPREb_123');
  assert.equal(webRoute(new URL('https://ciel.party/channel/UC123')), '/artist/UC123');
  assert.equal(webRoute(new URL('https://ciel.party/playlist?list=PL123')), '/playlist/PL123');
  assert.equal(webRoute(new URL('https://ciel.party/playlist?list=VLPL123')), '/playlist/PL123');
  assert.equal(webRoute(new URL('https://ciel.party/invite/ab12cd?server=https%3A%2F%2Fexample.com')), '/invite/AB12CD?server=https%3A%2F%2Fexample.com');
  assert.equal(webRoute(new URL('https://ciel.party/search?q=hello%20world')), '/search?q=hello%20world');
  assert.equal(webRoute(new URL('https://ciel.party/browse/VL123')), '/playlist/VL123');
  assert.equal(webRoute(new URL('https://ciel.party/browse/other')), '/browse/other');
  assert.equal(webRoute(new URL('https://ciel.party/watch?v=bad')), null);
});
test('offers the desktop handoff and browser fallback', async () => {
  const response = linkLanding(new URL('https://ciel.party/watch?v=abcdefghijk'), 'intent://example');
  const html = await response.text();
  assert.match(html, /ciel:\/\/open\?url=/);
  assert.match(html, /https:\/\/web\.ciel\.party\/watch\?v=abcdefghijk/);
});

test('checks only the trusted web player and reports unavailable routes', async () => {
  const check = (target) => new URL('https://ciel.party/_ciel/player-available?url=' + encodeURIComponent(target));
  let requested;
  const fetchPlayer = async (url) => {
    requested = url;
    return new Response('<html><meta name="ciel-player" content="1"></html>', { headers: { 'content-type': 'text/html' } });
  };
  assert.deepEqual(await (await playerAvailability(check('https://ciel.party/watch?v=abcdefghijk'), fetchPlayer)).json(), { available: true });
  assert.equal(requested, 'https://web.ciel.party/watch?v=abcdefghijk');
  requested = null;
  assert.deepEqual(await (await playerAvailability(check('https://evil.example/watch?v=abcdefghijk'), fetchPlayer)).json(), { available: false });
  assert.equal(requested, null);
  assert.deepEqual(await (await playerAvailability(check('https://ciel.party/watch?v=abcdefghijk'), async () => new Response('', { status: 404 }))).json(), { available: false });
  assert.deepEqual(await (await playerAvailability(check('https://ciel.party/watch?v=abcdefghijk'), async () => new Response('<html>Page not found</html>', { headers: { 'content-type': 'text/html' } }))).json(), { available: false });
  assert.deepEqual(await (await playerAvailability(check('https://ciel.party/watch?v=bad'), fetchPlayer)).json(), { available: false });
  assert.deepEqual(await (await playerAvailability(check('https://ciel.party.evil.example/watch?v=abcdefghijk'), fetchPlayer)).json(), { available: false });
  assert.deepEqual(await (await playerAvailability(check('https://ciel.party@evil.example/watch?v=abcdefghijk'), fetchPlayer)).json(), { available: false });
  assert.deepEqual(await (await playerAvailability(check('https://ciel.party/watch?v=abcdefghijk'), async () => { throw Error('offline'); })).json(), { available: false });
});

async function simulateLanding(available, hidden = false, skip = false) {
  const response = linkLanding(new URL('https://ciel.party/playlist?list=PL123' + (skip ? '&ciel_fallback=web' : '')), 'intent://example');
  const html = await response.text();
  const script = html.match(/<script>([\s\S]*?)<\/script>/)[1];
  let scheduled, destination, launched, checked = false;
  const location = { set href(value) { launched = value; }, replace(value) { destination = value; } };
  const document = { hidden, addEventListener() {}, getElementById() { return { addEventListener() {} }; } };
  runInNewContext(script, {
    document, window: { addEventListener() {} }, navigator: { userAgent: 'Windows' }, location,
    AbortSignal, setTimeout(fn) { scheduled = fn; return 1; }, clearTimeout() {},
    async fetch() { checked = true; return { ok: true, json: async () => ({ available }) }; },
  });
  if (scheduled) await scheduled();
  return { destination, launched, checked };
}

test('nonmusic handoffs still try desktop, then web, then home when the player is unavailable', async () => {
  const web = await simulateLanding(true);
  assert.match(web.launched, /^ciel:\/\/open\?url=/);
  assert.equal(web.destination, 'https://web.ciel.party/playlist/PL123');
  const home = await simulateLanding(false);
  assert.equal(home.destination, 'https://ciel.party/');
  const opened = await simulateLanding(true, true);
  assert.equal(opened.checked, false);
  assert.equal(opened.destination, undefined);
  const webOnly = await simulateLanding(true, false, true);
  assert.equal(webOnly.launched, undefined);
  assert.equal(webOnly.destination, 'https://web.ciel.party/playlist/PL123');
});

test('a playlist browser link still navigates after the desktop prompt stopped the fallback', async () => {
  const html = await (await linkLanding(new URL('https://ciel.party/playlist?list=PL123'), 'intent://example')).text();
  const href = html.match(/<a id="browser" href="([^"]+)"/)[1];
  const script = html.match(/<script>([\s\S]*?)<\/script>/)[1];
  const windowEvents = {}, documentEvents = {}, linkEvents = {};
  const document = {
    hidden: false,
    addEventListener(name, fn) { documentEvents[name] = fn; },
    getElementById() { return { addEventListener(name, fn) { linkEvents[name] = fn; } }; }
  };
  runInNewContext(script, {
    document, window: { addEventListener(name, fn) { windowEvents[name] = fn; } },
    navigator: { userAgent: 'Windows' }, location: {}, AbortSignal,
    Date: { now: (() => { let time = 1000; return () => time += 4000; })() },
    setTimeout() { return 1; }, clearTimeout() {},
  });
  windowEvents.blur();
  windowEvents.focus();
  let prevented = false;
  linkEvents.click({ preventDefault() { prevented = true; } });
  assert.equal(prevented, false);
  const target = new URL(href, 'https://ciel.party');
  assert.equal(target.pathname, '/_ciel/open-web');
  assert.equal(target.searchParams.get('url'), 'https://ciel.party/playlist?list=PL123');
});

test('music pages show one vertical cover, title, credits and working card controls', async () => {
  for (const [path, kind, byline] of [
    ['/watch?v=abcdefghijk', 'song', 'Aria &amp; Co'],
    ['/browse/MPREb_album', 'album', 'Aria &amp; Co'],
    ['/channel/UC123', 'artist', 'Artist'],
  ]) {
    const canonical = 'https://ciel.party' + path;
    const html = await linkLanding(new URL(canonical), 'intent://test', {
      kind, title: 'Echo & <Test>', by: kind === 'artist' ? '' : 'Aria & Co',
      canonical, art: 'https://lh3.googleusercontent.com/sleeve', poster: 'https://ciel.party/_ciel/card.png?kind=' + kind,
    }).text();
    assert.match(html, /<main class="music">/);
    assert.match(html, /<h1>Echo &amp; &lt;Test&gt;<\/h1>/);
    assert.ok(html.includes('class="byline" dir="auto">' + byline));
    assert.match(html, /class="sleeve">[\s\S]*?<img src="https:\/\/lh3.googleusercontent.com\/sleeve"/);
    assert.match(html, /id="save" href="\/_ciel\/card.png\?kind=\w+" download=/);
    assert.match(html, /id="open" href="ciel:\/\/open\?url=/);
    assert.match(html, /id="browser" href="\/_ciel\/open-web\?url=/);
    assert.doesNotMatch(html, /Ciel home|Opening in Ciel|player-available|location.replace\(/);
  }
});

async function musicPage({ android = false, fallback = false, share } = {}) {
  const url = new URL('https://ciel.party/watch?v=abcdefghijk&title=Night&art=https%3A%2F%2Fi.scdn.co%2Fcover');
  if (fallback) url.searchParams.set('ciel_fallback', 'web');
  const html = await (await worker.fetch(new Request(url), {}, {})).text();
  const script = html.match(/<script>([\s\S]*?)<\/script>/)[1];
  const nodes = {};
  const getElementById = id => nodes[id] ??= {
    setAttribute(key, value) { this[key] = value; },
    addEventListener(key, handler) { this[key] = handler; },
  };
  const launches = [], copied = [];
  runInNewContext(script, {
    URL, encodeURIComponent,
    document: { getElementById, title: 'Night on Ciel' },
    navigator: { userAgent: android ? 'Android' : 'Windows', share, clipboard: {
      writeText: async url => copied.push(url),
    } },
    location: { get href() { return url.href; }, set href(value) { launches.push(value); } },
    setTimeout() {}, clearTimeout() {},
  });
  return { launches, copied, url, nodes };
}

test('music links try the app once, stay on the page, and copy the original metadata', async () => {
  const { launches, copied, url, nodes } = await musicPage();
  assert.deepEqual(launches, ['ciel://open?url=' + encodeURIComponent('https://ciel.party/watch?v=abcdefghijk')]);
  await nodes.share.click();
  assert.deepEqual(copied, [url.href]);
  assert.match(nodes.status.textContent, /copied/i);
});

test('Android retains artwork in the browser fallback without looping or leaking it to the app', async () => {
  const { launches, url } = await musicPage({ android: true });
  assert.equal(launches.length, 1);
  assert.match(launches[0], /^intent:\/\/ciel.party\/watch\?v=abcdefghijk#Intent/);
  const fallback = new URL(decodeURIComponent(launches[0].match(/browser_fallback_url=([^;]+)/)[1]));
  assert.equal(fallback.searchParams.get('ciel_fallback'), 'web');
  assert.equal(fallback.searchParams.get('art'), url.searchParams.get('art'));
  let shared;
  const returned = await musicPage({ android: true, fallback: true, share: async data => { shared = data; } });
  assert.deepEqual(returned.launches, []);
  assert.match(returned.nodes.open.href, /^intent:\/\//);
  await returned.nodes.share.click();
  assert.equal(shared.url, url.href);
  assert.deepEqual(returned.copied, []);
});

test('the site serves handoffs for every shared link and rejects unsafe web redirects', async () => {
  const env = { ASSETS: { fetch: () => new Response('asset') } };
  for (const path of [
    '/watch?v=abcdefghijk', '/browse/MPREb_123', '/channel/UC123',
    '/playlist?list=PL123', '/invite/ab12cd?server=https%3A%2F%2Fexample.com',
    '/search?q=hello%20world',
  ]) {
    const response = await worker.fetch(new Request('https://ciel.party' + path), env, {});
    const html = await response.text();
    assert.equal(response.status, 200, path);
    assert.match(html, /ciel:\/\/open\?url=/, path);
    assert.match(html, /\/_ciel\/open-web\?url=/, path);
    assert.match(html, /intent:\/\//, path);
  }
  const bad = await worker.fetch(new Request('https://ciel.party/_ciel/open-web?url=https%3A%2F%2Fevil.example%2Fwatch%3Fv%3Dabcdefghijk'), env, {});
  assert.equal(bad.headers.get('location'), 'https://ciel.party/');
  const explicit = await worker.fetch(new Request('https://ciel.party/_ciel/open-web?url=' + encodeURIComponent('https://ciel.party/watch?v=O-7oIwVtT_E')), env, {});
  assert.equal(explicit.headers.get('location'), 'https://web.ciel.party/watch?v=O-7oIwVtT_E');
  assert.equal(webDestination('https://ciel.party@evil.example/watch?v=O-7oIwVtT_E'), null);
  const play = await worker.fetch(new Request('https://ciel.party/play?v=abcdefghijk'), env, {});
  assert.equal(play.headers.get('location'), 'https://ciel.party/watch?v=abcdefghijk');
  const desktop = await worker.fetch(new Request('https://ciel.party/download'), env, {});
  assert.equal(desktop.headers.get('location'), 'https://github.com/diimhaze/Ciel-Desktop/releases/latest');
  const android = await worker.fetch(new Request('https://ciel.party/download', { headers: { 'user-agent': 'Android' } }), env, {});
  assert.equal(android.headers.get('location'), 'https://github.com/diimhaze/Ciel/releases/latest');
  const home = await worker.fetch(new Request('https://ciel.party/'), env, {});
  assert.equal(await home.text(), 'asset');
});

