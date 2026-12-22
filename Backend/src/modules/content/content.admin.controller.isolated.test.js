// QA Bug 19 Stage 5D correction (Section 6) — genuinely isolated, zero-DB-
// connection verification that a REJECTED Save Draft / Publish / Restore
// Revision request never invokes a content mutation, a revision write, or
// an audit-log write. content.admin.controller.test.js's own Stage 5D block
// covers the same three operations at the HTTP level but could not be
// executed in this environment (setupTestEnv()'s ambient database
// connection is blocked under this engagement's standing safety rules).
// This file instead calls the real, unmodified exported controller
// functions directly (no Express server, no HTTP layer at all) and replaces
// only the Mongoose models' own query/write methods with `node:test`'s
// built-in `mock.method()` -- a standard part of `node:test` since Node 19,
// not a new dependency, and not a refactor of the controller: it works
// because the controller does a fresh property lookup on the imported model
// object at call time (`ContentModel.findOne(...)`), so replacing that
// property on the already-imported object is enough. `content.model.js`/
// `contentRevision.model.js`/`auditLog.model.js` only call `mongoose.model()`
// at import time (confirmed directly: no `mongoose.connect()` anywhere in
// any of them), so importing them, and even calling the real controller
// functions against fully mocked models, makes no network connection of any
// kind.
//
// Each mocked method is restored automatically at the end of its own test
// (via the test's own `t.mock` -- never the global `mock` import), so tests
// cannot leak state into one another.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ContentModel } from './content.model.js';
import { ContentRevisionModel } from './contentRevision.model.js';
import { AuditLogModel } from '../audit/auditLog.model.js';
import { ApiError } from '../../utils/apiResponse.js';
import { upsertDraftContent, publishContent, restoreRevision } from './content.admin.controller.js';

const MEDIA_TYPE = 'pages/media';

function fakeReq({ type, body = {}, revisionId } = {}) {
  return {
    query: {},
    body: { type, ...body, ...(revisionId !== undefined ? { revisionId } : {}) },
    user: { id: 'isolated-test-user', email: 'isolated-test@example.test' },
    ip: '127.0.0.1',
  };
}

function fakeRes() {
  let statusCode = null;
  let body = null;
  return {
    status(code) {
      statusCode = code;
      return { json: (b) => { body = b; } };
    },
    get statusCode() { return statusCode; },
    get body() { return body; },
  };
}

function fakeNext() {
  const calls = [];
  const next = (err) => calls.push(err);
  next.calls = calls;
  return next;
}

// Mimics a chainable Mongoose Query enough for this controller's own usage
// (`.lean()`, and `.sort().lean()` for the lastRevision lookup) -- never a
// real query, never touches any connection.
function fakeQuery(value) {
  const q = {
    lean: async () => value,
    sort: () => q,
    skip: () => q,
    select: () => q,
    find: () => q,
  };
  return q;
}

const INVALID_TESTIMONIALS = { TESTIMONIALS_FEATURED: [], TESTIMONIALS_ALL: [{ type: 'video' }] };
const VALID_TESTIMONIALS = { TESTIMONIALS_FEATURED: [], TESTIMONIALS_ALL: [{ type: 'text', quote: 'Real quote.' }] };

// --- Save Draft (upsertDraftContent) ---------------------------------------

test('isolated: upsertDraftContent REJECTS invalid testimonial content without ever calling findOneAndUpdate or writing an audit log', async (t) => {
  t.mock.method(ContentModel, 'findOne', () => fakeQuery(null));
  const findOneAndUpdate = t.mock.method(ContentModel, 'findOneAndUpdate', async () => {
    throw new Error('UNEXPECTED MUTATION: findOneAndUpdate must not be called for a rejected draft save');
  });
  const collectionUpdate = t.mock.method(ContentModel.collection, 'updateOne', async () => {
    throw new Error('UNEXPECTED MUTATION: ContentModel.collection.updateOne must not be called for a rejected draft save');
  });
  const auditCreate = t.mock.method(AuditLogModel, 'create', async () => {
    throw new Error('UNEXPECTED AUDIT WRITE: AuditLogModel.create must not be called for a rejected draft save');
  });

  const req = fakeReq({ type: MEDIA_TYPE, body: { data: INVALID_TESTIMONIALS } });
  const next = fakeNext();
  await upsertDraftContent(req, fakeRes(), next);

  assert.equal(findOneAndUpdate.mock.callCount(), 0);
  assert.equal(collectionUpdate.mock.callCount(), 0);
  assert.equal(auditCreate.mock.callCount(), 0);
  assert.equal(next.calls.length, 1);
  assert.ok(next.calls[0] instanceof ApiError);
  assert.equal(next.calls[0].status, 422);
  assert.match(next.calls[0].message, /a valid video URL is required/);
});

