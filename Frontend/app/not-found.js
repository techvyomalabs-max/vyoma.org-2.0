import Image from 'next/image';
import { Button } from '@/components/common/Button';

// Branded 404 for any URL that matches no route, and for pages that call
// notFound() (e.g. an unknown blog post or donation scheme). Rendering this
// file keeps the real HTTP 404 status: nothing here redirects.
export const metadata = {
  title: 'Page not found',
  robots: { index: false, follow: false },
};

export default function NotFound() {
  return (
    <main
      id="main-content"
      className="flex min-h-screen flex-col items-center justify-center bg-sky-tint px-6 py-12 text-center supports-[height:100dvh]:min-h-dvh"
    >
      <div className="w-full max-w-[520px] rounded-2xl border border-vyoma-blue/15 bg-white px-6 py-10 shadow-card sm:px-10">
        <a href="/" className="mx-auto mb-6 inline-block rounded-md focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-vyoma-blue">
          <Image src="/images/Vyoma_logo.png" alt="Vyoma home" width={1552} height={754} priority className="h-14 w-auto sm:h-16" />
        </a>
        <p className="mb-2 font-sans text-mini font-bold uppercase tracking-eyebrow text-teal">Error 404</p>
        <h1 className="mb-3 font-display text-h2 font-semibold text-vyoma-blue-deep">Page not found</h1>
        <p className="mx-auto mb-7 max-w-[40ch] font-sans text-base leading-relaxed text-charcoal/80">
          The page you are looking for may have been moved or no longer exists. Please check the address, or return to the homepage.
        </p>
        <Button variant="solid" size="lg" href="/">
          Back to Home
        </Button>
      </div>
    </main>
  );
}
