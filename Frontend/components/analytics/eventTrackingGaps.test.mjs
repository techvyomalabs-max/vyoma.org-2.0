// CSR enquiries, event registration, learning-platform and social-link
// clicks, and course actions. Every check uses a recording sink or a
// recording track function; nothing is loaded and no request is made.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, dirname, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { enquiryCategoryFor, trackContactModalSuccess, trackContactPageSuccess, trackCourseEnquirySuccess, trackCsrEnquirySuccess } from './formTracking.mjs';
import {
  LEARNING_PLATFORM_HOSTS, SOCIAL_PLATFORM_HOSTS, classifyLink, installLinkClickTracking, isCourseDestination, isLearningPlatformHost, socialPlatformFor, trackLinkClick,
} from './linkTracking.mjs';
import { resetTrackingMemoryForTests, trackEvent, trackFormSuccess, trackingState } from '../../lib/analyticsTracking.js';
import { ACTIVATED_PENDING_EVENTS, COURSE_ACTION_TYPES, EVENT_SCHEMAS, LINK_DESTINATIONS, PARAM_RULES } from '../../lib/analyticsEvents.js';
import { CONTACT_REASONS } from '../../lib/mockData/contact.js';
import { CSR } from '../../lib/mockData/home.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (p) => readFileSync(join(root, p), 'utf8');
function sourceFiles(dir) {
  const out = [];
  for (const name of readdirSync(join(root, dir))) {
    const rel = join(dir, name);
    if (statSync(join(root, rel)).isDirectory()) out.push(...sourceFiles(rel));
    else if (/\.(js|jsx|mjs)$/.test(name) && !/\.test\./.test(name)) out.push(relative(root, join(root, rel)).replace(/\\/g, '/'));
  }
  return out;
}
const publicSources = () => [...sourceFiles('app/(public)'), ...sourceFiles('components/sections'), ...sourceFiles('components/forms'), ...sourceFiles('components/layout')];

const ON = { enabled: true, reason: null, measurementId: 'G-PRODAAA1' };
const memoryStore = () => {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) };
};
let sent;
let opts;
beforeEach(() => {
  resetTrackingMemoryForTests();
  sent = [];
  opts = { state: ON, sink: (...args) => sent.push(args), store: memoryStore() };
});

const anchor = (attrs) => ({ getAttribute: (n) => (n in attrs ? attrs[n] : null) });
const clickOn = (attrs) => ({ target: { closest: () => (attrs ? anchor(attrs) : null) } });
// Mirrors the tracking layer's parameter checks for a payload that would be
// sent once the event is activated.
const assertAllowedPayload = (name, params) => {
  const schema = EVENT_SCHEMAS[name];
  assert.ok(schema, name);
  for (const [k, v] of Object.entries(params)) {
    assert.ok(schema.params.includes(k), `${name}: ${k} not allowed`);
    assert.ok(PARAM_RULES[k](v), `${name}: ${k}=${v} invalid`);
    assert.doesNotMatch(String(v), /[/:?.@]/, 'never a URL, host or address');
  }
};

// --- CSR enquiries -----------------------------------------------------------------------

test('CSR: every CSR topic used by the public site maps to enquiry_category csr', () => {
  const csrReasons = CONTACT_REASONS.filter((r) => /csr/i.test(r));
  assert.ok(csrReasons.length > 0, 'the contact page offers a CSR reason');
  for (const r of csrReasons) assert.equal(enquiryCategoryFor(r), 'csr', r);
  assert.equal(enquiryCategoryFor(CSR.ctaSubject), 'csr', 'homepage CSR call to action');
  const subjects = new Set();
  for (const f of publicSources()) {
    for (const m of read(f).matchAll(/<ContactCta subject="([^"]+)"/g)) subjects.add(m[1]);
  }
  const csrSubjects = [...subjects].filter((s) => /csr|corporate social responsibility/i.test(s));
  assert.ok(csrSubjects.length > 0);
  for (const s of csrSubjects) assert.equal(enquiryCategoryFor(s), 'csr', s);
  assert.equal(enquiryCategoryFor('Corporate Social Responsibility'), 'csr');
  assert.equal(enquiryCategoryFor('Institutional partnership'), 'partnership', 'non-CSR partnership stays separate');
});

