// End-to-end test of runMediaMigration.mjs against a fake Admin API + CDN on
// 127.0.0.1. Run: node --test scripts/media-migration/runMediaMigration.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { parseCsv, toCsv, replaceImgSrc, replaceAnchorHref, applyUrlUpdates, parseContentPath, sameLegacyUrl } from './migrationCore.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const runner = path.join(here, 'runMediaMigration.mjs');
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex').toUpperCase();

// --- pure helpers --------------------------------------------------------------------

test('CSV round-trip keeps commas, quotes and newlines', () => {
  const rows = [{ a: 'x,y', b: 'say "hi"', c: 'line1\nline2' }];
  assert.deepEqual(parseCsv(toCsv(rows, ['a', 'b', 'c'])), rows);
  assert.deepEqual(parseCsv('﻿a,b\r\n1,2\r\n'), [{ a: '1', b: '2' }]);
});

test('content paths and URL updates', () => {
  assert.deepEqual(parseContentPath('pages/media', 'pages/media.data.GALLERY_ALBUMS.[1].images.[0].url'), ['GALLERY_ALBUMS', 1, 'images', 0, 'url']);
  assert.throws(() => parseContentPath('media', 'pages/media.data.X'));
  const data = { A: [{ url: 'http://vyoma.org/a.png' }, { url: 'https://other/x' }] };
  const r = applyUrlUpdates(data, [
    { segs: ['A', 0, 'url'], originalUrl: 'https://vyoma.org/a.png', newUrl: 'https://cdn/a.png', label: 'a' },
    { segs: ['A', 1, 'url'], originalUrl: 'https://vyoma.org/b.png', newUrl: 'https://cdn/b.png', label: 'b' },
  ]);
  assert.equal(r.next.A[0].url, 'https://cdn/a.png');
  assert.equal(data.A[0].url, 'http://vyoma.org/a.png', 'input is not mutated');
  assert.equal(r.changed, 1);
  assert.equal(r.problems.length, 1);
  assert.equal(sameLegacyUrl('http://vyoma.org/x', 'https://vyoma.org/x'), true);
  assert.equal(sameLegacyUrl('https://vyoma.org/x', 'https://evil.org/x'), false);
});

test('replaceImgSrc changes only the src value of matching <img> tags', () => {
  const html = '<p>Hi <a href="https://vyoma.org/a.png">link</a></p><img alt="x" src="http://vyoma.org/a.png"><img src=\'https://vyoma.org/a.png\' alt="y"><img src="https://vyoma.org/a.png?x">';
  const { html: out, count } = replaceImgSrc(html, 'https://vyoma.org/a.png', 'https://cdn/m.png');
  assert.equal(count, 2);
  assert.equal(out, '<p>Hi <a href="https://vyoma.org/a.png">link</a></p><img alt="x" src="https://cdn/m.png"><img src=\'https://cdn/m.png\' alt="y"><img src="https://vyoma.org/a.png?x">');
});

test('replaceAnchorHref changes only the href value of matching <a> tags', () => {
  const html = '<a href="https://vyoma.org/a.jpg" target="_blank"><img src="https://cdn/m.jpg"></a><a href="https://vyoma.org/a.jpg?x">x</a><p>https://vyoma.org/a.jpg</p>';
  const { html: out, count } = replaceAnchorHref(html, 'http://vyoma.org/a.jpg', 'https://cdn/m.jpg');
  assert.equal(count, 1);
  assert.equal(out, '<a href="https://cdn/m.jpg" target="_blank"><img src="https://cdn/m.jpg"></a><a href="https://vyoma.org/a.jpg?x">x</a><p>https://vyoma.org/a.jpg</p>');
});

// --- end to end ------------------------------------------------------------------------

