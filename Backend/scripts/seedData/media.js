// Mirrors ui_kits/vyoma-org/Media.jsx and its sub-pages (Press, Events,
// Testimonials, Newsletter, Gallery, Resources). Feeds services/mediaService.js
// and getMediaContent() in services/pageService.js. Blog moved out to its own
// dedicated seedData/blog.js + BlogPostModel in Phase E — it no longer shares
// this module's 'blog'/'media' Content-type dataset.

export const MEDIA_SECTIONS = [
  { title: 'Blog', body: 'Long-form stories and updates from classrooms, research, and the field.', href: '/blog' },
  { title: 'Press', body: 'Press mentions and media coverage of Vyoma in national and regional outlets.', href: '/media/press' },
  { title: 'Events', body: 'Upcoming and past camps, workshops, and public events.', href: '/media/events' },
  { title: 'Testimonials', body: 'Voices from learners, volunteers, and partners on their experience with Vyoma.', href: '/media/testimonials' },
  { title: 'Newsletter', body: 'Subscribe for periodic updates on programs and impact.', href: '/media/newsletter' },
  { title: 'Gallery', body: 'Photographs from our work, events, and recognition.', href: '/media/gallery' },
  { title: 'Resources', body: 'Curated directory of Sanskrit repositories, dictionaries, and tools (Where Sanskrit).', href: '/media/resources' },
  { title: 'What Sanskrit?', body: 'Knowledge repository across Veda, Vedanga, Darshana, Kavya, and related Vyoma courses.', href: '/media/what-sanskrit' },
  { title: 'Where IKS', body: 'O-MANTRI curated directory of Indian Knowledge Systems across Universal, Domain, and Auxiliary series.', href: '/media/where-iks' },
];

// --- Press ----------------------------------------------------------------

export const PRESS_PUBLICATIONS = ['The Hindu', 'Udayavani', 'Vijaya Karnataka', 'Kannada Prabha', 'Sudharma', 'Andhra Jyothi'];

export const PRESS_FEATURED = [
  { pub: 'The Hindu', date: '12 Aug 2026', note: 'A full-page feature on Vyoma’s decade of Sanskrit teaching.' },
  { pub: 'Udayavani', date: '28 Jul 2026', note: 'Coverage of the rural Sanskrit camp initiative in Karnataka.' },
  { pub: 'Vijaya Karnataka', date: '15 Jul 2026', note: 'Interview with Vyoma’s founders on preserving the language.' },
];

export const PRESS_CLIPPINGS = [
  { pub: 'Kannada Prabha', date: '02 Jul 2026', note: 'Report on the annual scholars’ gathering.' },
  { pub: 'Sudharma', date: '20 Jun 2026', note: 'Sanskrit-daily coverage of Vyoma’s online courses.' },
  { pub: 'Andhra Jyothi', date: '08 Jun 2026', note: 'Feature on multimedia Sanskrit learning products.' },
  { pub: 'The Hindu', date: '25 May 2026', note: 'Op-ed on the role of Sanskrit in modern education.' },
  { pub: 'Udayavani', date: '11 May 2026', note: 'Photo story from a village teaching camp.' },
  { pub: 'Vijaya Karnataka', date: '30 Apr 2026', note: 'Note on Vyoma’s volunteer network.' },
];

// Task 7D.32 — Frontend/services/mediaService.js's getPressCoverage() reads
// PRESS_CLIPPING_SECTIONS (grouped { heading, items: [{ title, image, ... }] }),
// not the two flat arrays above — this seed never had that field at all, so
// a freshly seeded database's /media/press page silently rendered an empty
// clippings section despite 9 real placeholder items sitting right above,
// unread under their old field names. Reconciled here by regrouping those
// same 9 items (PRESS_FEATURED and PRESS_CLIPPINGS are left fully intact,
// unchanged, immediately above) into the shape the page actually consumes --
// `pub` -> `title` (matches app/(public)/media/press/page.js's
// `item.title`), `note` -> `caption` (PressCard.jsx's optional caption),
// `date` carried over as-is (not currently rendered by PressCard, but not
// dropped either), `image: null` (no photo exists for any of these, exactly
// like Leadership/Core Team -- never fabricated). No information from
// either source array is lost; nothing here replaces or deletes them.
function toClippingItem(row) {
  return { title: row.pub, date: row.date, caption: row.note, image: null, active: true };
}

export const PRESS_CLIPPING_SECTIONS = [
  { heading: 'Featured Coverage', items: PRESS_FEATURED.map(toClippingItem) },
  { heading: 'In the Press', items: PRESS_CLIPPINGS.map(toClippingItem) },
];

export const PRESS_RADIO = [
  { title: 'Benefits and Courses of Learning Sanskrit', duration: '3:07' },
  { title: 'Introduction to Vyoma Labs', duration: '2:24' },
  { title: 'Sanskrit: A Magic Medicine', duration: '3:10' },
];

// --- Events -----------------------------------------------------------------

export const EVENT_CATEGORIES = ['All', 'Workshop', 'Talk', 'Meeting', 'Parayanam', 'Vyoma Products', 'General'];

export const UPCOMING_EVENTS = [];

