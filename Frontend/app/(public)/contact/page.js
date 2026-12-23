import { getContactContent } from '@/services/pageService';
import { getPublicSettings } from '@/services/settingsService';
import { PageHero } from '@/components/sections/PageHero';
import { ContactPageForm } from '@/components/sections/contact/ContactPageForm';
import { pageMetadata } from '@/lib/seo';

const SOCIAL_ICON_PATH = {
  linkedin:
    'M4.1 8.7h3.7V20H4.1zM5.9 3.4c1.2 0 2.1.9 2.1 2s-.9 2-2.1 2-2.1-.9-2.1-2 .9-2 2.1-2zM10 8.7h3.6v1.6h.1c.5-.9 1.7-1.9 3.5-1.9 3.7 0 4.4 2.2 4.4 5.1V20h-3.7v-5.8c0-1.4 0-3.1-2-3.1s-2.2 1.5-2.2 3v5.9H10z',
  x: 'M18.9 3H22l-7 8 7.7 10h-6l-4.7-6.2L6.6 21H3.4l7.5-8.6L3 3h6.1l4.3 5.7z',
  youtube:
    'M23 8s-.2-1.6-.8-2.3c-.8-.9-1.7-.9-2.1-1C17 4.5 12 4.5 12 4.5s-5 0-8.1.2c-.4.1-1.3.1-2.1 1C1.2 6.4 1 8 1 8S.8 9.9.8 11.8v.4C.8 14.1 1 16 1 16s.2 1.6.8 2.3c.8.9 1.9.9 2.4 1 1.7.2 7.3.2 7.8.2s5-.1 8.1-.2c.4-.1 1.3-.1 2.1-1 .6-.7.8-2.3.8-2.3s.2-1.9.2-3.8v-.4C23.2 9.9 23 8 23 8zM9.7 15V9l6 3-6 3z',
  instagram:
    'M12 2.2c3.2 0 3.6 0 4.9.1 3.3.1 4.8 1.7 4.9 4.9.1 1.3.1 1.6.1 4.8 0 3.2 0 3.6-.1 4.8-.1 3.3-1.7 4.8-4.9 4.9-1.3.1-1.6.1-4.9.1-3.2 0-3.6 0-4.8-.1-3.3-.1-4.8-1.7-4.9-4.9-.1-1.3-.1-1.6-.1-4.8 0-3.2 0-3.6.1-4.8.1-3.3 1.7-4.8 4.9-4.9C8.4 2.2 8.8 2.2 12 2.2zm0 3.5a6.3 6.3 0 1 0 0 12.6 6.3 6.3 0 0 0 0-12.6zm0 10.4a4.1 4.1 0 1 1 0-8.2 4.1 4.1 0 0 1 0 8.2zm6.4-10.6a1.4 1.4 0 1 1-2.8 0 1.4 1.4 0 0 1 2.8 0z',
  facebook: 'M13 3h4v4h-2c-.6 0-1 .4-1 1v2h3v4h-3v7h-4v-7H8v-4h2V7c0-2.2 1.8-4 4-4z',
  whatsapp:
    'M12.04 2C6.58 2 2.13 6.45 2.13 11.91c0 1.87.5 3.62 1.44 5.13L2 22l5.13-1.53a9.85 9.85 0 0 0 4.91 1.32h.01c5.46 0 9.9-4.45 9.9-9.9C21.96 6.45 17.5 2 12.04 2zm5.79 14.1c-.24.68-1.4 1.31-1.93 1.4-.5.08-1.13.11-1.83-.11-.42-.13-.96-.31-1.65-.6-2.9-1.25-4.79-4.16-4.93-4.35-.14-.19-1.18-1.57-1.18-3 0-1.42.75-2.12 1.02-2.41.27-.29.58-.36.78-.36.19 0 .39 0 .56.01.18.01.42-.07.65.5.24.58.81 2 .89 2.14.07.14.12.31.02.5-.1.19-.15.31-.29.48-.15.17-.31.38-.44.51-.15.14-.3.3-.13.6.17.3.77 1.28 1.65 2.07 1.13 1.01 2.09 1.32 2.39 1.47.3.14.48.12.65-.07.18-.19.75-.87.95-1.17.19-.3.39-.25.65-.15.27.1 1.68.79 1.97.93.29.15.48.22.55.34.08.13.08.7-.16 1.38z',
};

