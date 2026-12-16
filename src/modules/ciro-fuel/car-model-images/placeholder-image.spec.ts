import { inflateSync } from 'zlib';
import {
  PLACEHOLDER_HEIGHT,
  PLACEHOLDER_WIDTH,
  renderPlaceholderPng,
} from './placeholder-image';

/** Splits a PNG into its chunks: type, data. */
function chunks(png: Buffer): { type: string; data: Buffer }[] {
  const out: { type: string; data: Buffer }[] = [];
  let offset = 8;
  while (offset < png.length) {
    const length = png.readUInt32BE(offset);
    const type = png.toString('ascii', offset + 4, offset + 8);
    out.push({ type, data: png.subarray(offset + 8, offset + 8 + length) });
    offset += 12 + length;
  }
  return out;
}

describe('renderPlaceholderPng', () => {
  const png = renderPlaceholderPng();

  it('is a PNG with a header, image data and an end chunk', () => {
    expect(png.subarray(0, 8)).toEqual(
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    );
    expect(chunks(png).map((chunk) => chunk.type)).toEqual([
      'IHDR',
      'IDAT',
      'IEND',
    ]);
  });

  it('declares an 8-bit RGB image of the placeholder size', () => {
    const header = chunks(png)[0].data;

    expect(header.readUInt32BE(0)).toBe(PLACEHOLDER_WIDTH);
    expect(header.readUInt32BE(4)).toBe(PLACEHOLDER_HEIGHT);
    expect([header[8], header[9]]).toEqual([8, 2]);
  });

  it('holds one filtered row per line, with a car on the background', () => {
    const raw = inflateSync(chunks(png)[1].data);
    const rowLength = 1 + PLACEHOLDER_WIDTH * 3;
    const pixel = (x: number, y: number) => [
      ...raw.subarray(y * rowLength + 1 + x * 3, y * rowLength + 4 + x * 3),
    ];

    expect(raw.length).toBe(rowLength * PLACEHOLDER_HEIGHT);
    expect(pixel(5, 5)).toEqual([238, 241, 244]); // background
    expect(pixel(320, 230)).toEqual([154, 165, 177]); // body
    expect(pixel(215, 275)).toEqual([210, 218, 226]); // wheel hub
  });

  it('draws the same bytes every time', () => {
    expect(renderPlaceholderPng().equals(png)).toBe(true);
  });
});
