import test from 'node:test';
import assert from 'node:assert/strict';
import jpeg from 'jpeg-js';
import { GifReader } from 'omggif';
import worker from './worker.js';

const origin = 'https://ciel.party';
const cover = 'https://i.scdn.co/image/album';
const spotify = 'https://canvaz.scdn.co/upload/artist/track.cnvs.mp4';
const imageUrl = src => origin + '/_ciel/canvas.gif?' + new URLSearchParams({ src, art: cover });
const request = url => new Request(url, { headers: { 'user-agent': 'Discordbot' } });
const watch = origin + '/watch?v=abcdefghijk&title=Song&art=' + encodeURIComponent(cover);

test('checks the public song then album, or uses a matched lyrics clip without a lookup', async t => {
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (src, options) => {
    calls.push(src);
    assert.equal(options.method, 'HEAD');
    assert.equal(options.redirect, 'manual');
    return new Response(null, { status: src.includes('/album/') ? 200 : 404, headers: { 'content-type': 'video/mp4' } });
  });
  const page = async (url, env = { MEDIA: {} }) => (await worker.fetch(request(url), env, {})).text();
  const images = html => [...html.matchAll(/property="og:image" content="([^"]*)"/g)].map(m => m[1].replaceAll('&amp;', '&'));
  assert.deepEqual(images(await page(watch + '&clip=' + encodeURIComponent(spotify))), [imageUrl(spotify), cover]);
  assert.deepEqual(images(await page(watch, {})), [cover]);
  assert.equal(calls.length, 0);
  const album = 'https://listen.ciel.party/canvas/album/MPREb_123.mp4';
  assert.deepEqual(images(await page(watch + '&album=MPREb_123')), [imageUrl(album), cover]);
  assert.deepEqual(calls, ['https://listen.ciel.party/canvas/song/abcdefghijk.mp4', album]);
  assert.deepEqual(images(await page(watch + '&clip=https://untrusted.test/x.mp4')), [cover]);
  assert.deepEqual(images(await page(watch.replace('/watch?v=abcdefghijk&', '/channel/UC123?'))), [cover]);
  assert.equal(calls.at(-1), 'https://listen.ciel.party/canvas/artist/UC123.mp4');
});

test('serves a real GIF, reusing the cached conversion even when the fallback artwork changes', async t => {
  const cache = new Map();
  const previous = globalThis.caches;
  globalThis.caches = { default: {
    match: async key => cache.get(key.url)?.clone(),
    put: async (key, value) => cache.set(key.url, value),
  } };
  t.after(() => { if (previous) globalThis.caches = previous; else delete globalThis.caches; });
  const download = t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(url, spotify);
    assert.equal(options.redirect, 'manual');
    return new Response('movie', { headers: { 'content-type': 'video/mp4', 'content-length': '5' } });
  });
  const MEDIA = {
    input(body) { assert.ok(body); return this; },
    transform() { return this; },
    output() { return this; },
    response() {
      const sheet = jpeg.encode({ width: 960, height: 960, data: new Uint8Array(960 * 960 * 4) });
      return new Response(sheet.data, { headers: { 'content-type': 'image/jpeg' } });
    },
  };
  for (const image of [imageUrl(spotify), imageUrl(spotify).replace('album', 'other')]) {
    const response = await worker.fetch(request(image), { MEDIA }, { waitUntil() {} });
    assert.equal(response.headers.get('content-type'), 'image/gif');
    const gif = new GifReader(new Uint8Array(await response.arrayBuffer()));
    assert.equal(gif.numFrames(), 16);
  }
  assert.equal(download.mock.callCount(), 1);
});

test('only permitted MP4 paths are fetched, with a still fallback on errors or oversized videos', async t => {
  const download = t.mock.method(globalThis, 'fetch', async () => new Response('mp4', {
    headers: { 'content-type': 'video/mp4', 'content-length': '99999999' },
  }));
  const env = { MEDIA: { input: t.mock.fn(() => { throw Error('unavailable'); }) } };
  const fallback = async src => {
    const result = await worker.fetch(request(imageUrl(src)), env, {});
    assert.equal(result.status, 302);
    assert.equal(result.headers.get('location'), cover);
  };
  for (const src of [
    'https://localhost/clip.mp4', spotify + '?token=private', spotify.replace('upload', '..'),
    'https://listen.ciel.party/canvas/artist/../../secret.mp4', 'https://listen.ciel.party.evil/canvas/song/abcdefghijk.mp4',
  ]) await fallback(src);
  assert.equal(download.mock.callCount(), 0);
  await fallback(spotify);
  assert.equal(env.MEDIA.input.mock.callCount(), 0);
  download.mock.mockImplementation(async () => Response.redirect('https://example.org/other', 302));
  await fallback(spotify);
  assert.equal(env.MEDIA.input.mock.callCount(), 0);
  download.mock.mockImplementation(async () => new Response('mp4', {
    headers: { 'content-type': 'video/mp4', 'content-length': '3' },
  }));
  await fallback('https://listen.ciel.party/canvas/album/MPREb_123.mp4');
  assert.equal(env.MEDIA.input.mock.callCount(), 1);
  const unsafe = new URL(imageUrl(spotify));
  unsafe.searchParams.set('art', 'https://example.org/untrusted');
  const result = await worker.fetch(request(unsafe), {}, {});
  assert.equal(result.headers.get('location'), origin + '/assets/ciel-social-card.webp');
});
