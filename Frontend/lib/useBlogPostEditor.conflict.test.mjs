// Concurrent-editing behaviour of the real, unmodified useBlogPostEditor
// hook: revision tokens are sent and adopted, and a 409 conflict never
// discards the edits on screen. Same harness and mocks as
// useBlogPostEditor.test.mjs; no network or database is touched.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';

register('./testSupport/moduleAliasLoader.mjs', import.meta.url);

const { renderHook } = await import('./testSupport/reactTestEnv.mjs');
const { setApiFetchImpl, getApiFetchCalls, resetApiFetchMock } = await import('./testSupport/mockAdminAuth.mjs');
const { getToastCalls, resetToastMock } = await import('./testSupport/mockToast.mjs');
const { useBlogPostEditor } = await import('./useBlogPostEditor.js');

const POST_ID = '507f1f77bcf86cd799439011';
const BASE = `/admin/blog/${POST_ID}`;

const apiError = (status, code, message, fieldErrors) => Object.assign(new Error(message || code), { status, code, fieldErrors });
const writes = () => getApiFetchCalls().filter((c) => c.options?.method && c.options.method !== 'GET');
const lastWrite = () => writes().at(-1);

// A small in-memory server: every write bumps the token, and a write with a
// stale baseRevision is refused with 409 exactly like the backend.
function fakeServer({ draftData = { title: 'Server title', body: '<p>Server</p>' }, status = 'draft' } = {}) {
  const state = { token: 1, draftData, data: null, status, slug: 'post', publishedAt: null, revisions: [] };
  const view = () => ({ _id: POST_ID, slug: state.slug, status: state.status, data: state.data, draftData: state.draftData, publishedAt: state.publishedAt, revision: `tok-${state.token}` });
  const checkToken = (body) => {
    if (body?.baseRevision !== undefined && body.baseRevision !== `tok-${state.token}`) {
      throw apiError(409, 'CONTENT_CONFLICT', 'This post was changed since you loaded it. Reload and re-apply your edits.', { revision: `tok-${state.token}` });
    }
  };
  const handler = async (path, options) => {
    const method = options?.method || 'GET';
    if (path === `${BASE}/revisions` && method === 'GET') return state.revisions;
    if (path === BASE && method === 'GET') return view();
    checkToken(options?.body);
    if (path === BASE && method === 'PUT') {
      const { baseRevision, ...patch } = options.body;
      state.draftData = { ...(state.draftData || {}), ...patch };
    } else if (path === `${BASE}/publish`) {
      state.data = state.draftData;
      state.draftData = null;
      state.status = 'published';
    } else if (path === `${BASE}/unpublish`) {
      state.status = 'draft';
    } else if (path === `${BASE}/slug`) {
      state.slug = options.body.slug;
    } else if (path === `${BASE}/revisions/restore`) {
      state.status = 'published';
    } else {
      throw new Error(`unexpected apiFetch call in test: ${method} ${path}`);
    }
    state.token += 1;
    return view();
  };
  // Someone else edits the post on the server.
  const externalEdit = (patch) => {
    state.draftData = { ...(state.draftData || {}), ...patch };
    state.token += 1;
  };
  return { state, handler, externalEdit };
}

async function setup(server) {
  resetApiFetchMock();
  resetToastMock();
  setApiFetchImpl(server.handler);
  return renderHook(() => useBlogPostEditor(POST_ID));
}

test('a save sends the loaded token and the next save sends the token the server returned', async () => {
  const server = fakeServer();
  const h = await setup(server);
  await h.act(() => h.result.setFieldValue('title', 'First'));
  await h.act(() => h.result.saveDraft());
  assert.equal(writes()[0].options.body.baseRevision, 'tok-1');
  await h.act(() => h.result.setFieldValue('title', 'Second'));
  await h.act(() => h.result.saveDraft());
  assert.equal(writes()[1].options.body.baseRevision, 'tok-2');
  assert.equal(server.state.draftData.title, 'Second');
});

test('a 409 conflict keeps every unsaved edit on screen, never retries, and reports what changed', async () => {
  const server = fakeServer();
  const h = await setup(server);
  await h.act(() => h.result.setFieldValue('title', 'My title'));
  await h.act(() => h.result.setFieldValue('body', '<p>My long body</p>'));
  server.externalEdit({ body: '<p>Someone else</p>' });

  await h.act(() => h.result.saveDraft());

  assert.equal(writes().length, 1, 'no automatic retry');
  assert.equal(h.result.draftValue.title, 'My title', 'edits kept');
  assert.equal(h.result.draftValue.body, '<p>My long body</p>', 'edits kept');
  assert.equal(h.result.conflict.code, 'CONTENT_CONFLICT');
  assert.deepEqual(h.result.conflict.changedFields, ['body']);
  assert.equal(h.result.unsavedEdits, true);
  assert.equal(server.state.draftData.body, '<p>Someone else</p>', 'the other edit is untouched');
  assert.deepEqual(getToastCalls().at(-1), { type: 'error', message: 'This post was changed since you loaded it. Reload and re-apply your edits.' });
  assert.match(h.result.editsText(), /My long body/, 'the edits can be copied as text');
});