// CMS-001/CMS-002 (department access checkpoint): writes are now
// state-conditional raw collection updates (ContentModel.collection
// .updateOne), revision versions are reserved atomically
// (ContentModel.collection.findOneAndUpdate) and the revision row is written
// before the content changes. The intent of every test below is unchanged:
// a rejected request performs no mutation, revision write or audit write; an
// accepted one performs each exactly once.
function mockCollectionWrites(t, { updateOne, findOneAndUpdate } = {}) {
  return {
    updateOne: t.mock.method(ContentModel.collection, 'updateOne', updateOne || (async () => {
      throw new Error('UNEXPECTED MUTATION: ContentModel.collection.updateOne must not be called');
    })),
    findOneAndUpdate: t.mock.method(ContentModel.collection, 'findOneAndUpdate', findOneAndUpdate || (async () => {
      throw new Error('UNEXPECTED VERSION RESERVATION: ContentModel.collection.findOneAndUpdate must not be called');
    })),
  };
}

test('isolated: upsertDraftContent ACCEPTS valid testimonial content and genuinely performs the draft write + records an audit entry (proves the mocks/control-flow actually execute the real code)', async (t) => {
  const fakeDoc = { _id: 'content-1', type: MEDIA_TYPE, status: 'draft', data: null, draftData: VALID_TESTIMONIALS };
  let findOneCalls = 0;
  // Baseline lookup and the write loop's read see no document yet; the
  // final read after the write sees the created draft.
  t.mock.method(ContentModel, 'findOne', () => {
    findOneCalls += 1;
    return fakeQuery(findOneCalls <= 2 ? null : fakeDoc);
  });
  const writes = mockCollectionWrites(t, { updateOne: async () => ({ upsertedCount: 1, matchedCount: 0 }) });
  const auditCreate = t.mock.method(AuditLogModel, 'create', async () => ({}));

  const req = fakeReq({ type: MEDIA_TYPE, body: { data: VALID_TESTIMONIALS } });
  const res = fakeRes();
  const next = fakeNext();
  await upsertDraftContent(req, res, next);

  assert.equal(next.calls.length, 0, 'a valid request must never call next(err)');
  assert.equal(writes.updateOne.mock.callCount(), 1);
  assert.equal(auditCreate.mock.callCount(), 1);
  assert.equal(res.statusCode, 200);
  const { revision, ...doc } = res.body.data;
  assert.deepEqual(doc, fakeDoc);
  assert.match(revision, /^[0-9a-f]{64}$/);
});

// --- Publish ---------------------------------------------------------------

test('isolated: publishContent REJECTS invalid testimonial content without ever writing content, reserving a version, creating a revision, or writing an audit log', async (t) => {
  const fakeDoc = { _id: 'content-1', data: null, draftData: INVALID_TESTIMONIALS, status: 'draft' };
  t.mock.method(ContentModel, 'findOne', () => fakeQuery(fakeDoc));
  const writes = mockCollectionWrites(t);
  const revisionCreate = t.mock.method(ContentRevisionModel, 'create', async () => {
    throw new Error('UNEXPECTED REVISION WRITE: ContentRevisionModel.create must not be called for a rejected publish');
  });
  const auditCreate = t.mock.method(AuditLogModel, 'create', async () => {
    throw new Error('UNEXPECTED AUDIT WRITE: AuditLogModel.create must not be called for a rejected publish');
  });

  const req = fakeReq({ type: MEDIA_TYPE });
  const next = fakeNext();
  await publishContent(req, fakeRes(), next);

  assert.equal(writes.updateOne.mock.callCount(), 0);
  assert.equal(writes.findOneAndUpdate.mock.callCount(), 0);
  assert.equal(revisionCreate.mock.callCount(), 0);
  assert.equal(auditCreate.mock.callCount(), 0);
  assert.equal(next.calls.length, 1);
  assert.ok(next.calls[0] instanceof ApiError);
  assert.equal(next.calls[0].status, 422);
  assert.match(next.calls[0].message, /a valid video URL is required/);
});

