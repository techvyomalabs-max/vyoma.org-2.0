'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useAdminAuth } from '@/lib/AdminAuthContext';
import { hasPermission, changeRequestHref, CHANGE_REQUEST_UNAVAILABLE_MESSAGE } from '@/lib/adminAccess';
import { apiErrorMessage, humanizeKey } from '@/lib/departmentFormat';
import { StateBlock } from '@/components/admin/ui/StateBlock';
import { Card } from '@/components/admin/ui/Card';
import { DepartmentFrame, useDepartmentParam } from '@/components/admin/departments/DepartmentFrame';

// Department settings: GET /admin/settings returns only this role's readable
// fields. Social links (Marketing) are the only directly writable field;
// bank details, the finance contact and the contact inbox change only
// through an approved change request. The server enforces all of this.
const SOCIAL_KEYS = ['linkedin', 'x', 'youtube', 'instagram', 'facebook'];

function ReadOnlyValue({ value }) {
  if (value && typeof value === 'object') {
    return (
      <dl>
        {Object.entries(value).map(([k, v]) => (
          <div key={k} className="flex justify-between gap-3 border-b border-[var(--border-subtle)] py-1.5 last:border-0">
            <dt className="font-sans text-sm text-charcoal/75">{humanizeKey(k)}</dt>
            <dd className="font-sans text-sm font-medium text-charcoal">{v || '—'}</dd>
          </div>
        ))}
      </dl>
    );
  }
  return <p className="font-sans text-sm font-medium text-charcoal">{value || '—'}</p>;
}

function Settings() {
  const department = useDepartmentParam();
  const { apiFetch, profile } = useAdminAuth();
  const [settings, setSettings] = useState(null);
  const [links, setLinks] = useState({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState(null);
  const canWriteSocial = department === 'marketing' && hasPermission(profile, 'settings:marketing:write');
  // Approval link only with the effective change-request permission;
  // otherwise read-only guidance (the server enforces the same rule).
  const changeHref = changeRequestHref(profile, department, 'settings');

  useEffect(() => {
    apiFetch('/admin/settings')
      .then((s) => {
        setSettings(s);
        setLinks(s.socialLinks || {});
      })
      .catch((err) => setError(apiErrorMessage(err)))
      .finally(() => setLoading(false));
  }, [apiFetch]);

  const saveLinks = async (e) => {
    e.preventDefault();
    setSaving(true);
    setMessage(null);
    try {
      const socialLinks = Object.fromEntries(SOCIAL_KEYS.map((k) => [k, (links[k] || '').trim() || null]));
      const updated = await apiFetch('/admin/settings', { method: 'PUT', body: { socialLinks } });
      setSettings(updated);
      setLinks(updated.socialLinks || {});
      setMessage({ ok: true, text: 'Social links saved.' });
    } catch (err) {
      setMessage({ ok: false, text: apiErrorMessage(err) });
    } finally {
      setSaving(false);
    }
  };

  const approvalFields = Object.keys(settings || {}).filter((k) => k !== 'socialLinks');

  return (
    <StateBlock loading={loading} error={error} empty={settings && !Object.keys(settings).length} emptyMessage="Your role has no settings fields.">
      {settings && (
        <div className="flex flex-col gap-4">
          {approvalFields.map((key) => (
            <Card key={key} title={humanizeKey(key)}>
              <ReadOnlyValue value={settings[key]} />
              {changeHref ? (
                <p className="mt-3 font-sans text-xs text-charcoal/75">
                  Changes need Super Admin approval.{' '}
                  <Link href={changeHref} className="font-semibold text-vyoma-blue underline">
                    Request a change
                  </Link>
                </p>
              ) : (
                <p className="mt-3 font-sans text-xs text-charcoal/75">{CHANGE_REQUEST_UNAVAILABLE_MESSAGE.settings}</p>
              )}
            </Card>
          ))}
          {'socialLinks' in settings && (
            <Card title="Social links">
              <form onSubmit={saveLinks} className="flex flex-col gap-3">
                {SOCIAL_KEYS.map((key) => (
                  <label key={key} className="flex flex-col font-sans text-xs font-semibold text-charcoal/80">
                    {humanizeKey(key)}
                    <input
                      type="url"
                      inputMode="url"
                      placeholder="https://"
                      value={links[key] || ''}
                      readOnly={!canWriteSocial}
                      onChange={(e) => setLinks((l) => ({ ...l, [key]: e.target.value }))}
                      className="mt-1 rounded-md border border-[var(--border-subtle)] bg-white px-2.5 py-1.5 text-sm"
                    />
                  </label>
                ))}
                <p className="font-sans text-xs text-charcoal/70">Links must be https addresses on the platform&rsquo;s own domain.</p>
                {canWriteSocial && (
                  <button type="submit" disabled={saving} className="self-start rounded-lg bg-vyoma-blue px-4 py-2 font-sans text-sm font-semibold text-white disabled:opacity-60">
                    {saving ? 'Saving…' : 'Save social links'}
                  </button>
                )}
                {message && (
                  <p role={message.ok ? 'status' : 'alert'} className={`font-sans text-sm ${message.ok ? 'text-green-700' : 'text-admin-destructive'}`}>
                    {message.text}
                  </p>
                )}
              </form>
            </Card>
          )}
        </div>
      )}
    </StateBlock>
  );
}

export default function DepartmentSettingsPage() {
  return (
    <DepartmentFrame title="Settings" description="Settings your department can see. Sensitive fields change only through an approved change request.">
      <Settings />
    </DepartmentFrame>
  );
}
