# Public Vyoma.org change notifications

[Chatbot review #43](https://github.com/Vyoma-Linguistic-Labs-Foundation/vyoma-cross-platform-ai-chatbot/pull/43) owns the receiver and public catalogue. This publisher is off by default. No service, scheduler or migration is automatically installed.

Watch the published fields in `contents`, `blogposts`, `donationschemes` and `sitesettings` after MongoDB commits. The assistant checks approved public pages and their canonical URLs. Compiled pages and CMS caches may take time to reflect an edit. A site build without a database write is picked up by polling.

## After separate release approval

Use a supervised process with Node 20+ from the `Backend` directory and the project dependencies installed. Run `node scripts/watch-public-changes.mjs` with the following settings injected by the service manager.

* Set `VYOMA_CHATBOT_REALTIME_PUBLIC_CONTENT=true` to opt in.
* Set `VYOMA_CHATBOT_CHANGE_ORIGIN` to the bare HTTPS origin of the separate receiver.
* Use a random server-only `VYOMA_CHATBOT_CHANGE_KEY` of at least 32 characters, shared only with the chatbot’s `VYOMA_CHATBOT_CHANGE_KEY_VYOMA` for this environment.
* Set `VYOMA_CHATBOT_SOURCE_MONGO_URI` to a dedicated read-only replica-set connection with `find` and `changeStream` on the named collections. Never place this or the key in the browser.

The relay signs a random event ID and retries with backoff until HTTP 202. It sends no source record, media, visitor data or credentials. The watcher coalesces edits every second. Restart on stream failure. The pending bit is in memory. A startup refresh and independent chatbot polling cover the gap after a crash. A standalone MongoDB server needs polling. No AI provider runs in this process.

To pause, stop the relay and unset the flag on any enabled process.

## Verification

From `Backend`, run `node --test scripts/notify-public-change.test.mjs`. Both tests passed. Also replayed published edits, counter changes, draft-only edits and deletion against a temporary MongoDB replica set.
