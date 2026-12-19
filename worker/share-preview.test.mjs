import test from 'node:test';
import assert from 'node:assert/strict';
import worker from './worker.js';

const origin = 'https://ciel.party';
const cover = 'https://yt3.googleusercontent.com/album_art=w60-h60-l90-rj';
const portrait = 'https://is1-ssl.mzstatic.com/image/thumb/Artist/example/800x800bb.jpg';
const page = async (path, params = {}, headers = {}) => {
  const url = new URL(path, origin);
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
  return (await worker.fetch(new Request(url, { headers }), {}, {})).text();
};

test('song, album and artist previews use the shared artwork before JavaScript runs', async () => {
  for (const [path, type, art] of [
    ['/watch?v=abcdefghijk', 'music.song', cover],
    ['/browse/MPREb_123', 'music.album', cover],
    ['/channel/UC123', 'profile', portrait],
    ['/browse/UC123', 'profile', portrait],
  ]) {
    const html = await page(path, { title: 'Earth & Sky', by: 'Aria', art });
    const head = html.split('</head>')[0];
    const image = art === cover ? cover.replace('w60-h60', 'w1200-h1200') : art;
    assert.ok(head.includes(`property="og:type" content="${type}"`), path);
    assert.ok(head.includes(`property="og:url" content="${origin + path}"`), path);
    const square = art === cover ? cover.replace('w60-h60', 'w640-h640') : art.replace('800x800bb', '640x640cc');
    assert.ok(head.includes(`property="og:image" content="${square}"`), path);
    assert.ok(head.includes(`name="twitter:image" content="${square}"`), path);
    assert.match(head, /og:image:width" content="640"><meta property="og:image:height" content="640"/);
    assert.match(head, /property="og:title" content="Earth &amp; Sky/);
    assert.match(head, /name="twitter:card" content="summary"/);
    assert.ok(html.includes(`<img src="${image}"`));
    assert.match(html, /<h1>Earth &amp; Sky<\/h1>/);
    if (type !== 'profile') assert.match(head, /Aria/);
    assert.ok(html.includes('ciel://open?url=' + encodeURIComponent(origin + path)));
    assert.doesNotMatch(html.split('<script>')[1], /title=|art=|clip=|album=/);
  }
});

test('only ambiguous browse pages use the kind hint, with no change to the player destination', async () => {
  const artist = await page('/browse/other', { title: 'Aria', kind: 'artist', art: portrait });
  assert.match(artist, /property="og:type" content="profile"/);
  assert.match(artist, /web\.ciel\.party\/browse\/other/);
  const album = await page('/browse/VLOLAK5uy_123', { title: 'Album', kind: 'album', art: cover });
  assert.match(album, /property="og:type" content="music.album"/);
  assert.match(await page('/channel/UC123', { kind: 'album' }), /property="og:type" content="profile"/);
  for (const path of ['/playlist?list=PL123', '/browse/VLPL123', '/invite/123456', '/search?q=song', '/watch?v=no']) {
    assert.doesNotMatch(await page(path, { title: 'Spoof', kind: 'artist', art: cover }), /property="og:image"/);
  }
});

test('preview hints cannot inject HTML, leak credentials or put a video in an image tag', async () => {
  for (const art of [
    'file:///local/art.jpg', 'https://yt3.googleusercontent.com.evil.test/x', 'https://user@i.scdn.co/abc',
    'https://i.scdn.co:444/abc', 'https://i.scdn.co/abc?token=secret', 'https://resources.tidal.com/v.mp4',
    'https://lh3.googleusercontent.com/' + 'x'.repeat(513),
  ]) {
    const html = await page('/watch?v=abcdefghijk', { title: '"><script>alert(1)</script>', art });
    assert.doesNotMatch(html, /<script>alert|secret|file:\/\/|evil\.test|v\.mp4/);
    assert.match(html, /property="og:image" content="https:\/\/i\.ytimg\.com\/vi\/abcdefghijk\/hqdefault.jpg"/);
  }
});

test('old links resolve the exact song, album or artist for preview fetches and fail open', async (t) => {
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    calls.push(url);
    assert.equal(options.redirect, 'manual');
    const { videoId, browseId } = JSON.parse(options.body);
    if (videoId) {
      const contents = ['otherItem01', videoId].map(id => ({
        playlistPanelVideoRenderer: { videoId: id, title: { runs: [{ text: id }] }, longBylineText: { runs: [{ text: 'Aria • Skylines • 2020' }] },
          shortBylineText: { runs: [{ text: 'Aria' }] }, thumbnail: { thumbnails: [{ url: cover }] } },
      }));
      const musicQueueRenderer = { content: { playlistPanelRenderer: { contents } } };
      const tabs = [{ tabRenderer: { content: { musicQueueRenderer } } }];
      const tabbedRenderer = { watchNextTabbedResultsRenderer: { tabs } };
      return Response.json({ contents: { singleColumnMusicWatchNextResultsRenderer: { tabbedRenderer } } });
    }
    if (browseId === 'UCoffline') throw Error('offline');
    return Response.json({ header: { musicImmersiveHeaderRenderer: { monthlyListenerCount: { runs: [{ text: '5M monthly audience' }] } } },
      contents: { twoColumnBrowseResultsRenderer: { tabs: [{ tabRenderer: { content: { sectionListRenderer: { contents: [{ musicResponsiveHeaderRenderer: {
        subtitle: { runs: [{ text: 'Album • 1997' }] }, secondSubtitle: { runs: [{ text: '12 songs • 54 minutes' }] },
      } }] } } } }] } },
      microformat: { microformatDataRenderer: {
      title: 'Old ' + browseId, thumbnail: { thumbnails: [{ url: portrait }] },
    } } });
  });
  const bot = { 'user-agent': 'Discordbot' };
  const song = await page('/watch?v=abcdefghijk', {}, bot);
  assert.match(song, /property="og:title" content="abcdefghijk/);
  assert.doesNotMatch(song, /otherItem01/);
  assert.match(song, /property="og:description" content="Aria · Skylines · Song · 2020"/);
  for (const [id, details] of [['UCartist', 'Artist · 5M monthly audience'], ['MPREb_album', 'Album · 1997 · 12 songs']]) {
    const html = await page('/browse/' + id, {}, bot);
    assert.ok(html.includes(`property="og:description" content="${details}"`), id);
    assert.ok(html.includes('Old ' + id) && html.includes(portrait));
  }
  assert.match(await page('/channel/UCoffline', {}, bot), /ciel:\/\/open\?url=/);
  assert.equal(calls.length, 4);
  // App links already have a title and art. A chat app still needs the details, a browser does not.
  await page('/channel/UCreal', { title: 'Artist', art: portrait }, { ...bot, 'sec-fetch-mode': 'navigate' });
  assert.equal(calls.length, 4);
  assert.match(await page('/browse/MPREb_app', { title: 'Mine', by: 'Aria', art: cover }, bot), /content="Aria · Album · 1997 · 12 songs"/);
  // Opening an old link in a browser needs its artwork for the page.
  const opened = await page('/channel/UCreal', {}, { 'sec-fetch-mode': 'navigate', 'user-agent': 'Mozilla' });
  assert.match(opened, /<h1>Old UCreal<\/h1>/);
  assert.equal(calls.length, 6);
});
