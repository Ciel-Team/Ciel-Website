import decode from 'jpeg-js/lib/decoder.js';
import gifenc from 'gifenc/dist/gifenc.js';

const edge = 240;
const frames = 16;
const card = { width: 288, height: 384, inset: 24, radius: 5 };
const cardColors = 64;
const clear = 255;

// The artwork slot's rounded corners show the card behind it.
function inSleeve(x, y) {
  const r = card.radius;
  const dx = Math.max(r - x - .5, x + .5 - (edge - r), 0), dy = Math.max(r - y - .5, y + .5 - (edge - r), 0);
  return dx * dx + dy * dy <= r * r;
}

/**
 * Extract the clip in one Media transformation and encode its frames in playback order.
 * renderFrame receives the decoded sheet and returns the RGBA share card drawn around the clip.
 */
export async function canvasGif(media, stream, renderFrame = null) {
  const sheet = await media.input(stream)
    .transform({ width: edge, height: edge, fit: 'cover' })
    .output({ mode: 'spritesheet', imageCount: frames, duration: '2s' })
    .response();
  if (!sheet.ok || !sheet.body || !/^image\/jpeg\b/i.test(sheet.headers.get('content-type'))) {
    await sheet.body?.cancel();
    throw new Error('Canvas spritesheet unavailable');
  }

  const bytes = new Uint8Array(2 * 1024 * 1024);
  let size = 0;
  for await (const chunk of sheet.body) {
    if (size + chunk.length > bytes.length) throw new Error('Canvas spritesheet too large');
    bytes.set(chunk, size);
    size += chunk.length;
  }
  const { width, height, data } = decode(bytes.subarray(0, size), {
    useTArray: true, tolerantDecoding: false, maxResolutionInMP: 1.5, maxMemoryUsageInMB: 40,
  });
  // The binding chooses the number of columns and may pad the last row.
  const columns = width / edge;
  if (width % edge || columns > frames || height !== Math.ceil(frames / columns) * edge) {
    throw new Error(`Unexpected Canvas spritesheet layout: ${width}x${height}`);
  }

  // Quantizing the entire sheet once keeps colours stable between frames.
  const backdrop = await renderFrame?.(data);
  const { width: w, height: h, inset } = backdrop ? card : { width: edge, height: edge, inset: 0 };
  if (backdrop && backdrop.length !== w * h * 4) throw new Error('Unexpected share card size');
  const palette = gifenc.quantize(data, backdrop ? clear - cardColors : 256, { format: 'rgb444' });
  const indices = gifenc.applyPalette(data, palette, 'rgb444');
  const frame = new Uint8Array(w * h);
  if (backdrop) {
    // The card has its own colours, so a busy clip cannot leave bands in the gradient.
    const own = gifenc.quantize(backdrop, cardColors, { format: 'rgb565' });
    const first = palette.length;
    gifenc.applyPalette(backdrop, own, 'rgb565').forEach((color, i) => { frame[i] = first + color; });
    palette.push(...own);
    while (palette.length <= clear) palette.push([0, 0, 0]);
  }
  const gif = gifenc.GIFEncoder();
  for (let i = 0; i < frames; i++) {
    const start = (Math.floor(i / columns) * width + i % columns) * edge;
    for (let row = 0; row < edge; row++) {
      const offset = start + row * width;
      const target = (row + inset) * w + inset;
      if (!backdrop) frame.set(indices.subarray(offset, offset + edge), target);
      else for (let x = 0; x < edge; x++) if (inSleeve(x, row)) frame[target + x] = indices[offset + x];
    }
    // GIF delays are rounded to 10 ms. Alternate to average 125 ms per frame.
    gif.writeFrame(frame, w, h, {
      palette: i === 0 ? palette : null, delay: i % 2 ? 130 : 120, repeat: 0,
      ...(backdrop && { transparent: i > 0, transparentIndex: clear, dispose: 1 }),
    });
    // Only the artwork moves. Later frames leave the card from the first one in place.
    if (backdrop && i === 0) frame.fill(clear);
  }
  gif.finish();
  return gif.bytes();
}
