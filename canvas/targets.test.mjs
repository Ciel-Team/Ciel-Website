import assert from "node:assert/strict";
import { canvasTargetFromLink as t, canvasAsset } from "./public/targets.mjs";

assert.deepEqual(t("https://ciel.party/watch?v=dQw4w9WgXcQ"), { kind: "song", id: "dQw4w9WgXcQ" });
assert.deepEqual(t("  https://music.youtube.com/watch?v=dQw4w9WgXcQ&si=x "), { kind: "song", id: "dQw4w9WgXcQ" });
assert.deepEqual(t("https://music.youtube.com/browse/MPREb_abc"), { kind: "album", id: "MPREb_abc" });
assert.deepEqual(t("https://music.youtube.com/playlist?list=PLabc"), { kind: "playlist", id: "PLabc" });
assert.deepEqual(t("https://music.youtube.com/channel/UCabc"), { kind: "artist", id: "UCabc" });
assert.deepEqual(t("https://youtu.be/dQw4w9WgXcQ"), { kind: "song", id: "dQw4w9WgXcQ" });
assert.deepEqual(t("https://ciel.party/channel/UCabc_123"), { kind: "artist", id: "UCabc_123" });
assert.deepEqual(t("https://ciel.party/browse/MPREb_abc"), { kind: "album", id: "MPREb_abc" });
assert.deepEqual(t("https://ciel.party/browse/VLPLabc"), { kind: "playlist", id: "PLabc" });
assert.deepEqual(t("https://ciel.party/playlist?list=PLabc"), { kind: "playlist", id: "PLabc" });
assert.deepEqual(t("https://ciel.party/open/album/MPREb_abc"), { kind: "album", id: "MPREb_abc" });
for (const bad of ["", "nope", "https://evil.com/watch?v=dQw4w9WgXcQ", "https://ciel.party/watch?v=short",
  "https://ciel.party/browse/FEmusic_home", "javascript:alert(1)", "https://ciel.party/open/album/../x"]) {
  assert.equal(t(bad), null, bad);
}
assert.equal(canvasAsset({ kind: "song", id: "dQw4w9WgXcQ" }), "dQw4w9WgXcQ");
assert.equal(canvasAsset(null), null);
console.log("targets ok");
