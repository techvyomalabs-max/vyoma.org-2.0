// QA fix: Media > Press & Media > Radio & Audio — multiple native <audio>
// elements could play simultaneously, since each one is otherwise fully
// independent. This is the pure coordination rule, kept separate from the
// component/DOM-event wiring (RadioAudioSection.jsx) so it is directly
// testable without jsdom's unimplemented HTMLMediaElement.play()/pause()
// (jsdom throws "Not implemented" for those by default) — mirrors this
// project's own established pattern of extracting pure logic out of a
// component for testability (e.g. resourcesTableLogic.mjs,
// videoTestimonial.js).
//
// Takes any array of audio-like elements (anything with a `.paused` boolean
// and a `.pause()` method — a real <audio> element, or a plain test
// double), so it works for any number of players, now or if more are added
// later; nothing here hardcodes a count. `.pause()` never resets
// `currentTime`, so every other player's playback position is left exactly
// where it was, and native controls (seek/volume) are completely
// unaffected — this never touches them.
export function pauseOtherAudios(audios, playingAudio) {
  for (const audio of audios) {
    if (audio !== playingAudio && !audio.paused) {
      audio.pause();
    }
  }
}
