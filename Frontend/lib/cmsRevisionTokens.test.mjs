// CMS-003: revision tokens and conflict handling in the real, unmodified
// useSectionEditor (department) and useContentEditor (core) hooks, rendered
// with the project's React harness and a mocked apiFetch (no network).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';

register('./testSupport/moduleAliasLoader.mjs', import.meta.url);

const { renderHook } = await import('./testSupport/reactTestEnv.mjs');
const { setApiFetchImpl, getApiFetchCalls, resetApiFetchMock } = await import('./testSupport/mockAdminAuth.mjs');
const { resetToastMock } = await import('./testSupport/mockToast.mjs');
const { useSectionEditor } = await import('./useSectionEditor.js');
const { useContentEditor } = await import('./useContentEditor.js');

const apiError = (status, code, fieldErrors) => Object.assign(new Error(code), { status, code, fieldErrors });
const writes = () => getApiFetchCalls().filter((c) => c.options?.method && c.options.method !== 'GET');

// --- Department section editor ------------------------------------------------------------------

function deptView(overrides = {}) {
  return {
    type: 'pages/about',
    status: 'published',
    data: { BOARD: ['b0'], COMMITTEE: ['c0'] },
    draftData: null,
    editableSections: ['BOARD', 'COMMITTEE'],
    approvalSections: [],
    baseRevision: 'tok-1',
    ...overrides,
  };
}

async function sectionSetup(router) {
  resetApiFetchMock();
  setApiFetchImpl(router);
  return renderHook(() => useSectionEditor('pages/about'));
}

test('department save sends only editable sections with baseRevision, then adopts the returned token', async () => {
  let serverToken = 'tok-1';
  const h = await sectionSetup(async (path, options) => {
    if (options?.method === 'PUT') {
      serverToken = 'tok-2';
      return deptView({ draftData: { ...options.body.data }, baseRevision: serverToken });
    }
    return deptView({ data: { BOARD: ['b0'], COMMITTEE: ['c0'], FOREIGN: 'other dept' }, baseRevision: serverToken });
  });
  await h.act(() => h.result.setSection('BOARD', ['b1']));
  await h.act(() => h.result.setSection('FOREIGN', 'tamper'));
  assert.equal(h.result.dirty, true);
  await h.act(() => h.result.save());
  const put = writes()[0];
  assert.deepEqual(put.options.body, { type: 'pages/about', data: { BOARD: ['b1'], COMMITTEE: ['c0'] }, baseRevision: 'tok-1' }, 'only own sections, old token');
  assert.equal(h.result.dirty, false);
  await h.act(() => h.result.setSection('COMMITTEE', ['c1']));
  await h.act(() => h.result.save());
  assert.equal(writes()[1].options.body.baseRevision, 'tok-2', 'the returned token replaces the old one');
});

test('a 409 conflict keeps the edits, loads the latest only for comparison, and never retries', async () => {
  const h = await sectionSetup(async (path, options) => {
    if (options?.method === 'PUT') throw apiError(409, 'CONTENT_CONFLICT', { baseRevision: 'tok-9' });
    return deptView({ data: { BOARD: ['someone-else'], COMMITTEE: ['c0'] }, baseRevision: 'tok-9' });
  });
  // initial load returned tok-9 too; simulate an edit made against an older token
  await h.act(() => h.result.setSection('BOARD', ['mine']));
  await h.act(() => h.result.save());
  assert.equal(writes().length, 1, 'no automatic retry');
  assert.deepEqual(h.result.draft.BOARD, ['mine'], 'edits kept');
  assert.equal(h.result.conflict.code, 'CONTENT_CONFLICT');
  assert.deepEqual(h.result.conflict.latest.data.BOARD, ['someone-else']);
  await h.act(() => h.result.keepMineAgainstLatest());
  assert.equal(h.result.conflict, null);
  assert.deepEqual(h.result.draft.BOARD, ['mine'], 'still the user\'s edits');
  assert.equal(writes().length, 1, 'adopting the token does not save by itself');
});

test('choosing the latest version discards local edits; 428 is handled like a conflict', async () => {
  const h = await sectionSetup(async (path, options) => {
    if (options?.method === 'PUT') throw apiError(428, 'PRECONDITION_REQUIRED');
    return deptView({ data: { BOARD: ['server'], COMMITTEE: ['c0'] }, baseRevision: 'tok-5' });
  });
  await h.act(() => h.result.setSection('BOARD', ['mine']));
  await h.act(() => h.result.save());
  assert.equal(h.result.conflict.code, 'PRECONDITION_REQUIRED');
  await h.act(() => h.result.takeLatest());
  assert.deepEqual(h.result.draft.BOARD, ['server']);
  assert.equal(h.result.conflict, null);
});

