// Website analytics event inventory: every event named in the approved
// requirements (19 named events) plus the additional required interactions
// (donation details completion, course actions, CSR enquiries, gallery
// interactions, video completion) and the automatic/enhanced-measurement
// events they depend on. Reconciled one by one; nothing is omitted.
//
// This is a PLAN for Marketing approval, not a record of what the existing
// GA4 property collects: the new website sends no events today. Whether the
// existing property already collects an event is determined from live data
// (the Event Tracking module) once the property is connected.
//
// status:
//   automatic             collected by the GA4 tag itself (no custom code)
//   enhanced-measurement  collected by GA4 enhanced measurement when enabled
//                         on the web stream; NEVER sent by our tracking layer
//                         (sending it too would double count)
//   proposed-custom       a custom event our tracking layer would send, after
//                         approval, at the trigger described
//   pending-confirmation  depends on a decision or on how the site works
//                         (for example a link that may already be counted by
//                         enhanced measurement)
//   excluded-duplicate    intentionally NOT sent as its own event because an
//                         existing event already measures it (Marketing to
//                         confirm the substitution)
//
// Parameters are allowlisted (see the frontend lib/analyticsEvents.js
// schema): never names, email addresses, phone numbers, PAN, receipt numbers,
// payment or order identifiers, form contents or free text.

export const EVENT_STATUSES = Object.freeze(['automatic', 'enhanced-measurement', 'proposed-custom', 'pending-confirmation', 'excluded-duplicate']);

const e = (name, fields) => Object.freeze({ name, params: [], keyEventCandidate: false, customDimensions: [], ...fields, params: Object.freeze(fields.params || []), customDimensions: Object.freeze(fields.customDimensions || []) });

