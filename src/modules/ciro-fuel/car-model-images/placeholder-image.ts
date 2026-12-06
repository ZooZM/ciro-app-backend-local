import { deflateSync } from 'zlib';

/**
 * The placeholder car picture, drawn in code so it needs no binary file in
 * the repository (the `uploads` folder is not tracked or built). A flat grey
 * car side view on a light background, encoded as a PNG.
 */

export const PLACEHOLDER_WIDTH = 640;
export const PLACEHOLDER_HEIGHT = 400;

type Rgb = readonly [number, number, number];

const BACKGROUND: Rgb = [238, 241, 244];
const BODY: Rgb = [154, 165, 177];
const GLASS: Rgb = [210, 218, 226];
const TYRE: Rgb = [75, 85, 99];

const WHEEL_CENTERS = [215, 425];
const WHEEL_Y = 275;
const WHEEL_RADIUS = 45;
const HUB_RADIUS = 18;

function insideRoundedRect(
  x: number,
  y: number,
  [x0, y0, x1, y1]: readonly [number, number, number, number],
  radius: number,
): boolean {
  if (x < x0 || x > x1 || y < y0 || y > y1) return false;
  const dx = Math.max(x0 + radius - x, 0, x - (x1 - radius));
  const dy = Math.max(y0 + radius - y, 0, y - (y1 - radius));
  return dx * dx + dy * dy <= radius * radius;
}

/** The cabin narrows towards the roof: x range at row `y`, or null. */
function cabinSpan(y: number): [number, number] | null {
  if (y < 120 || y > 190) return null;
  const t = (y - 120) / 70;
  return [200 - 40 * t, 420 + 50 * t];
}

function colorAt(x: number, y: number): Rgb {
  for (const cx of WHEEL_CENTERS) {
    const d2 = (x - cx) ** 2 + (y - WHEEL_Y) ** 2;
    if (d2 <= HUB_RADIUS ** 2) return GLASS;
    if (d2 <= WHEEL_RADIUS ** 2) return TYRE;
  }

  const cabin = cabinSpan(y);
  if (cabin && x >= cabin[0] && x <= cabin[1]) {
    const [left, right] = cabin;
    const inWindowRow = y >= 134 && y <= 182;
    const inFrontWindow = x >= left + 14 && x <= 305;
    const inRearWindow = x >= 317 && x <= right - 14;
    return inWindowRow && (inFrontWindow || inRearWindow) ? GLASS : BODY;
  }

  if (insideRoundedRect(x, y, [110, 185, 530, 275], 30)) return BODY;
  return BACKGROUND;
}

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) {
    c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  return c >>> 0;
});

function crc32(bytes: Buffer): number {
  let c = 0xffffffff;
  for (const byte of bytes) {
    c = CRC_TABLE[(c ^ byte) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Buffer): Buffer {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([length, body, crc]);
}

/** The placeholder as PNG bytes (8-bit RGB, no interlace). */
export function renderPlaceholderPng(): Buffer {
  const rowLength = 1 + PLACEHOLDER_WIDTH * 3;
  const raw = Buffer.alloc(rowLength * PLACEHOLDER_HEIGHT);
  for (let y = 0; y < PLACEHOLDER_HEIGHT; y++) {
    // Each row starts with filter type 0 (none), already zero.
    for (let x = 0; x < PLACEHOLDER_WIDTH; x++) {
      const [r, g, b] = colorAt(x, y);
      const offset = y * rowLength + 1 + x * 3;
      raw[offset] = r;
      raw[offset + 1] = g;
      raw[offset + 2] = b;
    }
  }

  const header = Buffer.alloc(13);
  header.writeUInt32BE(PLACEHOLDER_WIDTH, 0);
  header.writeUInt32BE(PLACEHOLDER_HEIGHT, 4);
  header[8] = 8; // bit depth
  header[9] = 2; // colour type: RGB
  // Compression, filter and interlace methods stay 0.

  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk('IHDR', header),
    pngChunk('IDAT', deflateSync(raw)),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}