test('isolated: publishContent ACCEPTS valid testimonial content and genuinely writes the content, creates a revision with a reserved version, and records an audit entry', async (t) => {
  const fakeDoc = { _id: 'content-1', data: null, draftData: VALID_TESTIMONIALS, status: 'draft' };
  t.mock.method(ContentModel, 'findOne', () => fakeQuery(fakeDoc));
  t.mock.method(ContentRevisionModel, 'findOne', () => fakeQuery(null));
  t.mock.method(ContentRevisionModel, 'find', () => fakeQuery([]));
  const writes = mockCollectionWrites(t, {
    findOneAndUpdate: async () => ({ _id: 'content-1', revisionCounter: 1 }),
    updateOne: async () => ({ matchedCount: 1, modifiedCount: 1 }),
  });
  const revisionCreate = t.mock.method(ContentRevisionModel, 'create', async (fields) => ({ _id: 'rev-new', ...fields }));
  // CMS-004: the revision is committed after the content write.
  const revisionCommit = t.mock.method(ContentRevisionModel, 'updateOne', async () => ({ matchedCount: 1 }));
  // RCV-002: after commit, the operation's evidence is released (no pending revision holds it).
  t.mock.method(ContentRevisionModel, 'distinct', async () => []);
  const auditCreate = t.mock.method(AuditLogModel, 'create', async () => ({}));

  const req = fakeReq({ type: MEDIA_TYPE });
  const res = fakeRes();
  const next = fakeNext();
  await publishContent(req, res, next);

  assert.equal(next.calls.length, 0, 'a valid request must never call next(err)');
  assert.equal(writes.findOneAndUpdate.mock.callCount(), 1, 'one version reservation');
  assert.equal(revisionCreate.mock.callCount(), 1);
  assert.equal(revisionCreate.mock.calls[0].arguments[0].version, 1);
  assert.equal(revisionCreate.mock.calls[0].arguments[0].state, 'pending', 'revision starts pending (CMS-004)');
  const operationId = revisionCreate.mock.calls[0].arguments[0].operationId;
  assert.match(operationId, /^[0-9a-f-]{36}$/);
  assert.equal(writes.updateOne.mock.callCount(), 2, 'one content write, then the evidence release');
  assert.equal(writes.updateOne.mock.calls[0].arguments[1].$push.recentOperationIds, operationId, 'content write carries the operation id');
  assert.deepEqual(writes.updateOne.mock.calls[0].arguments[0].fenceEpoch, { $in: [0, null] }, 'content write is bound to the captured fence epoch (RCV-005)');
  assert.deepEqual(writes.updateOne.mock.calls[1].arguments[1], { $pull: { recentOperationIds: { $in: [operationId] } } }, 'evidence released after commit (RCV-002)');
  assert.equal(revisionCommit.mock.callCount(), 1, 'revision committed once');
  assert.equal(revisionCommit.mock.calls[0].arguments[1].$set.state, 'committed');
  const [, update] = writes.updateOne.mock.calls[0].arguments;
  assert.equal(update.$set.status, 'published');
  assert.deepEqual(update.$set.data, VALID_TESTIMONIALS);
  assert.equal(update.$set.draftData, null);
  assert.equal(auditCreate.mock.callCount(), 1);
  assert.equal(res.statusCode, 200);
});

// --- Restore Revision --------------------------------------------------

