// AUTH-01 — regression coverage for dedupeInFlight(), the plain,
// non-React helper AdminAuthContext.jsx uses so concurrent refresh calls
// share one real request instead of each firing its own. No React
// rendering is needed to test this -- it is deliberately just a function.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dedupeInFlight } from './dedupeInFlight.js';

test('concurrent refresh requests: two overlapping calls share the exact same in-flight promise, so only one real underlying call is made', async () => {
  let callCount = 0;
  const underlying = async () => {
    callCount++;
    await new Promise((resolve) => setTimeout(resolve, 10));
    return { accessToken: 'token-' + callCount };
  };
  const deduped = dedupeInFlight(underlying);

  const [a, b, c] = await Promise.all([deduped(), deduped(), deduped()]);

  assert.equal(callCount, 1, 'only one real underlying call should have been made');
  assert.equal(a, b);
  assert.equal(b, c);
  assert.equal(a.accessToken, 'token-1');
});

test('a call made after the previous one has settled starts a genuinely new underlying call (not a stale cached result)', async () => {
  let callCount = 0;
  const underlying = async () => {
    callCount++;
    return { accessToken: 'token-' + callCount };
  };
  const deduped = dedupeInFlight(underlying);

  const first = await deduped();
  const second = await deduped();

  assert.equal(callCount, 2);
  assert.equal(first.accessToken, 'token-1');
  assert.equal(second.accessToken, 'token-2');
});

test('a failed in-flight call is shared by every concurrent caller, and the slot still clears afterward for a fresh retry', async () => {
  let callCount = 0;
  const underlying = async () => {
    callCount++;
    if (callCount === 1) throw new Error('session expired');
    return { accessToken: 'token-' + callCount };
  };
  const deduped = dedupeInFlight(underlying);

  const results = await Promise.allSettled([deduped(), deduped()]);
  assert.equal(callCount, 1, 'both concurrent callers should have shared the one failed call');
  assert.equal(results[0].status, 'rejected');
  assert.equal(results[1].status, 'rejected');
  assert.equal(results[0].reason, results[1].reason, 'both callers must see the identical rejection');

  // The slot cleared once the failed call settled -- a later call starts fresh.
  const recovered = await deduped();
  assert.equal(callCount, 2);
  assert.equal(recovered.accessToken, 'token-2');
});

test('a synchronously-throwing underlying function is still handled as a rejected promise, never an uncaught synchronous throw', async () => {
  const deduped = dedupeInFlight(() => {
    throw new Error('boom');
  });
  await assert.rejects(() => deduped(), /boom/);
});
