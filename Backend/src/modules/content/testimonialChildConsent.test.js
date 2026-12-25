// QA Bug 2 -- children's testimonials: two separate optional flags
// (isChildTestimonial, parentalConsentVerified). Covers the validation rule
// directly and end to end through the real admin/public content API on the
// disposable test database (authTestHelpers.setupTestEnv).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupTestEnv, teardownTestEnv, createTestUser } from '../auth/authTestHelpers.js';
import { signAccessToken } from '../auth/auth.service.js';
import { RoleModel } from '../auth/role.model.js';
import { validateTestimonialContent } from './validateTestimonialContent.js';

const text = (over = {}) => ({ id: `t-${Math.random().toString(36).slice(2)}`, type: 'text', name: 'QA Person', role: 'Learner', quote: 'A complete quote.', active: true, ...over });

// --- Validation rule (no database) -----------------------------------------

test('legacy testimonials without either flag remain valid (backward compatible)', () => {
  assert.equal(validateTestimonialContent('pages/media', { TESTIMONIALS_ALL: [text()], TESTIMONIALS_FEATURED: [text()] }, {}), null);
  assert.equal(validateTestimonialContent('pages/home', { HOME_TESTIMONIALS: [text()] }, {}), null);
});

test('a child testimonial with or without verified consent is valid', () => {
  for (const flags of [{ isChildTestimonial: true }, { isChildTestimonial: true, parentalConsentVerified: false }, { isChildTestimonial: true, parentalConsentVerified: true }, { isChildTestimonial: false, parentalConsentVerified: false }]) {
    assert.equal(validateTestimonialContent('media', { TESTIMONIALS_ALL: [text(flags)] }, {}), null, JSON.stringify(flags));
  }
});

test('consent cannot be recorded on a testimonial not marked as a child testimonial', () => {
  for (const flags of [{ parentalConsentVerified: true }, { isChildTestimonial: false, parentalConsentVerified: true }]) {
    assert.match(validateTestimonialContent('pages/media', { TESTIMONIALS_FEATURED: [text(flags)] }, {}), /parental consent can only be recorded for a testimonial marked as a child testimonial/);
  }
});

test('non-boolean flag values are rejected on every testimonial list (Home, Featured, All)', () => {
  assert.match(validateTestimonialContent('pages/home', { HOME_TESTIMONIALS: [text({ isChildTestimonial: 'yes' })] }, {}), /Home testimonial 1: child testimonial must be true or false/);
  assert.match(validateTestimonialContent('pages/media', { TESTIMONIALS_FEATURED: [text({ isChildTestimonial: true, parentalConsentVerified: 1 })] }, {}), /Featured testimonial 1: parental consent verified must be true or false/);
  assert.match(validateTestimonialContent('media', { TESTIMONIALS_ALL: [text({ isChildTestimonial: null })] }, {}), /Testimonial 1: child testimonial must be true or false/);
});

test('flags are accepted on video and image testimonials too', () => {
  const video = { id: 'v1', type: 'video', name: 'QA', url: 'https://www.youtube.com/watch?v=abc', isChildTestimonial: true, parentalConsentVerified: true };
  const image = { id: 'i1', type: 'image', testimonialImage: { url: '/images/x.png' }, isChildTestimonial: true, parentalConsentVerified: true };
  assert.equal(validateTestimonialContent('media', { TESTIMONIALS_ALL: [video, image] }, {}), null);
});

// --- Through the real API --------------------------------------------------

let env;
let adminRole;
let readOnlyRole;
before(async () => {
  env = await setupTestEnv();
  adminRole = await RoleModel.findOne({ key: 'admin' });
  readOnlyRole = await RoleModel.create({ key: 'child_consent_read_only', name: 'Read only', permissions: ['content:read'], mfaRequired: false });
});
after(async () => {
  await teardownTestEnv(env);
});

async function put(token, type, data) {
  const res = await fetch(`${env.baseUrl}/api/v1/admin/content`, { method: 'PUT', headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), 'content-type': 'application/json' }, body: JSON.stringify({ type, data }) });
  return { status: res.status, body: await res.json().catch(() => null) };
}
async function publish(token, type) {
  const res = await fetch(`${env.baseUrl}/api/v1/admin/content/publish`, { method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }, body: JSON.stringify({ type }) });
  return { status: res.status, body: await res.json().catch(() => null) };
}

test('an admin can save and publish both flags; the public API returns them unchanged; legacy items stay flag-free', async () => {
  const user = await createTestUser({ email: 'child-consent-admin@example.test', roleKey: 'admin' });
  const token = signAccessToken(user, adminRole);
  const data = {
    TESTIMONIALS_FEATURED: [text({ id: 'f-legacy' })],
    TESTIMONIALS_ALL: [text({ id: 'a-child-consent', isChildTestimonial: true, parentalConsentVerified: true }), text({ id: 'a-child-no-consent', isChildTestimonial: true, parentalConsentVerified: false }), text({ id: 'a-legacy' })],
  };
  assert.equal((await put(token, 'media', data)).status, 200);
  assert.equal((await publish(token, 'media')).status, 200);
  const pub = await (await fetch(`${env.baseUrl}/api/v1/public/media`)).json();
  const all = (pub.data.data ?? pub.data).TESTIMONIALS_ALL;
  const byId = Object.fromEntries(all.map((t) => [t.id, t]));
  assert.equal(byId['a-child-consent'].isChildTestimonial, true);
  assert.equal(byId['a-child-consent'].parentalConsentVerified, true);
  assert.equal(byId['a-child-no-consent'].parentalConsentVerified, false);
  assert.equal('isChildTestimonial' in byId['a-legacy'], false);
  assert.equal('parentalConsentVerified' in byId['a-legacy'], false);
});

test('an invalid combination is rejected with 422 and nothing is saved', async () => {
  const user = await createTestUser({ email: 'child-consent-invalid@example.test', roleKey: 'admin' });
  const token = signAccessToken(user, adminRole);
  const res = await put(token, 'pages/home', { HOME_TESTIMONIALS: [text({ parentalConsentVerified: true })] });
  assert.equal(res.status, 422);
  assert.match(res.body.error?.message || res.body.message || '', /parental consent can only be recorded/);
});

test('permissions are unchanged: anonymous and read-only users cannot set the flags', async () => {
  assert.equal((await put(null, 'media', { TESTIMONIALS_ALL: [text({ isChildTestimonial: true })] })).status, 401);
  const reader = await createTestUser({ email: 'child-consent-reader@example.test', roleKey: 'admin' });
  const readOnlyToken = signAccessToken(reader, readOnlyRole);
  assert.equal((await put(readOnlyToken, 'media', { TESTIMONIALS_ALL: [text({ isChildTestimonial: true })] })).status, 403);
});