test('isolated: restoreRevision REJECTS an invalid/incomplete historical revision (relative to the current published baseline) without ever writing content, reserving a version, creating a revision, or writing an audit log', async (t) => {
  const currentlyPublished = { TESTIMONIALS_FEATURED: [], TESTIMONIALS_ALL: [{ type: 'text', quote: 'Only this is live now.' }] };
  const fakeDoc = { _id: 'content-1', data: currentlyPublished, draftData: null, status: 'published' };
  const fakeRevision = { _id: 'rev-1', data: INVALID_TESTIMONIALS, version: 5 };

  t.mock.method(ContentRevisionModel, 'findOne', () => fakeQuery(fakeRevision));
  t.mock.method(ContentModel, 'findOne', () => fakeQuery(fakeDoc));
  const writes = mockCollectionWrites(t);
  const revisionCreate = t.mock.method(ContentRevisionModel, 'create', async () => {
    throw new Error('UNEXPECTED REVISION WRITE: ContentRevisionModel.create must not be called for a rejected restore');
  });
  const auditCreate = t.mock.method(AuditLogModel, 'create', async () => {
    throw new Error('UNEXPECTED AUDIT WRITE: AuditLogModel.create must not be called for a rejected restore');
  });

  const req = fakeReq({ type: MEDIA_TYPE, revisionId: 'rev-1' });
  const next = fakeNext();
  await restoreRevision(req, fakeRes(), next);

  assert.equal(writes.updateOne.mock.callCount(), 0);
  assert.equal(writes.findOneAndUpdate.mock.callCount(), 0);
  assert.equal(revisionCreate.mock.callCount(), 0);
  assert.equal(auditCreate.mock.callCount(), 0);
  assert.equal(next.calls.length, 1);
  assert.ok(next.calls[0] instanceof ApiError);
  assert.equal(next.calls[0].status, 422);
  assert.match(next.calls[0].message, /a valid video URL is required/);
  assert.equal(fakeDoc.status, 'published', 'the currently published doc must be left completely untouched');
});

test('isolated: restoreRevision ACCEPTS a historical revision whose item is unchanged from the current published baseline, and genuinely writes the content, creates a revision with a reserved version, and records an audit entry', async (t) => {
  const legacyVideo = { type: 'video', name: 'Historical Person', role: 'Nowhere' };
  const currentlyPublished = { TESTIMONIALS_FEATURED: [], TESTIMONIALS_ALL: [legacyVideo] };
  const fakeDoc = { _id: 'content-1', data: currentlyPublished, draftData: null, status: 'published' };
  const fakeRevision = { _id: 'rev-2', data: currentlyPublished, version: 3 };

  t.mock.method(ContentRevisionModel, 'findOne', () => fakeQuery(fakeRevision));
  t.mock.method(ContentModel, 'findOne', () => fakeQuery(fakeDoc));
  t.mock.method(ContentRevisionModel, 'find', () => fakeQuery([]));
  const writes = mockCollectionWrites(t, {
    findOneAndUpdate: async () => ({ _id: 'content-1', revisionCounter: 4 }),
    updateOne: async () => ({ matchedCount: 1, modifiedCount: 1 }),
  });
  const revisionCreate = t.mock.method(ContentRevisionModel, 'create', async (fields) => ({ _id: 'rev-new', ...fields }));
  const revisionCommit = t.mock.method(ContentRevisionModel, 'updateOne', async () => ({ matchedCount: 1 }));
  t.mock.method(ContentRevisionModel, 'distinct', async () => []);
  const auditCreate = t.mock.method(AuditLogModel, 'create', async () => ({}));

  const req = fakeReq({ type: MEDIA_TYPE, revisionId: 'rev-2' });
  const res = fakeRes();
  const next = fakeNext();
  await restoreRevision(req, res, next);

  assert.equal(next.calls.length, 0, 'a valid restore must never call next(err)');
  assert.equal(writes.updateOne.mock.callCount(), 2, 'one content write, then the evidence release');
  assert.ok(writes.updateOne.mock.calls[1].arguments[1].$pull, 'evidence released after commit (RCV-002)');
  assert.equal(revisionCreate.mock.callCount(), 1);
  assert.equal(revisionCreate.mock.calls[0].arguments[0].version, 4);
  assert.equal(revisionCreate.mock.calls[0].arguments[0].action, 'restore');
  assert.equal(revisionCreate.mock.calls[0].arguments[0].state, 'pending');
  assert.equal(revisionCommit.mock.callCount(), 1, 'restore revision committed once');
  assert.equal(auditCreate.mock.callCount(), 1);
  assert.equal(res.statusCode, 200);
});


// CMS-VAL-01: FAQ publish and restore validation.

const FAQ_TYPE = 'pages/faq';