export const EVENT_INVENTORY = Object.freeze([
  // --- Donation journey ---------------------------------------------------------------
  e('donation_page_view', {
    requirement: 'named', group: 'donation', status: 'proposed-custom',
    trigger: 'A donation page (/donate, /donate/online, /donate/<scheme>) is displayed. Funnel step 1.',
    params: ['donation_scheme'], customDimensions: ['customEvent:donation_scheme'],
    notes: 'Overlaps the automatic page_view on /donate paths; kept as a named funnel step. Marketing may instead use page_view with a page filter.',
  }),
  e('donation_scheme_select', {
    requirement: 'named', group: 'donation', status: 'proposed-custom',
    trigger: 'The donor chooses a donation scheme. Funnel step 2.',
    params: ['donation_scheme'], customDimensions: ['customEvent:donation_scheme'],
  }),
  e('donation_details_complete', {
    requirement: 'additional (donation details completion)', group: 'donation', status: 'proposed-custom',
    trigger: 'The donor-details form passes validation in the browser. Funnel step 3. No field values are sent.',
    params: ['donation_scheme', 'currency'], customDimensions: ['customEvent:donation_scheme'],
  }),
  e('begin_checkout', {
    requirement: 'named', group: 'donation', status: 'proposed-custom',
    trigger: 'The server created a payment order and the payment window opens (payment initiation). Funnel step 4. Never a success signal.',
    params: ['donation_scheme', 'currency'], customDimensions: ['customEvent:donation_scheme'],
    notes: 'GA4 recommended event name. Not a key event.',
  }),
  e('donation_success', {
    requirement: 'named', group: 'donation', status: 'proposed-custom', keyEventCandidate: true,
    trigger: 'Only after POST /donations/verify returns a verified payment status (paid_verified or receipt_sent). Never on a button click, payment initiation or the payment window callback. Sent at most once per donation (duplicate callbacks, retries and reloads are ignored). Funnel step 5.',
    params: ['donation_scheme', 'currency'], customDimensions: ['customEvent:donation_scheme'],
    notes: 'No amount, donation, order, payment or receipt identifier is sent. Amounts are reported from verified backend records, per currency. Sending a value is a separate Marketing decision.',
  }),
  e('payment_failed', {
    requirement: 'named', group: 'donation', status: 'proposed-custom',
    trigger: 'The payment window reports a failure, or server verification refuses the payment.',
    params: ['donation_scheme', 'failure_stage'], customDimensions: ['customEvent:donation_scheme'],
    notes: 'No gateway error codes, messages or identifiers.',
  }),

  // --- Forms (sent only after the server confirms success) --------------------------------
  e('contact_form_submit', {
    requirement: 'named', group: 'forms', status: 'proposed-custom', keyEventCandidate: true,
    trigger: 'The contact form submission returned a successful server response.',
    params: ['form_type', 'enquiry_category'], customDimensions: ['customEvent:form_type', 'customEvent:enquiry_category'],
  }),
  e('csr_enquiry', {
    requirement: 'additional (CSR enquiries)', group: 'forms', status: 'excluded-duplicate',
    trigger: 'Measured as contact_form_submit with enquiry_category = csr (a successful server response).',
    params: [], customDimensions: ['customEvent:enquiry_category'],
    notes: 'Not a separate event: a parameter of contact_form_submit avoids double counting. Marketing to confirm.',
  }),
  e('volunteer_apply', {
    requirement: 'named', group: 'forms', status: 'proposed-custom', keyEventCandidate: true,
    trigger: 'The volunteer form returned a successful server response.', params: ['form_type'],
  }),
  e('internship_apply', {
    requirement: 'named', group: 'forms', status: 'proposed-custom', keyEventCandidate: true,
    trigger: 'The internship application returned a successful server response.', params: ['form_type'],
  }),
  e('job_apply', {
    requirement: 'named', group: 'forms', status: 'proposed-custom', keyEventCandidate: true,
    trigger: 'The job application returned a successful server response.', params: ['form_type'],
  }),
  e('newsletter_subscribe', {
    requirement: 'named', group: 'forms', status: 'proposed-custom', keyEventCandidate: true,
    trigger: 'The newsletter sign-up returned a successful server response.', params: ['form_type'],
    notes: 'GA4 also offers the recommended sign_up event; one name must be chosen, never both.',
  }),
  e('event_register', {
    requirement: 'named', group: 'forms', status: 'pending-confirmation', keyEventCandidate: true,
    trigger: 'A successful server response from an on-site event registration form.',
    params: ['form_type'],
    notes: 'The new site has no on-site event registration form; registrations on an external platform are counted as outbound clicks by enhanced measurement. Needs confirmation of where registration happens.',
  }),

  // --- Content and resources ----------------------------------------------------------------
  e('blog_view', {
    requirement: 'named', group: 'content', status: 'excluded-duplicate',
    trigger: 'Measured by the automatic page_view on /media/blog/* pages, grouped with content_group = blog.',
    params: [], customDimensions: ['customEvent:content_category', 'customEvent:content_author'],
    notes: 'A separate blog_view event would duplicate page_view counts. Categories and authors need content_category and content_author (author identifier, not a person name) registered as custom dimensions. Marketing to confirm.',
  }),
  e('resource_click', {
    requirement: 'named', group: 'content', status: 'pending-confirmation',
    trigger: 'A resource link on /media/resources that is not a file download and not an outbound link.',
    params: ['content_group'],
    notes: 'Downloads are already file_download and external links are already outbound click (enhanced measurement); resource_click is sent only for links neither covers, so nothing is counted twice.',
  }),
  e('ebook_access', {
    requirement: 'named', group: 'content', status: 'pending-confirmation',
    trigger: 'An e-book opens in an on-site reader.',
    params: ['content_group'],
    notes: 'E-books delivered as PDF files are already file_download (enhanced measurement). A custom event is needed only for an on-site reader.',
  }),
  e('file_download', {
    requirement: 'named', group: 'content', status: 'enhanced-measurement',
    trigger: 'GA4 enhanced measurement: a link to a document or file (including PDF) is clicked.',
    notes: 'Never sent by the tracking layer. PDF downloads are reported with file_extension = pdf.',
  }),
  e('video_start', {
    requirement: 'named', group: 'content', status: 'enhanced-measurement',
    trigger: 'GA4 enhanced measurement: an embedded YouTube video (with the JavaScript API enabled) starts.',
    notes: 'Never sent by the tracking layer. Other video players need custom events (pending confirmation).',
  }),
  e('video_progress', {
    requirement: 'additional (video engagement)', group: 'content', status: 'enhanced-measurement',
    trigger: 'GA4 enhanced measurement: an embedded YouTube video passes 10, 25, 50 and 75 per cent.',
  }),
  e('video_complete', {
    requirement: 'additional (video completion)', group: 'content', status: 'enhanced-measurement',
    trigger: 'GA4 enhanced measurement: an embedded YouTube video finishes.',
  }),
  e('gallery_view', {
    requirement: 'additional (gallery interactions)', group: 'content', status: 'proposed-custom',
    trigger: 'A gallery album is opened on /media/gallery.',
    params: ['gallery_album'],
  }),
  e('view_search_results', {
    requirement: 'named', group: 'content', status: 'enhanced-measurement',
    trigger: 'GA4 enhanced measurement: /search?q=... is displayed.',
    notes: 'Never sent by the tracking layer. Search terms can contain personal data; GA4 data redaction for the q parameter is a management decision (see the consent and privacy decisions).',
  }),

  // --- Outbound and learning ------------------------------------------------------------------
  e('learning_platform_click', {
    requirement: 'named', group: 'outbound', status: 'pending-confirmation',
    trigger: 'A link to an approved learning platform is clicked.',
    params: ['link_destination'],
    notes: 'Enhanced measurement already counts outbound clicks (with the link domain). Send this named event only if Marketing needs it; otherwise report outbound clicks by domain. Never both for the same click without a documented reporting rule.',
  }),
  e('course_action', {
    requirement: 'additional (course actions)', group: 'outbound', status: 'pending-confirmation',
    trigger: 'To be defined: the site links to courses on external platforms; on-site course actions do not exist yet.',
    params: ['link_destination'],
    notes: 'Needs a definition of which course actions are measured and where.',
  }),
  e('social_link_click', {
    requirement: 'named', group: 'outbound', status: 'pending-confirmation',
    trigger: 'A social media profile link is clicked.',
    params: ['link_destination'],
    notes: 'Also counted as an outbound click by enhanced measurement; same rule as learning_platform_click.',
  }),

  // --- Reference: events other rows depend on ---------------------------------------------------
  e('page_view', {
    requirement: 'reference', group: 'reference', status: 'automatic',
    trigger: 'Sent by the GA4 tag on each page load (page location is sanitised: no query strings except UTM parameters).',
  }),
  e('click', {
    requirement: 'reference', group: 'reference', status: 'enhanced-measurement',
    trigger: 'GA4 enhanced measurement: an outbound link is clicked (link_domain, link_url).',
  }),
]);

export const NAMED_REQUIRED_EVENTS = Object.freeze([
  'donation_page_view', 'donation_scheme_select', 'begin_checkout', 'donation_success', 'payment_failed',
  'contact_form_submit', 'volunteer_apply', 'internship_apply', 'job_apply', 'newsletter_subscribe',
  'resource_click', 'ebook_access', 'file_download', 'blog_view', 'event_register', 'video_start',
  'learning_platform_click', 'social_link_click', 'view_search_results',
]);

// Donation funnel steps (closed funnel, in order).
export const DONATION_FUNNEL_STEPS = Object.freeze([
  Object.freeze({ name: 'Donation page visit', eventName: 'donation_page_view' }),
  Object.freeze({ name: 'Scheme selection', eventName: 'donation_scheme_select' }),
  Object.freeze({ name: 'Donation details completed', eventName: 'donation_details_complete' }),
  Object.freeze({ name: 'Payment initiated', eventName: 'begin_checkout' }),
  Object.freeze({ name: 'Verified successful payment', eventName: 'donation_success' }),
]);

export function inventoryEvent(name) {
  return EVENT_INVENTORY.find((ev) => ev.name === name) || null;
}
