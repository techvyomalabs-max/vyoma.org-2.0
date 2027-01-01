import { test } from 'node:test';
import assert from 'node:assert/strict';
import { POST } from './route.js';

test('only same-origin staging uses preview, with no visitor or production credentials', async (t) => {
  const send = t.mock.method(globalThis, 'fetch', async () => Response.json({ message: 'Namaste' }));
  const original = process.env.VYOMA_CHATBOT_TOKEN;
  t.after(() => {
    if (original === undefined) delete process.env.VYOMA_CHATBOT_TOKEN;
    else process.env.VYOMA_CHATBOT_TOKEN = original;
  });
  for (const [host, origin, preview] of [
    ['new.vyoma.org', 'https://new.vyoma.org', true],
    ['vyoma.org', 'https://vyoma.org', false],
    ['vyoma.org', 'https://new.vyoma.org', false],
    ['new.vyoma.org', 'https://new.vyoma.org.example.com', false],
    ['new.vyoma.org', '', false],
  ]) {
    if (preview) process.env.VYOMA_CHATBOT_TOKEN = 'server-only';
    else delete process.env.VYOMA_CHATBOT_TOKEN;
    const request = new Request('https://' + host + '/api/chatbot', {
      method: 'POST',
      headers: { host, origin, authorization: 'Bearer visitor', cookie: 'session=fixture' },
      body: JSON.stringify({ message: 'Open Annual Reports', platform_id: 'all' }),
    });
    const before = send.mock.callCount();
    const response = await POST(request);
    assert.equal(response.status, 200);
    assert.equal(send.mock.callCount(), before + 1);
    const [url, init] = send.mock.calls[before].arguments;
    assert.equal(url, 'https://cross-platform-chatbot.ai.vyoma.org' + (preview ? '/staging-chat' : '') + '/v1/chat');
    assert.equal(JSON.parse(init.body).platform_id, 'vyoma');
    if (preview) assert.equal(init.redirect, 'error');
    assert.ok(init.signal instanceof AbortSignal);
    const headers = new Headers(init.headers);
    assert.equal(headers.get('origin'), preview ? origin : null);
    assert.equal(headers.get('authorization'), null);
    assert.equal(headers.get('cookie'), null);
  }
});