// The controller now reads with findOne().lean() and writes through
// ContentModel.collection (version reservation, fenced content write,
// revision commit, evidence release). This maps those writes onto the
// FAQ tests' existing `doc.save` spy, so every assertion keeps its meaning:
// save() is called exactly when the content itself is written, and the
// written fields are applied to `doc`.
function faqDbMocks(t, doc) {
  t.mock.method(ContentModel, 'findOne', () => fakeQuery(doc));
  mockCollectionWrites(t, {
    findOneAndUpdate: async () => ({ _id: 'faq-content', revisionCounter: 7 }),
    updateOne: async (_filter, update) => {
      if (update && update.$set) {
        await doc.save();
        Object.assign(doc, update.$set);
      }
      return { matchedCount: 1, modifiedCount: 1 };
    },
  });
  t.mock.method(ContentRevisionModel, 'updateOne', async () => ({ matchedCount: 1 }));
  t.mock.method(ContentRevisionModel, 'distinct', async () => []);
}

function faqPayload(q, a, active = true) {
  return {
    FAQ_GROUPS: [{
      group: 'QA group',
      active: true,
      items: [{ q, a, active }]
    }]
  };
}

const faqInvalidCases = [
  ['empty question', '', 'Valid answer', /Question is required/],
  ['empty answer', 'Valid question', '', /Answer is required/],
  ['blank question', '   ', 'Valid answer', /Question is required/],
  ['blank answer', 'Valid question', '   ', /Answer is required/],
  ['null question', null, 'Valid answer', /Question is required/],
  ['numeric answer', 'Valid question', 123, /Answer is required/]
];

for (const [label, q, a, expected] of faqInvalidCases) {
  test(`CMS-VAL-01: publish rejects ${label} without writes`, async (t) => {
    const published = faqPayload('Existing question', 'Existing answer');
    const draft = faqPayload(q, a);
    const save = t.mock.fn(async () => {
      throw new Error('Unexpected content write');
    });

    const doc = {
      data: published,
      draftData: draft,
      status: 'published',
      save
    };

    faqDbMocks(t, doc);

    const revisionRead = t.mock.method(
      ContentRevisionModel, 'findOne', () => {
        throw new Error('Unexpected revision lookup');
      }
    );

    const revisionCreate = t.mock.method(
      ContentRevisionModel, 'create', async () => {
        throw new Error('Unexpected revision write');
      }
    );

    const auditCreate = t.mock.method(
      AuditLogModel, 'create', async () => {
        throw new Error('Unexpected audit write');
      }
    );

    const next = fakeNext();

    await publishContent(
      fakeReq({ type: FAQ_TYPE }),
      fakeRes(),
      next
    );

    assert.equal(next.calls.length, 1);
    assert.ok(next.calls[0] instanceof ApiError);
    assert.equal(next.calls[0].status, 422);
    assert.match(next.calls[0].message, expected);
    assert.equal(save.mock.callCount(), 0);
    assert.equal(revisionRead.mock.callCount(), 0);
    assert.equal(revisionCreate.mock.callCount(), 0);
    assert.equal(auditCreate.mock.callCount(), 0);
    assert.equal(doc.data, published);
    assert.equal(doc.draftData, draft);
    assert.equal(doc.status, 'published');
  });
}

test('CMS-VAL-01: incomplete FAQ draft can still be saved', async (t) => {
  const draft = faqPayload('', 'Draft answer');
  const doc = { type: FAQ_TYPE, draftData: draft };

  let findOneCalls = 0;
  t.mock.method(ContentModel, 'findOne', () => {
    findOneCalls += 1;
    return fakeQuery(findOneCalls <= 2 ? null : doc);
  });
  const { updateOne: update } = mockCollectionWrites(t, {
    updateOne: async () => ({ upsertedCount: 1, matchedCount: 0 }),
  });

  const audit = t.mock.method(
    AuditLogModel, 'create', async () => ({})
  );

  const next = fakeNext();
  const res = fakeRes();

  await upsertDraftContent(
    fakeReq({ type: FAQ_TYPE, body: { data: draft } }),
    res,
    next
  );

  assert.equal(next.calls.length, 0);
  assert.equal(update.mock.callCount(), 1);
  assert.equal(audit.mock.callCount(), 1);
  assert.equal(res.statusCode, 200);
});