function makePackage(dir) {
  fs.mkdirSync(path.join(dir, 'images'), { recursive: true });
  const files = {
    'images/AAA.png': Buffer.from('\x89PNG\r\n\x1a\nfake-a'),
    'images/BBB.jpg': Buffer.from('\xff\xd8\xff fake-b'),
    'images/CCC.png': Buffer.from('\x89PNG\r\n\x1a\nfake-c'),
  };
  for (const [f, b] of Object.entries(files)) fs.writeFileSync(path.join(dir, f), b);
  const mime = (f) => (f.endsWith('.png') ? 'image/png' : 'image/jpeg');
  const L = (n) => `https://vyoma.org/wp-content/uploads/${n}`;
  const w = (name, rows, cols) => fs.writeFileSync(path.join(dir, name), '﻿' + toCsv(rows, cols));
  w('checksum-manifest.csv', Object.entries(files).map(([f, b]) => ({ PackageFilename: f, SHA256: sha(b), SizeBytes: b.length })), ['PackageFilename', 'SHA256', 'SizeBytes']);
  w('upload-manifest.csv', Object.entries(files).map(([f, b]) => ({ PackageFilename: f, SHA256: sha(b), SizeBytes: b.length, MimeType: mime(f), Section: 's', AssetIDs: f, OriginalURLs: L(f) })), ['PackageFilename', 'SHA256', 'SizeBytes', 'MimeType', 'Section', 'AssetIDs', 'OriginalURLs']);
  w('upload-results-template.csv', Object.entries(files).map(([f, b]) => ({ AssetID: f, OriginalURL: L(f), PackageFilename: f, SHA256: sha(b) })), ['AssetID', 'OriginalURL', 'PackageFilename', 'SHA256', 'S3Key', 'CloudFrontURL', 'MediaID', 'UploadStatus', 'VerificationStatus']);
  const cmsCols = ['PackageFilename', 'SHA256', 'Collection', 'DocumentIdentifier', 'Section', 'ExactFieldPath', 'OriginalURL', 'ReferenceType', 'TwinDocumentRequired', 'MigrationStatus'];
  w('cms-reference-manifest.csv', [
    { PackageFilename: 'images/AAA.png', Collection: 'pages/media', DocumentIdentifier: 'g', ExactFieldPath: 'pages/media.data.GALLERY.[0].url', OriginalURL: L('a.png'), TwinDocumentRequired: 'true' },
    { PackageFilename: 'images/AAA.png', Collection: 'media', DocumentIdentifier: 'g', ExactFieldPath: 'media.data.GALLERY.[0].url', OriginalURL: L('a.png'), TwinDocumentRequired: 'true' },
    { PackageFilename: 'images/BBB.jpg', Collection: 'pages/about', DocumentIdentifier: 'p', ExactFieldPath: 'pages/about.data.PARTNERS.[0].logo.url', OriginalURL: 'http://vyoma.org/wp-content/uploads/b.jpg' },
    { PackageFilename: 'images/CCC.png', Collection: 'donationschemes', DocumentIdentifier: 'guru-dakshina', ExactFieldPath: 'donationSchemes.guru-dakshina.image.url', OriginalURL: L('c.png') },
  ], cmsCols);
  w('blog-reference-manifest.csv', [
    { PackageFilename: 'images/CCC.png', BlogSlug: 'post-one', ReferenceType: 'featured', ExactFieldPath: 'data.featuredImage.url', OriginalURL: L('c.png') },
    { PackageFilename: 'images/AAA.png', BlogSlug: 'post-one', ReferenceType: 'inline', ExactFieldPath: 'data.body (inline <img src>)', OriginalURL: L('a.png') },
    { PackageFilename: 'images/BBB.jpg', BlogSlug: 'post-two', ReferenceType: 'featured', ExactFieldPath: 'data.featuredImage.url', OriginalURL: L('b2.png') },
  ], ['PackageFilename', 'SHA256', 'BlogSlug', 'ReferenceType', 'ExactFieldPath', 'OriginalURL', 'MigrationStatus']);
  return L;
}

