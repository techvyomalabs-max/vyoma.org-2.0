import { ImagePlaceholder } from '@/components/common/ImagePlaceholder';
import { SmartImage } from '@/components/common/SmartImage';

// `imageUrl`/`link` are optional — absent is safe and intentional (e.g. a
// migrated legacy event whose original link is now dead): the placeholder
// photo and no "More Details" action are shown respectively, never a dead
// "#" link.
export function EventCard({ event }) {
  return (
    <div className="overflow-hidden rounded-md border border-[var(--border-subtle)] bg-white transition-all duration-[var(--duration-normal)] ease-[var(--ease-standard)] hover:-translate-y-1 hover:border-vyoma-blue hover:shadow-hover motion-reduce:transition-none motion-reduce:hover:translate-y-0">
      <div className="h-[190px] border-b-[3px] border-b-amber-gold">
        {event.imageUrl ? (
          <SmartImage src={event.imageUrl} alt={event.title} />
        ) : (
          <ImagePlaceholder shape="rect" caption="Photo" />
        )}
      </div>
      <div className="p-5">
        <div className="flex items-center gap-3">
          <span className="inline-block rounded-sm bg-sky-mist px-2.5 py-1 font-sans text-xs font-bold uppercase text-charcoal">
            {event.type}
          </span>
          <span className="font-sans text-[13px] text-charcoal/70">{event.date}</span>
        </div>
        <h3 className="mt-3 font-sans text-lg font-bold text-vyoma-blue">{event.title}</h3>
        <p className="mt-2 font-sans text-[15px] text-charcoal">{event.note}</p>
        {event.link && (
          <a href={event.link} target="_blank" rel="noopener noreferrer" className="link-underline mt-3 inline-block font-sans text-[15px] font-bold text-vyoma-blue">
            More Details →
          </a>
        )}
      </div>
    </div>
  );
}