test('keeping my edits adopts the latest token without saving; the next save then succeeds deliberately', async () => {
  const server = fakeServer();
  const h = await setup(server);
  await h.act(() => h.result.setFieldValue('body', '<p>Mine</p>'));
  server.externalEdit({ body: '<p>Theirs</p>' });
  await h.act(() => h.result.saveDraft());
  const writesBefore = writes().length;

  await h.act(() => h.result.keepEditsAgainstLatest());
  assert.equal(h.result.conflict, null);
  assert.equal(h.result.draftValue.body, '<p>Mine</p>', 'still the user\'s edits');
  assert.equal(writes().length, writesBefore, 'adopting the token does not save by itself');
  assert.equal(h.result.unsavedEdits, true);

  await h.act(() => h.result.saveDraft());
  assert.equal(lastWrite().options.body.baseRevision, 'tok-2', 'the next save carries the latest token');
  assert.equal(server.state.draftData.body, '<p>Mine</p>');
  assert.equal(h.result.conflict, null);
});

test('discarding my edits loads the latest version', async () => {
  const server = fakeServer();
  const h = await setup(server);
  await h.act(() => h.result.setFieldValue('body', '<p>Mine</p>'));
  server.externalEdit({ body: '<p>Theirs</p>' });
  await h.act(() => h.result.saveDraft());
  await h.act(() => h.result.reloadLatest());
  assert.equal(h.result.conflict, null);
  assert.equal(h.result.draftValue.body, '<p>Theirs</p>');
  assert.equal(h.result.unsavedEdits, false);
});

test('publish saves with the loaded token, then publishes with the token that save returned', async () => {
  const server = fakeServer();
  const h = await setup(server);
  await h.act(() => h.result.setFieldValue('body', '<p>Ready</p>'));
  await h.act(() => h.result.publish());
  const [put, pub] = writes();
  assert.equal(put.options.body.baseRevision, 'tok-1');
  assert.deepEqual(pub.options.body, { baseRevision: 'tok-2' });
  assert.equal(server.state.status, 'published');
  assert.equal(server.state.data.body, '<p>Ready</p>');
});

test('a publish refused as stale keeps the edits and publishes nothing', async () => {
  const server = fakeServer();
  const h = await setup(server);
  await h.act(() => h.result.setFieldValue('body', '<p>Mine</p>'));
  server.externalEdit({ title: 'Theirs' });
  await h.act(() => h.result.publish());
  assert.equal(writes().length, 1, 'only the refused draft save; the publish was never sent');
  assert.equal(server.state.status, 'draft');
  assert.equal(h.result.draftValue.body, '<p>Mine</p>');
  assert.deepEqual(h.result.conflict.changedFields, ['title']);
});

test('unpublish and slug change send the token and keep unsaved edits on screen', async () => {
  const server = fakeServer({ status: 'published' });
  const h = await setup(server);
  await h.act(() => h.result.setFieldValue('excerpt', 'Unsaved excerpt'));
  await h.act(() => h.result.unpublish());
  assert.deepEqual(lastWrite().options.body, { baseRevision: 'tok-1' });
  assert.equal(h.result.doc.status, 'draft');
  assert.equal(h.result.draftValue.excerpt, 'Unsaved excerpt', 'unpublish keeps unsaved edits');

  await h.act(() => h.result.changeSlug('new-slug'));
  assert.deepEqual(lastWrite().options.body, { slug: 'new-slug', baseRevision: 'tok-2' });
  assert.equal(h.result.doc.slug, 'new-slug');
  assert.equal(h.result.draftValue.excerpt, 'Unsaved excerpt', 'slug change keeps unsaved edits');
});

test('restore sends the token and a stale restore keeps the edits', async () => {
  const server = fakeServer({ status: 'published' });
  const h = await setup(server);
  await h.act(() => h.result.setFieldValue('body', '<p>Mine</p>'));
  server.externalEdit({ body: '<p>Theirs</p>' });
  await h.act(() => h.result.restore({ _id: 'rev-1', version: 1 }));
  assert.deepEqual(lastWrite().options.body, { revisionId: 'rev-1', baseRevision: 'tok-1' });
  assert.equal(h.result.conflict.code, 'CONTENT_CONFLICT');
  assert.equal(h.result.draftValue.body, '<p>Mine</p>');
});

test('other 409s (structural-content guard) are not treated as revision conflicts', async () => {
  const server = fakeServer();
  const h = await setup(server);
  setApiFetchImpl(async (path, options) => {
    if (path === BASE && options?.method === 'PUT') throw apiError(409, 'STRUCTURAL_CONTENT_LOSS', 'This save would remove existing content.');
    return server.handler(path, options);
  });
  await h.act(() => h.result.setFieldValue('body', '<p>x</p>'));
  await h.act(() => h.result.saveDraft());
  assert.equal(h.result.conflict, null);
  assert.equal(h.result.draftValue.body, '<p>x</p>');
  assert.deepEqual(getToastCalls().at(-1), { type: 'error', message: 'This save would remove existing content.' });
});

