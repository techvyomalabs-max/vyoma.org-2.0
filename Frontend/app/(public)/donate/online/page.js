import { DanamojoWidget } from '@/components/sections/donate/DanamojoWidget';
import { pageMetadata } from '@/lib/seo';

// A standalone page for the DanaMojo donation widget, as DanaMojo
// recommends: one widget per page, on a page of its own that the Donate
// box links to. Payment and the donor's receipt are handled by DanaMojo.
export const metadata = pageMetadata({
  path: '/donate/online',
  title: 'Donate Online',
  description: 'Donate online to Vyoma Linguistic Labs Foundation — one-time or monthly.',
});

export default function DonateOnlinePage() {
  return (
    <section className="bg-white px-8 py-12">
      <div className="mx-auto max-w-[1000px]">
        <h1 className="mb-2 text-center font-sans text-h2 font-bold text-vyoma-blue">Donate Online</h1>
        <p className="mx-auto mb-8 max-w-[600px] text-center font-sans text-[15px] text-charcoal/75">
          Choose a cause and give once or every month. Your donation receipt is emailed to you after the payment.
        </p>
        <DanamojoWidget />
        <p className="mt-8 text-center font-sans text-[13px] text-charcoal/70">
          Prefer a bank transfer?{' '}
          <a href="/donate#bank-transfer" className="text-vyoma-blue underline">
            View bank details
          </a>
        </p>
      </div>
    </section>
  );
}
