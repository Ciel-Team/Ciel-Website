import decode from 'jpeg-js/lib/decoder.js';
import gifenc from 'gifenc/dist/gifenc.js';

const edge = 240;
const frames = 16;

/** Extract the clip in one Media transformation and encode its frames in playback order. */
export async function canvasGif(media, stream) {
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
  const palette = gifenc.quantize(data, 256, { format: 'rgb444' });
  const indices = gifenc.applyPalette(data, palette, 'rgb444');
  const frame = new Uint8Array(edge * edge);
  const gif = gifenc.GIFEncoder();
  for (let i = 0; i < frames; i++) {
    const start = (Math.floor(i / columns) * width + i % columns) * edge;
    for (let row = 0; row < edge; row++) {
      const offset = start + row * width;
      frame.set(indices.subarray(offset, offset + edge), row * edge);
    }
    // GIF delays are rounded to 10 ms. Alternate to average 125 ms per frame.
    gif.writeFrame(frame, edge, edge, { palette: i === 0 ? palette : null, delay: i % 2 ? 130 : 120, repeat: 0 });
  }
  gif.finish();
  return gif.bytes();
}
