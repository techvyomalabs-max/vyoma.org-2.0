'use client';

import { humanizeKey } from '@/lib/departmentFormat';
import { fieldKind, isRequiredKey, emptyLike } from '@/lib/sectionFields';
import { ImageField } from '@/components/admin/ui/ImageField';
import { RichTextEditor } from '@/components/admin/cms/blog/RichTextEditor';

// Edits an existing CMS section value in place, preserving its structure
// (used for department sections without a dedicated existing editor):
//   - text / long text / rich text (where the stored value is HTML);
//   - images through the existing ImageField + media picker (authorised,
//     department-scoped media only), keeping the stored shape: an
//     { url, ... } object stays an object, a URL string stays a string;
//   - numbers, yes/no values;
//   - lists with add / remove / reorder (new items copy the shape of an
//     existing item); objects with one field per EXISTING key.
// Keys are never added, removed or renamed, so unknown fields survive.

const inputClass =
  'mt-1 w-full rounded-md border border-[var(--border-subtle)] bg-white px-2.5 py-1.5 font-sans text-sm text-charcoal focus-visible:outline focus-visible:outline-2 focus-visible:outline-vyoma-blue read-only:bg-sky-mist/30';

function Label({ htmlFor, label, required, children }) {
  return (
    <label htmlFor={htmlFor} className="block font-sans text-xs font-semibold text-charcoal/80">
      {label}
      {required && (
        <span className="ml-1 text-admin-destructive" aria-hidden="true">
          *
        </span>
      )}
      {required && <span className="sr-only"> (required)</span>}
      {children}
    </label>
  );
}

export function GenericValueEditor({ value, onChange, path = 'v', label, fieldKey, readOnly = false }) {
  const id = `field-${path.replace(/[^a-z0-9]+/gi, '-')}`;
  const kind = fieldKind(fieldKey, value);
  const required = isRequiredKey(fieldKey);
  const missing = required && typeof value === 'string' && !value.trim();

  switch (kind) {
    case 'image':
      return readOnly ? (
        <ReadOnlyImage label={label} url={value.url} />
      ) : (
        <ImageField label={label} value={value} onChange={(next) => onChange(next ?? { ...value, url: '' })} />
      );
    case 'imageUrl':
      return readOnly ? (
        <ReadOnlyImage label={label} url={value} />
      ) : (
        <ImageField label={label} value={value ? { url: value } : null} onChange={(next) => onChange(next?.url ?? '')} />
      );
    case 'richText':
      return readOnly ? (
        <div>
          <p className="font-sans text-xs font-semibold text-charcoal/80">{label}</p>
          <div className="mt-1 rounded-md border border-[var(--border-subtle)] bg-sky-mist/30 p-2 font-sans text-sm" aria-readonly="true">
            {value.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim() || '—'}
          </div>
        </div>
      ) : (
        <RichTextEditor label={label} value={value} onChange={onChange} />
      );
    case 'longText':
    case 'text': {
      const Control = kind === 'longText' ? 'textarea' : 'input';
      return (
        <Label htmlFor={id} label={label} required={required}>
          <Control
            id={id}
            {...(kind === 'text' ? { type: 'text' } : { rows: 4 })}
            value={value}
            readOnly={readOnly}
            required={required}
            aria-invalid={missing || undefined}
            aria-describedby={missing ? `${id}-error` : undefined}
            onChange={(e) => onChange(e.target.value)}
            className={inputClass}
          />
          {missing && !readOnly && (
            <span id={`${id}-error`} className="mt-1 block font-sans text-xs font-medium text-admin-destructive">
              {label} is required.
            </span>
          )}
        </Label>
      );
    }
    case 'number':
      return (
        <Label htmlFor={id} label={label}>
          <input id={id} type="number" value={value} readOnly={readOnly} onChange={(e) => onChange(e.target.value === '' ? 0 : Number(e.target.value))} className={inputClass} />
        </Label>
      );
    case 'boolean':
      return (
        <label htmlFor={id} className="flex items-center gap-2 font-sans text-sm text-charcoal">
          <input id={id} type="checkbox" checked={value} disabled={readOnly} onChange={(e) => onChange(e.target.checked)} />
          {label}
        </label>
      );
    case 'list':
      return <ListEditor value={value} onChange={onChange} path={path} label={label} fieldKey={fieldKey} readOnly={readOnly} />;
    case 'object':
      return (
        <fieldset className="flex flex-col gap-2">
          {label && <legend className="mb-1 font-sans text-xs font-bold uppercase tracking-wide text-charcoal/70">{label}</legend>}
          {Object.entries(value).map(([key, child]) => (
            <GenericValueEditor
              key={key}
              value={child}
              onChange={(next) => onChange({ ...value, [key]: next })}
              path={`${path}-${key}`}
              label={humanizeKey(key)}
              fieldKey={key}
              readOnly={readOnly}
            />
          ))}
        </fieldset>
      );
    default:
      // null / undefined: becomes text only on an explicit edit.
      return (
        <Label htmlFor={id} label={label}>
          <input id={id} type="text" value="" readOnly={readOnly} onChange={(e) => onChange(e.target.value)} placeholder="(empty)" className={inputClass} />
        </Label>
      );
  }
}

