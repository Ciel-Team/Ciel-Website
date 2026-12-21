// Run: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { mergeReleases, parseFirstTrack, parseSuggestions, parseTopSongs, siteStats } from "./worker.js";

const fixture = (name) => JSON.parse(readFileSync(new URL(`./fixtures/${name}`, import.meta.url), "utf8"));

test("single suggestions carry their OLAK playlist for /play", () => {
  const found = parseSuggestions(fixture("search-all.json"), 20).filter((i) => i.sub.startsWith("Single"));
  assert.ok(found.length > 0 && found.every((i) => /^OLAK5uy_[\w-]+$/.test(i.play)));
});

test("parseFirstTrack reads the first track of a watch queue", () => {
  assert.match(parseFirstTrack(fixture("next-radio.json")), /^[\w-]{11}$/);
  assert.equal(parseFirstTrack({ playlistPanelVideoRenderer: { videoId: "../etc" } }), null);
});

test("parseSuggestions keeps songs, albums and playlists with safe ids, and drops episodes and videos", () => {
  const results = JSON.parse(readFileSync(new URL("./fixtures/search-all.json", import.meta.url), "utf8"));
  const items = parseSuggestions(results, 20);
  assert.deepEqual([...new Set(items.map((i) => i.kind))].sort(), ["album", "playlist", "song"]);
  const id = { song: /^[\w-]{11}$/, album: /^MPREb_[\w-]+$/, playlist: /^VL[\w-]+$/ };
  for (const it of items) {
    assert.match(it.id, id[it.kind]);
    assert.ok(it.title && it.sub);
    assert.ok(!/views|\d+:\d\d/.test(it.sub), it.sub);
    assert.ok(it.art === null || /^https:\/\/(yt3|lh3)\.googleusercontent\.com\/[\w-]+=w120-h120/.test(it.art), it.art);
  }
  assert.ok(!items.some((i) => /^(Episode|Video)/.test(i.sub)));
  assert.equal(parseSuggestions(results).length, 6);
});


test("parseTopSongs keeps the top 20 songs with Apple artwork, upsized, and drops anything else", () => {
  const art = (n) => `https://is1-ssl.mzstatic.com/image/thumb/Music221/v4/1d/${n}/26UMGIM39303.rgb.jpg/100x100bb.jpg`;
  const song = (name, url = art(name.length)) => ({ name, artistName: "A", artworkUrl100: url });
  const feed = { feed: { results: [song("ok"), song("evil", "https://evil.example/x/100x100bb.jpg"), { name: 1, artistName: "A", artworkUrl100: art(1) }, song("x", art('a"><img'))] } };
  assert.deepEqual(parseTopSongs(feed), [{ title: "ok", artist: "A", art: art(2).replace("100x100bb", "600x600bb") }]);
  const many = { feed: { results: Array.from({ length: 25 }, (_, i) => song(`s${i}`)) } };
  assert.equal(parseTopSongs(many).length, 20);
  assert.deepEqual(parseTopSongs(null), []);
});

test("song suggestions carry their album from the Go to album menu", () => {
  const col = (runs) => ({ musicResponsiveListItemFlexColumnRenderer: { text: { runs } } });
  const song = (album) => ({ musicResponsiveListItemRenderer: {
    flexColumns: [col([{ text: "the cure" }]), col([{ text: "Song" }, { text: " • " }, { text: "Olivia Rodrigo" }])],
    playlistItemData: { videoId: "cmzCwz4NkOA" },
    menu: { menuRenderer: { items: [{ menuNavigationItemRenderer: { navigationEndpoint: { browseEndpoint: { browseId: album } } } }] } },
  } });
  assert.equal(parseSuggestions([song("MPREb_V8RKzQSrtms")])[0].album, "MPREb_V8RKzQSrtms");
  assert.equal(parseSuggestions([song('MPREb_"><x')])[0].album, undefined);
});

test("mergeReleases joins both feeds newest first, drops drafts, and trims each release", () => {
  const rel = (tag, date, extra = {}) => ({ name: tag, tag_name: tag, html_url: `https://x/${tag}`, published_at: date, author: {}, assets: [{ name: "a.apk", size: 1, browser_download_url: "https://x/a", download_count: 3, uploader: {} }], ...extra });
  const merged = mergeReleases([[rel("v1", "2026-01-01")], null, [rel("v3", "2026-03-01"), rel("draft", "2026-04-01", { draft: true })]]);
  assert.deepEqual(merged.map((r) => r.tag_name), ["v3", "v1"]);
  assert.deepEqual(Object.keys(merged[0].assets[0]), ["name", "size", "browser_download_url", "download_count"]);
  assert.equal(merged[0].author, undefined);
  assert.equal(mergeReleases([null, null]), null);
});

test("siteStats sums downloads and Ciel stars, and keeps only human contributors with GitHub avatars", () => {
  const releases = [{ assets: [{ download_count: 5 }, { download_count: 2 }] }, { assets: [] }];
  const repos = [{ name: "Ciel", stargazers_count: 4 }, { name: "ciel-addon", stargazers_count: 1 }, { name: "other", stargazers_count: 9 }];
  const avatar = "https://avatars.githubusercontent.com/u/1?v=4";
  const people = [{ login: "a", type: "User", avatar_url: avatar }, { login: "codex", type: "User", avatar_url: avatar }, { login: "bot", type: "Bot", avatar_url: avatar }, { login: "x", type: "User", avatar_url: "https://evil.example/a" }];
  assert.deepEqual(siteStats(releases, repos, people), { downloads: 7, stars: 5, contributors: [{ login: "a", avatar }] });
  assert.deepEqual(siteStats(null, null, null), { contributors: [] });
});
