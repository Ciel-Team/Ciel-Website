import test from 'node:test';
import assert from 'node:assert/strict';
import jpeg from 'jpeg-js';
import { GifReader } from 'omggif';
import { canvasGif } from './canvas-gif.js';

const stream = new Response('MP4').body;
const edge = 240;

function media(response) {
  return {
    input(source) {
      assert.equal(source, stream);
      return this;
    },
    transform(options) {
      assert.deepEqual(options, { width: edge, height: edge, fit: 'cover' });
      return this;
    },
    output(options) {
      assert.deepEqual(options, { mode: 'spritesheet', imageCount: 16, duration: '2s' });
      return { response: async () => response };
    },
  };
}

const color = i => [32 + (i % 4) * 64, 32 + Math.floor(i / 4) * 64, 128];

function sheet(cols, rows) {
  const width = cols * edge, height = rows * edge;
  const data = new Uint8Array(width * height * 4);
  for (let i = 0; i < cols * rows; i++) {
    const pixel = [...color(i), 255];
    const start = ((i % cols) + Math.floor(i / cols) * width) * edge;
    for (let y = 0; y < edge; y++) {
      for (let x = 0; x < edge; x++) data.set(pixel, (start + y * width + x) * 4);
    }
  }
  return new Response(jpeg.encode({ data, width, height }, 95).data, { headers: { 'content-type': 'image/jpeg' } });
}

test('turns a two-second Canvas spritesheet into a looping GIF in playback order', async () => {
  const bytes = await canvasGif(media(sheet(8, 2)), stream);
  assert.ok(bytes instanceof Uint8Array);
  const gif = new GifReader(bytes);
  assert.equal(gif.width, edge);
  assert.equal(gif.height, edge);
  assert.equal(gif.loopCount(), 0);
  assert.equal(gif.numFrames(), 16);
  const rgba = new Uint8Array(edge * edge * 4);
  let duration = 0;
  for (let i = 0; i < gif.numFrames(); i++) {
    gif.decodeAndBlitFrameRGBA(i, rgba);
    const center = (edge + 1) * edge * 2;
    color(i).forEach((channel, c) => assert.ok(Math.abs(rgba[center + c] - channel) < 5, 'frame ' + i));
    duration += gif.frameInfo(i).delay;
  }
  assert.equal(duration, 200); // GIF delays are in hundredths of a second.
});

test('plays the clip inside a fixed vertical card with rounded artwork corners', async () => {
  const [w, h] = [288, 384], card = [200, 40, 40];
  const bytes = await canvasGif(media(sheet(4, 4)), stream, sheetPixels => {
    assert.equal(sheetPixels.length, 960 * 960 * 4);
    const rgba = new Uint8Array(w * h * 4);
    for (let i = 0; i < rgba.length; i += 4) rgba.set([...card, 255], i);
    return rgba;
  });
  const gif = new GifReader(bytes);
  assert.deepEqual([gif.width, gif.height, gif.numFrames()], [w, h, 16]);
  const rgba = new Uint8Array(w * h * 4);
  const near = (x, y, want, i) => want.forEach((v, c) =>
    assert.ok(Math.abs(rgba[(y * w + x) * 4 + c] - v) < 12, `frame ${i} at ${x},${y}`));
  for (let i = 0; i < 16; i++) {
    gif.decodeAndBlitFrameRGBA(i, rgba); // Frames build on the previous one, as in a viewer.
    near(144, 144, color(i), i);
    for (const [x, y] of [[5, 5], [144, 330], [24, 24], [263, 263]]) near(x, y, card, i);
  }
});

test('rejects failed transformations, malformed JPEGs and incomplete grids for still fallback', async () => {
  await assert.rejects(canvasGif(media(new Response(null, { status: 503 })), stream));
  await assert.rejects(canvasGif(media(new Response('not a JPEG', { headers: { 'content-type': 'image/jpeg' } })), stream));
  await assert.rejects(canvasGif(media(sheet(1, 1)), stream));
});

test('caps spritesheet bytes even without a content-length header', async () => {
  const response = new Response(new Uint8Array(2 * 1024 * 1024 + 1), { headers: { 'content-type': 'image/jpeg' } });
  await assert.rejects(canvasGif(media(response), stream), /spritesheet too large/);
});