function startFakeSite(L) {
  const state = {
    media: [],
    objects: new Map(),
    uploads: 0,
    content: {
      'pages/media': { type: 'pages/media', data: { GALLERY: [{ url: L('a.png'), caption: 'keep' }], OTHER: 'x' }, draftData: null, exists: true },
      media: { type: 'media', data: { GALLERY: [{ url: L('a.png'), caption: 'keep' }], OTHER: 'x' }, draftData: null, exists: true },
      'pages/about': { type: 'pages/about', data: { PARTNERS: [{ name: 'SAP', logo: { url: 'https://vyoma.org/wp-content/uploads/b.jpg' } }] }, draftData: null, exists: true },
    },
    blog: [
      { _id: 'p1', slug: 'post-one', data: { title: 'T', featuredImage: { url: L('c.png'), alt: 'f' }, body: `<p>x</p><a href="${L('a.png')}"><img src="${L('a.png')}" alt="i"></a>` }, draftData: null },
      // Its stored body has an <iframe> the server would strip on any body save.
      { _id: 'p2', slug: 'post-two', data: { title: 'T2', featuredImage: { url: L('b2.png') }, body: '<p>y</p><iframe src="https://youtube.com/x"></iframe>' }, draftData: null },
    ],
    schemes: [{ slug: 'guru-dakshina', image: { url: L('c.png') } }],
  };
  const send = (res, status, data) => {
    res.writeHead(status, { 'content-type': 'application/json' });
    res.end(JSON.stringify(status < 400 ? { success: true, data } : { success: false, code: data }));
  };
  const server = http.createServer(async (req, res) => {
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const raw = Buffer.concat(chunks);
    const url = new URL(req.url, 'http://x');
    const p = url.pathname;
    const json = () => JSON.parse(raw.toString() || '{}');
    if (p.startsWith('/cdn/media/')) {
      const o = state.objects.get(p.slice('/cdn/'.length));
      if (!o) return send(res, 404, 'NOT_FOUND');
      res.writeHead(200, { 'content-type': o.type });
      return res.end(o.bytes);
    }
    const im = /^\/api\/v1\/public\/blog-inline-images\/([0-9a-f]{24})$/.exec(p);
    if (im) {
      const img = state.inlineImages?.[im[1]];
      if (!img) return send(res, 404, 'NOT_FOUND');
      res.writeHead(200, { 'content-type': 'image/png' });
      return res.end(img);
    }
    if (p === '/api/v1/auth/login') {
      res.setHeader('set-cookie', 'vyoma_refresh=r1; Path=/api/v1/auth; HttpOnly');
      return send(res, 200, { accessToken: 'tok', user: { email: 'a@b', roleKey: 'admin' } });
    }
    if (req.headers.authorization !== 'Bearer tok') return send(res, 401, 'UNAUTHENTICATED');
    if (p === '/api/v1/admin/media' && req.method === 'GET') return send(res, 200, state.media);
    if (p === '/api/v1/admin/media' && req.method === 'POST') {
      const form = await new Request('http://x', { method: 'POST', headers: req.headers, body: raw }).formData();
      const file = form.get('file');
      const bytes = Buffer.from(await file.arrayBuffer());
      const key = `media/${state.uploads}-${file.name}`;
      state.uploads += 1;
      state.objects.set(key, { bytes, type: file.type });
      const item = { _id: `m${state.uploads}`, filename: file.name, storageKey: key, url: `${origin}/cdn/${key}` };
      state.media.unshift(item);
      return send(res, 201, item);
    }
    if (p === '/api/v1/admin/content') {
      const type = url.searchParams.get('type') || json().type;
      const doc = state.content[type];
      if (req.method === 'GET') return send(res, 200, doc || { exists: false, data: null });
      if (req.method === 'PUT') {
        doc.draftData = json().data;
        return send(res, 200, doc);
      }
    }
    if (p === '/api/v1/admin/content/publish') {
      const doc = state.content[json().type];
      doc.data = doc.draftData;
      doc.draftData = null;
      return send(res, 200, doc);
    }
    if (p === '/api/v1/admin/blog') {
      res.writeHead(200, { 'content-type': 'application/json' });
      return res.end(JSON.stringify({ success: true, data: state.blog, meta: { total: state.blog.length } }));
    }
    const bm = /^\/api\/v1\/admin\/blog\/(\w+)(\/publish)?$/.exec(p);
    if (bm) {
      const post = state.blog.find((b) => b._id === bm[1]);
      if (bm[2]) {
        post.data = post.draftData;
        post.draftData = null;
        return send(res, 200, post);
      }
      if (req.method === 'PUT') {
        const patch = json();
        if (patch.body !== undefined && patch.body.includes('<iframe')) {
          res.writeHead(409, { 'content-type': 'application/json' });
          return res.end(JSON.stringify({ success: false, code: 'STRUCTURAL_CONTENT_LOSS' }));
        }
        post.draftData = { ...(post.draftData ?? post.data), ...patch };
      }
      return send(res, 200, post);
    }
    if (p === '/api/v1/admin/donations/schemes') return send(res, 200, state.schemes);
    const sm = /^\/api\/v1\/admin\/donations\/schemes\/([\w-]+)$/.exec(p);
    if (sm && req.method === 'PATCH') {
      const s = state.schemes.find((x) => x.slug === sm[1]);
      s.image = json().image;
      return send(res, 200, s);
    }
    return send(res, 404, 'NOT_FOUND');
  });
  let origin;
  return new Promise((resolve) =>
    server.listen(0, '127.0.0.1', () => {
      origin = `http://127.0.0.1:${server.address().port}`;
      resolve({ server, state, origin });
    }),
  );
}