export const PAST_EVENTS = [
  { type: 'Workshop', date: '16 Jul 2026', title: 'Faculty Training Program on Indian Knowledge Systems (MSFDA)', note: 'A training program for college faculty on integrating IKS into teaching.' },
  { type: 'Talk', date: '28 Jun 2026', title: 'The Relevance of Sanskrit in the Digital Age', note: 'A public talk on why the language still matters for modern learners.' },
  { type: 'Parayanam', date: '10 Jun 2026', title: 'Ramayana Parayanam and Discourse', note: 'A community recitation and discourse over the course of a weekend.' },
  { type: 'Meeting', date: '22 May 2026', title: 'Annual Volunteers’ Meet', note: 'Vyoma volunteers gather to review the year and plan ahead.' },
  { type: 'Vyoma Products', date: '05 May 2026', title: 'Launch of New Multimedia Sanskrit Kit', note: 'Introducing the latest learning product for young students.' },
  { type: 'General', date: '18 Apr 2026', title: 'Open House at the Vyoma Center', note: 'A day for the public to visit, observe classes, and meet our scholars.' },
];

// --- Testimonials -----------------------------------------------------------

export const TESTIMONIALS_FEATURED = [
  { quote: 'Vyoma’s scholarship and pedagogy are of a rare quality. Learning here reshaped how I read our classical texts.', name: 'Dr Jaya Tyagi', role: 'Retd. Professor & HoD, Biotechnology, AIIMS New Delhi' },
  { quote: 'Namaste, I am so delighted with your classes and bowled out by your knowledge and presentation. I had a passion all my life to learn Sanskrit. The learning process itself is giving me so much joy, or ananda. Thank you!', name: 'Dr Ramakrishnarao Rebbapragada', role: 'Retired Doctor, Cambridge University Hospitals, UK' },
  { quote: 'The clarity and structure of the teaching is exceptional. It respects both the tradition and the learner.', name: 'Sri Siddhartha Jayanti', role: 'Boston, USA' },
];

export const TESTIMONIALS_ALL = [
  { type: 'text', quote: 'I started with no background at all, and within months I could read simple verses on my own.', name: 'Anjali Rao', role: 'Bengaluru, India' },
  { type: 'video', name: 'Ravi Menon', role: 'Chennai, India' },
  { type: 'text', quote: 'The teachers are patient and deeply knowledgeable. Every doubt was answered with care.', name: 'Meera Krishnan', role: 'Pune, India' },
  { type: 'text', quote: 'Vyoma made it possible for me to teach Sanskrit to my own students with real confidence.', name: 'Suresh Iyer', role: 'Coimbatore, India' },
  { type: 'video', name: 'Lakshmi Narayanan', role: 'Singapore' },
  { type: 'text', quote: 'A wonderful community of learners. I looked forward to every single class.', name: 'Priya Sharma', role: 'London, UK' },
];

// --- Newsletter ---------------------------------------------------------

export const NEWSLETTER_LATEST = {
  label: 'Dec 2025 · Vol. 8, Issue 2',
  title: 'A Year of Learning, Together',
  summary: 'Our year in review: new courses, camps across three states, and the milestones our community reached together.',
};

export const NEWSLETTER_ARCHIVE = [
  { year: '2025', issues: [{ label: 'Dec 2025 · Vol. 8, Issue 2', title: 'A Year of Learning, Together' }, { label: 'Jun 2025 · Vol. 8, Issue 1', title: 'New Beginnings' }] },
  { year: '2024', issues: [{ label: 'Dec 2024 · Vol. 7, Issue 2', title: 'Reaching Further' }, { label: 'Jun 2024 · Vol. 7, Issue 1', title: 'Roots and Wings' }] },
  { year: '2022', issues: [{ label: 'Dec 2022 · Vol. 6, Issue 1', title: 'Back Together' }] },
  { year: '2020', issues: [{ label: 'Dec 2020 · Vol. 5, Issue 2', title: 'Learning Through the Year' }, { label: 'Jun 2020 · Vol. 5, Issue 1', title: 'Adapting and Growing' }] },
  { year: '2018', issues: [{ label: 'Dec 2018 · Vol. 4, Issue 1', title: 'Widening Circles' }] },
  { year: '2017', issues: [{ label: 'Dec 2017 · Vol. 3, Issue 1', title: 'Steady Progress' }] },
  { year: '2015', issues: [{ label: 'Dec 2015 · Vol. 2, Issue 1', title: 'Growing Roots' }] },
  { year: '2011', issues: [{ label: 'Dec 2011 · Vol. 1, Issue 1', title: 'Our First Issue' }] },
];

export const NEWSLETTER_SPECIAL = [
  { label: 'Special Issue', title: 'Our 10 Year Journey' },
  { label: 'Special Issue · April 2020', title: 'Our 7 Year Journey' },
];

// --- Gallery ------------------------------------------------------------

export const GALLERY_ALBUMS = [
  { title: 'Blessings of Gurus', count: 11 },
  { title: 'Awards & Recognition', count: 6 },
  { title: 'Paper Presentations & Invited Lectures', count: 12 },
  { title: 'Book Fairs & Stalls', count: 12 },
  { title: 'Visits of Dignitaries', count: 10 },
  { title: 'CSR Activities', count: 5 },
  { title: 'Office Culture', count: 8 },
  { title: 'Sanskrit as Medicine', count: null },
];

// --- Resources (Where Sanskrit) + What Sanskrit? + Where IKS ------------
export { RESOURCE_CATEGORIES, RESOURCE_ROWS } from './whereSanskritData.js';
export { WHAT_SANSKRIT_CATEGORIES, WHAT_SANSKRIT_ROWS } from './whatSanskritData.js';
export { WHERE_IKS_SERIES, WHERE_IKS_CATEGORIES, WHERE_IKS_CATEGORY_META, WHERE_IKS_ROWS } from './whereIksData.js';
