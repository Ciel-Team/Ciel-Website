import test from 'node:test';
import assert from 'node:assert/strict';
import jpeg from 'jpeg-js';
import { GifReader } from 'omggif';
import { readFileSync } from 'node:fs';
import worker, { CardRenderer } from './worker.js';
import { cardFields, cardUrl, jpegCard } from './share-preview.js';

const origin = 'https://ciel.party';
const cover = 'https://i.scdn.co/image/album';
const spotify = 'https://canvaz.scdn.co/upload/artist/track.cnvs.mp4';
const song = { art: cover, kind: 'song', title: 'Song', by: '' };
const poster = cardUrl(song);
const imageUrl = src => cardUrl(song, src);
const ASSETS = { fetch: async req => new Response(readFileSync(new URL('../public' + new URL(req.url).pathname, import.meta.url))) };
const jpegCover = () => new Response(jpeg.encode({ width: 64, height: 64, data: new Uint8Array(64 * 64 * 4).fill(180) }).data,
  { headers: { 'content-type': 'image/jpeg' } });
const draw = (url, env, ctx = { waitUntil() {} }) => worker.fetch(request(url), { ...env, CARDS: {
  idFromName: name => name, get: () => ({ fetch: async req => new CardRenderer(ctx, env).fetch(req) }),
} }, ctx);
const request = url => new Request(url, { headers: { 'user-agent': 'Discordbot' } });
const watch = origin + '/watch?v=abcdefghijk&title=Song&art=' + encodeURIComponent(cover);

test('checks the public song then album, or uses a matched lyrics clip without a lookup', async t => {
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (src, options) => {
    if (options.method === 'POST') throw Error('offline');
    calls.push(src);
    assert.equal(options.method, 'HEAD');
    assert.equal(options.redirect, 'manual');
    return new Response(null, { status: src.includes('/album/') ? 200 : 404, headers: { 'content-type': 'video/mp4' } });
  });
  const still = jpegCard(poster);
  const page = async (url, env = { MEDIA: {} }) => (await worker.fetch(request(url), env, {})).text();
  const images = html => [...html.matchAll(/property="og:image" content="([^"]*)"/g)].map(m => m[1].replaceAll('&amp;', '&'));
  assert.deepEqual(images(await page(watch + '&clip=' + encodeURIComponent(spotify))), [imageUrl(spotify)]);
  assert.deepEqual(images(await page(watch, {})), [still]);
  assert.equal(calls.length, 0);
  const album = 'https://listen.ciel.party/canvas/album/MPREb_123.mp4';
  assert.deepEqual(images(await page(watch + '&album=MPREb_123')), [imageUrl(album)]);
  assert.deepEqual(calls, ['https://listen.ciel.party/canvas/song/abcdefghijk.mp4', album]);
  assert.deepEqual(images(await page(watch + '&clip=https://untrusted.test/x.mp4')), [still]);
  assert.deepEqual(images(await page(watch.replace('/watch?v=abcdefghijk&', '/channel/UC123?'))), [still.replace('kind=song', 'kind=artist')]);
  assert.equal(calls.at(-1), 'https://listen.ciel.party/canvas/artist/UC123.mp4');
  // Other chat apps show one frame, so they get a still without waiting for a clip.
  const before = calls.length;
  for (const agent of ['WhatsApp/2.23', 'Twitterbot/1.0', 'facebookexternalhit/1.1']) {
    const res = await worker.fetch(new Request(watch + '&clip=' + encodeURIComponent(spotify), { headers: { 'user-agent': agent } }), { MEDIA: {} }, {});
    assert.deepEqual(images(await res.text()), [agent.startsWith('Twitterbot') ? cover : still]);
  }
  assert.equal(calls.length, before);
});

test('serves a vertical card GIF and caches it per clip and card text', async t => {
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
  for (const image of [imageUrl(spotify), imageUrl(spotify) + '&ignored=1', cardUrl({ ...song, title: 'Other' }, spotify)]) {
    const response = await draw(image, { MEDIA, ASSETS });
    assert.equal(response.headers.get('content-type'), 'image/gif');
    const gif = new GifReader(new Uint8Array(await response.arrayBuffer()));
    assert.equal(gif.numFrames(), 16);
    assert.deepEqual([gif.width, gif.height], [288, 384]);
  }
  assert.equal(download.mock.callCount(), 2);
});

test('serves a vertical PNG or JPEG card, or the plain cover when it cannot be drawn', async t => {
  const download = t.mock.method(globalThis, 'fetch', async () => jpegCover());
  const get = fields => draw(cardUrl(fields), { ASSETS });
  const response = await get({ ...song, title: 'A very long title that cannot possibly fit on a single line of the card' });
  assert.equal(response.headers.get('content-type'), 'image/png');
  const png = Buffer.from(await response.arrayBuffer());
  assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [720, 960]);

  const small = await draw(jpegCard(poster), { ASSETS });
  assert.equal(small.headers.get('content-type'), 'image/jpeg');
  const { width, height } = jpeg.decode(new Uint8Array(await small.arrayBuffer()));
  assert.deepEqual([width, height], [720, 960]);

  // DM Sans has no glyphs for these, so a card would have blank text.
  for (const title of ['夜に駆ける', 'أنت عمري', '💔']) {
    assert.equal(cardFields({ ...song, title }), null);
    assert.equal((await get({ ...song, title })).headers.get('location'), cover);
  }
  assert.equal(cardFields({ ...song, title: 'Chill ☀️ Été 👩🏽‍🚀 Mix™ 🇫🇷' }).title, 'Chill Été Mix™');
  assert.ok(cardFields({ ...song, title: 'Beyonce\u0301 – Déjà Vu “Živé”…' }));
  assert.equal(download.mock.callCount(), 2);
  download.mock.mockImplementation(async () => new Response(null, { status: 404 }));
  assert.equal((await get(song)).headers.get('location'), cover);
  const spoofed = await get({ ...song, art: 'https://example.org/x.jpg' });
  assert.equal(spoofed.headers.get('location'), origin + '/assets/ciel-social-card.webp');
  assert.equal(download.mock.callCount(), 3);
});

test('only permitted MP4 paths are fetched, with a still fallback on errors or oversized videos', async t => {
  const download = t.mock.method(globalThis, 'fetch', async () => new Response('mp4', {
    headers: { 'content-type': 'video/mp4', 'content-length': '99999999' },
  }));
  const env = { MEDIA: { input: t.mock.fn(() => { throw Error('unavailable'); }) } };
  const fallback = async src => {
    const result = await draw(imageUrl(src), env);
    assert.equal(result.status, 302);
    assert.equal(result.headers.get('location'), poster);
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
  const result = await draw(unsafe, {});
  assert.equal(result.headers.get('location'), origin + '/assets/ciel-social-card.webp');
});

test('a failing renderer still gives the link its cover', async () => {
  const CARDS = { idFromName: name => name, get: () => ({ fetch: async () => { throw Error('Exceeded CPU limit'); } }) };
  for (const image of [jpegCard(poster), poster, imageUrl(spotify)]) {
    const response = await worker.fetch(request(image), { CARDS }, {});
    assert.equal(response.status, 302);
    assert.equal(response.headers.get('location'), cover);
  }
});
