// FORM01 — regression coverage for ContactForm.jsx's new onBlur validation
// and accessible error wiring. ContactForm is a client component with real
// JSX and no React-rendering harness exists for a plain .jsx file in this
// project (see Header.a11y.test.mjs's own precedent comment, and
// CSRProjectsBoard.validation.test.mjs for the established
// extract-and-execute-the-real-source technique this file reuses).
//
// Two kinds of tests below, clearly separated:
//  - SOURCE-TEXT assertions: confirm the JSX wiring (onBlur attachment,
//    aria-describedby <-> error-id pairing, role="alert") via pattern
//    matching on the real file text. These do not execute any code.
//  - EXECUTABLE-HARNESS tests: the real validate() function and the real
//    fieldErrors-merge updater literally sliced out of handleBlur are
//    extracted as live, callable functions (via the Function constructor)
//    and actually invoked -- not a hand-copied reimplementation of their
//    logic. The one piece NOT exercised here is `new FormData(e.currentTarget)`
//    itself (reading real DOM form field values), since no DOM/rendering
//    harness exists in this project; a plain `values` object is supplied
//    in its place, consistent with how handleSubmit's own pre-existing
//    tests (ContactForm.wiring.test.mjs) already treat that same read.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const source = fs.readFileSync(path.join(__dirname, 'ContactForm.jsx'), 'utf8');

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
const EMAIL_RE = new Function(`return (${extractConst(source, 'EMAIL_RE')});`)();
const MESSAGE_MAX_LENGTH = new Function(`return (${extractConst(source, 'MESSAGE_MAX_LENGTH')});`)();

const validateExprSrc = extractBalancedExpression(source, 'const validate = ');
const validate = new Function(
  'NAME_RE',
  'EMAIL_RE',
  'MESSAGE_MAX_LENGTH',
  `return (${validateExprSrc});`
)(NAME_RE, EMAIL_RE, MESSAGE_MAX_LENGTH);

// Extracts the exact `setFieldErrors((prev) => { ... });` updater passed by
// handleBlur, as a standalone callable function of (prev) -- `errors` and
// `fieldName` are supplied as outer closure parameters, exactly as they
// are real local variables in scope at that point in the real handleBlur.
function extractMergeUpdater(src) {
  const callSite = 'setFieldErrors((prev) => {';
  const start = src.indexOf(callSite);
  assert.notEqual(start, -1, callSite + ' not found');
  const bodyStart = start + 'setFieldErrors('.length;
  const exprSrc = extractBalancedExpression(src, 'setFieldErrors(');
  return new Function('errors', 'fieldName', `return (${exprSrc.trim()});`);
}

const handleBlurBody = extractBalancedExpression(source, 'const handleBlur = ');

