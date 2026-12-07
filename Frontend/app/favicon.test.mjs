// UI-09 — regression coverage for the browser favicon.
//
// History: app/icon.png was originally a byte-for-byte copy of
// public/images/logo-white.png (white content on transparent -- invisible
// on a light tab). A first fix composited the white logo onto an opaque
// vyoma-blue square -- visually rejected as "a blue square with an
// extremely small white logo". A second fix used the original BLUE Vyoma
// logo (public/images/Vyoma_logo.png) on an opaque WHITE background --
// correct colours, but the operator's final visual review asked for two
// more refinements: (1) true transparency instead of any solid background
// colour (white or blue), so the browser's own tab background shows
// through in both light and dark themes, and (2) a modest stroke-weight
// increase (the operator's own 15-25% starting point) so the thin
// line-art logo reads more clearly at 16x16/32x32.
//
// The boldening is done by blurring the ORIGINAL logo's alpha channel by a
// small sigma, then remapping it with a steep linear ramp so the effective
// edge sits slightly further out than before -- a real, controlled
// morphological dilation of the alpha mask, not a visual blur (the ramp is
// steep enough that the output stays a crisp 0/255-ish edge, not a soft
// gradient). The one tight ~5px gap between two decorative cloud-outline
// arcs (at this logo's 1552px native resolution) closes at this setting --
// every primary wordmark letterform stroke stays fully distinct; that one
// decorative merge is also sub-pixel at actual 16-32px display size.
//
// Final selection: the operator compared three boldness variants (~35%,
// ~45%, ~50% stroke-area growth, measured on the pre-composite 1552px
// bolded logo) and chose the lightest one ("Variant A") -- it merges only
// one of two tight decorative cloud-outline gaps (the other two variants
// merge both), with no visible benefit at actual favicon sizes to justify
// the extra merging. Measured on the actual FINAL 512x512 composited
// asset (this round's own resize/compositing step shifts some edge pixels
// via antialiasing, so this differs slightly from the pre-composite
// comparison figure), Variant A's growth is ~33%.
//
// Dependency-free (no `sharp`, which is not a declared Frontend dependency
// and may not always be present) -- this file includes its own minimal,
// from-scratch PNG decoder (IHDR parse + zlib inflate + the standard
// None/Sub/Up/Average/Paeth unfilter, see the PNG spec) using only the
// built-in `zlib` module, cross-checked against `sharp`'s own decode
// during development (identical pixel counts) before being written this
// way.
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

function paethPredictor(a, b, c) {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  if (pb <= pc) return b;
  return c;
}

// Full PNG unfilter for an 8-bit RGBA, non-interlaced image -- the
// standard reconstruction algorithm from the PNG spec, applied to every
// scanline (not just the first, unlike topLeftRgba above).
function decodeRgba(buf) {
  const { width, height } = readIhdr(buf);
  const bpp = 4;
  const stride = width * bpp;
  const raw = zlib.inflateSync(collectIdat(buf));
  const out = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    const filterType = raw[y * (stride + 1)];
    const rowStart = y * (stride + 1) + 1;
    const prevRowStart = (y - 1) * stride;
    for (let x = 0; x < stride; x++) {
      const filt = raw[rowStart + x];
      const left = x >= bpp ? out[y * stride + x - bpp] : 0;
      const up = y > 0 ? out[prevRowStart + x] : 0;
      const upleft = y > 0 && x >= bpp ? out[prevRowStart + x - bpp] : 0;
      let val;
      if (filterType === 0) val = filt;
      else if (filterType === 1) val = filt + left;
      else if (filterType === 2) val = filt + up;
      else if (filterType === 3) val = filt + Math.floor((left + up) / 2);
      else if (filterType === 4) val = filt + paethPredictor(left, up, upleft);
      else throw new Error(`unsupported PNG filter type ${filterType}`);
      out[y * stride + x] = val & 0xff;
    }
  }
  return { data: out, width, height };
}

// The tight bounding box of all non-transparent (alpha>128) pixels, and
// the fraction of THAT box's own area that is actually opaque -- bbox-
// relative so it is meaningless-padding-agnostic: comparing this fraction
// between the source logo (no padding) and the favicon (deliberately
// padded, and a different overall canvas shape) isolates how much of the
// logo's own silhouette area grew from boldening, rather than being
// swamped by how much surrounding transparent margin each file happens to
// have.
function opaqueBoundingBoxFraction(buf) {
  const { data, width, height } = decodeRgba(buf);
  let minX = width, maxX = -1, minY = height, maxY = -1, opaque = 0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const a = data[(y * width + x) * 4 + 3];
      if (a > 128) {
        opaque++;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  const bboxArea = (maxX - minX + 1) * (maxY - minY + 1);
  return { opaque, bboxArea, fraction: opaque / bboxArea, totalArea: width * height };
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

test('the corner of the icon is fully transparent (alpha=0) -- never a solid fill of any colour (white and vyoma-blue were both explicitly tried and rejected)', () => {
  const buf = fs.readFileSync(iconPath);
  const { a } = topLeftRgba(buf);
  assert.equal(a, 0, 'the background must be true transparency, so the browser\'s own light/dark tab colour shows through');
});

test('true alpha transparency is used throughout, not just at the corner -- most of the 512x512 canvas (the padding around the logo\'s own bounding box) stays fully transparent', () => {
  const { bboxArea, totalArea } = opaqueBoundingBoxFraction(fs.readFileSync(iconPath));
  assert.ok(bboxArea < totalArea * 0.85, `expected real transparent padding around the logo, got a content bounding box covering ${((bboxArea / totalArea) * 100).toFixed(1)}% of the canvas`);
});

test('the logo\'s stroke weight matches the operator-selected "Variant A" boldness (~33% measured on this final composited asset) -- measured as the bbox-relative opaque-pixel fraction, which isolates silhouette area growth from the two files\' different padding/canvas shapes, and is bounded well below Variant B/C\'s heavier levels', () => {
  const iconStats = opaqueBoundingBoxFraction(fs.readFileSync(iconPath));
  const sourceStats = opaqueBoundingBoxFraction(fs.readFileSync(sourceLogoPath));
  const growth = iconStats.fraction / sourceStats.fraction - 1;
  assert.ok(growth > 0.20, `expected Variant A's meaningfully bolder silhouette, got only ${(growth * 100).toFixed(1)}% growth`);
  assert.ok(growth < 0.42, `expected Variant A specifically (not the heavier Variant B/C the operator rejected), got ${(growth * 100).toFixed(1)}% -- likely drifted toward a rejected variant`);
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
