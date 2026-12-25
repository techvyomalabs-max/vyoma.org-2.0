'use client';

// Existing per-page section editors, reused for department sections.
// Each entry is the SAME Form component the core editor uses for that
// section (each takes { value, onChange } and preserves its section's data
// structure). Sections not listed here -- whose editors are defined inside
// a core page file and are not importable -- use the generic field editor.
import { HeroSlidesForm } from '@/components/admin/cms/home/HeroSlidesForm';
import { ActivitiesForm } from '@/components/admin/cms/home/ActivitiesForm';
import { TopicsForm } from '@/components/admin/cms/home/TopicsForm';
import { TestimonialsForm } from '@/components/admin/cms/home/TestimonialsForm';
import { SponsorsForm } from '@/components/admin/cms/home/SponsorsForm';
import { TimelineForm } from '@/components/admin/cms/about/TimelineForm';
import { PhasesForm } from '@/components/admin/cms/about/PhasesForm';
import { PeopleForm } from '@/components/admin/cms/about/PeopleForm';
import { CoreTeamsForm } from '@/components/admin/cms/about/CoreTeamsForm';
import { PatronCategoriesForm } from '@/components/admin/cms/about/PatronCategoriesForm';
import { GoldenWallForm } from '@/components/admin/cms/about/GoldenWallForm';
import { PatronTestimonialGalleryForm } from '@/components/admin/cms/about/PatronTestimonialGalleryForm';
import { PatronMatchingPartnersForm } from '@/components/admin/cms/about/PatronMatchingPartnersForm';
import { ExploreMoreLinksForm } from '@/components/admin/cms/about/ExploreMoreLinksForm';
import { EventCategoriesForm } from '@/components/admin/cms/media/EventCategoriesForm';
import { EventListForm } from '@/components/admin/cms/media/EventListForm';
import { GalleryAlbumsForm } from '@/components/admin/cms/media/GalleryAlbumsForm';
import { GalleryVideosForm } from '@/components/admin/cms/media/GalleryVideosForm';
import { TestimonialsAllForm } from '@/components/admin/cms/media/TestimonialsAllForm';
import { TestimonialsFeaturedForm } from '@/components/admin/cms/media/TestimonialsFeaturedForm';
import { NewsletterLatestForm } from '@/components/admin/cms/media/NewsletterLatestForm';
import { NewsletterArchiveForm } from '@/components/admin/cms/media/NewsletterArchiveForm';
import { NewsletterSpecialForm } from '@/components/admin/cms/media/NewsletterSpecialForm';
import { FaqGroupsForm } from '@/components/admin/cms/faq/FaqGroupsForm';

const entry = (label, Form, description) => ({ label, Form, description });

export const SECTION_FORMS = Object.freeze({
  'pages/home': {
    HERO_SLIDES: entry('Home: Hero slides', HeroSlidesForm),
    HOME_ACTIVITIES: entry('Home: Activities', ActivitiesForm),
    TOPICS: entry('Home: Topics', TopicsForm),
    HOME_TESTIMONIALS: entry('Home: Testimonials', TestimonialsForm),
    SPONSORS: entry('Home: Sponsors', SponsorsForm),
  },
  'pages/about': {
    EXPLORE_MORE_LINKS: entry('About: Explore more', ExploreMoreLinksForm),
    TIMELINE_FULL: entry('Our Story: Timeline', TimelineForm),
    PHASES: entry('Roadmap: Phases', PhasesForm),
    BOARD: entry('Leadership: Board', PeopleForm, 'Public website profiles — not employee records.'),
    COMMITTEE: entry('Leadership: Committee', PeopleForm, 'Public website profiles — not employee records.'),
    ADVISORS: entry('Leadership: Advisors', PeopleForm, 'Public website profiles — not employee records.'),
    CORE_TEAMS: entry('Core Team', CoreTeamsForm, 'Public website profiles — not employee records.'),
    PATRON_CATEGORIES: entry('Patrons: Categories & Patrons', PatronCategoriesForm),
    GOLDEN_WALL: entry('Patrons: Golden Wall', GoldenWallForm),
    PATRON_TESTIMONIAL_GALLERY: entry('Patrons: Testimonials', PatronTestimonialGalleryForm),
    PATRON_MATCHING_PARTNERS: entry('Patrons: Matching Patrons', PatronMatchingPartnersForm),
  },
  'pages/media': {
    EVENT_CATEGORIES: entry('Events: Categories', EventCategoriesForm),
    UPCOMING_EVENTS: entry('Events: Upcoming', EventListForm),
    PAST_EVENTS: entry('Events: Past', EventListForm),
    GALLERY_ALBUMS: entry('Gallery: Albums', GalleryAlbumsForm),
    GALLERY_VIDEOS: entry('Gallery: Videos', GalleryVideosForm),
    TESTIMONIALS_ALL: entry('Testimonials: All', TestimonialsAllForm),
    TESTIMONIALS_FEATURED: entry('Testimonials: Featured', TestimonialsFeaturedForm),
    NEWSLETTER_LATEST: entry('Newsletter: Latest issue', NewsletterLatestForm),
    NEWSLETTER_ARCHIVE: entry('Newsletter: Archive', NewsletterArchiveForm),
    NEWSLETTER_SPECIAL: entry('Newsletter: Special editions', NewsletterSpecialForm),
  },
  'pages/faq': {
    FAQ_GROUPS: entry('FAQ: Groups and questions', FaqGroupsForm),
  },
});

export function sectionFormFor(type, key) {
  const forType = Object.prototype.hasOwnProperty.call(SECTION_FORMS, type) ? SECTION_FORMS[type] : null;
  return forType && Object.prototype.hasOwnProperty.call(forType, key) ? forType[key] : null;
}

// Content types whose public pages may not reflect department publishing.
// Empty since CMS-006 was resolved (the public 'media' twin is now served
// from 'pages/media'; see Backend publicContentTwins.js).
export const TYPES_WITH_PUBLIC_TWIN_NOTICE = Object.freeze([]);
