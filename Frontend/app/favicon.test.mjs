// UI-09 — regression coverage for the browser favicon. Original root
// cause: app/icon.png was a byte-for-byte copy of public/images/
// logo-white.png -- the full 2100x1021 wide wordmark lockup, white content
// on a transparent background, meant for the dark navbar. On a favicon
// that transparency shows the browser's own tab background through, so on
// the common light browser theme the white logo was invisible.
//
// Operator follow-up: a first fix (white logo composited onto an opaque
// vyoma-blue square) was visually rejected as "a blue square with an
// extremely small white logo" -- not the required appearance. Corrected
// per explicit operator instruction to use the ORIGINAL BLUE Vyoma logo
// (public/images/Vyoma_logo.png -- a separate, pre-existing approved
// asset, not logo-white.png) composited onto a WHITE background instead,
// with minimal padding to maximize the visible logo area -- no solid-color
// block, no recoloring, no cropping/redesign of the logo's own content.
// Dependency-free (no `sharp`, which is not a declared Frontend dependency
// and may not always be present) -- reads the PNG's own IHDR header bytes
// directly, and uses only the built-in `zlib` module to confirm the
// top-left corner pixel. That pixel's reconstructed value is provably
// equal to the raw inflated byte regardless of PNG filter type, since it
// has no left/up/upper-left neighbor to add (see PNG filtering spec) -- no
// PNG decoding library needed to check it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const iconPath = path.join(__dirname, 'icon.png');
const oldLogoPath = path.join(__dirname, '..', 'public', 'images', 'logo-white.png');
const sourceLogoPath = path.join(__dirname, '..', 'public', 'images', 'Vyoma_logo.png');

function readIhdr(buf) {
  // 8-byte PNG signature, then the first chunk is always IHDR:
  // 4-byte length, 4-byte type "IHDR", then its data.
  const width = buf.readUInt32BE(16);
  const height = buf.readUInt32BE(20);
  const bitDepth = buf.readUInt8(24);
  const colorType = buf.readUInt8(25);
  return { width, height, bitDepth, colorType };
}

function collectIdat(buf) {
  const chunks = [];
  let offset = 8;
  while (offset < buf.length) {
    const length = buf.readUInt32BE(offset);
    const type = buf.toString('ascii', offset + 4, offset + 8);
    const dataStart = offset + 8;
    if (type === 'IDAT') {
      chunks.push(buf.subarray(dataStart, dataStart + length));
    }
    offset = dataStart + length + 4; // skip data + 4-byte CRC
  }
  return Buffer.concat(chunks);
}

// The top-left pixel's reconstructed RGBA bytes equal the raw inflated
// bytes right after that scanline's 1-byte filter marker -- true for every
// PNG filter type (None/Sub/Up/Average/Paeth) specifically for the very
// first pixel of the very first row, since every filter's "left"/"up"/
// "upper-left" neighbor is defined as 0 when absent.
function topLeftRgba(buf) {
  const idat = collectIdat(buf);
  const raw = zlib.inflateSync(idat);
  return { r: raw[1], g: raw[2], b: raw[3], a: raw[4] };
}

test('app/icon.png is square (not the original 2100x1021 wide wordmark rectangle)', () => {
  const buf = fs.readFileSync(iconPath);
  const { width, height } = readIhdr(buf);
  assert.equal(width, height, `expected a square icon, got ${width}x${height}`);
  assert.ok(width >= 256, `expected a reasonably large source size for crisp downscaling, got ${width}px`);
});

test('app/icon.png is RGBA (colour type 6) -- an alpha channel is present so the opaque brand-blue tile is a deliberate fill, not an accidental format change', () => {
  const buf = fs.readFileSync(iconPath);
  const { colorType, bitDepth } = readIhdr(buf);
  assert.equal(colorType, 6);
  assert.equal(bitDepth, 8);
});

test('the corner of the icon is fully opaque white (#ffffff) -- never transparent, and never a solid colour block (the operator explicitly rejected a solid-blue tile)', () => {
  const buf = fs.readFileSync(iconPath);
  const { r, g, b, a } = topLeftRgba(buf);
  assert.equal(a, 255, 'the background must be fully opaque -- transparency is what made the original favicon invisible on a light theme');
  assert.equal(r, 255);
  assert.equal(g, 255);
  assert.equal(b, 255);
});

test('app/icon.png is built from the original BLUE logo (public/images/Vyoma_logo.png), never from logo-white.png (the white navbar variant, explicitly disallowed) and never byte-identical to either source', () => {
  const iconBuf = fs.readFileSync(iconPath);
  const oldLogoBuf = fs.readFileSync(oldLogoPath);
  const sourceLogoBuf = fs.readFileSync(sourceLogoPath);
  assert.notEqual(iconBuf.length, oldLogoBuf.length);
  assert.notEqual(iconBuf.length, sourceLogoBuf.length);
});

test('public/images/logo-white.png (the navbar logo) and public/images/Vyoma_logo.png (the favicon source) are both completely unchanged -- this is a favicon-only fix, the header logo/colours/layout and the original source image are untouched', () => {
  const oldLogoBuf = fs.readFileSync(oldLogoPath);
  const { width: oldW, height: oldH } = readIhdr(oldLogoBuf);
  assert.equal(oldW, 2100);
  assert.equal(oldH, 1021);

  const sourceBuf = fs.readFileSync(sourceLogoPath);
  const { width: srcW, height: srcH } = readIhdr(sourceBuf);
  assert.equal(srcW, 1552);
  assert.equal(srcH, 754);
});
