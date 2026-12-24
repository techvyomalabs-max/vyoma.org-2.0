import { TestimonialCard } from './TestimonialCard';

// QA regression (testimonial whitespace): a CSS Grid row is as tall as its
// tallest card, so mixed-length quotes and mixed card types (text, video,
// 4:3 image) left large blank areas -- inside stretched cards (Featured) or
// below short cards (All Testimonials, items-start). CSS multi-column
// layout instead stacks each card at its own content height with a fixed
// 24px gap, server-rendered, no JavaScript measuring. DOM order (and so
// keyboard/screen-reader order) is unchanged; visually, cards fill each
// column top to bottom. Every card is rendered in full -- nothing is
// clamped or truncated.
export function TestimonialMasonry({ items, featured = false, defaultType }) {
  return (
    <div className="-mb-6 columns-1 gap-6 pt-1.5 md:columns-2 lg:columns-3" data-testid="testimonial-masonry">
      {items.map((item) => (
        // break-inside-avoid keeps a card whole within one column (the
        // container's -mb-6 cancels the last card's trailing gap). The
        // container's pt-1.5 leaves room for the existing hover lift so the
        // first card in each column is not clipped.
        <div key={item.id ?? item.name} className="mb-6 break-inside-avoid">
          <TestimonialCard item={defaultType ? { type: defaultType, ...item } : item} featured={featured} />
        </div>
      ))}
    </div>
  );
}