function run(stage, pkg, origin, extra = []) {
  return new Promise((resolve) => {
    execFile(process.execPath, [runner, stage, '--package', pkg, ...extra], {
      env: { ...process.env, MEDIA_MIGRATION_LOCAL_TEST_ORIGIN: origin, MEDIA_MIGRATION_LOCAL_TEST_EMAIL: 'a@b', MEDIA_MIGRATION_LOCAL_TEST_PASSWORD: 'pw' },
    }, (err, stdout, stderr) => resolve({ code: err ? err.code : 0, out: stdout + stderr }));
  });
}

test('check -> upload -> draft -> publish migrates every reference once, keeping everything else', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mm-'));
  const pkg = path.join(tmp, 'pkg');
  const L = makePackage(pkg);
  const { server, state, origin } = await startFakeSite(L);
  try {
    const check = await run('check', pkg, origin);
    assert.equal(check.code, 0, check.out);
    assert.match(check.out, /No problems found/);
    assert.equal(state.uploads, 0, 'check uploads nothing');

    const draftEarly = await run('draft', pkg, origin);
    assert.notEqual(draftEarly.code, 0, 'draft refuses before uploads');

    const up = await run('upload', pkg, origin);
    assert.equal(up.code, 0, up.out);
    assert.equal(state.uploads, 3);
    const again = await run('upload', pkg, origin);
    assert.equal(again.code, 0, again.out);
    assert.equal(state.uploads, 3, 're-running upload never uploads twice');

    const results = parseCsv(fs.readFileSync(path.join(tmp, 'media-migration-work', 'upload-results.csv'), 'utf8'));
    assert.ok(results.every((r) => r.VerificationStatus === 'VERIFIED' && r.CloudFrontURL.startsWith(`${origin}/cdn/media/`)));
    const urlOf = (f) => results.find((r) => r.PackageFilename === f).CloudFrontURL;

    const draft = await run('draft', pkg, origin);
    assert.equal(draft.code, 0, draft.out);
    assert.equal(state.content['pages/media'].data.GALLERY[0].url, L('a.png'), 'live unchanged after draft');
    assert.equal(state.content['pages/media'].draftData.GALLERY[0].url, urlOf('images/AAA.png'));
    assert.deepEqual(state.content['pages/media'].draftData, state.content.media.draftData);
    assert.equal(state.schemes[0].image.url, L('c.png'), 'schemes untouched at draft');

    const pub = await run('publish', pkg, origin);
    assert.equal(pub.code, 0, pub.out);
    assert.deepEqual(state.content['pages/media'].data, { GALLERY: [{ url: urlOf('images/AAA.png'), caption: 'keep' }], OTHER: 'x' });
    assert.deepEqual(state.content.media.data, state.content['pages/media'].data);
    assert.equal(state.content['pages/about'].data.PARTNERS[0].logo.url, urlOf('images/BBB.jpg'));
    assert.equal(state.content['pages/about'].data.PARTNERS[0].name, 'SAP');
    assert.equal(state.blog[0].data.featuredImage.url, urlOf('images/CCC.png'));
    assert.equal(state.blog[0].data.featuredImage.alt, 'f');
    assert.equal(state.blog[0].data.body, `<p>x</p><a href="${urlOf('images/AAA.png')}"><img src="${urlOf('images/AAA.png')}" alt="i"></a>`);
    assert.equal(state.schemes[0].image.url, urlOf('images/CCC.png'));
    assert.equal(state.blog[1].data.featuredImage.url, urlOf('images/BBB.jpg'), 'featured-only post migrated');
    assert.equal(state.blog[1].data.body, '<p>y</p><iframe src="https://youtube.com/x"></iframe>', 'its body was never re-sent');

    const rerun = await run('publish', pkg, origin);
    assert.equal(rerun.code, 0, rerun.out);
    assert.match(rerun.out, /already published/);

    // A draft run with nothing left to change must not create any drafts.
    const redraft = await run('draft', pkg, origin);
    assert.equal(redraft.code, 0, redraft.out);
    assert.match(redraft.out, /nothing to change/);
    assert.equal(state.content['pages/about'].draftData, null);
    assert.equal(state.content['pages/media'].draftData, null);
    assert.ok(state.blog.every((b) => b.draftData === null));
  } finally {
    server.close();
  }
});