const faqValidCases = [
  ['valid FAQ', faqPayload('Question', 'Answer')],
  ['inactive item', faqPayload('', '', false)],
  ['inactive group', {
    FAQ_GROUPS: [{
      group: 'Hidden group',
      active: false,
      items: [{ q: '', a: '', active: true }]
    }]
  }],
  ['empty FAQ list', { FAQ_GROUPS: [] }],
  ['legacy SEO-only content', { SEO: { title: 'FAQ' } }],
  ['legacy item without active flag', {
    FAQ_GROUPS: [{
      group: 'Legacy group',
      items: [{ q: 'Question', a: 'Answer' }]
    }]
  }]
];

for (const [label, data] of faqValidCases) {
  test(`CMS-VAL-01: publish accepts ${label}`, async (t) => {
    const save = t.mock.fn(async () => {});

    const doc = {
      data: null,
      draftData: data,
      status: 'draft',
      save
    };

    faqDbMocks(t, doc);
    t.mock.method(ContentRevisionModel, 'findOne', () => fakeQuery(null));
    t.mock.method(ContentRevisionModel, 'find', () => fakeQuery([]));

    const revision = t.mock.method(
      ContentRevisionModel, 'create', async (fields) => ({ _id: 'rev-new', ...fields })
    );

    const audit = t.mock.method(
      AuditLogModel, 'create', async () => ({})
    );

    const next = fakeNext();
    const res = fakeRes();

    await publishContent(
      fakeReq({ type: FAQ_TYPE }),
      res,
      next
    );

    assert.equal(next.calls.length, 0);
    assert.equal(save.mock.callCount(), 1);
    assert.equal(revision.mock.callCount(), 1);
    assert.equal(audit.mock.callCount(), 1);
    assert.equal(res.statusCode, 200);
    assert.equal(doc.status, 'published');
    assert.equal(doc.data, data);
    assert.equal(doc.draftData, null);
  });
}

test('CMS-VAL-01: invalid historical revision cannot be restored', async (t) => {
  const published = faqPayload('Existing question', 'Existing answer');
  const draft = faqPayload('Pending question', 'Pending answer');

  const save = t.mock.fn(async () => {
    throw new Error('Unexpected content write');
  });

  const doc = {
    data: published,
    draftData: draft,
    status: 'published',
    save
  };

  const oldRevision = {
    _id: 'faq-invalid-revision',
    version: 1,
    data: faqPayload('', 'Invalid historical answer')
  };

  faqDbMocks(t, doc);
  t.mock.method(ContentRevisionModel, 'findOne', () => fakeQuery(oldRevision));

  const revision = t.mock.method(
    ContentRevisionModel, 'create', async () => {
      throw new Error('Unexpected revision write');
    }
  );

  const audit = t.mock.method(
    AuditLogModel, 'create', async () => {
      throw new Error('Unexpected audit write');
    }
  );

  const next = fakeNext();

  await restoreRevision(
    fakeReq({ type: FAQ_TYPE, revisionId: oldRevision._id }),
    fakeRes(),
    next
  );

  assert.equal(next.calls.length, 1);
  assert.ok(next.calls[0] instanceof ApiError);
  assert.equal(next.calls[0].status, 422);
  assert.match(next.calls[0].message, /Question is required/);
  assert.equal(save.mock.callCount(), 0);
  assert.equal(revision.mock.callCount(), 0);
  assert.equal(audit.mock.callCount(), 0);
  assert.equal(doc.data, published);
  assert.equal(doc.draftData, draft);
  assert.equal(doc.status, 'published');
});

test('CMS-VAL-01: valid historical revision can be restored', async (t) => {
  const data = faqPayload('Historical question', 'Historical answer');
  const save = t.mock.fn(async () => {});

  const doc = {
    data: faqPayload('Current question', 'Current answer'),
    draftData: null,
    status: 'published',
    save
  };

  const oldRevision = {
    _id: 'faq-valid-revision',
    version: 2,
    data
  };

  faqDbMocks(t, doc);
  t.mock.method(ContentRevisionModel, 'findOne', () => fakeQuery(oldRevision));
  t.mock.method(ContentRevisionModel, 'find', () => fakeQuery([]));

  const revision = t.mock.method(
    ContentRevisionModel, 'create', async (fields) => ({ _id: 'rev-new', ...fields })
  );

  const audit = t.mock.method(
    AuditLogModel, 'create', async () => ({})
  );

  const next = fakeNext();
  const res = fakeRes();

  await restoreRevision(
    fakeReq({ type: FAQ_TYPE, revisionId: oldRevision._id }),
    res,
    next
  );

  assert.equal(next.calls.length, 0);
  assert.equal(save.mock.callCount(), 1);
  assert.equal(revision.mock.callCount(), 1);
  assert.equal(audit.mock.callCount(), 1);
  assert.equal(res.statusCode, 200);
  assert.equal(doc.data, data);
  assert.equal(doc.status, 'published');
});


