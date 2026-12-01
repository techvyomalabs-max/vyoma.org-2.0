import { test } from 'node:test';
import assert from 'node:assert/strict';

import { pauseOtherAudios } from './radioAudioCoordination.js';

function makeAudio({ paused = true } = {}) {
  const audio = {
    paused,
    pauseCallCount: 0,
    pause() {
      this.paused = true;
      this.pauseCallCount += 1;
    },
  };
  return audio;
}

test('pauses every other currently-playing audio, leaving the one that just started alone', () => {
  const playing = makeAudio({ paused: false });
  const other1 = makeAudio({ paused: false });
  const other2 = makeAudio({ paused: false });

  pauseOtherAudios([playing, other1, other2], playing);

  assert.equal(playing.paused, false, 'the audio that just started must never be paused by this call');
  assert.equal(other1.paused, true);
  assert.equal(other2.paused, true);
});

test('does not call .pause() on an audio that is already paused (no redundant calls)', () => {
  const playing = makeAudio({ paused: false });
  const alreadyPaused = makeAudio({ paused: true });

  pauseOtherAudios([playing, alreadyPaused], playing);

  assert.equal(alreadyPaused.pauseCallCount, 0, 'an already-paused audio must not have .pause() called again');
});

test('works for exactly one audio (nothing else to pause)', () => {
  const only = makeAudio({ paused: false });
  assert.doesNotThrow(() => pauseOtherAudios([only], only));
  assert.equal(only.paused, false);
});

test('works for many audios at once -- no hardcoded count', () => {
  const playing = makeAudio({ paused: false });
  const others = Array.from({ length: 9 }, () => makeAudio({ paused: false }));

  pauseOtherAudios([playing, ...others], playing);

  assert.ok(others.every((a) => a.paused === true), 'every one of the 9 other audios must be paused, regardless of how many there are');
});

test('handles rapid switching: pausing the previous "playing" audio when a new one starts', () => {
  const a = makeAudio({ paused: false });
  const b = makeAudio({ paused: true });
  const c = makeAudio({ paused: true });

  // a is playing; b starts -- a (and c, already paused) must be paused.
  pauseOtherAudios([a, b, c], b);
  assert.equal(a.paused, true);
  assert.equal(b.paused, true); // b itself is the "playing" one -- untouched by this call, already false before switching to .play() in the real DOM

  // Simulate b actually starting playback, then c starts next.
  b.paused = false;
  pauseOtherAudios([a, b, c], c);
  assert.equal(b.paused, true, 'switching to c must pause the previously-playing b');
  assert.equal(a.paused, true, 'a remains paused');
});

test('preserves playback position: pausing never resets currentTime', () => {
  const playing = makeAudio({ paused: false });
  const other = makeAudio({ paused: false });
  other.currentTime = 42.5;

  pauseOtherAudios([playing, other], playing);

  assert.equal(other.paused, true);
  assert.equal(other.currentTime, 42.5, 'currentTime must be completely untouched by pausing');
});
