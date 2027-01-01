import { connectDb, disconnectDb } from '../src/config/db.js';
import { ContentModel } from '../src/modules/content/content.model.js';
import * as media from './seedData/media.js';
import * as joinUs from './seedData/joinUs.js';
import * as donate from './seedData/donate.js';
import * as ourWork from './seedData/ourWork.js';

// Idempotent targeted update for existing MongoDB databases: updates ONLY the
// parity-fixed keys for Events, Gallery, Newsletter, Volunteers, and
// Internships without overwriting custom IKS/What-Sanskrit/blog/admin edits.
async function main() {
  await connectDb();

  const mediaPatch = {
    'data.EVENT_CATEGORIES': media.EVENT_CATEGORIES,
    'data.PAST_EVENTS': media.PAST_EVENTS,
    'data.GALLERY_ALBUMS': media.GALLERY_ALBUMS,
    'data.GALLERY_VIDEOS': media.GALLERY_VIDEOS,
    'data.NEWSLETTER_LATEST': media.NEWSLETTER_LATEST,
    'data.NEWSLETTER_ARCHIVE': media.NEWSLETTER_ARCHIVE,
    'data.NEWSLETTER_SPECIAL': media.NEWSLETTER_SPECIAL,
  };

  for (const type of ['media', 'pages/media']) {
    const res = await ContentModel.updateOne({ type }, { $set: mediaPatch });
    console.log(`[sync] ${type}: matched=${res.matchedCount} modified=${res.modifiedCount}`);
  }

  const joinUsPatch = {
    'data.VOLUNTEER_CATEGORIES': joinUs.VOLUNTEER_CATEGORIES,
    'data.VOLUNTEER_FEATURED': joinUs.VOLUNTEER_FEATURED,
    'data.VOLUNTEER_OPENINGS': joinUs.VOLUNTEER_OPENINGS,
    'data.VOLUNTEER_STATS': joinUs.VOLUNTEER_STATS,
    'data.VOLUNTEER_STORIES': joinUs.VOLUNTEER_STORIES,
    'data.VOLUNTEER_DIRECTORY': joinUs.VOLUNTEER_DIRECTORY,
    'data.VOLUNTEER_APPLY_URL': joinUs.VOLUNTEER_APPLY_URL,
    'data.INTERNSHIP_OPENINGS': joinUs.INTERNSHIP_OPENINGS,
  };
  const joinRes = await ContentModel.updateOne({ type: 'pages/join-us' }, { $set: joinUsPatch });
  console.log(`[sync] pages/join-us: matched=${joinRes.matchedCount} modified=${joinRes.modifiedCount}`);

  const donateRes = await ContentModel.updateOne(
    { type: 'pages/donate' },
    { $set: { 'data.HERO': donate.HERO, 'data.OTHER_WAYS': donate.OTHER_WAYS } }
  );
  console.log(`[sync] pages/donate: matched=${donateRes.matchedCount} modified=${donateRes.modifiedCount}`);

  const workRes = await ContentModel.updateOne(
    { type: 'pages/our-work' },
    { $set: { 'data.SCHOOLS': ourWork.SCHOOLS } }
  );
  console.log(`[sync] pages/our-work: matched=${workRes.matchedCount} modified=${workRes.modifiedCount}`);

  await disconnectDb();
  process.exit(0);
}

main().catch((err) => {
  console.error('[sync] failed:', err);
  process.exit(1);
});
