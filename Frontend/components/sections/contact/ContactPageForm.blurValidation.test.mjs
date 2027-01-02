// FORM01 — regression coverage for ContactPageForm.jsx's new onBlur
// validation and accessible error wiring. Same technique as
// ContactForm.blurValidation.test.mjs (see its header comment for the
// full rationale): source-text assertions for JSX wiring, plus an
// executable harness that extracts and actually runs the real validate()
// function and the real fieldErrors-merge updater sliced out of
// handleBlur. `new FormData(e.currentTarget)` itself is not exercised
// (no DOM/rendering harness exists in this project); a plain `values`
// object stands in for it, as ContactPageForm.wiring.test.mjs already
// does for handleSubmit's identical read.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { contactMethodErrors } from '../../../lib/contactMethods.mjs';
import { isCareerApplicationTopic } from '../../../lib/careerApplicationForm.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const source = fs.readFileSync(path.join(__dirname, 'ContactPageForm.jsx'), 'utf8');

function extractConst(src, name) {
  const marker = `const ${name} = `;
  const start = src.indexOf(marker);
  assert.notEqual(start, -1, `${marker} not found`);
  const end = src.indexOf(';', start);
  assert.notEqual(end, -1, `terminating ";" for ${marker} not found`);
  return src.slice(start + marker.length, end);
}

function extractBalancedExpression(src, afterText) {
  const markerIndex = src.indexOf(afterText);
  assert.notEqual(markerIndex, -1, `${afterText} not found`);
  const exprStart = markerIndex + afterText.length;
  const braceStart = src.indexOf('{', exprStart);
  assert.notEqual(braceStart, -1, 'opening brace not found');
  let depth = 0;
  let i = braceStart;
  for (; i < src.length; i++) {
    if (src[i] === '{') depth++;
    else if (src[i] === '}') {
      depth--;
      if (depth === 0) {
        i++;
        break;
      }
    }
  }
  assert.equal(depth, 0, `did not find a matching closing brace after "${afterText}"`);
  return src.slice(exprStart, i);
}

const NAME_RE = new Function(`return (${extractConst(source, 'NAME_RE')});`)();
const MESSAGE_MAX_LENGTH = new Function(`return (${extractConst(source, 'MESSAGE_MAX_LENGTH')});`)();

const validateExprSrc = extractBalancedExpression(source, 'const validate = ');
// validate() now delegates the email/phone rule to lib/contactMethods.mjs
// (BUG-06: at least one contact method); the real helpers are passed in.
const validate = new Function(
  'NAME_RE',
  'MESSAGE_MAX_LENGTH',
  'contactMethodErrors',
  'isCareerApplicationTopic',
  `return (${validateExprSrc});`
)(NAME_RE, MESSAGE_MAX_LENGTH, contactMethodErrors, isCareerApplicationTopic);

function extractMergeUpdater(src) {
  const exprSrc = extractBalancedExpression(src, 'setFieldErrors(');
  return new Function('errors', 'fieldName', `return (${exprSrc.trim()});`);
}

const handleBlurBody = extractBalancedExpression(source, 'const handleBlur = ');

