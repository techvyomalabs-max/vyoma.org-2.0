// AWS_S3_PUBLIC_URL (CloudFront in front of a private bucket). env.js reads
// the variable once at import time, so it is set here BEFORE the modules are
// imported dynamically -- node --test runs every test file in its own
// process, so this never leaks into any other test file.
import { test } from 'node:test';
import assert from 'node:assert/strict';

process.env.AWS_S3_PUBLIC_URL = 'https://d1234abcd.cloudfront.net/';

const { env, parseMediaPublicOrigin, mediaPublicOrigin, mediaPublicHostname } = await import('../../config/env.js');
const { publicUrlForKey } = await import('./s3.adapter.js');
const { sanitizeBlogBody } = await import('../blog/sanitizeBody.js');
const { assertSafeSourceUrl } = await import('../photoProcessing/backgroundRemoval.service.js');

test('parseMediaPublicOrigin accepts only a plain https origin', () => {
  assert.equal(parseMediaPublicOrigin('https://d1234abcd.cloudfront.net'), 'https://d1234abcd.cloudfront.net');
  assert.equal(parseMediaPublicOrigin(' https://media.vyoma.org/ '), 'https://media.vyoma.org');
  assert.equal(parseMediaPublicOrigin(null), null);
  assert.equal(parseMediaPublicOrigin(''), null);
  assert.equal(parseMediaPublicOrigin('http://d1234abcd.cloudfront.net'), null);
  assert.equal(parseMediaPublicOrigin('https://d1234abcd.cloudfront.net/media'), null);
  assert.equal(parseMediaPublicOrigin('https://d1234abcd.cloudfront.net/?x=1'), null);
  assert.equal(parseMediaPublicOrigin('https://user:pw@d1234abcd.cloudfront.net'), null);
  assert.equal(parseMediaPublicOrigin('d1234abcd.cloudfront.net'), null);
});

test('configured origin is normalised (trailing slash removed)', () => {
  assert.equal(mediaPublicOrigin(), 'https://d1234abcd.cloudfront.net');
  assert.equal(mediaPublicHostname(), 'd1234abcd.cloudfront.net');
});

test('upload links use the CDN origin when configured', () => {
  const original = { ...env.s3 };
  env.s3.bucket = 'vyoma-org-media';
  env.s3.region = 'ap-south-1';
  try {
    assert.equal(publicUrlForKey('media/1-abc.png'), 'https://d1234abcd.cloudfront.net/media/1-abc.png');
  } finally {
    Object.assign(env.s3, original);
  }
});

test('blog sanitizer keeps CDN images but not other CloudFront hosts', () => {
  const kept = sanitizeBlogBody('<p><img src="https://d1234abcd.cloudfront.net/media/1.png" alt="a"></p>');
  assert.match(kept, /d1234abcd\.cloudfront\.net\/media\/1\.png/);
  const dropped = sanitizeBlogBody('<p><img src="https://devil999.cloudfront.net/x.png" alt="b"></p>');
  assert.doesNotMatch(dropped, /devil999/);
  const httpDropped = sanitizeBlogBody('<p><img src="http://d1234abcd.cloudfront.net/media/1.png" alt="c"></p>');
  assert.doesNotMatch(httpDropped, /http:\/\/d1234abcd/);
});

test('background removal rejects other CloudFront hosts before any network call', async () => {
  await assert.rejects(assertSafeSourceUrl('https://devil999.cloudfront.net/x.png'), (err) => err.code === 'UNTRUSTED_HOST');
  await assert.rejects(assertSafeSourceUrl('http://d1234abcd.cloudfront.net/media/1.png'), (err) => err.code === 'UNTRUSTED_HOST');
});