test('CSR: every CSR submission path sends contact_form_submit with csr, once per successful server response', () => {
  assert.equal(trackContactPageSuccess('CSR partnership', { success: false }, opts).reason, 'not-confirmed-by-server');
  assert.equal(trackContactModalSuccess('CSR partnership', undefined, opts).reason, 'not-confirmed-by-server');
  assert.equal(trackCsrEnquirySuccess({ error: 'x' }, opts).sent, false);
  trackContactPageSuccess('CSR partnership', { submissionId: 'c1' }, opts);
  trackContactPageSuccess('CSR partnership', { submissionId: 'c1' }, opts);
  trackContactModalSuccess('CSR partnership', { submissionId: 'c2' }, opts);
  trackCsrEnquirySuccess({ submissionId: 'c3' }, opts);
  trackCsrEnquirySuccess({ submissionId: 'c3' }, opts);
  const csr = ['event', 'contact_form_submit', { form_type: 'contact', enquiry_category: 'csr' }];
  assert.deepEqual(sent, [csr, csr, csr]);
  assert.equal(EVENT_SCHEMAS.csr_enquiry.status, 'excluded-duplicate');
  assert.equal(trackEvent('csr_enquiry', {}, opts).sent, false, 'no separate csr_enquiry event');
});

test('CSR: the CSR projects board and both contact forms are wired after the awaited server response', () => {
  assert.match(read('components/sections/joinUs/CSRProjectsBoard.jsx'), /await submitForm\('csr-enquiry'[\s\S]{0,400}?trackCsrEnquirySuccess\(result\);/);
  assert.match(read('components/sections/contact/ContactPageForm.jsx'), /await submitForm\('contact'[\s\S]{0,300}?trackContactPageSuccess\(values\.reason, result\);/);
  assert.match(read('components/forms/ContactForm.jsx'), /await submitForm\('contact'[\s\S]{0,300}?trackContactModalSuccess\(subject, result\);/);
});

// --- Event registration and course actions -------------------------------------------------

test('event registration: no on-site registration form exists, so event_register has no call site and stays blocked', () => {
  for (const f of publicSources()) {
    const src = read(f);
    assert.doesNotMatch(src, /submitForm\(\s*['"]event/, `${f}: unexpected event registration form`);
    assert.doesNotMatch(src, /event_register|trackFormSuccess\(\s*['"]event['"]/, f);
  }
  assert.equal(trackFormSuccess('event', { submissionId: 'e1' }, { submissionKey: 'e1', ...opts }).reason, 'pending-approval');
  assert.equal(sent.length, 0);
});

test('course actions: approved event with only course_action_type; view and registration have no call site', () => {
  assert.equal(EVENT_SCHEMAS.course_action.status, 'proposed-custom');
  assert.deepEqual([...EVENT_SCHEMAS.course_action.params], ['course_action_type']);
  assert.deepEqual([...COURSE_ACTION_TYPES], ['view', 'enquiry', 'referral', 'registration']);
  assert.equal(trackEvent('course_action', { link_destination: 'learning-platform' }, opts).reason, 'parameter-not-allowed:link_destination');
  assert.equal(trackEvent('course_action', { course_action_type: 'purchase' }, opts).reason, 'invalid-value:course_action_type');
  // Call sites are limited to the analytics helpers (enquiry, referral):
  // no public page or component sends course_action itself, and nothing
  // sends a course view or registration (no on-site course pages or
  // registration flow exist).
  for (const f of publicSources()) assert.doesNotMatch(read(f), /course_action/, f);
  for (const f of [...publicSources(), ...sourceFiles('components/analytics'), 'lib/analyticsTracking.js']) {
    assert.doesNotMatch(read(f), /course_action_type: ['"](view|registration)['"]/, f);
  }
  assert.equal(sent.length, 0);
});

test('course enquiry: a course topic sends contact_form_submit (courses) and course_action enquiry, once each, only after server success', () => {
  assert.equal(enquiryCategoryFor('Course enquiry'), 'courses');
  trackContactPageSuccess('Course enquiry', { success: false }, opts);
  trackContactModalSuccess('Courses', { error: 'x' }, opts);
  trackContactPageSuccess('Course enquiry', undefined, opts);
  assert.equal(trackCourseEnquirySuccess({ success: false }, opts).reason, 'not-confirmed-by-server');
  assert.equal(sent.length, 0, 'nothing without a successful server response');
  trackContactPageSuccess('Course enquiry', { submissionId: 'k1' }, opts);
  trackContactPageSuccess('Course enquiry', { submissionId: 'k1' }, opts);
  trackContactModalSuccess('Courses', { submissionId: 'k2' }, opts);
  const form = ['event', 'contact_form_submit', { form_type: 'contact', enquiry_category: 'courses' }];
  const course = ['event', 'course_action', { course_action_type: 'enquiry' }];
  assert.deepEqual(sent, [form, course, form, course]);
  sent.length = 0;
  trackContactPageSuccess('CSR partnership', { submissionId: 'k3' }, opts);
  trackContactModalSuccess('General inquiry', { submissionId: 'k4' }, opts);
  trackContactModalSuccess('Internships - Design', { submissionId: 'k5' }, opts);
  assert.ok(!sent.some(([, name]) => name === 'course_action'), 'non-course enquiries and applications are not course actions');
});

test('course enquiry: nothing is sent without consent', () => {
  const config = { tracking: 'enabled', environment: 'production', productionId: 'G-PRODAAA1', testId: undefined, mockData: false };
  const sink = (...args) => sent.push(args);
  const state = trackingState({ config, hostname: 'vyoma.org', consent: 'denied', sink });
  trackContactPageSuccess('Course enquiry', { submissionId: 'n1' }, { state, sink, store: memoryStore() });
  assert.equal(sent.length, 0);
});

test('course referral: a course page on an approved platform is course_action referral only, never also learning_platform_click', () => {
  const referral = { name: 'course_action', params: { course_action_type: 'referral' } };
  assert.deepEqual(classifyLink(anchor({ href: 'https://www.sanskritfromhome.org/course-details/adityahridayam-discourse-7279' })), referral);
  assert.deepEqual(classifyLink(anchor({ href: 'https://sanskritfromhome.org/Course-Details/ExperiencetheblissofShivanandalahari-48803?x=1' })), referral);
  assert.deepEqual(classifyLink(anchor({ href: 'https://www.sanskritfromhome.org/learning-program-details/yoga_masterclass-48706' })), referral);
  assert.ok(isCourseDestination('www.sanskritfromhome.org', '/course-details/x'));
  assert.ok(!isCourseDestination('www.sanskritfromhome.org', '/course-details/'), 'listing prefix alone is not a course');
  assert.ok(!isCourseDestination('sanskritfromhome.org.evil.example', '/course-details/x'));
  assert.ok(!isCourseDestination('example.org', '/course-details/x'), 'not an approved platform');
  const learning = { name: 'learning_platform_click', params: { link_destination: 'learning-platform' } };
  for (const href of ['https://www.sanskritfromhome.org/', 'https://www.sanskritfromhome.org/global-search', 'https://www.sanskritfromhome.org/customise-learning-path', 'https://digitalsanskrit.com/course-details/x']) {
    assert.deepEqual(classifyLink(anchor({ href })), learning, href);
  }
  assert.equal(classifyLink(anchor({ href: 'https://example.org/course-details/x' })), null);
  const calls = [];
  const track = (name, params) => (calls.push([name, params]), { sent: true, reason: null });
  const click = clickOn({ href: 'https://www.sanskritfromhome.org/course-details/taittiriya-1-7162' });
  trackLinkClick(click, { track });
  trackLinkClick(click, { track });
  assert.deepEqual(calls, [['course_action', { course_action_type: 'referral' }]]);
  assertAllowedPayload('course_action', calls[0][1]);
  assert.equal(trackLinkClick(clickOn({ href: 'https://www.sanskritfromhome.org/course-details/x' }), opts).sent, true);
  assert.deepEqual(sent, [['event', 'course_action', { course_action_type: 'referral' }]]);
});

// --- Learning-platform and social-link clicks -------------------------------------------------

test('link classification: approved learning platforms by host only; social profiles only when marked', () => {
  assert.deepEqual([...LEARNING_PLATFORM_HOSTS], ['sanskritfromhome.org', 'sanskritlanguagelab.com', 'digitalsanskrit.com']);
  assert.ok(isLearningPlatformHost('www.sanskritfromhome.org'));
  assert.ok(!isLearningPlatformHost('sanskritfromhome.org.evil.example'));
  assert.ok(!isLearningPlatformHost('notsanskritfromhome.org'));
  const learning = { name: 'learning_platform_click', params: { link_destination: 'learning-platform' } };
  assert.deepEqual(classifyLink(anchor({ href: 'https://www.sanskritfromhome.org/course?ref=abc' })), learning);
  assert.deepEqual(classifyLink(anchor({ href: 'https://sanskritfromhome.org/something-for-everyone' })), learning);
  assert.deepEqual(classifyLink(anchor({ href: 'https://digitalsanskrit.com/' })), learning);
  assert.deepEqual(classifyLink(anchor({ href: 'https://sanskritlanguagelab.com' })), learning);
  for (const href of ['https://vyomausa.org/', 'https://digitalsanskritguru.com/', '/donate', '#top', 'mailto:a@b.org', 'javascript:void(0)', '']) {
    assert.equal(classifyLink(anchor({ href })), null, href);
  }
  const social = (href) => classifyLink(anchor({ href, 'data-analytics-link': 'social' }));
  assert.deepEqual(social('https://www.linkedin.com/company/vyoma'), { name: 'social_link_click', params: { link_destination: 'linkedin' } });
  assert.equal(social('https://twitter.com/vyoma').params.link_destination, 'x');
  assert.equal(social('https://x.com/vyoma').params.link_destination, 'x');
  assert.equal(social('https://m.facebook.com/vyoma').params.link_destination, 'facebook');
  assert.equal(social('https://www.youtube.com/@vyoma').params.link_destination, 'youtube');
  assert.equal(social('https://www.instagram.com/vyoma').params.link_destination, 'instagram');
  assert.equal(social('#'), null, 'placeholder social icon');
  assert.equal(social('https://example.org/vyoma'), null, 'unknown network');
  assert.equal(classifyLink(anchor({ href: 'https://www.youtube.com/watch?v=x' })), null, 'unmarked video link is not a profile link');
  for (const platform of new Set(Object.values(SOCIAL_PLATFORM_HOSTS))) assert.ok(LINK_DESTINATIONS.includes(platform), platform);
  assert.equal(socialPlatformFor('facebook.com.evil.example'), null);
});

test('clicks: approved click events; nothing is sent while the tracking switch is off (the default)', () => {
  assert.deepEqual([...ACTIVATED_PENDING_EVENTS], [], 'no pending event is activated');
  for (const name of ['learning_platform_click', 'social_link_click', 'course_action']) assert.equal(EVENT_SCHEMAS[name].status, 'proposed-custom', name);
  const off = trackingState({ config: { tracking: undefined }, hostname: 'vyoma.org', consent: 'granted', sink: (...args) => sent.push(args) });
  assert.equal(off.reason, 'tracking-disabled');
  assert.equal(trackLinkClick(clickOn({ href: 'https://www.sanskritfromhome.org/' }), { ...opts, state: off }).reason, 'tracking-disabled');
  assert.equal(trackLinkClick(clickOn({ href: 'https://www.linkedin.com/x', 'data-analytics-link': 'social' }), { ...opts, state: off }).reason, 'tracking-disabled');
  assert.equal(sent.length, 0);
});

test('clicks: nothing is sent without consent, even for a tracked learning-platform or social link', () => {
  const config = { tracking: 'enabled', environment: 'production', productionId: 'G-PRODAAA1', testId: undefined, mockData: false };
  const sink = (...args) => sent.push(args);
  for (const consent of ['unknown', 'denied']) {
    const state = trackingState({ config, hostname: 'vyoma.org', consent, sink });
    assert.equal(state.reason, 'no-consent');
    assert.equal(trackLinkClick(clickOn({ href: 'https://digitalsanskrit.com/' }), { state, sink }).reason, 'no-consent');
    assert.equal(trackLinkClick(clickOn({ href: 'https://x.com/v', 'data-analytics-link': 'social' }), { state, sink }).reason, 'no-consent');
  }
  assert.equal(sent.length, 0);
});

test('clicks: when activated, each click is tracked exactly once with only allowed parameters', () => {
  const calls = [];
  const track = (name, params) => {
    calls.push([name, params]);
    return { sent: true, reason: null };
  };
  const learningClick = clickOn({ href: 'https://www.sanskritfromhome.org/courses/abc?utm_source=x' });
  const socialClick = clickOn({ href: 'https://www.youtube.com/@vyoma', 'data-analytics-link': 'social' });
  trackLinkClick(learningClick, { track });
  trackLinkClick(learningClick, { track });
  trackLinkClick(socialClick, { track });
  trackLinkClick(clickOn({ href: '/media/blog' }), { track });
  trackLinkClick(clickOn(null), { track });
  assert.deepEqual(calls, [
    ['learning_platform_click', { link_destination: 'learning-platform' }],
    ['social_link_click', { link_destination: 'youtube' }],
  ]);
  for (const [name, params] of calls) {
    assert.equal(EVENT_SCHEMAS[name].status, 'proposed-custom');
    assertAllowedPayload(name, params);
  }
  assert.ok(!calls.some(([name]) => /register|donation|purchase|checkout/.test(name)), 'a click is never a registration or payment');
});

test('delegated listener: capture phase, removable, never throws', () => {
  const listeners = [];
  const doc = {
    addEventListener: (type, fn, capture) => listeners.push({ type, fn, capture }),
    removeEventListener: (type, fn, capture) => {
      const i = listeners.findIndex((l) => l.type === type && l.fn === fn && l.capture === capture);
      if (i >= 0) listeners.splice(i, 1);
    },
  };
  const cleanup = installLinkClickTracking(doc, opts);
  assert.equal(listeners.length, 1);
  assert.equal(listeners[0].type, 'click');
  assert.equal(listeners[0].capture, true);
  listeners[0].fn(clickOn({ href: 'https://digitalsanskrit.com/' }));
  listeners[0].fn({ target: { closest: () => { throw new Error('x'); } } });
  assert.deepEqual(sent, [['event', 'learning_platform_click', { link_destination: 'learning-platform' }]], 'one event; a throwing target is ignored');
  cleanup();
  assert.equal(listeners.length, 0);
  assert.equal(typeof installLinkClickTracking(null), 'function');
  assert.equal(trackLinkClick(null, opts).sent, false);
});

test('wiring: social profile links are marked and the listener is installed by the gated tag component', () => {
  assert.match(read('components/layout/Footer.jsx'), /aria-label=\{p\.name\}\s*data-analytics-link="social"/);
  assert.match(read('app/(public)/contact/page.js'), /title=\{slug\}\s*data-analytics-link="social"/);
  assert.match(read('components/sections/ourWork/CurrentWorkStage.jsx'), /title=\{slug\}\s*data-analytics-link="social"/);
  const tag = read('components/analytics/AnalyticsTag.jsx');
  assert.match(tag, /import \{ installLinkClickTracking \} from '\.\/linkTracking\.mjs';/);
  assert.match(tag, /useEffect\(\(\) => installLinkClickTracking\(document\), \[\]\);/);
  const link = read('components/analytics/linkTracking.mjs');
  assert.doesNotMatch(link, /\bG-[A-Z0-9]{4,15}\b|googletagmanager\.com|fetch\(/);
});
