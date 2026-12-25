// Website analytics event schemas for the tracking layer (lib/analyticsTracking.js).
// Mirrors the backend inventory (Backend/src/modules/analytics/analyticsEventInventory.js);
// a test keeps the two in step.
//
// Only events with status 'proposed-custom' or 'pending-confirmation' can
// ever be sent by the tracking layer, and only after approval and
// activation. Automatic and enhanced-measurement events are collected by
// the GA4 tag itself and are never sent here (that would double count).
// Parameters are allowlisted per event and validated per value: enumerations
// or slugs only -- never names, email addresses, phone numbers, PAN, receipt
// numbers, payment/order/donation identifiers, form contents or free text.

const slug = (max) => (v) => typeof v === 'string' && new RegExp(`^[a-z0-9][a-z0-9-]{0,${max - 1}}$`).test(v);
const oneOf = (values) => (v) => values.includes(v);

export const CURRENCIES = Object.freeze(['INR', 'USD', 'EUR', 'GBP', 'AUD', 'CAD', 'SGD', 'AED']);
export const FORM_TYPES = Object.freeze(['contact', 'volunteer', 'internship', 'job', 'newsletter', 'event']);
export const ENQUIRY_CATEGORIES = Object.freeze(['general', 'donation', 'csr', 'volunteering', 'partnership', 'media', 'courses', 'other']);
export const LINK_DESTINATIONS = Object.freeze(['facebook', 'instagram', 'youtube', 'linkedin', 'x', 'whatsapp', 'telegram', 'learning-platform', 'other']);
// course_action: the kind of course-related action. 'view' and
// 'registration' are defined but have no call site: the site has no on-site
// course pages and no course registration flow.
export const COURSE_ACTION_TYPES = Object.freeze(['view', 'enquiry', 'referral', 'registration']);
export const CONTENT_GROUPS =Object.freeze(['blog', 'resources', 'events', 'newsletter', 'gallery', 'press', 'what-sanskrit', 'where-iks']);

export const PARAM_RULES = Object.freeze({
  donation_scheme: slug(60),
  currency: oneOf(CURRENCIES),
  failure_stage: oneOf(['checkout', 'verification']),
  form_type: oneOf(FORM_TYPES),
  enquiry_category: oneOf(ENQUIRY_CATEGORIES),
  content_group: oneOf(CONTENT_GROUPS),
  gallery_album: slug(60),
  link_destination: oneOf(LINK_DESTINATIONS),
  course_action_type: oneOf(COURSE_ACTION_TYPES),
});

// name -> { status, params }
export const EVENT_SCHEMAS = Object.freeze({
  donation_page_view: { status: 'proposed-custom', params: ['donation_scheme'] },
  donation_scheme_select: { status: 'proposed-custom', params: ['donation_scheme'] },
  donation_details_complete: { status: 'proposed-custom', params: ['donation_scheme', 'currency'] },
  begin_checkout: { status: 'proposed-custom', params: ['donation_scheme', 'currency'] },
  donation_success: { status: 'proposed-custom', params: ['donation_scheme', 'currency'] },
  payment_failed: { status: 'proposed-custom', params: ['donation_scheme', 'failure_stage'] },
  contact_form_submit: { status: 'proposed-custom', params: ['form_type', 'enquiry_category'] },
  csr_enquiry: { status: 'excluded-duplicate', params: [] },
  volunteer_apply: { status: 'proposed-custom', params: ['form_type'] },
  internship_apply: { status: 'proposed-custom', params: ['form_type'] },
  job_apply: { status: 'proposed-custom', params: ['form_type'] },
  newsletter_subscribe: { status: 'proposed-custom', params: ['form_type'] },
  event_register: { status: 'pending-confirmation', params: ['form_type'] },
  blog_view: { status: 'excluded-duplicate', params: [] },
  resource_click: { status: 'pending-confirmation', params: ['content_group'] },
  ebook_access: { status: 'pending-confirmation', params: ['content_group'] },
  file_download: { status: 'enhanced-measurement', params: [] },
  video_start: { status: 'enhanced-measurement', params: [] },
  video_progress: { status: 'enhanced-measurement', params: [] },
  video_complete: { status: 'enhanced-measurement', params: [] },
  gallery_view: { status: 'proposed-custom', params: ['gallery_album'] },
  view_search_results: { status: 'enhanced-measurement', params: [] },
  learning_platform_click: { status: 'proposed-custom', params: ['link_destination'] },
  course_action: { status: 'proposed-custom', params: ['course_action_type'] },
  social_link_click: { status: 'proposed-custom', params: ['link_destination'] },
  page_view: { status: 'automatic', params: [] },
  click: { status: 'enhanced-measurement', params: [] },
});

// Statuses the layer may send (still only when activated).
export const SENDABLE_STATUSES = Object.freeze(['proposed-custom', 'pending-confirmation']);

// A 'pending-confirmation' event is sent only after Marketing approves it AND
// it is listed here. Empty until that approval, so every pending event
// (event_register, resource_click, ebook_access) is refused by the tracking
// layer. learning_platform_click, social_link_click and course_action are
// approved custom events ('proposed-custom'); like every event they are sent
// only when the tracking switch is on and the visitor has granted consent.
export const ACTIVATED_PENDING_EVENTS = Object.freeze([]);
