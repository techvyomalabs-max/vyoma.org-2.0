// MEDIA-001 (extension validation) and MEDIA-002 (filename sanitisation) for
// every administrator upload. Unit coverage of the shared filename rules
// plus HTTP coverage of the core (Super Admin / Admin) upload path through
// the REAL media router. Storage is mocked (mediaStorage.storeUpload); no S3
// object or local file is ever written. Throwaway in-memory MongoDB.
import { test, before, after, beforeEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { mediaAdminRouter } from './media.admin.routes.js';
import { MediaModel } from './media.model.js';
import { mediaStorage } from './mediaStorage.js';
import { ALLOWED_MIME } from './media.admin.controller.js';
import { MEDIA_EXTENSIONS_BY_MIME, MAX_FILENAME_BYTES, MAX_FILENAME_CHARS, sanitizeUploadFilename } from './mediaFilename.js';
import { buildStorageKey } from './s3.adapter.js';
import { errorHandler } from '../../middleware/errorHandler.js';

// --- Fixtures (same shapes as media.admin.upload.test.js) -------------------------
function zip(entries) {
  const locals = [];
  const centrals = [];
  let offset = 0;
  for (const { name, content } of entries) {
    const nameBuf = Buffer.from(name, 'ascii');
    const data = Buffer.from(content, 'ascii');
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4); local.writeUInt16LE(0x21, 12);
    local.writeUInt32LE(data.length, 18); local.writeUInt32LE(data.length, 22); local.writeUInt16LE(nameBuf.length, 26);
    const localPart = Buffer.concat([local, nameBuf, data]);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0); central.writeUInt16LE(20, 4); central.writeUInt16LE(20, 6); central.writeUInt16LE(0x21, 14);
    central.writeUInt32LE(data.length, 20); central.writeUInt32LE(data.length, 24); central.writeUInt16LE(nameBuf.length, 28);
    central.writeUInt32LE(offset, 42);
    locals.push(localPart);
    centrals.push(Buffer.concat([central, nameBuf]));
    offset += localPart.length;
  }
  const localSection = Buffer.concat(locals);
  const centralSection = Buffer.concat(centrals);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0); eocd.writeUInt16LE(entries.length, 8); eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralSection.length, 12); eocd.writeUInt32LE(localSection.length, 16);
  return Buffer.concat([localSection, centralSection, eocd]);
}
const OOXML = zip([{ name: '[Content_Types].xml', content: '<?xml version="1.0"?><Types/>' }, { name: 'word/document.xml', content: '<document/>' }]);
const SAMPLES = {
  'image/jpeg': [Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46]), 'photo.jpg'],
  'image/png': [Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(8)]), 'image.png'],
  'image/webp': [Buffer.concat([Buffer.from('RIFF'), Buffer.from([0x20, 0, 0, 0]), Buffer.from('WEBP')]), 'photo.webp'],
  'image/gif': [Buffer.from('GIF89a\0\0\0\0', 'ascii'), 'anim.gif'],
  'application/pdf': [Buffer.from('%PDF-1.4\n1 0 obj\n<< >>\nendobj\n'), 'annual-report.pdf'],
  'text/plain': [Buffer.from('plain notes'), 'notes.txt'],
  'text/csv': [Buffer.from('a,b\n1,2'), 'data.csv'],
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': [OOXML, 'sheet.xlsx'],
  'application/vnd.ms-excel': [Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, 0, 0]), 'sheet.xls'],
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': [OOXML, 'report.docx'],
  'application/msword': [Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, 0, 0]), 'report.doc'],
  'audio/mpeg': [Buffer.concat([Buffer.from('ID3'), Buffer.alloc(1024)]), 'clip.mp3'],
};

const ADMIN = { id: String(new mongoose.Types.ObjectId()), email: 'admin@example.test', roleKey: 'admin', permissions: ['media:read', 'media:write'] };
const SUPER = { id: String(new mongoose.Types.ObjectId()), email: 'super@example.test', roleKey: 'super_admin', permissions: ['*'] };
let mem;
let server;
let baseUrl;
let storeCalls;

