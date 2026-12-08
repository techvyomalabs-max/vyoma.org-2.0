// Task 7L — minimal test double for 'next/headers', used only to make
// contentService.js/blogService.js importable under plain `node --test` --
// 'next/headers' cannot be resolved there at all outside Next's own runtime
// (confirmed empirically: ERR_MODULE_NOT_FOUND even for the exact subpath).
//
// Returns { isEnabled: false } unconditionally -- the exact same "not
// previewing" outcome contentService.js's/blogService.js's own try/catch
// already falls back to when the real draftMode() throws for the identical
// reason (no real request context) at actual Next.js build time. This
// double doesn't change either file's behavior or add a new code path; it
// just lets that already-written, already-safe fallback run deterministically
// in a test instead of only incidentally whenever a try/catch happens to
// catch a real Next.js internal error.
// CMS-02: a mutable flag, opt-in only -- every existing test file that
// imports this double and never calls setMockDraftModeEnabled() keeps
// seeing the exact same unconditional `isEnabled: false` as before (the
// behavior described above is completely unchanged by default). Only a
// test that explicitly wants to exercise the real "Draft Mode is on"
// branch (e.g. contentService.test.mjs's own CMS-02 regression) calls
// this first.
let mockIsEnabled = false;
export function setMockDraftModeEnabled(value) {
  mockIsEnabled = value;
}

export async function draftMode() {
  return {
    isEnabled: mockIsEnabled,
    // app/api/draft/route.js calls this after a verified admin session --
    // a no-op here is fine, since no test exercising that call cares about
    // any real cookie being set, only about what gets returned/logged.
    enable() {},
    disable() {},
  };
}
