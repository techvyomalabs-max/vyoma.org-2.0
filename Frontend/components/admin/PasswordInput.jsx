'use client';

import { useState } from 'react';

// FP-02 — shared password field with a show/hide toggle, used by every
// admin password input (login, create-admin, reset-password's two fields).
// Hand-rolled inline SVG icons, same convention as every other icon in this
// codebase (no icon package is used anywhere here — see e.g. the checkmark
// icon in ContactPageForm.jsx/ContactForm.jsx/CSRProjectsBoard.jsx).
//
// Forwards every prop it doesn't use itself straight onto the real
// <input> (value, onChange, name, id, placeholder, required, minLength,
// autoComplete, aria-invalid, ...) -- this component only ever adds
// `type` and extra right-padding for the toggle button, never changes the
// field's own value/validation/submit behavior.
function EyeIcon(props) {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}>
      <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8Z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  );
}

function EyeOffIcon(props) {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}>
      <path d="M9.9 4.24A10.94 10.94 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-3.24 2.86A10.94 10.94 0 0 1 12 20c-7 0-11-8-11-8a18.5 18.5 0 0 1 4.22-5.66M9.88 9.88a3 3 0 1 0 4.24 4.24" />
      <path d="M1 1l22 22" />
    </svg>
  );
}

export function PasswordInput({ className = '', ...inputProps }) {
  const [visible, setVisible] = useState(false);

  return (
    <div className="relative">
      <input
        {...inputProps}
        type={visible ? 'text' : 'password'}
        className={`${className} pr-10`}
      />
      <button
        type="button"
        onClick={() => setVisible((v) => !v)}
        aria-label={visible ? 'Hide password' : 'Show password'}
        aria-pressed={visible}
        className="absolute right-2.5 top-1/2 -translate-y-1/2 flex h-6 w-6 items-center justify-center text-charcoal/60 transition-colors duration-[var(--duration-fast)] ease-[var(--ease-standard)] hover:text-charcoal focus-visible:outline focus-visible:outline-2 focus-visible:outline-vyoma-blue"
      >
        {visible ? <EyeOffIcon /> : <EyeIcon />}
      </button>
      {/* FP-03 — Edge injects its OWN native reveal/clear icon inside any
          <input type="password">, stacking a second icon on top of our
          custom one. This is the actual, confirmed cause of the reported
          duplicate (-ms-reveal is Edge/EdgeHTML-specific; Chrome has no
          equivalent native reveal icon by default, so nothing is needed for
          Chrome here). styled-jsx scopes this rule to only the <input> this
          component itself renders (Next.js's built-in CSS-in-JS, not a new
          dependency) -- it can never reach a password field anywhere else
          in the app, so this is not a global "disable browser password
          controls" change.
          Deliberately NOT suppressing ::-webkit-credentials-auto-fill-button
          (Chrome's saved-credential/password-manager suggestion icon): it
          is unrelated to the Edge duplicate-icon bug this fix addresses,
          and hiding it would take away a real password-manager control a
          user may rely on -- exactly the kind of unrelated interference
          this fix must not cause. */}
      <style jsx>{`
        input::-ms-reveal,
        input::-ms-clear {
          display: none;
        }
      `}</style>
    </div>
  );
}
