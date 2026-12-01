'use client';

import { useRef } from 'react';
import { RadioCard } from './PressCard';
import { pauseOtherAudios } from '@/lib/radioAudioCoordination';

// QA fix: Media > Press & Media > Radio & Audio — each RadioCard's native
// <audio> was fully independent, so multiple could play at once. Scopes a
// single 'play' listener to this grid only (the exact same markup/classes
// the inline JSX this replaces already used — no layout/design change),
// using the capture phase because HTML5 media events (play/pause) do not
// bubble, so a listener on an ancestor only ever sees them during capture.
// On every 'play', every OTHER <audio> currently found under this grid is
// paused (see pauseOtherAudios — pausing never resets currentTime, so a
// paused player's position and native controls are untouched, and the user
// can resume it normally). Uses querySelectorAll at call time, not a fixed
// list built once, so any number of RadioCards — including ones added
// later — are covered with no hardcoded count. RadioCard itself is
// completely unchanged; only where it's rendered (press/page.js) moves
// into this small client boundary.
export function RadioAudioSection({ items }) {
  const gridRef = useRef(null);

  function handlePlay(event) {
    const grid = gridRef.current;
    if (!grid) return;
    pauseOtherAudios(Array.from(grid.querySelectorAll('audio')), event.target);
  }

  return (
    <div
      ref={gridRef}
      className="grid gap-6"
      style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(260px,1fr))' }}
      onPlayCapture={handlePlay}
    >
      {items.map((item) => (
        <RadioCard key={item.title} item={item} />
      ))}
    </div>
  );
}
