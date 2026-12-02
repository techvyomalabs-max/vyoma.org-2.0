// Bug 2 (donation scheme images missing) — Phase 1C/1D: a minimal,
// standalone, read-only verification script. Reads ONLY the
// `donationschemes` collection's `slug`/`image`/`status` fields via the
// native MongoDB driver (never a Mongoose Model — this project's own
// established convention, see scripts/verify/atlasReadOnlyConnectionCheck.mjs,
// to avoid Mongoose's autoIndex running an unintended createIndexes write
// against what is meant to be a strictly read-only connection). Never
// writes, updates, deletes, drops, or creates anything. Never prints the
// connection string, a username, or a password — only the database name
// (confirmed, not assumed) and each scheme's slug/status/whether image.url
// is present.
//
// Usage (PowerShell), run by a human directly in their own terminal with
// their own real credentials — this script is never meant to be executed
// from an automated/assistant-controlled environment that shouldn't hold a
// real Atlas credential at all:
//   $env:MONGODB_URI = "<your real vyoma_2_0_test connection string>"
//   node scripts/verify/donationSchemeImageCheck.mjs
//   Remove-Item Env:\MONGODB_URI
import { MongoClient } from 'mongodb';

const EXPECTED_DB_NAME = 'vyoma_2_0_test';
const PROTECTED_DB_NAME = 'vyoma_migration_dryrun';

async function main() {
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    throw new Error('Set MONGODB_URI in this terminal session first (never pasted into code or committed anywhere).');
  }

  const client = new MongoClient(uri, { serverSelectionTimeoutMS: 10000 });
  try {
    await client.connect();
    // Force-select the exact database by name, independent of whatever the
    // URI's own path segment says -- the same "explicit, not assumed"
    // target-verification convention this project's backup/restore
    // tooling already uses.
    const db = client.db(EXPECTED_DB_NAME);

    if (db.databaseName === PROTECTED_DB_NAME) {
      throw new Error('Refusing to proceed: resolved to the protected database name.');
    }
    if (db.databaseName !== EXPECTED_DB_NAME) {
      throw new Error(`Refusing to proceed: expected database "${EXPECTED_DB_NAME}", got "${db.databaseName}".`);
    }
    console.log(`Connected. Database name (confirmed): ${db.databaseName}`);

    const docs = await db
      .collection('donationschemes')
      .find({}, { projection: { _id: 0, slug: 1, image: 1, status: 1 } })
      .sort({ slug: 1 })
      .toArray();

    console.log(`\nFound ${docs.length} documents in "donationschemes":\n`);
    let withImage = 0;
    let withoutImage = 0;
    for (const d of docs) {
      const hasUrl = !!d.image?.url;
      if (hasUrl) withImage += 1;
      else withoutImage += 1;
      console.log(`  ${String(d.slug).padEnd(22)} status=${String(d.status ?? '(unset)').padEnd(10)} image.url present: ${hasUrl ? 'YES' : 'no'}`);
    }

    console.log('\n--- Summary ---');
    console.log(`Total schemes: ${docs.length}`);
    console.log(`With image.url: ${withImage}`);
    console.log(`Without image.url: ${withoutImage}`);
  } finally {
    await client.close();
  }
}

main().catch((err) => {
  console.error('FAILED:', err.message);
  process.exitCode = 1;
});
