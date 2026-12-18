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
  const response = linkLanding(new URL('https://ciel.party/watch?v=abcdefghijk' + (skip ? '&ciel_fallback=web' : '')), 'intent://example');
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

test('tries desktop first, then web, then home when the player is unavailable', async () => {
  const web = await simulateLanding(true);
  assert.match(web.launched, /^ciel:\/\/open\?url=/);
  assert.equal(web.destination, 'https://web.ciel.party/watch?v=abcdefghijk');
  const home = await simulateLanding(false);
  assert.equal(home.destination, 'https://ciel.party/');
  const opened = await simulateLanding(true, true);
  assert.equal(opened.checked, false);
  assert.equal(opened.destination, undefined);
  const webOnly = await simulateLanding(true, false, true);
  assert.equal(webOnly.launched, undefined);
  assert.equal(webOnly.destination, 'https://web.ciel.party/watch?v=abcdefghijk');
});

test('browser link still navigates after the desktop prompt stopped the fallback', async () => {
  const html = await (await linkLanding(new URL('https://ciel.party/watch?v=O-7oIwVtT_E'), 'intent://example')).text();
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
  assert.equal(target.searchParams.get('url'), 'https://ciel.party/watch?v=O-7oIwVtT_E');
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

