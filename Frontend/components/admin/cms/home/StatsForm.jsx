'use client';

import { RepeatableList } from '@/components/admin/ui/RepeatableList';
import {
  DEFAULT_STATS_UPDATED_ON,
  currentFullDateLabel,
  currentMonthYearLabel,
  formatStatsUpdatedLabel,
} from '@/lib/homeStatsUpdated.mjs';
import { HomeTextGroups } from '@/components/admin/cms/home/HomeTextForm';

const inputClass =
  'w-full rounded-md border border-[var(--border-subtle)] px-2.5 py-1.5 font-sans text-sm text-charcoal';
const NEW_STAT = { value: '', label: '', active: true };

export function StatsForm({ value, onChange, data, onSectionChange }) {
  const rawUpdatedOn = data?.STATS_UPDATED_ON !== undefined ? data.STATS_UPDATED_ON : DEFAULT_STATS_UPDATED_ON;
  const previewLabel = formatStatsUpdatedLabel(rawUpdatedOn);

  const updateDateLabel = (nextVal) => {
    onSectionChange?.('STATS_UPDATED_ON', nextVal);
  };

  return (
    <div className="space-y-4">
      {/* Section heading texts (HOME_TEXT, Super Admin only). */}
      <HomeTextGroups value={data?.HOME_TEXT} onChange={(next) => onSectionChange?.('HOME_TEXT', next)} groups={['impact']} />

      <div className="rounded-xl border border-vyoma-blue/20 bg-sky-tint/50 p-4">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-sans text-sm font-bold text-vyoma-blue-deep">
              Transforming Sanskrit access at scale — Monthly Update Date
            </h3>
            <p className="font-sans text-xs text-charcoal/70">
              Shown in small text on the right side above &quot;Read full impact report&quot;. Edit the metrics below and
              update this label monthly, then click <strong>Save draft</strong> or <strong>Publish</strong>.
            </p>
            <p className="mt-1 font-sans text-xs text-charcoal/70">
              &quot;Transformed Individuals&quot; is updated automatically from Sanskrit From Home. The value entered
              here is shown only if that site cannot be reached.
            </p>
          </div>
          {previewLabel && (
            <span className="rounded-full border border-vyoma-blue/15 bg-white px-3 py-1 font-sans text-xs font-medium text-charcoal/80">
              Preview: {previewLabel}
            </span>
          )}
        </div>

        <div className="mt-2.5 flex flex-wrap items-center gap-2">
          <input
            type="text"
            value={rawUpdatedOn ?? ''}
            onChange={(e) => updateDateLabel(e.target.value)}
            placeholder="e.g. December 2026 or 31 Dec 2026"
            aria-label="Updated on date"
            className="w-64 rounded-md border border-[var(--border-subtle)] bg-white px-2.5 py-1.5 font-sans text-sm text-charcoal"
          />
          <button
            type="button"
            onClick={() => updateDateLabel(currentMonthYearLabel())}
            className="rounded-md border border-vyoma-blue/30 bg-white px-3 py-1.5 font-sans text-xs font-semibold text-vyoma-blue hover:bg-sky-mist"
          >
            Set Current Month
          </button>
          <button
            type="button"
            onClick={() => updateDateLabel(currentFullDateLabel())}
            className="rounded-md border border-vyoma-blue/30 bg-white px-3 py-1.5 font-sans text-xs font-semibold text-vyoma-blue hover:bg-sky-mist"
          >
            Set Today&apos;s Date
          </button>
        </div>
      </div>

      <RepeatableList
        items={value}
        onChange={onChange}
        newItemTemplate={NEW_STAT}
        addLabel="stat"
        itemLabel={(item, i) => `Stat ${i + 1}: ${item.label || 'New stat'}`}
        renderItem={(item, onItemChange) => (
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <input
              type="text"
              value={item.value}
              onChange={(e) => onItemChange({ ...item, value: e.target.value })}
              placeholder="Value (e.g. 124,193)"
              className={inputClass}
            />
            <input
              type="text"
              value={item.label}
              onChange={(e) => onItemChange({ ...item, label: e.target.value })}
              placeholder="Label"
              className={inputClass}
            />
          </div>
        )}
      />
    </div>
  );
}
