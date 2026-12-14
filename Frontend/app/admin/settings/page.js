'use client';

import { useEffect, useState } from 'react';
import { useAdminAuth } from '@/lib/AdminAuthContext';
import { RequireAdminAuth } from '@/components/admin/RequireAdminAuth';
import { SettingsForm } from '@/components/admin/settings/SettingsForm';
import { CacheEnginePanel } from '@/components/admin/settings/CacheEnginePanel';

function SettingsPageContent() {
  const { apiFetch } = useAdminAuth();
  const [settings, setSettings] = useState(null);
  const [loading, setLoading] = useState(true);
  // SET-01 review follow-up: the 15s request timeout already guaranteed
  // `loading` resolves instead of hanging forever, but there was no way to
  // recover from the resulting error short of a full page refresh. A
  // separate loadError (never conflated with a save error below) backs a
  // real "Retry" action that re-fetches in place, reusing the exact same
  // load path -- not just an error message with nothing to do about it.
  const [loadError, setLoadError] = useState(null);
  const [retryToken, setRetryToken] = useState(0);
  const [saveError, setSaveError] = useState(null);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState(null);

  useEffect(() => {
    setLoading(true);
    setLoadError(null);
    apiFetch('/admin/settings')
      .then(setSettings)
      .catch((err) => setLoadError(err.message))
      .finally(() => setLoading(false));
  }, [apiFetch, retryToken]);

  const handleSave = async (body) => {
    setSaving(true);
    setSaveError(null);
    setNotice(null);
    try {
      const updated = await apiFetch('/admin/settings', { method: 'PUT', body });
      setSettings(updated);
      setNotice('Settings saved.');
    } catch (err) {
      setSaveError(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mx-auto mt-10 max-w-[760px] px-4 pb-16">
      <h1 className="mb-4 font-sans text-h2 font-bold text-vyoma-blue">Settings</h1>
      <CacheEnginePanel />
      {loading && <p className="font-sans text-sm text-charcoal/60">Loading…</p>}
      {loadError && (
        <p className="mb-3 font-sans text-sm text-red-600">
          {loadError}{' '}
          <button
            type="button"
            onClick={() => setRetryToken((n) => n + 1)}
            className="font-bold underline"
          >
            Retry
          </button>
        </p>
      )}
      {saveError && <p className="mb-3 font-sans text-sm text-red-600">{saveError}</p>}
      {notice && <p className="mb-3 font-sans text-sm text-green-700">{notice}</p>}
      {!loading && settings && <SettingsForm initial={settings} onSave={handleSave} saving={saving} />}
    </div>
  );
}

export default function AdminSettingsPage() {
  return (
    <RequireAdminAuth>
      <SettingsPageContent />
    </RequireAdminAuth>
  );
}