test('handleBlur calls the real validate() and merges against the previous fieldErrors, rather than replacing it wholesale', () => {
  assert.match(handleBlurBody, /const errors = validate\(values\);/);
  assert.match(handleBlurBody, /setFieldErrors\(\(prev\) => \{/);
});

const mergeUpdaterFactory = extractMergeUpdater(handleBlurBody);

test('a blurred field with an error merges in only that field, leaving every other existing error untouched', () => {
  const updater = mergeUpdaterFactory({ reason: 'Please select a reason.' }, 'reason');
  const result = updater({ name: 'Name is required.', email: 'Enter a valid email address.' });
  assert.deepEqual(result, {
    name: 'Name is required.',
    email: 'Enter a valid email address.',
    reason: 'Please select a reason.',
  });
});

test('a blurred field that is now valid removes only that field\'s error key, leaving every other existing error untouched', () => {
  const updater = mergeUpdaterFactory({}, 'reason');
  const result = updater({ name: 'Name is required.', reason: 'Please select a reason.' });
  assert.deepEqual(result, { name: 'Name is required.' });
});

test('end-to-end: an invalid email, blurred, produces exactly the email error', () => {
  const values = { name: 'Jane', email: 'test@.', reason: 'General', message: 'Hi' };
  const result = mergeUpdaterFactory(validate(values), 'email')({});
  assert.deepEqual(result, { email: 'Enter a valid email address.' });
});

test('end-to-end: correcting the email and blurring again clears the email error', () => {
  const invalid = mergeUpdaterFactory(
    validate({ name: 'Jane', email: 'test@.', reason: 'General', message: 'Hi' }),
    'email'
  )({});
  assert.deepEqual(invalid, { email: 'Enter a valid email address.' });

  const corrected = mergeUpdaterFactory(
    validate({ name: 'Jane', email: 'jane@example.com', reason: 'General', message: 'Hi' }),
    'email'
  )(invalid);
  assert.deepEqual(corrected, {});
});

test('end-to-end: an unselected required "reason" dropdown, blurred, shows the required-reason message', () => {
  const values = { name: 'Jane', email: 'jane@example.com', reason: '', message: 'Hi' };
  const result = mergeUpdaterFactory(validate(values), 'reason')({});
  assert.deepEqual(result, { reason: 'Please select a reason.' });
});

test('submit-time validation is unchanged: handleSubmit still re-validates everything and blocks on any error, independent of handleBlur', () => {
  const body = extractBalancedExpression(source, 'const handleSubmit = ');
  assert.match(body, /const errors = validate\(values\);/);
  assert.match(body, /setFieldErrors\(errors\);/);
  assert.match(body, /if \(Object\.keys\(errors\)\.length > 0\) return;/);
});

test('handleBlur is attached to the <form> itself (bubbling blur/focusout), not duplicated per field, and ignores events with no field name', () => {
  assert.match(source, /<form onSubmit=\{handleSubmit\} onBlur=\{handleBlur\} noValidate>/);
  assert.match(handleBlurBody, /if \(!fieldName\) return;/);
});

// --- Accessible error wiring -----------------------------------------------

test('useId() builds unique, per-mount error-element ids', () => {
  assert.match(source, /import \{ useId, useState \} from 'react';/);
  assert.match(source, /const uid = useId\(\);/);
  for (const f of ['name', 'email', 'reason', 'message']) {
    assert.match(source, new RegExp(`const ${f}ErrorId = \`\\$\\{uid\\}-${f}-error\`;`));
  }
});

// email and phone also reference the shared "email or phone" note.
for (const f of ['email', 'mobile']) {
  test(`the ${f} field's aria-describedby lists its error id and the contact-method note, with role="alert"`, () => {
    assert.match(source, new RegExp(`aria-describedby=\\{\\[fieldErrors\\.${f} \\? ${f}ErrorId : null, t\\.contactMethodNote \\? contactNoteId : null\\]\\.filter\\(Boolean\\)\\.join\\(' '\\) \\|\\| undefined\\}`));
    assert.match(source, new RegExp(`<p id=\\{${f}ErrorId\\} role="alert" className=\\{errorText\\}>`));
  });
}

for (const f of ['name', 'reason', 'message']) {
  test(`the ${f} field's aria-describedby/error-id pairing is wired, with role="alert"`, () => {
    assert.match(source, new RegExp(`aria-describedby=\\{fieldErrors\\.${f} \\? ${f}ErrorId : undefined\\}`));
    assert.match(source, new RegExp(`<p id=\\{${f}ErrorId\\} role="alert" className=\\{errorText\\}>`));
  });
}

test('aria-invalid is preserved on every validated field', () => {
  for (const f of ['name', 'email', 'mobile', 'reason', 'message']) {
    assert.match(source, new RegExp(`aria-invalid=\\{!!fieldErrors\\.${f}\\}`));
  }
});

test('existing labels, the "respond within 2 business days" note, and pending/disabled submit button are unchanged', () => {
  // Phase 1 CMS: visible wording comes from CONTACT_TEXT (props); the
  // built-in defaults in lib/contactPageText.mjs are unchanged.
  // The label text is unchanged; a red required marker now follows it.
  assert.match(source, /<label htmlFor="contact-reason" className=\{label\}>\s*\{t\.reasonLabel\}\s*<RequiredMark \/>\s*<\/label>/);
  const defaults = fs.readFileSync(path.join(__dirname, '..', '..', '..', 'lib', 'contactPageText.mjs'), 'utf8');
  assert.match(defaults, /reasonLabel: 'Reason for contact'/);
  assert.match(defaults, /responseNote: 'We typically respond within 2 business days\.'/);
  assert.match(source, /<Button type="submit" variant="solid" size="lg" className="w-full" disabled=\{pending\}>/);
});
