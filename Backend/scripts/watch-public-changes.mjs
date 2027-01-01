/** Optional, separate process. MongoDB change streams deliver committed writes only. */
import {pathToFileURL} from 'node:url';
import {publisher} from './notify-public-change.mjs';
import {setTimeout as wait} from 'node:timers/promises';

const collections = ['contents', 'blogposts', 'donationschemes', 'sitesettings'];
// Only wake on fields relevant to public records. Don't send change documents
// to the receiver or consume the application's request/response path.
const fields = /^(data|status|published.*|title|slug|isActive|content|value|description|excerpt)(\.|$)/;
export const pipeline = [
  {$match: {$or: [
    {operationType: {$in: ['insert', 'delete', 'replace']}},
    {operationType: 'update', $expr: {$anyElementTrue: [{$map: {
      input: {$concatArrays: [
        {$map: {input: {$objectToArray: {$ifNull: ['$updateDescription.updatedFields', {}]}},
          as: 'entry', in: '$$entry.k'}},
        {$ifNull: ['$updateDescription.removedFields', []]},
      ]},
      as: 'field', in: {$regexMatch: {input: '$$field', regex: fields}},
    }}]} },
  ]}},
  {$project: {_id: 1}},
];

async function watch() {
  const notify = publisher();
  const {default: mongoose} = await import('mongoose');
  const uri = process.env.VYOMA_CHATBOT_SOURCE_MONGO_URI;
  if (!uri) throw new Error('Missing read-only source connection.');
  const connection = await mongoose.createConnection(uri, {autoIndex: false, autoCreate: false}).asPromise();
  let pending = true;
  const streams = collections.map(name => connection.db.collection(name).watch(pipeline, {maxAwaitTimeMS: 1000}));
  try {
    await Promise.all([
      ...streams.map(async stream => {
        for await (const change of stream) {
          if (change) pending = true;
        }
        throw new Error('Change stream ended.');
      }),
      (async () => {
        // Reconcile after restart, even if the previous process died before
        // acknowledgement. Changes during delivery trigger the next pass.
        for (;;) {
          await wait(1000);
          if (!pending) continue;
          pending = false;
          await notify();
        }
      })(),
    ]);
  } finally {
    await Promise.allSettled(streams.map(stream => stream.close()));
    await connection.close();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href &&
    process.env.VYOMA_CHATBOT_REALTIME_PUBLIC_CONTENT === 'true') {
  watch().catch(() => {
    console.error('Public change watcher stopped. Check the read-only connection and replica set.');
    process.exit(1);
  });
}
