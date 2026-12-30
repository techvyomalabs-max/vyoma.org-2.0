// Shared submission note + legal disclaimer rendered at the bottom of
// /media/where-iks and /media/resources (exact verbatim text from vyoma.org).

const LEGAL_DISCLAIMER_PARAGRAPHS = [
  'The information provided by Vyoma Labs is for general information purposes only. All information on this Site is provided in good faith. Vyoma Labs makes no representation or warranty of any kind, express or implied, regarding the accuracy, adequacy, validity, reliability, availability, or completeness of any information on the Site. Under no circumstance shall Vyoma Labs have any liability for any loss or damage of any kind incurred as a result of the use of the Site or reliance on any information provided on the Site.',
  'The education information provided on this Site is for general informational and educational purposes only and is not a substitute for professional advice. This information is provided for the ease of reference of aspirants and learners, purely for academic use. The Site may have links to other websites or content belonging to or originating from third parties or links to websites and features in banners or other advertising. Such external links are not investigated, monitored, or checked for accuracy, authenticity, adequacy, validity, reliability, availability, or completeness by us.',
  'Vyoma Labs does not warrant, endorse, guarantee, or assume responsibility for the accuracy, authenticity or reliability of any information offered by third-party websites linked through this Site or any website or feature linked in any banner or other advertising. The rights in the content provided on other websites vests with the respective rights owners. Vyoma Labs will not be a party to or in any way be responsible for monitoring any transaction between you and third-party providers of products or services.',
];

export function LegalDisclaimerBlock({
  noteLines = [],
  thirdPartyRetryNote = '',
  showEmail = false,
}) {
  return (
    <div className="space-y-4">
      {noteLines.length > 0 && (
        <div className="rounded-xl border border-vyoma-blue/20 border-l-4 border-l-vyoma-blue bg-gradient-to-r from-sky-mist/55 to-white p-5 font-sans text-sm leading-relaxed text-charcoal shadow-xs sm:p-6">
          <div className="mb-1.5 inline-flex items-center gap-2 font-bold uppercase tracking-wide text-vyoma-blue-deep text-xs">
            <span className="h-2 w-2 rounded-full bg-vyoma-blue" />
            <span>Note</span>
          </div>
          {noteLines.map((line, idx) => (
            <p key={idx} className={idx > 0 ? 'mt-2' : ''}>
              {line}
            </p>
          ))}
          {showEmail && (
            <p className="mt-2.5 font-medium">
              Please write to us at{' '}
              <a
                href="mailto:support@vyomalabs.in"
                className="inline-flex items-center rounded-md bg-white px-2.5 py-0.5 font-semibold text-vyoma-blue shadow-xs ring-1 ring-vyoma-blue/20 hover:bg-sky-mist/60"
              >
                support@vyomalabs.in
              </a>
            </p>
          )}
        </div>
      )}

      <div className="rounded-2xl border border-[var(--border-subtle)] bg-sky-tint/30 p-5 font-sans text-xs leading-relaxed text-charcoal/80 shadow-xs sm:p-6 sm:text-[13px]">
        <div className="mb-2.5 flex items-center gap-2 border-b border-[var(--border-subtle)] pb-2 font-bold uppercase tracking-wider text-vyoma-blue-deep">
          <span>Disclaimer</span>
        </div>
        {thirdPartyRetryNote && <p className="mb-2.5 font-medium text-charcoal/85">{thirdPartyRetryNote}</p>}
        {LEGAL_DISCLAIMER_PARAGRAPHS.map((para, idx) => (
          <p key={idx} className="mt-2.5 first:mt-0">
            {para}
          </p>
        ))}
      </div>
    </div>
  );
}
