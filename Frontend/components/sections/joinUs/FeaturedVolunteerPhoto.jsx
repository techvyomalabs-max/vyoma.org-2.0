// Featured Volunteers card photo (public /people/volunteers).
//
// Every card uses the same fitting rule, whatever the uploaded photo's
// shape: `object-fit: cover` fills the card's photo frame edge to edge
// without stretching, and a top-biased focal point keeps faces in view
// when a photo has to be cropped. This replaces the earlier per-name
// special case plus an `object-contain` fallback, which letterboxed any
// photo whose shape differed from the frame (a square upload left white
// bands above and below). The uploaded file itself is never altered.
export const FEATURED_VOLUNTEER_PHOTO_POSITION = '50% 10%';

export function FeaturedVolunteerPhoto({ src, alt = '' }) {
  if (!src) return null;
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt={alt}
      loading="lazy"
      decoding="async"
      className="block h-full w-full object-cover"
      style={{ objectPosition: FEATURED_VOLUNTEER_PHOTO_POSITION }}
    />
  );
}
