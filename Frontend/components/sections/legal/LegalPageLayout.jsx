import { PageHero } from '@/components/sections/PageHero';
import { stripBlankLegalParagraphs } from '@/lib/stripBlankLegalParagraphs.mjs';
import { annotateLegalHeadings } from '@/lib/annotateLegalHeadings.mjs';

// UI-11 — shared shell for the Privacy Policy and Terms & Conditions pages.
// Extracted because both page.js files were byte-for-byte identical past
// their own data-fetch call -- this removes that duplication without
// touching either page's own independent route, data source, or metadata
// (both still have their own app/(public)/{privacy,terms}/page.js, each
// still calling its own getPrivacyContent()/getTermsContent() and
// generateMetadata()). Deliberately does NOT render any Privacy/Terms
// cross-navigation -- per the operator's own explicit design
// clarification, these must remain two completely independent pages with
// no shared in-page navigation between them; only a reusable LAYOUT is
// shared, never the rendered legal content or a route between them.
export function LegalPageLayout({ title, effectiveDate, body }) {
  return (
    <div className="font-sans">
      <PageHero eyebrow="Legal" eyebrowSize="text-[16px]" title={title} />

      <section className="bg-white px-4 py-12 sm:px-6 lg:px-8">
        <div className="mx-auto max-w-[900px]">
          {effectiveDate && (
            <p className="mb-8 font-sans text-sm text-charcoal/60">Effective date: {effectiveDate}</p>
          )}
          {/* body is sanitized server-side (Backend sanitizeLegalBody.js)
              before it is ever stored -- same trust boundary as the blog
              post body field. Migrated verbatim from the WordPress source,
              including its own numbering/formatting quirks.
              UI-11: 16px/1.8 (the approved Option B body spec) replaces
              what this element previously used, 17px at the project's
              normal 1.6 rhythm -- scoped to ONLY this element in ONLY these two
              pages (the public blog post page and both admin rich-text
              editors each have their own separate JSX using prose-blog
              alone, untouched by this). stripBlankLegalParagraphs and
              annotateLegalHeadings are both render-only normalizations --
              neither ever touches the stored body value or the Content
              document itself, only the copy rendered here. */}
          <div
            className="prose-blog legal-content font-sans text-base leading-[1.8] text-charcoal"
            dangerouslySetInnerHTML={{ __html: annotateLegalHeadings(stripBlankLegalParagraphs(body)) }}
          />
        </div>
      </section>
    </div>
  );
}