// CMS-VAL-01 legacy compatibility: preserve unchanged published entries.

const legacyFaqData = {
  FAQ_GROUPS: [{
    group: 'Ways to Give',
    active: true,
    items: [{
      q: 'Can I set up a recurring donation?',
      a: '',
      active: true
    }]
  }]
};

const legacyCases = [
  ['unchanged legacy item', () => {}, true],

  ['unrelated SEO update', (data) => {
    data.SEO = { title: 'Updated FAQ' };
  }, true],

  ['add valid question', (data) => {
    data.FAQ_GROUPS[0].items.push({
      q: 'New question', a: 'New answer', active: true
    });
  }, true],

  ['duplicate incomplete legacy item', (data) => {
    data.FAQ_GROUPS[0].items.push(
      structuredClone(data.FAQ_GROUPS[0].items[0])
    );
  }, false],

  ['modify incomplete legacy question', (data) => {
    data.FAQ_GROUPS[0].items[0].q = 'Modified question';
  }, false],

  ['correct legacy answer', (data) => {
    data.FAQ_GROUPS[0].items[0].a = 'Synthetic test answer';
  }, true],

  ['add new incomplete question', (data) => {
    data.FAQ_GROUPS[0].items.push({
      q: 'New question', a: '', active: true
    });
  }, false],

  ['remove legacy item', (data) => {
    data.FAQ_GROUPS[0].items = [];
  }, true],

  ['deactivate legacy item', (data) => {
    data.FAQ_GROUPS[0].items[0].active = false;
  }, true],

  ['rename group containing incomplete item', (data) => {
    data.FAQ_GROUPS[0].group = 'Renamed group';
  }, false],

  ['modify incomplete item internal note', (data) => {
    data.FAQ_GROUPS[0].items[0].note = 'New note';
  }, false]
];

for (const [label, mutate, allowed] of legacyCases) {
  test(`CMS-VAL-01 legacy compatibility: ${label}`, async (t) => {
    const published = structuredClone(legacyFaqData);
    const draft = structuredClone(published);

    mutate(draft);

    const save = t.mock.fn(async () => {});
    const doc = {
      data: published,
      draftData: draft,
      status: 'published',
      save
    };

    faqDbMocks(t, doc);
    t.mock.method(ContentRevisionModel, 'findOne', () => fakeQuery(null));
    t.mock.method(ContentRevisionModel, 'find', () => fakeQuery([]));

    const revision = t.mock.method(
      ContentRevisionModel, 'create', async (fields) => ({ _id: 'rev-new', ...fields })
    );

    const audit = t.mock.method(
      AuditLogModel, 'create', async () => ({})
    );

    const next = fakeNext();
    const res = fakeRes();

    await publishContent(
      fakeReq({ type: FAQ_TYPE }),
      res,
      next
    );

    if (allowed) {
      assert.equal(next.calls.length, 0);
      assert.equal(res.statusCode, 200);
      assert.equal(save.mock.callCount(), 1);
      assert.equal(revision.mock.callCount(), 1);
      assert.equal(audit.mock.callCount(), 1);
      assert.deepEqual(doc.data, draft);
      assert.equal(doc.draftData, null);
    } else {
      assert.equal(next.calls.length, 1);
      assert.ok(next.calls[0] instanceof ApiError);
      assert.equal(next.calls[0].status, 422);
      assert.match(next.calls[0].message, /Answer is required/);
      assert.equal(save.mock.callCount(), 0);
      assert.equal(revision.mock.callCount(), 0);
      assert.equal(audit.mock.callCount(), 0);
      assert.equal(doc.data, published);
      assert.equal(doc.draftData, draft);
      assert.equal(doc.status, 'published');
    }
  });
}