// Task 7R.1: deferred to request time so a build-time-unreachable backend
// (DNS failure, transient outage) cannot fail `next build` — see
// Frontend/lib/apiConfig.js and services/apiClient.js's networkError
// handling for the request-time behavior this preserves.
export const dynamic = 'force-dynamic';

export async function generateMetadata() {
  const { SEO } = await getContactContent();
  const meta = pageMetadata({
    path: '/contact',
    // 'Contact' matches the real, already-used route label (navConfig.js's
    // FOOTER_LINKS) — not invented copy.
    title: SEO?.title || 'Contact',
    description:
      SEO?.description ||
      "We'd love to hear from you — whether you're considering a donation, exploring a CSR partnership, or simply have a question about our work.",
  });
  if (SEO?.ogImage?.url) meta.openGraph = { images: [{ url: SEO.ogImage.url }] };
  return meta;
}

function MailIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect width="20" height="16" x="2" y="4" rx="2" />
      <path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7" />
    </svg>
  );
}

function PhoneIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z" />
    </svg>
  );
}

function MapPinIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z" />
      <circle cx="12" cy="10" r="3" />
    </svg>
  );
}

export default async function ContactPage() {
  const { HERO, CONTACT_REASONS, ADDRESS, OFFICE_HOURS, PHONE, CLOSING_LINE, REGISTRATION_NOTE } = await getContactContent();
  const settings = await getPublicSettings();
  // Phase D: social links now come from Settings (a global reusable
  // value, admin-editable at Settings, not page content) instead of a
  // separate Content field with permanently-dead "#" hrefs.
  const socialLinks = Object.entries(settings.socialLinks || {}).filter(([, url]) => !!url);

  return (
    <div className="font-sans">
      <PageHero eyebrow="Get in touch" eyebrowSize="text-[16px]" title={HERO.title} body={HERO.body} maxWidth="max-w-[760px]" />

      <section className="relative overflow-hidden bg-sky-tint px-4 py-12 sm:px-8">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top_right,var(--color-sky-mist),transparent_65%)]"
        />
        <div className="relative mx-auto max-w-[1200px]">
          <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
            <div>
              <div className="mb-2 inline-flex items-center gap-1.5 rounded-full border border-vyoma-blue/15 bg-white px-3 py-0.5 font-sans text-[11px] font-bold uppercase tracking-eyebrow text-teal shadow-sm">
                <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-amber-gold" />
                <span>Reach Out</span>
              </div>
              <h2 className="font-display text-h2 font-semibold text-vyoma-blue-deep">How can we connect?</h2>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {settings.contactInboxEmail && (
                <a
                  href={`mailto:${settings.contactInboxEmail}`}
                  className="inline-flex items-center gap-1.5 rounded-full border border-vyoma-blue/15 bg-white px-3.5 py-1.5 font-sans text-xs font-bold text-vyoma-blue-deep shadow-sm transition-colors hover:border-vyoma-blue hover:bg-sky-mist"
                >
                  <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-vyoma-blue" />
                  <span>{settings.contactInboxEmail}</span>
                </a>
              )}
              <a
                href={`tel:${PHONE}`}
                className="inline-flex items-center gap-1.5 rounded-full border border-vyoma-blue/15 bg-white px-3.5 py-1.5 font-sans text-xs font-semibold text-teal shadow-sm transition-colors hover:border-vyoma-blue hover:bg-sky-mist"
              >
                <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-amber-gold" />
                <span>{PHONE}</span>
              </a>
            </div>
          </div>

          <div className="grid items-start gap-7 lg:grid-cols-[1.15fr_0.85fr]">
            <div className="flex flex-col gap-6">
              <div className="rounded-2xl border border-vyoma-blue/15 bg-white p-6 shadow-[0_14px_40px_-14px_rgba(0,51,136,0.16)] sm:p-8">
                <div
                  aria-hidden="true"
                  className="mb-4 h-[3px] w-16 rounded-full bg-gradient-to-r from-vyoma-blue via-teal to-amber-gold"
                />
                <div className="mb-6">
                  <div className="inline-flex items-center gap-1.5 rounded-full bg-sky-tint px-2.5 py-0.5 font-sans text-[11px] font-bold uppercase tracking-wide text-teal">
                    <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-amber-gold" />
                    <span>Send a Message</span>
                  </div>
                  <h3 className="mt-2 font-display text-2xl font-semibold text-vyoma-blue-deep">Write to our team</h3>
                  <p className="mt-1 font-sans text-sm text-charcoal/75">
                    Choose a topic below so your message reaches the right coordinator right away.
                  </p>
                </div>
                <ContactPageForm reasons={CONTACT_REASONS} />
              </div>

              <div className="rounded-2xl border border-vyoma-blue/15 bg-white p-4 shadow-[0_12px_34px_-14px_rgba(0,51,136,0.14)] sm:p-5">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-sky-tint text-vyoma-blue">
                      <MapPinIcon />
                    </span>
                    <div>
                      <div className="font-display text-base font-semibold text-vyoma-blue-deep">Working Office Location</div>
                      <div className="font-sans text-xs text-charcoal/70">Nagarabhavi · Bengaluru</div>
                    </div>
                  </div>
                  <a
                    href={ADDRESS.mapLink}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 rounded-pill border border-vyoma-blue/20 bg-sky-tint px-3 py-1 font-sans text-xs font-bold text-vyoma-blue-deep transition-colors hover:border-vyoma-blue hover:bg-sky-mist"
                  >
                    <span>Open in Maps</span>
                    <span aria-hidden="true">↗</span>
                  </a>
                </div>
                <div className="overflow-hidden rounded-xl border border-[var(--border-subtle)]">
                  <iframe
                    title="Vyoma working office location"
                    src={ADDRESS.mapUrl}
                    width="100%"
                    height="270"
                    className="block border-0"
                    loading="lazy"
                    referrerPolicy="no-referrer-when-downgrade"
                  />
                </div>
              </div>
            </div>

            <div className="flex flex-col gap-6">
              <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-vyoma-blue-deep via-vyoma-blue-darker to-vyoma-blue-deep p-6 text-white shadow-[0_18px_46px_-16px_rgba(0,30,86,0.45)] sm:p-7">
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute -right-10 -top-10 h-40 w-40 rounded-full bg-amber-gold/15 blur-2xl"
                />
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute -bottom-12 left-6 h-32 w-32 rounded-full bg-sky-accent/15 blur-2xl"
                />

                <div className="relative">
                  <div className="inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-white/10 px-3 py-0.5 font-sans text-[11px] font-bold uppercase tracking-eyebrow text-amber-gold backdrop-blur-sm">
                    <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-amber-gold" />
                    <span>Direct Channels</span>
                  </div>
                  <h2 className="mt-2.5 font-display text-2xl font-semibold text-white">Contact details</h2>

                  <div className="mt-5 flex flex-col gap-3.5">
                    {settings.contactInboxEmail && (
                      <a
                        href={`mailto:${settings.contactInboxEmail}`}
                        className="group flex items-start gap-3.5 rounded-xl border border-white/15 bg-white/10 p-4 backdrop-blur-sm transition-colors hover:border-amber-gold/50 hover:bg-white/15"
                      >
                        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-amber-gold/40 bg-white/10 text-amber-gold">
                          <MailIcon />
                        </span>
                        <div className="min-w-0">
                          <div className="font-sans text-[11px] font-bold uppercase tracking-wider text-sky-mist/80">Email</div>
                          <div className="mt-0.5 truncate font-sans text-sm font-semibold text-white group-hover:text-amber-gold sm:text-base">
                            {settings.contactInboxEmail}
                          </div>
                        </div>
                      </a>
                    )}

                    <a
                      href={`tel:${PHONE}`}
                      className="group flex items-start gap-3.5 rounded-xl border border-white/15 bg-white/10 p-4 backdrop-blur-sm transition-colors hover:border-amber-gold/50 hover:bg-white/15"
                    >
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-amber-gold/40 bg-white/10 text-amber-gold">
                        <PhoneIcon />
                      </span>
                      <div className="min-w-0">
                        <div className="font-sans text-[11px] font-bold uppercase tracking-wider text-sky-mist/80">
                          Call / SMS / WhatsApp
                        </div>
                        <div className="mt-0.5 font-sans text-base font-semibold text-white group-hover:text-amber-gold">
                          {PHONE}
                        </div>
                        <div className="mt-1 font-sans text-xs text-white/75">{OFFICE_HOURS}</div>
                      </div>
                    </a>
                  </div>
                </div>
              </div>

              <div className="rounded-2xl border border-vyoma-blue/15 bg-white p-6 shadow-[0_12px_34px_-14px_rgba(0,51,136,0.14)] sm:p-7">
                <div
                  aria-hidden="true"
                  className="mb-4 h-[3px] w-14 rounded-full bg-gradient-to-r from-vyoma-blue via-teal to-amber-gold"
                />
                <h3 className="font-display text-xl font-semibold text-vyoma-blue-deep">Offices &amp; Community</h3>

                <div className="mt-4 flex flex-col gap-3.5">
                  <div className="rounded-xl border border-vyoma-blue/10 bg-sky-tint/70 p-4">
                    <div className="mb-1 flex items-center gap-1.5 font-sans text-xs font-bold uppercase tracking-wider text-teal">
                      <MapPinIcon />
                      <span>Registered Office</span>
                    </div>
                    <div className="whitespace-pre-line font-sans text-sm leading-relaxed text-charcoal/85">
                      {ADDRESS.registeredOffice}
                    </div>
                  </div>

                  <div className="rounded-xl border border-vyoma-blue/10 bg-sky-tint/70 p-4">
                    <div className="mb-1 flex items-center gap-1.5 font-sans text-xs font-bold uppercase tracking-wider text-teal">
                      <MapPinIcon />
                      <span>Working Office</span>
                    </div>
                    <div className="whitespace-pre-line font-sans text-sm leading-relaxed text-charcoal/85">
                      {ADDRESS.workingOffice}
                    </div>
                    <a
                      href={ADDRESS.mapLink}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mt-2.5 inline-flex items-center gap-1 font-sans text-xs font-bold text-vyoma-blue hover:underline"
                    >
                      <span>View on Google Maps</span>
                      <span aria-hidden="true">↗</span>
                    </a>
                  </div>
                </div>

                <p className="mt-4 rounded-xl border border-vyoma-blue/10 bg-sky-mist/50 px-3.5 py-2.5 font-sans text-xs leading-normal text-charcoal/75">
                  {REGISTRATION_NOTE}
                </p>

                {socialLinks.length > 0 && (
                  <div className="mt-5 border-t border-[var(--border-subtle)] pt-5">
                    <div className="mb-3 font-sans text-xs font-bold uppercase tracking-wider text-charcoal/65">
                      Follow us
                    </div>
                    <div className="flex flex-wrap gap-2.5">
                      {socialLinks.map(([slug, url]) => (
                        <a
                          key={slug}
                          href={url}
                          target="_blank"
                          rel="noopener noreferrer"
                          aria-label={`Follow Vyoma on ${slug}`}
                          title={slug}
                          data-analytics-link="social"
                          className="flex h-10 w-10 items-center justify-center rounded-xl border border-vyoma-blue/15 bg-sky-tint text-vyoma-blue-deep shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:border-vyoma-blue hover:bg-vyoma-blue hover:text-white"
                        >
                          <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true">
                            <path d={SOCIAL_ICON_PATH[slug]} />
                          </svg>
                        </a>
                      ))}
                    </div>
                  </div>
                )}

                <p className="mt-5 border-t border-[var(--border-subtle)] pt-4 font-sans text-sm leading-normal text-charcoal/85">
                  {CLOSING_LINE}{' '}
                  <a
                    href="https://sanskritfromhome.org"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-bold text-vyoma-blue underline-offset-2 hover:underline"
                  >
                    sanskritfromhome.org
                  </a>
                  .
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