test('APPROVAL_REQUIRED is reported with edits kept; publishing with unsaved edits is refused locally', async () => {
  const h = await sectionSetup(async (path, options) => {
    if (options?.method === 'PUT') throw apiError(403, 'APPROVAL_REQUIRED');
    if (path.startsWith('/admin/content/publish')) return deptView();
    return deptView();
  });
  await h.act(() => h.result.setSection('BOARD', ['x']));
  await h.act(() => h.result.save());
  assert.equal(h.result.actionError.code, 'APPROVAL_REQUIRED');
  assert.equal(h.result.conflict, null);
  assert.deepEqual(h.result.draft.BOARD, ['x']);
  await h.act(() => h.result.publish());
  assert.equal(writes().filter((c) => c.path.startsWith('/admin/content/publish')).length, 0, 'publish not sent with unsaved edits');
  assert.match(h.result.actionError.message, /Save your changes/);
});

// --- Core editor ----------------------------------------------------------------------------------

function coreRouter({ revision = 'rev-1', pending = null, onPut, onRestore } = {}) {
  let current = revision;
  return async (path, options) => {
    const method = options?.method || 'GET';
    if (path.startsWith('/admin/content/revisions?')) return [];
    if (path.startsWith('/admin/content?')) return { data: { heading: 'H' }, draftData: null, revision: current, ...(pending ? { pendingDepartmentDrafts: pending } : {}) };
    if (path === '/admin/content' && method === 'PUT') {
      if (onPut) return onPut(options);
      current = `${current}+`;
      return { revision: current };
    }
    if (path.startsWith('/admin/content/publish')) return { ok: true };
    if (path.startsWith('/admin/content/revisions/restore')) return onRestore ? onRestore(options) : { ok: true };
    throw new Error(`unexpected ${method} ${path}`);
  };
}

async function coreSetup(router) {
  resetApiFetchMock();
  resetToastMock();
  setApiFetchImpl(router);
  return renderHook(() => useContentEditor('pages/about'));
}

test('core saves and publishes send the loaded token, and publish uses the token returned by its own save', async () => {
  const h = await coreSetup(coreRouter());
  await h.act(() => h.result.publish());
  const [put, publish] = writes();
  assert.equal(put.options.body.baseRevision, 'rev-1');
  assert.equal(publish.options.body.baseRevision, 'rev-1+', 'fresh token from the save');
});

test('a core 409 keeps the edits on screen, records the conflict and is never retried', async () => {
  const h = await coreSetup(coreRouter({ onPut: () => { throw apiError(409, 'DEPARTMENT_DRAFT_PENDING', { sections: ['BOARD'] }); } }));
  await h.act(() => h.result.setSectionValue('heading', 'Mine'));
  await h.act(() => h.result.saveDraft());
  assert.equal(writes().length, 1);
  assert.equal(h.result.draftValue.heading, 'Mine');
  assert.deepEqual(h.result.conflict, { code: 'DEPARTMENT_DRAFT_PENDING', message: 'DEPARTMENT_DRAFT_PENDING', sections: ['BOARD'] });
});

test('restore sends the exact reviewed confirmation token (never a boolean); a stale confirmation reloads for a fresh review', async () => {
  const pending = { sections: ['BOARD'], confirmationToken: 'confirm-abc' };
  let restoreBodies = [];
  const h = await coreSetup(
    coreRouter({
      pending,
      onRestore: (options) => {
        restoreBodies.push(options.body);
        throw apiError(409, 'DEPARTMENT_DRAFT_PENDING', { sections: ['BOARD'], confirmationToken: 'confirm-new' });
      },
    })
  );
  assert.deepEqual(h.result.pendingDepartmentDrafts, pending);
  const loadsBefore = getApiFetchCalls().filter((c) => c.path.startsWith('/admin/content?')).length;
  await h.act(() => h.result.restore({ _id: 'r1', version: 3 }, 'confirm-abc'));
  assert.equal(restoreBodies[0].discardPendingDepartmentDrafts, 'confirm-abc');
  assert.equal(typeof restoreBodies[0].discardPendingDepartmentDrafts, 'string');
  assert.equal(restoreBodies[0].baseRevision, 'rev-1');
  assert.ok(getApiFetchCalls().filter((c) => c.path.startsWith('/admin/content?')).length > loadsBefore, 'reloaded for a fresh review');
  restoreBodies = [];
  await h.act(() => h.result.restore({ _id: 'r1', version: 3 }, true));
  assert.equal('discardPendingDepartmentDrafts' in restoreBodies[0], false, 'a boolean is never sent');
});

test('a response without a token keeps the previous request contract (no baseRevision field)', async () => {
  const h = await coreSetup(async (path, options) => {
    if (path.startsWith('/admin/content/revisions?')) return [];
    if (path.startsWith('/admin/content?')) return { data: { heading: 'H' }, draftData: null };
    if (options?.method === 'PUT') return { ok: true };
    return { ok: true };
  });
  await h.act(() => h.result.saveDraft());
  assert.equal('baseRevision' in writes()[0].options.body, false);
});
