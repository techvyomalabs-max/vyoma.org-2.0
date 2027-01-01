'use client';

import { RequireAdminAuth } from '@/components/admin/RequireAdminAuth';
import { ContentEditorShell } from '@/components/admin/cms/ContentEditorShell';
import { SeoForm } from '@/components/admin/cms/SeoForm';
import { CtaStripsForm } from '@/components/admin/cms/fields/CtaStripsForm';
import { validateCtaStrips } from '@/lib/ctaStrips.mjs';
import { SimpleRepeatableForm } from '@/components/admin/ui/SimpleRepeatableForm';

const TYPE = 'pages/our-work';

function SchoolsForm({ value, onChange }) {
  return (
    <SimpleRepeatableForm
      value={value}
      onChange={onChange}
      labelKey="name"
      newItemTemplate={{ name: '', tag: '', sanskritName: '', body: '', active: true }}
      fields={[
        { key: 'name', type: 'text', label: 'School name' },
        { key: 'tag', type: 'text', label: 'Short code (e.g. SOL)' },
        { key: 'sanskritName', type: 'text', label: 'Samskrita Vibhāga name' },
        { key: 'body', type: 'textarea', label: 'Description' },
      ]}
    />
  );
}

function PlatformsForm({ value, onChange }) {
  return (
    <SimpleRepeatableForm
      value={value}
      onChange={onChange}
      labelKey="t"
      newItemTemplate={{ n: '', t: '', d: '', u: '', ul: '', active: true }}
      fields={[
        { key: 'n', type: 'text', label: 'Short code (e.g. SFH)' },
        { key: 't', type: 'text', label: 'Title' },
        { key: 'd', type: 'textarea', label: 'Description' },
        { key: 'u', type: 'text', label: 'Link URL' },
        { key: 'ul', type: 'text', label: 'Link display text' },
      ]}
    />
  );
}

function ProgrammesForm({ value, onChange }) {
  return (
    <SimpleRepeatableForm
      value={value}
      onChange={onChange}
      labelKey="t"
      newItemTemplate={{ n: '', t: '', d: '', active: true }}
      fields={[
        { key: 'n', type: 'text', label: 'Short code' },
        { key: 't', type: 'text', label: 'Title' },
        { key: 'd', type: 'textarea', label: 'Description' },
      ]}
    />
  );
}

const SECTIONS = [
  { key: 'SCHOOLS', label: 'Seven Schools', description: 'The Seven Schools grid.', publicPath: '/our-work', Form: SchoolsForm },
  { key: 'CW_PLATFORMS', label: 'Platforms', description: 'The platform nodes in the Current Work diagram.', publicPath: '/our-work/current', Form: PlatformsForm },
  { key: 'CW_PROGRAMMES', label: 'Programmes', description: 'The programme nodes in the Current Work diagram.', publicPath: '/our-work/current', Form: ProgrammesForm },
  {
    key: 'CTA_STRIPS',
    label: 'Call-to-action strips',
    description: 'The blue call-to-action band at the end of the Our Work pages (Seven Schools, Current Work and All Work).',
    publicPath: '/our-work',
    Form: (props) => <CtaStripsForm {...props} type={TYPE} />,
  },
  { key: 'SEO', label: 'SEO', description: 'Title, meta description, canonical, social image.', publicPath: '/our-work', Form: SeoForm },
];

// Composes every section's own validation (only the CTA strips have any today).
function validateOurWorkPage(data) {
  return validateCtaStrips(data?.CTA_STRIPS, TYPE);
}

function OurWorkCmsContent() {
  return <ContentEditorShell pageLabel="Our Work" type={TYPE} sections={SECTIONS} validate={validateOurWorkPage} />;
}

export default function OurWorkCmsPage() {
  return (
    <RequireAdminAuth>
      <OurWorkCmsContent />
    </RequireAdminAuth>
  );
}
