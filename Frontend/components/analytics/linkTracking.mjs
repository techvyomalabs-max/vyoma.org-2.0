// Outbound link click events: learning_platform_click, course_action
// (course_action_type 'referral') and social_link_click. Never throws.
//
// - course_action / referral: a link to a course page on an approved
//   learning platform (COURSE_DESTINATIONS below). Exactly one event per
//   click: a course referral is NOT also sent as learning_platform_click.
//   Learning-platform referral totals are learning_platform_click plus
//   course_action with course_action_type = referral.
// - learning_platform_click: any other link whose host is one of the
//   approved official learning platforms below (or a subdomain such as www.).
// - social_link_click: a social profile link explicitly marked with
//   data-analytics-link="social" (footer, contact page, our-work platform
//   cards) whose host is a known social network. Unmarked links to social
//   networks (for example a video linked from an article) are not profile
//   links and are not counted.
//
// Only fixed enumerations are sent (for example 'learning-platform',
// 'referral' or 'linkedin'); never the URL, path, query string, link text or
// any other page content (the path is only inspected locally). A click is
// only a click: it is never a registration, enrolment or payment.
//
// All three are approved custom events: the tracking layer still refuses
// them unless the tracking switch is on and the visitor has granted consent.
// GA4 enhanced measurement also counts outbound clicks by domain; reports use
// these named events for these destinations, not both.

import { trackEvent } from '../../lib/analyticsTracking.js';

// Approved official learning platforms linked from the website and CMS
// content (the our-work platform cards, header, homepage and contact page).
// Excluded: digitalsanskritguru.com (books and digital products, a separate
// property), iks.vyoma.org (research centre), vyomausa.org (US arm), and
// third-party Sanskrit sites linked from articles and resource lists.
export const LEARNING_PLATFORM_HOSTS = Object.freeze([
  'sanskritfromhome.org',
  'sanskritlanguagelab.com',
  'digitalsanskrit.com',
]);

// Course pages on an approved learning platform: host -> path prefixes.
export const COURSE_DESTINATIONS = Object.freeze({
  'sanskritfromhome.org': Object.freeze(['/course-details/', '/learning-program-details/']),
});

// Social network host -> link_destination value.
export const SOCIAL_PLATFORM_HOSTS = Object.freeze({
  'facebook.com': 'facebook',
  'fb.com': 'facebook',
  'instagram.com': 'instagram',
  'youtube.com': 'youtube',
  'youtu.be': 'youtube',
  'linkedin.com': 'linkedin',
  'x.com': 'x',
  'twitter.com': 'x',
  'whatsapp.com': 'whatsapp',
  'wa.me': 'whatsapp',
  't.me': 'telegram',
  'telegram.me': 'telegram',
});

export const SOCIAL_LINK_MARKER = 'social';

const safe = (fn) => {
  try {
    return fn();
  } catch {
    return { sent: false, reason: 'error' };
  }
};

const hostMatches = (host, approved) => host === approved || host.endsWith(`.${approved}`);

// { host, path } of an http(s) link, or null. Used locally only.
function linkTarget(href, base) {
  if (typeof href !== 'string' || !href || href.startsWith('#')) return null;
  try {
    const url = new URL(href, base);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
    return { host: url.hostname.toLowerCase(), path: url.pathname.toLowerCase() };
  } catch {
    return null;
  }
}

export function isCourseDestination(hostname, pathname) {
  if (!hostname || typeof pathname !== 'string') return false;
  const path = pathname.toLowerCase();
  return Object.entries(COURSE_DESTINATIONS).some(([h, prefixes]) => hostMatches(hostname, h) && prefixes.some((p) => path.startsWith(p) && path.length > p.length));
}

export function socialPlatformFor(hostname) {
  if (!hostname) return null;
  const match = Object.keys(SOCIAL_PLATFORM_HOSTS).find((h) => hostMatches(hostname, h));
  return match ? SOCIAL_PLATFORM_HOSTS[match] : null;
}

export function isLearningPlatformHost(hostname) {
  return !!hostname && LEARNING_PLATFORM_HOSTS.some((h) => hostMatches(hostname, h));
}

// anchor -> { name, params } or null. Only the host (and, for course pages,
// the path prefix) is inspected; neither is sent.
export function classifyLink(anchor, base = 'https://vyoma.org') {
  if (!anchor || typeof anchor.getAttribute !== 'function') return null;
  const target = linkTarget(anchor.getAttribute('href'), base);
  if (!target) return null;
  const { host, path } = target;
  if (anchor.getAttribute('data-analytics-link') === SOCIAL_LINK_MARKER) {
    const platform = socialPlatformFor(host);
    if (platform) return { name: 'social_link_click', params: { link_destination: platform } };
  }
  if (isCourseDestination(host, path)) return { name: 'course_action', params: { course_action_type: 'referral' } };
  if (isLearningPlatformHost(host)) return { name: 'learning_platform_click', params: { link_destination: 'learning-platform' } };
  return null;
}

// A click listener's event: at most one event per click, however many
// listeners see it. `track` defaults to the gated tracking layer.
const handled = new WeakSet();
export function trackLinkClick(event, { base, track = trackEvent, ...options } = {}) {
  return safe(() => {
    if (!event || typeof event !== 'object') return { sent: false, reason: 'not-a-link' };
    if (handled.has(event)) return { sent: false, reason: 'duplicate' };
    handled.add(event);
    const anchor = event.target?.closest?.('a[href]');
    const origin = base || (typeof window !== 'undefined' ? window.location.origin : undefined);
    const link = classifyLink(anchor, origin);
    if (!link) return { sent: false, reason: 'not-a-tracked-link' };
    return track(link.name, link.params, options);
  });
}

// Delegated listener on the document, in the capture phase so links whose
// own handlers stop propagation are still seen. Returns a clean-up function.
export function installLinkClickTracking(doc, options = {}) {
  if (!doc || typeof doc.addEventListener !== 'function') return () => {};
  const listener = (event) => {
    trackLinkClick(event, options);
  };
  doc.addEventListener('click', listener, true);
  return () => doc.removeEventListener('click', listener, true);
}
