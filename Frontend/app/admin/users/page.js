'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useAdminAuth } from '@/lib/AdminAuthContext';
import { RequireAdminAuth } from '@/components/admin/RequireAdminAuth';
import { useToast } from '@/components/admin/ui/Toast';
import { Table } from '@/components/admin/ui/Table';
import { StateBlock } from '@/components/admin/ui/StateBlock';
import { Pagination } from '@/components/admin/ui/Pagination';
import { ConfirmDialog } from '@/components/admin/ui/ConfirmDialog';
import { PasswordInput } from '@/components/admin/PasswordInput';
import { ASSIGNABLE_ROLE_OPTIONS, EMPTY_NEW_USER, createUserRequest, roleLabel } from '@/lib/adminUserRoles';
import { canManageUsers, homePathFor } from '@/lib/adminAccess';
import { AccessDenied } from '@/components/admin/RouteAccessGate';

const inputClass = 'w-full rounded-md border border-[var(--border-subtle)] px-2.5 py-1.5 font-sans text-sm text-charcoal';
const LIMIT = 20;

function StatusBadge({ status }) {
  return (
    <span className={`rounded-pill px-2 py-0.5 font-sans text-xs font-semibold ${status === 'active' ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-700'}`}>
      {status}
    </span>
  );
}

// Super Admin only. The admin route gate (RouteAccessGate) refuses this page
// for every other role, and UsersAccess below repeats the check, so the list,
// search, Create Admin form and every /admin/users request exist only for a
// Super Admin. The backend restricts every endpoint to super_admin regardless.
function UsersContent() {
  const { user, apiFetchWithMeta, apiFetch } = useAdminAuth();
  const toast = useToast();
  const [users, setUsers] = useState(null);
  const [meta, setMeta] = useState({ page: 1, limit: LIMIT, total: 0 });
  const [error, setError] = useState(null);
  const [q, setQ] = useState('');
  const debounceRef = useRef(null);
  const [busyId, setBusyId] = useState(null);
  const [confirmAction, setConfirmAction] = useState(null); // { type: 'disable'|'enable', target } | null
  const [newUser, setNewUser] = useState({ ...EMPTY_NEW_USER });
  const [roleError, setRoleError] = useState(null);
  const [creating, setCreating] = useState(false);

  const load = useCallback(
    async (page = 1, query = q) => {
      try {
        const qs = new URLSearchParams({ page: String(page), limit: String(LIMIT) });
        if (query.trim()) qs.set('q', query.trim());
        const { data, meta: m } = await apiFetchWithMeta(`/admin/users?${qs.toString()}`);
        setUsers(data);
        setMeta(m);
        setError(null);
      } catch (err) {
        setError(err.message);
      }
    },
    [apiFetchWithMeta, q]
  );

  useEffect(() => {
    load(1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSearchChange = (value) => {
    setQ(value);
    clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => load(1, value), 300);
  };

  const handleCreate = async (e) => {
    e.preventDefault();
    // The selected role is required; Super Admin is never offered, and the
    // server refuses it (and any unsupported role) regardless.
    const { body, error: problem } = createUserRequest(newUser);
    if (problem) {
      setRoleError(problem);
      return;
    }
    setCreating(true);
    try {
      await apiFetch('/admin/users', { method: 'POST', body });
      toast.success(`${roleLabel(body.roleKey)} account created.`);
      setNewUser({ ...EMPTY_NEW_USER });
      setRoleError(null);
      load(meta.page);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setCreating(false);
    }
  };

  const runDisableEnable = async () => {
    const { type, target } = confirmAction;
    setConfirmAction(null);
    setBusyId(target.id);
    try {
      await apiFetch(`/admin/users/${target.id}/${type}`, { method: 'PATCH' });
      toast.success(type === 'disable' ? 'Account disabled.' : 'Account re-enabled.');
      load(meta.page);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="mx-auto mt-8 max-w-[900px] px-4 pb-16">
      <h1 className="mb-1 font-sans text-h2 font-bold text-vyoma-blue">Users</h1>
      <p className="mb-4 font-sans text-sm text-charcoal/60">
        Super Admin only. Passwords, MFA secrets, recovery codes, and session tokens are never shown here — the API
        never returns them.
      </p>

      <input
        type="text"
        value={q}
        onChange={(e) => handleSearchChange(e.target.value)}
        placeholder="Search by name or email…"
        className={`mb-4 max-w-sm ${inputClass}`}
      />

      <StateBlock loading={!users && !error} error={error} empty={users && !users.length} emptyMessage="No users found.">
        <Table
          columns={[
            { key: 'name', label: 'Name' },
            { key: 'email', label: 'Email' },
            { key: 'roleKey', label: 'Role', render: (u) => roleLabel(u.roleKey) },
            { key: 'status', label: 'Status', render: (u) => <StatusBadge status={u.status} /> },
            { key: 'mfaEnabled', label: 'MFA', render: (u) => (u.mfaEnabled ? 'Yes' : 'No') },
            { key: 'createdAt', label: 'Created', render: (u) => new Date(u.createdAt).toLocaleDateString() },
            { key: 'lastLoginAt', label: 'Last login', render: (u) => (u.lastLoginAt ? new Date(u.lastLoginAt).toLocaleDateString() : 'Never') },
            {
              key: 'actions',
              label: '',
              render: (u) => {
                const isSelf = u.id === user?.id;
                if (isSelf) return <span className="font-sans text-xs text-charcoal/40">(you)</span>;
                return u.status === 'active' ? (
                  <button
                    type="button"
                    disabled={busyId === u.id}
                    onClick={() => setConfirmAction({ type: 'disable', target: u })}
                    className="rounded-md border border-red-300 px-2.5 py-1 font-sans text-xs font-semibold text-red-600 disabled:opacity-60"
                  >
                    Disable
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={busyId === u.id}
                    onClick={() => setConfirmAction({ type: 'enable', target: u })}
                    className="rounded-md border border-green-600 px-2.5 py-1 font-sans text-xs font-semibold text-green-700 disabled:opacity-60"
                  >
                    Enable
                  </button>
                );
              },
            },
          ]}
          rows={users || []}
          rowKey={(u) => u.id}
        />
        <Pagination page={meta.page} limit={meta.limit} total={meta.total} onPageChange={(p) => load(p)} />
      </StateBlock>

      <form onSubmit={handleCreate} className="mt-6 rounded-md border border-vyoma-blue p-4">
        <h2 className="mb-3 font-sans text-sm font-bold text-vyoma-blue">Create Admin</h2>
        <p className="mb-3 font-sans text-xs text-charcoal/60">
          Creates an administrator account with the selected role. Super Admin accounts are not created from this form.
        </p>
        <div className="mb-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          <input
            type="text"
            value={newUser.name}
            onChange={(e) => setNewUser((s) => ({ ...s, name: e.target.value }))}
            placeholder="Name"
            required
            className={inputClass}
          />
          <input
            type="email"
            value={newUser.email}
            onChange={(e) => setNewUser((s) => ({ ...s, email: e.target.value }))}
            placeholder="Email"
            required
            className={inputClass}
          />
          <PasswordInput
            autoComplete="new-password"
            value={newUser.password}
            onChange={(e) => setNewUser((s) => ({ ...s, password: e.target.value }))}
            placeholder="Password (min 10 characters)"
            required
            minLength={10}
            className={inputClass}
          />
          <div>
            <label htmlFor="new-user-role" className="sr-only">
              Role
            </label>
            <select
              id="new-user-role"
              name="roleKey"
              value={newUser.roleKey}
              onChange={(e) => {
                const roleKey = e.target.value;
                setNewUser((s) => ({ ...s, roleKey }));
                setRoleError(null);
              }}
              required
              aria-required="true"
              aria-invalid={roleError ? 'true' : 'false'}
              aria-describedby={roleError ? 'new-user-role-error' : undefined}
              className={`${inputClass} bg-white`}
            >
              <option value="" disabled>
                Select Role
              </option>
              {ASSIGNABLE_ROLE_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
            {roleError && (
              <p id="new-user-role-error" role="alert" className="mt-1 font-sans text-xs text-red-600">
                {roleError}
              </p>
            )}
          </div>
        </div>
        <button type="submit" disabled={creating} className="rounded-md bg-vyoma-blue px-4 py-2 font-sans text-sm font-semibold text-white disabled:opacity-60">
          {creating ? 'Creating…' : 'Create Admin'}
        </button>
      </form>

      <ConfirmDialog
        open={!!confirmAction}
        title={confirmAction?.type === 'disable' ? `Disable ${confirmAction.target.name}?` : `Re-enable ${confirmAction?.target.name}?`}
        message={
          confirmAction?.type === 'disable'
            ? 'This immediately revokes their access, including any session already in progress.'
            : 'They will be able to sign in again with their existing password.'
        }
        confirmLabel={confirmAction?.type === 'disable' ? 'Disable' : 'Enable'}
        danger={confirmAction?.type === 'disable'}
        onConfirm={runDisableEnable}
        onCancel={() => setConfirmAction(null)}
      />
    </div>
  );
}

// Mounts the user management screen (and so its API requests) only once the
// current session's access profile confirms Super Admin.
function UsersAccess() {
  const { profile, profileStatus } = useAdminAuth();
  if (profileStatus !== 'ready' || !profile) {
    return (
      <div className="px-8 py-16 text-center font-sans text-sm text-charcoal/75" aria-busy="true">
        Checking your access…
      </div>
    );
  }
  if (!canManageUsers(profile)) return <AccessDenied homeHref={homePathFor(profile)} />;
  return <UsersContent />;
}

export default function UsersPage() {
  return (
    <RequireAdminAuth>
      <UsersAccess />
    </RequireAdminAuth>
  );
}