function ReadOnlyImage({ label, url }) {
  return (
    <div>
      <p className="font-sans text-xs font-semibold text-charcoal/80">{label}</p>
      {url ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={url} alt="" className="mt-1 h-20 w-32 rounded border border-[var(--border-subtle)] object-cover" />
      ) : (
        <p className="font-sans text-sm text-charcoal/70">No image.</p>
      )}
    </div>
  );
}

function ListEditor({ value, onChange, path, label, fieldKey, readOnly }) {
  const update = (index, next) => onChange(value.map((item, i) => (i === index ? next : item)));
  const move = (index, delta) => {
    const target = index + delta;
    if (target < 0 || target >= value.length) return;
    const copy = [...value];
    [copy[index], copy[target]] = [copy[target], copy[index]];
    onChange(copy);
  };
  const itemName = (item, index) => {
    const named = item && typeof item === 'object' && ['title', 'name', 'heading', 'label', 'question'].map((k) => item[k]).find((v) => typeof v === 'string' && v.trim());
    return named ? `${index + 1}. ${named}` : `Item ${index + 1}`;
  };
  const buttonClass = 'rounded border border-[var(--border-subtle)] bg-white px-2 py-0.5 font-sans text-xs focus-visible:outline focus-visible:outline-2 focus-visible:outline-vyoma-blue disabled:opacity-40';
  return (
    <fieldset className="rounded-md border border-[var(--border-subtle)] p-3">
      {label && <legend className="px-1 font-sans text-xs font-bold uppercase tracking-wide text-charcoal/70">{label}</legend>}
      {!value.length && <p className="font-sans text-sm text-charcoal/70">No items yet.</p>}
      <ol className="flex flex-col gap-3">
        {value.map((item, index) => (
          // eslint-disable-next-line react/no-array-index-key
          <li key={index} className="rounded-md border border-[var(--border-subtle)] bg-sky-mist/20 p-3">
            <GenericValueEditor value={item} onChange={(next) => update(index, next)} path={`${path}-${index}`} label={itemName(item, index)} fieldKey={fieldKey} readOnly={readOnly} />
            {!readOnly && (
              <div className="mt-2 flex flex-wrap gap-2">
                <button type="button" onClick={() => move(index, -1)} disabled={index === 0} className={buttonClass} aria-label={`Move ${itemName(item, index)} up`}>
                  ↑ Up
                </button>
                <button type="button" onClick={() => move(index, 1)} disabled={index === value.length - 1} className={buttonClass} aria-label={`Move ${itemName(item, index)} down`}>
                  ↓ Down
                </button>
                <button type="button" onClick={() => onChange(value.filter((_, i) => i !== index))} className={`${buttonClass} border-admin-destructive/40 text-admin-destructive`}>
                  Remove {itemName(item, index)}
                </button>
              </div>
            )}
          </li>
        ))}
      </ol>
      {!readOnly && (
        <button
          type="button"
          onClick={() => onChange([...value, value.length ? emptyLike(value[0]) : ''])}
          className="mt-3 rounded-md border border-vyoma-blue/40 px-3 py-1 font-sans text-xs font-semibold text-vyoma-blue hover:bg-soft-blue focus-visible:outline focus-visible:outline-2 focus-visible:outline-vyoma-blue"
        >
          Add item
        </button>
      )}
    </fieldset>
  );
}