test('draft skips a page that has someone else\'s unpublished draft and leaves it alone', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mm-'));
  const pkg = path.join(tmp, 'pkg');
  const L = makePackage(pkg);
  const { server, state, origin } = await startFakeSite(L);
  try {
    state.content['pages/about'].draftData = { PARTNERS: [{ name: 'Edited by someone', logo: { url: 'https://vyoma.org/wp-content/uploads/b.jpg' } }] };
    assert.equal((await run('upload', pkg, origin)).code, 0);
    const draft = await run('draft', pkg, origin);
    assert.equal(draft.code, 0, draft.out);
    assert.match(draft.out, /pages\/about: SKIPPED \(unpublished draft by someone else\)/);
    assert.equal(state.content['pages/about'].draftData.PARTNERS[0].name, 'Edited by someone');
  } finally {
    server.close();
  }
});

test('build-render-package finds Render-hosted blog images and the normal stages move them to the CDN', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mm-'));
  const L = makePackage(path.join(tmp, 'unused'));
  const { server, state, origin } = await startFakeSite(L);
  const RENDER = 'https://vyoma-2-0-backend-test.onrender.com/api/v1/public/blog-inline-images';
  const id1 = 'a'.repeat(24);
  const id2 = 'b'.repeat(24);
  const jpeg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.from('jpeg-bytes')]);
  const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from('png-bytes')]);
  // Stored type says png for both; the first is really a JPEG.
  state.inlineImages = { [id1]: jpeg, [id2]: png };
  state.blog = [
    { _id: 'r1', slug: 'render-post', data: { title: 'R', featuredImage: { url: `${RENDER}/${id2}` }, body: `<p>a</p><a href="${RENDER}/${id1}"><img src="${RENDER}/${id1}" alt="x"></a><img src="${RENDER}/${id2}">` }, draftData: null },
    { _id: 'r2', slug: 'clean-post', data: { title: 'C', body: '<p>no images</p>' }, draftData: null },
  ];
  const pkg = path.join(tmp, 'render-pkg');
  const work = ['--work', path.join(tmp, 'render-work')];
  try {
    const built = await run('build-render-package', pkg, origin);
    assert.equal(built.code, 0, built.out);
    assert.match(built.out, /Found 2 image\(s\) in 1 post\(s\)/);
    assert.ok(fs.existsSync(path.join(pkg, 'images', `${id1}.jpg`)), 'JPEG detected from bytes');
    assert.ok(fs.existsSync(path.join(pkg, 'images', `${id2}.png`)));
    const again = await run('build-render-package', pkg, origin);
    assert.notEqual(again.code, 0, 'refuses to overwrite an existing package');

    for (const stage of ['check', 'upload', 'draft', 'publish']) {
      const r = await run(stage, pkg, origin, work);
      assert.equal(r.code, 0, `${stage}: ${r.out}`);
    }
    const body = state.blog[0].data.body;
    assert.doesNotMatch(body, /onrender\.com/);
    assert.doesNotMatch(state.blog[0].data.featuredImage.url, /onrender\.com/);
    assert.match(body, new RegExp(`<a href="${origin}/cdn/media/[^"]+\\.jpg"><img src="${origin}/cdn/media/[^"]+\\.jpg" alt="x"></a>`));
    assert.equal(state.blog[1].data.body, '<p>no images</p>');
    assert.equal(state.uploads, 2);

    const final = await run('check', pkg, origin, work);
    assert.match(final.out, /No problems found/);
  } finally {
    server.close();
  }
});