test('handleBlur is wired to a specific single-field merge, not a full-form re-render of fieldErrors', () => {
  assert.match(handleBlurBody, /const errors = validate\(values\);/, 'must call the real validate(), not a second copy of its rules');
  assert.match(handleBlurBody, /setFieldErrors\(\(prev\) => \{/, 'must merge against the previous fieldErrors, not replace it wholesale');
});

const mergeUpdaterFactory = extractMergeUpdater(handleBlurBody);

test('a blurred field with a validation error merges in only that field\'s error, leaving every other existing error untouched', () => {
  const updater = mergeUpdaterFactory({ email: 'Enter a valid email address.' }, 'email');
  const result = updater({ name: 'Full name is required.', message: 'Message is required.' });
  assert.deepEqual(result, {
    name: 'Full name is required.',
    message: 'Message is required.',
    email: 'Enter a valid email address.',
  });
});

test('a blurred field that is now valid removes only that field\'s error key, leaving every other existing error untouched', () => {
  const updater = mergeUpdaterFactory({}, 'email'); // validate() found no error for email
  const result = updater({ name: 'Full name is required.', email: 'Enter a valid email address.' });
  assert.deepEqual(result, { name: 'Full name is required.' });
});

test('end-to-end: an invalid email, blurred, produces exactly the email error and nothing else (untouched fields stay error-free)', () => {
  const values = { name: 'Jane Doe', email: 'test@.', message: 'Hello there' };
  const errors = validate(values);
  const updater = mergeUpdaterFactory(errors, 'email');
  const result = updater({});
  assert.deepEqual(result, { email: 'Enter a valid email address.' });
});

test('end-to-end: an invalid email corrected to a valid one, then blurred again, clears the email error', () => {
  const invalidValues = { name: 'Jane Doe', email: 'test@.', message: 'Hello there' };
  let fieldErrors = mergeUpdaterFactory(validate(invalidValues), 'email')({});
  assert.deepEqual(fieldErrors, { email: 'Enter a valid email address.' });

  const correctedValues = { name: 'Jane Doe', email: 'jane@example.com', message: 'Hello there' };
  fieldErrors = mergeUpdaterFactory(validate(correctedValues), 'email')(fieldErrors);
  assert.deepEqual(fieldErrors, {});
});

test('end-to-end: an empty required name field, blurred, shows the required-name message', () => {
  const values = { name: '', email: 'jane@example.com', message: 'Hello there' };
  const errors = validate(values);
  const result = mergeUpdaterFactory(errors, 'name')({});
  assert.deepEqual(result, { name: 'Full name is required.' });
});

test('an untouched field (no blur, no submit) is never present in fieldErrors -- the merge updater is the only path that adds a key, and it only runs for the field named in its own closure', () => {
  // The initial state is {} (useState({})) and the merge updater above only
  // ever writes the one fieldName it was given -- this is a structural
  // guarantee, not something that needs a live DOM to demonstrate.
  assert.match(source, /const \[fieldErrors, setFieldErrors\] = useState\(\{\}\);/);
});

test('submit-time validation is unchanged: handleSubmit still re-validates everything and blocks on any error, independent of handleBlur', () => {
  const body = extractBalancedExpression(source, 'const handleSubmit = ');
  assert.match(body, /const errors = validate\(values\);/);
  assert.match(body, /setFieldErrors\(errors\);/, 'submit must still set the FULL errors object, not merge like blur does');
  assert.match(body, /if \(Object\.keys\(errors\)\.length > 0\) return;/);
});

test('handleBlur is attached to the <form> itself (bubbling blur/focusout), not duplicated onto every individual field', () => {
  assert.match(source, /<form onSubmit=\{handleSubmit\} onBlur=\{handleBlur\} noValidate/);
});

test('handleBlur ignores blur events with no field name (e.g. the submit button) instead of throwing or mis-merging', () => {
  assert.match(handleBlurBody, /if \(!fieldName\) return;/);
});

// --- Accessible error wiring: ids + aria-describedby + role="alert" -------

test('useId() is imported and used to build unique, per-mount error-element ids (no duplicate ids if this shared component is mounted twice)', () => {
  // useRef is also imported (anti-spam form-render timestamp); useId must stay.
  assert.match(source, /import \{ useId,(?: useRef,)? useState \} from 'react';/);
  assert.match(source, /const uid = useId\(\);/);
  assert.match(source, /const nameErrorId = `\$\{uid\}-name-error`;/);
  assert.match(source, /const emailErrorId = `\$\{uid\}-email-error`;/);
  assert.match(source, /const messageErrorId = `\$\{uid\}-message-error`;/);
});

for (const f of ['name', 'email', 'message']) {
  test(`the ${f} field's aria-describedby points at its own error id only while the error is shown, and the error <p> carries that same id with role="alert"`, () => {
    assert.match(source, new RegExp(`aria-describedby=\\{fieldErrors\\.${f} \\? ${f}ErrorId : undefined\\}`));
    assert.match(source, new RegExp(`<p id=\\{${f}ErrorId\\} role="alert" className=\\{errorText\\}>`));
  });
}

test('aria-invalid is preserved on every validated field, unchanged in meaning', () => {
  assert.match(source, /aria-invalid=\{!!fieldErrors\.name\}/);
  assert.match(source, /aria-invalid=\{!!fieldErrors\.email\}/);
  assert.match(source, /aria-invalid=\{!!fieldErrors\.message\}/);
});

// --- Preserved existing behavior (requirement 10) -------------------------

test('existing layout, labels and the Organization field (never validated) are unchanged', () => {
  assert.match(source, /<label htmlFor="modal-contact-org" className=\{label\}>Organization<\/label>/);
  assert.match(source, /<input id="modal-contact-org" name="organization" className=\{field\} placeholder="Company \/ Foundation name" \/>/);
});

test('the character counter and pending/disabled submit button are unchanged', () => {
  assert.match(source, /onChange=\{\(e\) => setMessageLength\(e\.target\.value\.length\)\}/);
  assert.match(source, /\{messageLength\} \/ \{MESSAGE_MAX_LENGTH\} characters/);
  assert.match(source, /<Button type="submit" variant="solid" className="w-full" disabled=\{pending\}>/);
  assert.match(source, /\{pending \? 'Sending…' : 'Send message'\}/);
});
