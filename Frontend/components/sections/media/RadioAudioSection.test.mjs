// Integration regression coverage for the Radio & Audio "only one plays at
// a time" QA fix. Exercises the REAL, unmodified pauseOtherAudios()
// (lib/radioAudioCoordination.js) wired up exactly the way
// RadioAudioSection.jsx wires it -- a ref-scoped container, a capture-phase
// 'play' listener (HTML5 media events do not bubble), and
// querySelectorAll('audio') read fresh on every play -- against real
// <audio> elements in jsdom.
//
// Does not import RadioAudioSection.jsx/PressCard.jsx directly: this
// project's `node --test` runner has no JSX transform/loader configured
// anywhere (confirmed -- no existing test in this codebase imports a .jsx
// file; adding one would be new build tooling, out of scope for this
// fix). This test instead builds the identical wiring with
// React.createElement, importing the real, shared coordination function --
// only the two files' own JSX syntax is not re-executed here, not the
// coordination logic itself.
//
// jsdom's HTMLMediaElement.play()/pause() throw "Not implemented" by
// default (no real media decoding) -- worked around exactly as commonly
// done: both are replaced with lightweight implementations that flip
// `.paused` and dispatch the real 'play'/'pause' events. jsdom setup
// mirrors lib/testSupport/reactTestEnv.mjs's own established pattern.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';

const dom = new JSDOM('<!doctype html><html><body></body></html>');
global.window = dom.window;
global.document = dom.window.document;
Object.defineProperty(global, 'navigator', { value: dom.window.navigator, configurable: true });
global.IS_REACT_ACT_ENVIRONMENT = true;

// jsdom's own HTMLMediaElement.prototype.paused is a getter-only property
// (always true), so it must be redefined as a real get/set accessor before
// play()/pause() below can toggle it -- backed by a WeakMap, one entry per
// element, defaulting to true (not playing) exactly like a real <audio>
// that has never played.
const pausedState = new WeakMap();
Object.defineProperty(window.HTMLMediaElement.prototype, 'paused', {
  configurable: true,
  get() {
    return pausedState.has(this) ? pausedState.get(this) : true;
  },
  set(value) {
    pausedState.set(this, value);
  },
});
window.HTMLMediaElement.prototype.play = function play() {
  this.paused = false;
  this.dispatchEvent(new window.Event('play'));
  return Promise.resolve();
};
window.HTMLMediaElement.prototype.pause = function pause() {
  this.paused = true;
  this.dispatchEvent(new window.Event('pause'));
};

const React = await import('react');
const { createRoot } = await import('react-dom/client');
const { pauseOtherAudios } = await import('../../../lib/radioAudioCoordination.js');

// Mirrors RadioAudioSection.jsx's own render + handlePlay exactly (same
// ref, same onPlayCapture, same querySelectorAll('audio'), same imported
// pauseOtherAudios call) and RadioCard's own <audio> markup (controls,
// preload="none", one <source>) -- see both files' real JSX for comparison.
function TestHarness({ items }) {
  const gridRef = React.useRef(null);
  function handlePlay(event) {
    const grid = gridRef.current;
    if (!grid) return;
    pauseOtherAudios(Array.from(grid.querySelectorAll('audio')), event.target);
  }
  return React.createElement(
    'div',
    { ref: gridRef, onPlayCapture: handlePlay },
    items.map((item) =>
      item.url
        ? React.createElement(
            'audio',
            { key: item.title, controls: true, preload: 'none' },
            React.createElement('source', { src: item.url, type: 'audio/mpeg' })
          )
        : null
    )
  );
}

function makeItems(count) {
  return Array.from({ length: count }, (_, i) => ({
    title: `Recording ${i + 1}`,
    duration: '5 min',
    url: `https://vyoma.org/wp-content/uploads/audio-${i + 1}.mp3`,
  }));
}

async function renderSection(items) {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  await React.act(async () => {
    root.render(React.createElement(TestHarness, { items }));
  });
  return {
    audios: () => Array.from(container.querySelectorAll('audio')),
    async rerenderWithItems(newItems) {
      await React.act(async () => {
        root.render(React.createElement(TestHarness, { items: newItems }));
      });
    },
    async unmount() {
      await React.act(async () => {
        root.unmount();
      });
    },
  };
}

test('playing one audio automatically pauses the others, leaving it playing', async (t) => {
  const h = await renderSection(makeItems(3));
  t.after(() => h.unmount());
  const [a, b, c] = h.audios();

  await React.act(async () => {
    a.play();
  });

  assert.equal(a.paused, false, 'the one the user chose to play must still be playing');
  assert.equal(b.paused, true);
  assert.equal(c.paused, true);
});

test('switching to a different player pauses the previously-playing one', async (t) => {
  const h = await renderSection(makeItems(3));
  t.after(() => h.unmount());
  const [a, b] = h.audios();

  await React.act(async () => { a.play(); });
  assert.equal(a.paused, false);

  await React.act(async () => { b.play(); });
  assert.equal(a.paused, true, 'playing a second player must pause the first');
  assert.equal(b.paused, false);
});

test('preserves playback position of a paused player (currentTime untouched) and allows resuming it', async (t) => {
  const h = await renderSection(makeItems(2));
  t.after(() => h.unmount());
  const [a, b] = h.audios();

  await React.act(async () => { a.play(); });
  a.currentTime = 37; // simulate real playback progress
  await React.act(async () => { b.play(); }); // pauses a

  assert.equal(a.paused, true);
  assert.equal(a.currentTime, 37, 'pausing must never reset playback position');

  await React.act(async () => { a.play(); }); // resume
  assert.equal(a.paused, false);
  assert.equal(b.paused, true, 'resuming a now pauses b in turn');
});

test('handles rapid switching across many players without ever leaving more than one playing', async (t) => {
  const h = await renderSection(makeItems(5));
  t.after(() => h.unmount());
  const audios = h.audios();

  for (const audio of audios) {
    // eslint-disable-next-line no-await-in-loop
    await React.act(async () => { audio.play(); });
  }

  const playingCount = audios.filter((a) => !a.paused).length;
  assert.equal(playingCount, 1, 'after rapidly playing every player in turn, exactly one must remain playing');
  assert.equal(audios[audios.length - 1].paused, false, 'the last one played must be the one still playing');
});

test('works dynamically when more audio entries are added later -- no hardcoded count', async (t) => {
  const h = await renderSection(makeItems(2));
  t.after(() => h.unmount());
  const [a] = h.audios();
  await React.act(async () => { a.play(); });
  assert.equal(a.paused, false);

  await h.rerenderWithItems(makeItems(4));
  const grown = h.audios();
  assert.equal(grown.length, 4);

  await React.act(async () => { grown[3].play(); });
  assert.equal(grown[3].paused, false);
  assert.ok(grown.slice(0, 3).every((audio) => audio.paused), 'every other player, including ones that existed before the re-render, must be paused');
});

test('an item with no url renders no <audio> element and is simply skipped, never throws', async (t) => {
  const items = [...makeItems(2), { title: 'No recording yet', duration: '--' }];
  const h = await renderSection(items);
  t.after(() => h.unmount());
  const audios = h.audios();
  assert.equal(audios.length, 2, 'the item with no url renders no <audio> element at all, matching the real RadioCard behavior');
  await assert.doesNotReject(async () => {
    await React.act(async () => { audios[0].play(); });
  });
});
