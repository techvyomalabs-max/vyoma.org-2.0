// AUTH-01 — a minimal, framework-independent helper (no React dependency,
// so it is directly unit-testable without a rendering harness): wraps an
// async function so that any caller invoked while a call is already in
// flight receives the exact same Promise — and therefore the exact same
// eventual result — instead of each triggering its own independent
// underlying call. The slot clears the moment the in-flight call settles
// (success or failure), so the next call after that genuinely starts a new
// invocation rather than ever replaying a stale result.
export function dedupeInFlight(fn) {
  let inFlight = null;
  return function dedupedCall(...args) {
    if (!inFlight) {
      inFlight = Promise.resolve()
        .then(() => fn(...args))
        .finally(() => {
          inFlight = null;
        });
    }
    return inFlight;
  };
}