test('a conflict whose latest version cannot be fetched still keeps the edits', async () => {
  const server = fakeServer();
  const h = await setup(server);
  await h.act(() => h.result.setFieldValue('body', '<p>Mine</p>'));
  server.externalEdit({ body: '<p>Theirs</p>' });
  setApiFetchImpl(async (path, options) => {
    if ((options?.method || 'GET') === 'GET') throw new Error('offline');
    return server.handler(path, options);
  });
  await h.act(() => h.result.saveDraft());
  assert.equal(h.result.conflict.code, 'CONTENT_CONFLICT');
  assert.deepEqual(h.result.conflict.changedFields, []);
  assert.equal(h.result.draftValue.body, '<p>Mine</p>');
});

// A department (Blog Editor) session: the backend refuses any editor write
// sent without a token with 428 PRECONDITION_REQUIRED. Here the first read
// returns no token, so the save goes out without one.
function requireTokenServer(server) {
  let reads = 0;
  return async (path, options) => {
    const method = options?.method || 'GET';
    if (path === BASE && method === 'GET') {
      reads += 1;
      const view = await server.handler(path, options);
      if (reads === 1) delete view.revision;
      return view;
    }
    if (method !== 'GET' && options?.body?.baseRevision === undefined) {
      throw apiError(428, 'PRECONDITION_REQUIRED', 'baseRevision (from the last read) is required. Reload the post and try again.');
    }
    return server.handler(path, options);
  };
}

test('a 428 missing-token refusal keeps every unsaved edit, never retries, and shows the message', async () => {
  const server = fakeServer();
  resetApiFetchMock();
  resetToastMock();
  setApiFetchImpl(requireTokenServer(server));
  const h = await renderHook(() => useBlogPostEditor(POST_ID));
  await h.act(() => h.result.setFieldValue('body', '<p>Unsaved work</p>'));

  await h.act(() => h.result.saveDraft());

  assert.equal(writes().length, 1, 'no automatic retry');
  assert.equal(writes()[0].options.body.baseRevision, undefined);
  assert.equal(h.result.draftValue.body, '<p>Unsaved work</p>', 'edits kept');
  assert.equal(h.result.unsavedEdits, true);
  assert.equal(h.result.conflict.code, 'PRECONDITION_REQUIRED');
  assert.equal(h.result.conflict.latestRevision, 'tok-1', 'the latest token was fetched for comparison');
  assert.equal(server.state.draftData.body, '<p>Server</p>', 'nothing was written');
  assert.deepEqual(getToastCalls().at(-1), { type: 'error', message: 'baseRevision (from the last read) is required. Reload the post and try again.' });

  await h.act(() => h.result.keepEditsAgainstLatest());
  assert.equal(h.result.conflict, null);
  assert.equal(h.result.draftValue.body, '<p>Unsaved work</p>', 'still the user\'s edits');
  await h.act(() => h.result.saveDraft());
  assert.equal(lastWrite().options.body.baseRevision, 'tok-1', 'the next save carries the adopted token');
  assert.equal(server.state.draftData.body, '<p>Unsaved work</p>');
});

test('a 428 on publish, unpublish, restore or slug change keeps the edits and writes nothing', async () => {
  for (const action of ['publish', 'unpublish', 'restore', 'changeSlug']) {
    const server = fakeServer({ status: 'published' });
    resetApiFetchMock();
    resetToastMock();
    setApiFetchImpl(requireTokenServer(server));
    // eslint-disable-next-line no-await-in-loop
    const h = await renderHook(() => useBlogPostEditor(POST_ID));
    // eslint-disable-next-line no-await-in-loop
    await h.act(() => h.result.setFieldValue('excerpt', 'Unsaved excerpt'));
    const before = JSON.stringify(server.state);
    // eslint-disable-next-line no-await-in-loop
    await h.act(() => {
      if (action === 'restore') return h.result.restore({ _id: 'rev-1', version: 1 });
      if (action === 'changeSlug') return h.result.changeSlug('other-slug');
      return h.result[action]();
    });
    assert.equal(h.result.conflict?.code, 'PRECONDITION_REQUIRED', action);
    assert.equal(h.result.draftValue.excerpt, 'Unsaved excerpt', `${action} keeps the edits`);
    assert.equal(JSON.stringify(server.state), before, `${action} wrote nothing`);
  }
});

test('a newly created post: the editor adopts the token from its first read and sends it on the first save', async () => {
  const server = fakeServer({ draftData: { title: 'New post', excerpt: '', body: '' } });
  const h = await setup(server);
  await h.act(() => h.result.setFieldValue('body', '<p>First words</p>'));
  await h.act(() => h.result.saveDraft());
  assert.equal(writes().length, 1);
  assert.equal(writes()[0].options.body.baseRevision, 'tok-1');
  assert.equal(server.state.draftData.body, '<p>First words</p>');
  assert.equal(h.result.conflict, null);
});