const additionalFaqCases = [
  ['activate incomplete hidden item',
    faqPayload('Question', '', false),
    faqPayload('Question', '', true),
    /Answer is required/],

  ['remove existing valid answer',
    faqPayload('Question', 'Answer'),
    faqPayload('Question', ''),
    /Answer is required/],

  ['malformed FAQ groups',
    faqPayload('Question', 'Answer'),
    { FAQ_GROUPS: 'invalid' },
    /FAQ groups must be an array/],

  ['malformed FAQ group',
    faqPayload('Question', 'Answer'),
    { FAQ_GROUPS: [null] },
    /is malformed/],

  ['malformed FAQ items',
    faqPayload('Question', 'Answer'),
    { FAQ_GROUPS: [{ group: 'QA', items: 'invalid' }] },
    /items must be an array/],

  ['malformed FAQ item',
    faqPayload('Question', 'Answer'),
    { FAQ_GROUPS: [{ group: 'QA', items: [null] }] },
    /is malformed/]
];

for (const [label, published, draft, expected] of additionalFaqCases) {
  test(`CMS-VAL-01 legacy compatibility: ${label}`, async (t) => {
    const save = t.mock.fn(async () => {});
    const doc = {
      data: published,
      draftData: draft,
      status: 'published',
      save
    };

    faqDbMocks(t, doc);

    const revisionRead = t.mock.method(
      ContentRevisionModel, 'findOne', () => {
        throw new Error('Unexpected revision lookup');
      }
    );

    const revision = t.mock.method(
      ContentRevisionModel, 'create', async (fields) => ({ _id: 'rev-new', ...fields })
    );

    const audit = t.mock.method(
      AuditLogModel, 'create', async () => ({})
    );

    const next = fakeNext();

    await publishContent(
      fakeReq({ type: FAQ_TYPE }),
      fakeRes(),
      next
    );

    assert.equal(next.calls.length, 1);
    assert.ok(next.calls[0] instanceof ApiError);
    assert.equal(next.calls[0].status, 422);
    assert.match(next.calls[0].message, expected);
    assert.equal(save.mock.callCount(), 0);
    assert.equal(revisionRead.mock.callCount(), 0);
    assert.equal(revision.mock.callCount(), 0);
    assert.equal(audit.mock.callCount(), 0);
    assert.equal(doc.data, published);
    assert.equal(doc.draftData, draft);
  });
}

for (const allowed of [true, false]) {
  test(`CMS-VAL-01 legacy compatibility: restore ${allowed ? 'unchanged' : 'removed'} legacy item`, async (t) => {
    const historical = structuredClone(legacyFaqData);
    const published = allowed
      ? structuredClone(legacyFaqData)
      : faqPayload('Current question', 'Current answer');

    const save = t.mock.fn(async () => {});
    const doc = {
      data: published,
      draftData: null,
      status: 'published',
      save
    };

    const oldRevision = {
      _id: 'legacy-faq-revision',
      version: 1,
      data: historical
    };

    faqDbMocks(t, doc);
    t.mock.method(ContentRevisionModel, 'findOne', () => fakeQuery(oldRevision));
    t.mock.method(ContentRevisionModel, 'find', () => fakeQuery([]));

    const revision = t.mock.method(
      ContentRevisionModel, 'create', async (fields) => ({ _id: 'rev-new', ...fields })
    );

    const audit = t.mock.method(
      AuditLogModel, 'create', async () => ({})
    );

    const next = fakeNext();
    const res = fakeRes();

    await restoreRevision(
      fakeReq({ type: FAQ_TYPE, revisionId: oldRevision._id }),
      res,
      next
    );

    if (allowed) {
      assert.equal(next.calls.length, 0);
      assert.equal(res.statusCode, 200);
      assert.equal(save.mock.callCount(), 1);
      assert.equal(revision.mock.callCount(), 1);
      assert.equal(audit.mock.callCount(), 1);
      assert.deepEqual(doc.data, historical);
    } else {
      assert.equal(next.calls.length, 1);
      assert.ok(next.calls[0] instanceof ApiError);
      assert.equal(next.calls[0].status, 422);
      assert.match(next.calls[0].message, /Answer is required/);
      assert.equal(save.mock.callCount(), 0);
      assert.equal(revision.mock.callCount(), 0);
      assert.equal(audit.mock.callCount(), 0);
      assert.equal(doc.data, published);
    }
  });
}
