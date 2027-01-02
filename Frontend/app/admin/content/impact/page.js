'use client';

import { RequireAdminAuth } from '@/components/admin/RequireAdminAuth';
import { ContentEditorShell } from '@/components/admin/cms/ContentEditorShell';
import { SeoForm } from '@/components/admin/cms/SeoForm';
import { SimpleRepeatableForm } from '@/components/admin/ui/SimpleRepeatableForm';
import { ImpactOverviewForm } from '@/components/admin/cms/impact/ImpactOverviewForm';
import { SectionSubtitleField } from '@/components/admin/cms/impact/SectionSubtitleField';
import { SectionHeadingFields } from '@/components/admin/cms/impact/SectionHeadingFields';
import { PageTextForm } from '@/components/admin/cms/fields/PageTextForm';
import { CtaStripsForm } from '@/components/admin/cms/fields/CtaStripsForm';
import { validateImpactOverview } from '@/lib/impactOverview.mjs';
import { validateSectionSubtitles } from '@/lib/impactSectionSubtitles.mjs';
import { IMPACT_PAGE_TEXT_DEFAULTS, IMPACT_PAGE_TEXT_FIELDS, validateImpactPageText } from '@/lib/impactPageText.mjs';
import { validateCtaStrips } from '@/lib/ctaStrips.mjs';

const TYPE = 'pages/impact';

const FIELDS = [
  { key: 'value', type: 'text', label: 'Value (e.g. 124,193)' },
  { key: 'label', type: 'text', label: 'Label' },
];

function MetricsForm({ value, onChange }) {
  return (
    <SimpleRepeatableForm
      value={value}
      onChange={onChange}
      labelKey="label"
      newItemTemplate={{ value: '', label: '', active: true }}
      fields={FIELDS}
    />
  );
}

// A metric list tab: section eyebrow and heading (SECTION_HEADINGS), the
// optional subtitle (SECTION_SUBTITLES), then the metrics themselves.
const metricsWithSubtitle = (section, liveLabel) =>
  function MetricsWithSubtitleForm({ value, onChange, data, onSectionChange }) {
    return (
      <>
        <SectionHeadingFields section={section} data={data} onSectionChange={onSectionChange} />
        <SectionSubtitleField section={section} data={data} onSectionChange={onSectionChange} />
        <p className="mb-2 font-sans text-xs text-charcoal/60">
          &quot;{liveLabel}&quot; is updated automatically from Sanskrit From Home. The value entered here is shown only
          if that site cannot be reached.
        </p>
        <MetricsForm value={value} onChange={onChange} />
      </>
    );
  };

const ReachAtScaleForm = metricsWithSubtitle('IMPACT', 'Transformed Individuals');
const WhatWeBuiltForm = metricsWithSubtitle('OUTPUT', 'Courses');

// "What we dedicate" also holds the Events / Talks metrics (Release Functions,
// Sanskrit Camps, Talks & Lectures, Workshops), which the website shows in a
// separate "Events / Talks" section (lib/impactMetricsFormat.mjs). That
// section's eyebrow and heading are edited here.
function WhatWeDedicateForm({ value, onChange, data, onSectionChange }) {
  return (
    <>
      <SectionHeadingFields section="INPUT" data={data} onSectionChange={onSectionChange} />
      <SectionSubtitleField section="INPUT" data={data} onSectionChange={onSectionChange} />
      <p className="mb-2 font-sans text-xs text-charcoal/60">
        Events / Talks section (Release Functions, Sanskrit Camps, Talks &amp; Lectures and Workshops below):
      </p>
      <SectionHeadingFields section="EVENTS" data={data} onSectionChange={onSectionChange} />
      <MetricsForm value={value} onChange={onChange} />
    </>
  );
}

function PageHeaderForm({ value, onChange }) {
  return (
    <PageTextForm
      value={value}
      onChange={onChange}
      fields={IMPACT_PAGE_TEXT_FIELDS}
      defaults={IMPACT_PAGE_TEXT_DEFAULTS}
      idPrefix="impact-page-text"
      intro="The banner at the top of the Impact page. The button actions (donation page, scroll to the metrics) are fixed; only their labels can be changed."
    />
  );
}

function ImpactCtaStripForm({ value, onChange }) {
  return <CtaStripsForm value={value} onChange={onChange} type={TYPE} />;
}

const validateImpactPage = (data, baseline) =>
  validateImpactPageText(data) || validateSectionSubtitles(data) || validateImpactOverview(data, baseline) || validateCtaStrips(data?.CTA_STRIPS, TYPE);

const SECTIONS = [
  {
    key: 'IMPACT_PAGE_TEXT',
    label: 'Page header',
    description: 'Eyebrow, heading, introduction and button labels at the top of the Impact page.',
    publicPath: '/impact',
    Form: PageHeaderForm,
  },
  {
    key: 'IMPACT_OVERVIEW',
    label: 'Impact Overview',
    description: 'Everything in "The people & work behind Vyoma": show or hide, heading, labels, figures, target and progress.',
    publicPath: '/impact',
    Form: ImpactOverviewForm,
  },
  { key: 'IMPACT', label: 'Reach at scale', description: 'Section eyebrow, heading and subtitle, and the top-line impact metrics.', publicPath: '/impact', Form: ReachAtScaleForm },
  { key: 'INPUT', label: 'What we dedicate', description: 'Section eyebrow, heading and subtitle, the Events / Talks heading, and input metrics.', publicPath: '/impact', Form: WhatWeDedicateForm },
  { key: 'OUTPUT', label: "What we've built", description: 'Section eyebrow, heading and subtitle, and output metrics.', publicPath: '/impact', Form: WhatWeBuiltForm },
  {
    key: 'CTA_STRIPS',
    label: 'Call-to-action strip',
    description: 'The "For Corporates & CSR Partners" band at the end of the Impact page.',
    publicPath: '/impact',
    Form: ImpactCtaStripForm,
  },
  { key: 'SEO', label: 'SEO', description: 'Title, meta description, canonical, social image.', publicPath: '/impact', Form: SeoForm },
];

function ImpactCmsContent() {
  return <ContentEditorShell pageLabel="Impact" type={TYPE} sections={SECTIONS} validate={validateImpactPage} />;
}

export default function ImpactCmsPage() {
  return (
    <RequireAdminAuth>
      <ImpactCmsContent />
    </RequireAdminAuth>
  );
}