before(async () => {
  mem = await MongoMemoryServer.create();
  await mongoose.connect(mem.getUri());
  mock.method(mediaStorage, 'storeUpload', async (file) => {
    // Uses the real storage-key builder (no S3 call) so key safety and
    // uniqueness are exercised exactly as in production.
    const key = buildStorageKey(file.originalname);
    storeCalls.push({ originalname: file.originalname, key });
    return { key, url: `https://cdn.example.test/${key}` };
  });
  const app = express();
  app.use((req, _res, next) => { req.user = req.get('x-test-user') === 'super' ? SUPER : ADMIN; next(); });
  app.use('/api/v1/admin/media', mediaAdminRouter);
  app.use(errorHandler);
  server = await new Promise((resolve) => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
  baseUrl = `http://127.0.0.1:${server.address().port}/api/v1/admin/media`;
});

after(async () => {
  mock.restoreAll();
  await new Promise((resolve) => server.close(resolve));
  await mongoose.disconnect();
  await mem.stop();
});

beforeEach(async () => {
  assert.equal(mongoose.connection.host, new URL(mem.getUri()).hostname);
  await mongoose.connection.dropDatabase();
  storeCalls = [];
});

async function upload(buffer, type, name, who = 'admin') {
  const form = new FormData();
  form.append('file', new Blob([buffer], { type }), name);
  const res = await fetch(baseUrl, { method: 'POST', headers: { 'x-test-user': who }, body: form });
  return { status: res.status, body: await res.json() };
}

// --- Shared filename rules (unit) -------------------------------------------------------

test('the extension table covers exactly the existing supported upload types (no format added or removed)', () => {
  assert.deepEqual(Object.keys(MEDIA_EXTENSIONS_BY_MIME).sort(), [...ALLOWED_MIME].sort());
  assert.deepEqual(Object.keys(SAMPLES).sort(), [...ALLOWED_MIME].sort(), 'the HTTP test below covers every supported type');
});

test('legitimate names are accepted, normalised and keep Unicode', () => {
  assert.deepEqual(sanitizeUploadFilename('Annual Report 2025.PDF', 'application/pdf'), { ok: true, filename: 'Annual Report 2025.pdf' });
  assert.deepEqual(sanitizeUploadFilename('photo.JPEG', 'image/jpeg'), { ok: true, filename: 'photo.jpeg' });
  assert.deepEqual(sanitizeUploadFilename('संस्कृतम् पाठः.png', 'image/png'), { ok: true, filename: 'संस्कृतम् पाठः.png' });
  assert.deepEqual(sanitizeUploadFilename('version 1.2 final.docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document').ok, true);
  const decomposed = 'café.png';
  assert.equal(sanitizeUploadFilename(decomposed, 'image/png').filename, 'café.png', 'NFC normalised');
});

test('extension/type mismatches, missing extensions and misleading double extensions are refused', () => {
  const refused = [
    ['photo.pdf', 'image/png'], ['notes.csv', 'text/plain'], ['sheet.xlsx', 'application/vnd.ms-excel'], ['clip.wav', 'audio/mpeg'],
    ['noextension', 'image/png'], ['.png', 'image/png'], ['photo.', 'image/png'], ['image.svg', 'image/png'],
    ['invoice.pdf.png', 'image/png'], ['x.php.jpg', 'image/jpeg'], ['setup.exe.pdf', 'application/pdf'], ['page.html.txt', 'text/plain'],
    ['photo.png.exe', 'image/png'], ['shell.sh.csv', 'text/csv'], ['a.JS.png', 'image/png'],
    ['', 'image/png'], [null, 'image/png'], ['photo.png', 'image/svg+xml'], ['photo.png', 'application/x-msdownload'],
  ];
  for (const [name, type] of refused) assert.equal(sanitizeUploadFilename(name, type).ok, false, `${name} as ${type}`);
});

test('directory traversal, path components, control, bidirectional and reserved characters are removed', () => {
  assert.equal(sanitizeUploadFilename('../../etc/passwd.png', 'image/png').filename, 'passwd.png');
  assert.equal(sanitizeUploadFilename('..\\..\\Windows\\System32\\photo.png', 'image/png').filename, 'photo.png');
  assert.equal(sanitizeUploadFilename('evil<script>"x"|?*:.png', 'image/png').filename, 'evilscriptx.png');
  assert.equal(sanitizeUploadFilename('a\u0000b\u0007c\r\n.png', 'image/png').filename, 'abc.png');
  // Right-to-left override used to disguise "gnp.exe" as "exe.png".
  assert.equal(sanitizeUploadFilename('photo‮gnp.exe', 'image/png').ok, false);
  assert.equal(sanitizeUploadFilename('in‮voice​.png', 'image/png').filename, 'invoice.png');
  assert.equal(sanitizeUploadFilename('...hidden.png', 'image/png').filename, 'hidden.png');
  assert.equal(sanitizeUploadFilename('photo.png.  ', 'image/png').filename, 'photo.png');
});

test('filename length is limited in characters and UTF-8 bytes, on code-point boundaries', () => {
  const long = sanitizeUploadFilename(`${'a'.repeat(500)}.png`, 'image/png').filename;
  assert.ok(long.length <= MAX_FILENAME_CHARS && long.endsWith('.png'));
  const devanagari = sanitizeUploadFilename(`${'सं'.repeat(200)}.pdf`, 'application/pdf').filename;
  assert.ok(Buffer.byteLength(devanagari, 'utf8') <= MAX_FILENAME_BYTES && devanagari.endsWith('.pdf'));
  assert.ok(!devanagari.includes('�'), 'no broken characters');
  const emoji = sanitizeUploadFilename(`${'😀'.repeat(100)}.png`, 'image/png').filename;
  assert.ok(Buffer.byteLength(emoji, 'utf8') <= MAX_FILENAME_BYTES);
  assert.equal(Array.from(emoji.slice(0, -4)).every((c) => c === '😀'), true, 'surrogate pairs never split');
});

test('storage keys built from sanitised names are safe and unique', () => {
  const keys = new Set();
  for (let i = 0; i < 2000; i += 1) {
    const name = sanitizeUploadFilename('../a b/évènement.PNG', 'image/png').filename;
    const key = buildStorageKey(name);
    assert.match(key, /^media\/\d+-[0-9a-f]{16}\.png$/);
    keys.add(key);
  }
  assert.equal(keys.size, 2000);
});

// --- Core (Super Admin / Admin) upload path (HTTP) -----------------------------------------

test('Super Admin and Admin can still upload every existing supported format', async () => {
  for (const [type, [buffer, name]] of Object.entries(SAMPLES)) {
    for (const who of ['admin', 'super']) {
      const res = await upload(buffer, type, name, who);
      assert.equal(res.status, 201, `${who} ${type}: ${JSON.stringify(res.body)}`);
      assert.equal(res.body.data.filename, name);
      assert.equal(res.body.data.department, undefined);
    }
  }
  assert.equal(storeCalls.length, Object.keys(SAMPLES).length * 2);
  assert.equal(new Set(storeCalls.map((c) => c.key)).size, storeCalls.length, 'every stored key is unique');
});

test('core uploads with a mismatched, misleading or unsafe name are refused before storage', async () => {
  const [png] = SAMPLES['image/png'];
  const [pdf] = SAMPLES['application/pdf'];
  for (const [buffer, type, name] of [
    [png, 'image/png', 'photo.pdf'], [png, 'image/png', 'photo.html'], [png, 'image/png', 'invoice.pdf.png'],
    [pdf, 'application/pdf', 'report.exe.pdf'], [png, 'image/png', 'no-extension'], [png, 'image/png', 'photo‮gnp.exe'],
  ]) {
    const res = await upload(buffer, type, name);
    assert.equal(res.status, 422, name);
    assert.equal(res.body.code, 'INVALID_FILENAME', name);
  }
  assert.equal(storeCalls.length, 0);
  assert.equal(await MediaModel.countDocuments(), 0);
});

test('core uploads store the sanitised name and build the key from it', async () => {
  const [png] = SAMPLES['image/png'];
  const res = await upload(png, 'image/png', '../../uploads/Team Photo.PNG');
  assert.equal(res.status, 201);
  assert.equal(res.body.data.filename, 'Team Photo.png');
  assert.match(storeCalls[0].key, /^media\/\d+-[0-9a-f]{16}\.png$/);
  assert.equal(res.body.data.storageKey, storeCalls[0].key);
});

test('existing signature validation still rejects disguised content, independent of a valid name', async () => {
  for (const [type, name] of [['image/png', 'fake.png'], ['application/pdf', 'fake.pdf'], ['audio/mpeg', 'fake.mp3']]) {
    const res = await upload(Buffer.from('<html><script>alert(1)</script></html>'), type, name);
    assert.equal(res.status, 422, type);
    assert.equal(res.body.code, 'FILE_CONTENT_MISMATCH', type);
  }
  assert.equal(storeCalls.length, 0);
});

test('rejected uploads release their concurrency slot (limits preserved, no slot leak)', async () => {
  const [png] = SAMPLES['image/png'];
  for (let i = 0; i < 6; i += 1) assert.equal((await upload(png, 'image/png', 'bad.pdf')).status, 422);
  assert.equal((await upload(png, 'image/png', 'good.png')).status, 201, 'the per-user concurrency limit (3) was not exhausted by rejected uploads');
});

test('historical media records are not renamed or changed by the new rules', async () => {
  await mongoose.connection.collection('media').insertOne({
    filename: '../legacy name with "quotes".PNG', mimeType: 'image/png', size: 1, kind: 'image',
    storageKey: 'media/legacy.PNG', url: 'https://cdn.example.test/media/legacy.PNG', altText: '',
    uploadedBy: new mongoose.Types.ObjectId(), uploadedByEmail: 'old@example.test',
  });
  const before = await mongoose.connection.collection('media').findOne({ storageKey: 'media/legacy.PNG' });
  await upload(SAMPLES['image/png'][0], 'image/png', 'new.png');
  const list = await fetch(baseUrl, { headers: { 'x-test-user': 'admin' } }).then((r) => r.json());
  assert.ok(list.data.some((m) => m.filename === '../legacy name with "quotes".PNG' && m.url === 'https://cdn.example.test/media/legacy.PNG'));
  assert.deepEqual(await mongoose.connection.collection('media').findOne({ storageKey: 'media/legacy.PNG' }), before);
});
