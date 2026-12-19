import { Resvg } from '@cf-wasm/resvg';
import { imageSize } from 'image-size';
import encode from 'jpeg-js/lib/encoder.js';

// Both the PNG and the GIF use the same 720 × 960 layout. At GIF size the
// 600-pixel artwork slot is exactly one 240-pixel tile of the Canvas sheet.
const coverRef = 'https://ciel.party/artwork.jpg';
const svg = (content, w = 720, h = 960) =>
  `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${w}" height="${h}" viewBox="0 0 720 960">${content}</svg>`;
const xml = value => value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

async function artwork(url) {
  // Ask Apple for a preview-sized rendition instead of decoding its full TV banner.
  const source = new URL(url);
  if (source.hostname.endsWith('.mzstatic.com')) {
    source.pathname = source.pathname.replace(/\/\d+x\d+bb\.(jpg|png)$/i, '/1000x1000bb.$1');
  }
  const response = await fetch(source.href, {
    redirect: 'manual', signal: AbortSignal.timeout(3000), headers: { accept: 'image/jpeg, image/png' },
  });
  const maxBytes = 3 * 1024 * 1024;
  if (!response.ok || !/^image\/(jpeg|png)\b/i.test(response.headers.get('content-type')) ||
      Number(response.headers.get('content-length')) > maxBytes) {
    await response.body?.cancel();
    throw Error('Cover not available');
  }
  const bytes = new Uint8Array(maxBytes);
  let size = 0;
  for await (const chunk of response.body) {
    if (size + chunk.length > maxBytes) throw Error('Cover too large');
    bytes.set(chunk, size);
    size += chunk.length;
  }
  const data = bytes.subarray(0, size);
  const { type, width, height } = imageSize(data);
  if (!['jpg', 'png'].includes(type) || width * height > 4_000_000 || width < 16 || height < 16) {
    throw Error('Invalid cover');
  }
  return data;
}

async function branding(assets) {
  const asset = async path => {
    const res = await assets.fetch(new Request('https://ciel.party/assets/' + path));
    if (!res.ok) throw Error('Missing share card asset');
    return res;
  };
  const font = async name => new Uint8Array(await (await asset('dm-sans/DMSans_' + name + '.ttf')).arrayBuffer());
  const [medium, bold, logo] = await Promise.all([
    font('500Medium'), font('800ExtraBold'), asset('ciel-mark-white.svg').then(r => r.text()),
  ]);
  return { font: { fontBuffers: [medium, bold], defaultFontFamily: 'DM Sans' },
    mark: logo.slice(logo.indexOf('<g '), logo.lastIndexOf('</svg>')) };
}

async function raster(source, font, cover, png = false) {
  const tree = await Resvg.async(source, { font });
  try {
    if (cover) tree.resolveImage(coverRef, cover);
    const result = tree.render();
    try { return png ? result.asPng() : result.pixels; }
    finally { result.free(); }
  } finally { tree.free(); }
}

// Weight chromatic pixels more than black borders and white space. One fixed
// palette across the animation keeps the typography and background from flickering.
function colors(rgba) {
  const sums = [0, 0, 0];
  let total = 0;
  for (let n = 0; n < rgba.length; n += 4 * 31) {
    const r = rgba[n], g = rgba[n + 1], b = rgba[n + 2];
    const chroma = Math.max(r, g, b) - Math.min(r, g, b);
    const weight = 1 + (chroma / 40) ** 2;
    sums[0] += r * weight;
    sums[1] += g * weight;
    sums[2] += b * weight;
    total += weight;
  }
  const average = sums.map(sum => sum / total);
  const tone = (scale, floor) => 'rgb(' + average.map(c => Math.round(floor + scale * c)).join(',') + ')';
  return [tone(.87, 26), tone(.32, 10), tone(.14, 9)];
}

function line(text, font, y, size, minimum, weight, opacity = 1) {
  const draw = (value, px) => `<text x="60" y="${y}" font-family="DM Sans" font-size="${px}" font-weight="${weight}" letter-spacing="${-px * .025}" fill="white" opacity="${opacity}">${xml(value)}</text>`;
  const width = value => {
    const tree = new Resvg(svg(draw(value, size)), { font });
    const box = tree.getBBox();
    try { return box?.width || 0; }
    finally { box?.free(); tree.free(); }
  };
  const measured = width(text);
  const px = Math.min(size, Math.floor(size * 596 / measured));
  if (px >= minimum) return draw(text, px);
  // Fit by rendered glyph width so wide names and narrow letters get equal space.
  const letters = Array.from(text);
  let lo = 0, hi = letters.length;
  while (lo + 1 < hi) {
    const mid = Math.floor((lo + hi) / 2);
    if (width(letters.slice(0, mid).join('') + '…') * minimum / size <= 596) lo = mid;
    else hi = mid;
  }
  return draw(letters.slice(0, lo).join('').trimEnd() + '…', minimum);
}

const image = `<image xlink:href="${coverRef}" width="600" height="600" preserveAspectRatio="xMidYMid slice"/>`;

/** A static share returns PNG bytes. For a looping Canvas, return the fixed RGBA frame instead. */
export async function renderCard(card, assets, sheet = null, jpeg = false) {
  const [{ font, mark }, cover] = await Promise.all([branding(assets), sheet ? null : artwork(card.art)]);
  const sample = sheet || await raster(
    `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="48" height="48" viewBox="0 0 600 600">${image}</svg>`,
    font, cover);
  const [top, middle, bottom] = colors(sample);
  const subtitle = card.by || ({ artist: 'Artist', album: 'Album', song: 'Song', playlist: 'Playlist' })[card.kind];
  const content = `
    <defs>
      <linearGradient id="tint" x1="0" y1="0" x2=".18" y2="1">
        <stop stop-color="${top}"/><stop offset=".74" stop-color="${middle}"/><stop offset="1" stop-color="${bottom}"/>
      </linearGradient>
      <clipPath id="sleeve"><rect width="600" height="600" rx="12"/></clipPath>
    </defs>
    <rect width="720" height="960" fill="url(#tint)"/>
    ${cover ? `<g transform="translate(60 60)" clip-path="url(#sleeve)">${image}</g>` : ''}
    ${line(card.title, font, 742, 56, 36, 800)}
    ${line(subtitle, font, 795, 37, 28, 500, .84)}
    <g transform="translate(294 860) scale(.068)">${mark}</g>
    <text x="360" y="910" font-family="DM Sans" font-size="43" font-weight="800" letter-spacing="-2" fill="white">Ciel</text>`;
  const pixels = await raster(sheet ? svg(content, 288, 384) : svg(content), font, cover, !sheet && !jpeg);
  return jpeg ? encode({ width: 720, height: 960, data: pixels }, 90).data : pixels;
}
