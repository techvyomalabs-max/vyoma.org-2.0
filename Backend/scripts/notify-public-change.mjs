import {createHmac, randomUUID} from 'node:crypto';
import {setTimeout as wait} from 'node:timers/promises';

export const site = 'vyoma';

export function publisher(env = process.env, send = fetch, pause = wait) {
  const origin = new URL(env.VYOMA_CHATBOT_CHANGE_ORIGIN);
  const key = env.VYOMA_CHATBOT_CHANGE_KEY?.trim();
  if (origin.protocol !== 'https:' || origin.username || origin.password ||
      origin.href !== origin.origin + '/' || !key || key.length < 32) {
    throw new Error('An HTTPS receiver origin and a dedicated site key are required.');
  }
  return async function notify() {
    // Send only a random wake-up ID. No customer, draft, inventory or media data.
    const body = JSON.stringify({event_id: randomUUID()});
    for (let delay = 1000; ; delay = Math.min(60000, delay * 2)) {
      const timestamp = String(Math.floor(Date.now() / 1000));
      const signature = createHmac('sha256', key).update(timestamp + '.' + site + '.' + body).digest('hex');
      try {
        const result = await send(origin.origin + '/v1/public-changes/' + site, {
          method: 'POST', body, redirect: 'error', signal: AbortSignal.timeout(10000),
          headers: {'content-type': 'application/json', 'x-vyoma-timestamp': timestamp,
            'x-vyoma-signature': signature},
        });
        await result.body?.cancel();
        if (result.status === 202) return;
      } catch {
        // Retry the same ID, including when the server committed but we lost the response.
      }
      console.warn('Public refresh not acknowledged. Retrying.');
      await pause(delay);
    }
  };
}
