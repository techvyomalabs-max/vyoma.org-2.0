import test from 'node:test';
import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';
import {publisher, site} from './notify-public-change.mjs';

const env = {VYOMA_CHATBOT_CHANGE_ORIGIN: 'https://receiver.example', VYOMA_CHATBOT_CHANGE_KEY: 'x'.repeat(40)};
test('send one signed hint, with the same ID after a timeout', async () => {
  const calls = [];
  await publisher(env, async (url, options) => {
    calls.push({url, ...options});
    if (calls.length === 1) throw Error('timeout');
    return {status: 202};
  }, async () => { if (calls.length > 1) throw Error('failed to stop'); })();
  assert.equal(calls.length, 2);
  assert.equal(calls[0].body, calls[1].body);
  assert.deepEqual(Object.keys(JSON.parse(calls[0].body)), ['event_id']);
  const {url, headers, redirect, body} = calls[1];
  assert.equal(redirect, 'error');
  assert.equal(url, env.VYOMA_CHATBOT_CHANGE_ORIGIN + '/v1/public-changes/' + site);
  assert.equal(headers['x-vyoma-signature'], createHmac('sha256', env.VYOMA_CHATBOT_CHANGE_KEY)
    .update(headers['x-vyoma-timestamp'] + '.' + site + '.' + body).digest('hex'));
});
test('refuse a remote path, embedded credentials or short key', () => {
  for (const value of ['http://example.org', 'https://user@example.org', 'https://example.org/other']) {
    assert.throws(() => publisher({...env, VYOMA_CHATBOT_CHANGE_ORIGIN: value}));
  }
  assert.throws(() => publisher({...env, VYOMA_CHATBOT_CHANGE_KEY: 'short'}));
});
