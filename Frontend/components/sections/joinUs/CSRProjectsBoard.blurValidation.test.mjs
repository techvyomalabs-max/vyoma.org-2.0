// FORM01 — regression coverage for CSRProjectsBoard.jsx's new per-field
// onBlur validation (handleFieldBlur) and accessible error wiring. Same
// extract-and-execute-the-real-source technique already established in
// CSRProjectsBoard.validation.test.mjs (see its own header comment): no
// React-rendering harness exists in this project for a plain .jsx file, so
// the real validate()/handleFieldBlur source is sliced out and actually
// run through a minimal generic useState stand-in, never hand-copied.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const source = fs.readFileSync(path.join(__dirname, 'CSRProjectsBoard.jsx'), 'utf8');

function functionBody(src, signature, endMarker) {
  const start = src.indexOf(signature);
  assert.notEqual(start, -1, `${signature} not found`);
  const end = src.indexOf(endMarker, start);
  assert.notEqual(end, -1, `end of ${signature} not found`);
  return src.slice(start, end);
}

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

const MOBILE_INPUT_ALLOWED_RE = new Function(`return (${extractConst(source, 'MOBILE_INPUT_ALLOWED_RE')});`)();
const NAME_RE = new Function(`return (${extractConst(source, 'NAME_RE')});`)();
const EMAIL_RE = new Function(`return (${extractConst(source, 'EMAIL_RE')});`)();
const COMMENT_MAX_LENGTH = new Function(`return (${extractConst(source, 'COMMENT_MAX_LENGTH')});`)();

const isValidMobileNumberSrc = (() => {
  const start = source.indexOf('function isValidMobileNumber(raw) {');
  assert.notEqual(start, -1);
  const end = source.indexOf('\nexport function CSRProjectsBoard');
  assert.notEqual(end, -1);
  return source.slice(start, end).trim();
})();
const isValidMobileNumber = new Function(
  'MOBILE_INPUT_ALLOWED_RE',
  `return (${isValidMobileNumberSrc});`
)(MOBILE_INPUT_ALLOWED_RE);

const validateExprSrc = extractBalancedExpression(source, 'const validate = ');

function runValidate({ fields, selected = 'Some Project', mobileRejected = false }) {
  const validateFn = new Function(
    'NAME_RE',
    'EMAIL_RE',
    'COMMENT_MAX_LENGTH',
    'isValidMobileNumber',
    'fields',
    'selected',
    'mobileRejected',
    `return (${validateExprSrc});`
  )(NAME_RE, EMAIL_RE, COMMENT_MAX_LENGTH, isValidMobileNumber, fields, selected, mobileRejected);
  return validateFn();
}

// handleFieldBlur is a curried `(fieldName) => () => {...}`. The inner
// function's body contains the real merge-update logic; extracted and run
// directly, with `validate` supplied as an outer closure parameter (the
// real runValidate() harness above), exactly mirroring how the real
// component's handleFieldBlur closes over its own real validate().
const handleFieldBlurOuterSrc = extractBalancedExpression(source, 'const handleFieldBlur = ');

test('handleFieldBlur calls the real validate() and merges against the previous fieldErrors for only the named field', () => {
  assert.match(handleFieldBlurOuterSrc, /const errors = validate\(\);/);
  assert.match(handleFieldBlurOuterSrc, /setFieldErrors\(\(prev\) => \{/);
});

function makeFieldBlurMerge(fieldName, errors) {
  // handleFieldBlurOuterSrc is "(fieldName) => () => { ... }" -- extract
  // just the inner zero-arg arrow ("() => { ... }") as a standalone,
  // callable function, closing over the real `validate` (a stand-in
  // returning the already-computed `errors`, i.e. the real validate()'s
  // own output for this scenario) and `setFieldErrors` (captured via a
  // local variable, mirroring how a real React setState call is observed
  // without a renderer).
  const innerExprSrc = extractBalancedExpression(handleFieldBlurOuterSrc, '(fieldName) => ');
  let captured;
  const setFieldErrors = (updater) => {
    captured = updater;
  };
  // fieldName is a free variable inside the extracted inner arrow (closed
  // over the real curried outer parameter in the real component); supplied
  // here as an explicit Function parameter instead.
  const makeInner = new Function('validate', 'fieldName', 'setFieldErrors', `return (${innerExprSrc});`);
  const inner = makeInner(() => errors, fieldName, setFieldErrors);
  inner();
  return captured; // the (prev) => {...} updater itself
}

test('a blurred field with a validation error merges in only that field, leaving every other existing error untouched', () => {
  const updater = makeFieldBlurMerge('email', { email: 'Enter a valid email address.' });
  const result = updater({ name: 'Name is required.', organisation: 'Organisation name is required.' });
  assert.deepEqual(result, {
    name: 'Name is required.',
    organisation: 'Organisation name is required.',
    email: 'Enter a valid email address.',
  });
});

test('a blurred field that is now valid removes only that field\'s error key, leaving every other existing error untouched', () => {
  const updater = makeFieldBlurMerge('email', {});
  const result = updater({ name: 'Name is required.', email: 'Enter a valid email address.' });
  assert.deepEqual(result, { name: 'Name is required.' });
});

test('end-to-end: an invalid email, blurred, produces exactly the email error (via the real validate())', () => {
  const fields = { name: 'A Person', email: 'test@.', organisation: 'Org', mobile: '9876543210', comment: 'hi' };
  const errors = runValidate({ fields, selected: 'Some Project', mobileRejected: false });
  const updater = makeFieldBlurMerge('email', errors);
  assert.deepEqual(updater({}), { email: 'Enter a valid email address.' });
});

test('end-to-end: correcting the email and blurring again clears the email error (via the real validate())', () => {
  const invalidFields = { name: 'A Person', email: 'test@.', organisation: 'Org', mobile: '9876543210', comment: 'hi' };
  let fieldErrors = makeFieldBlurMerge('email', runValidate({ fields: invalidFields }))({});
  assert.deepEqual(fieldErrors, { email: 'Enter a valid email address.' });

  const correctedFields = { ...invalidFields, email: 'person@example.com' };
  fieldErrors = makeFieldBlurMerge('email', runValidate({ fields: correctedFields }))(fieldErrors);
  assert.deepEqual(fieldErrors, {});
});

test('end-to-end: an empty required "organisation" field, blurred, shows the required-organisation message', () => {
  const fields = { name: 'A Person', email: 'person@example.com', organisation: '', mobile: '9876543210', comment: 'hi' };
  const errors = runValidate({ fields });
  const result = makeFieldBlurMerge('organisation', errors)({});
  assert.deepEqual(result, { organisation: 'Organisation name is required.' });
});

test('end-to-end: an unselected required project, blurred, shows the required-selection message, independent of the other fields', () => {
  const fields = { name: 'A Person', email: 'person@example.com', organisation: 'Org', mobile: '9876543210', comment: 'hi' };
  const errors = runValidate({ fields, selected: '' });
  const result = makeFieldBlurMerge('selected', errors)({});
  assert.deepEqual(result, { selected: 'Please choose a project of interest.' });
});

test('blurring the mobile field reuses the same validate() rule as submit, including the mobileRejected-first priority from the existing live-typing gate', () => {
  const fields = { name: 'A Person', email: 'person@example.com', organisation: 'Org', mobile: '9876543210', comment: 'hi' };
  // mobileRejected true -- as set by the existing, untouched setMobile() on a rejected paste --
  // must still win even though the retained mobile value itself passes isValidMobileNumber.
  const errors = runValidate({ fields, mobileRejected: true });
  const result = makeFieldBlurMerge('mobile', errors)({});
  assert.deepEqual(result, { mobile: 'Enter a valid mobile number.' });
});

test('submit-time validation (handleSubmit) is unchanged: still calls the real validate() and blocks on any error', () => {
  const body = functionBody(source, 'const handleSubmit = async (e) => {', '\n  };');
  assert.match(body, /const errors = validate\(\);/);
  assert.match(body, /setFieldErrors\(errors\);/);
  assert.match(body, /if \(Object\.keys\(errors\)\.length > 0\) return;/);
});

test('existing mobile character-filtering (setMobile) is completely unchanged by this task', () => {
  const body = functionBody(source, 'const setMobile = (e) => {', '\n  };');
  assert.match(body, /if \(!MOBILE_INPUT_ALLOWED_RE\.test\(next\)\) \{/);
  assert.match(body, /setMobileRejected\(true\);/);
});

// --- Accessible error wiring -----------------------------------------------

test('useId() builds unique, per-mount error-element ids for all six validated fields', () => {
  assert.match(source, /import \{ useId, useState \} from 'react';/);
  assert.match(source, /const uid = useId\(\);/);
  for (const f of ['name', 'email', 'organisation', 'mobile', 'selected', 'comment']) {
    assert.match(source, new RegExp(`const ${f}ErrorId = \`\\$\\{uid\\}-${f}-error\`;`));
  }
});

for (const f of ['name', 'email', 'organisation', 'mobile', 'selected', 'comment']) {
  test(`the ${f} field's onBlur is wired to handleFieldBlur('${f}'), with aria-describedby/error-id pairing and role="alert"`, () => {
    assert.match(source, new RegExp(`onBlur=\\{handleFieldBlur\\('${f}'\\)\\}`));
    assert.match(source, new RegExp(`aria-describedby=\\{fieldErrors\\.${f} \\? ${f}ErrorId : undefined\\}`));
    assert.match(source, new RegExp(`<p id=\\{${f}ErrorId\\} role="alert" className="mt-1 font-sans text-\\[13px\\] text-red-600">`));
  });
}

test('aria-invalid is preserved on every validated field', () => {
  for (const f of ['name', 'email', 'organisation', 'mobile', 'selected', 'comment']) {
    assert.match(source, new RegExp(`aria-invalid=\\{!!fieldErrors\\.${f}\\}`));
  }
});

test('existing character counter, pending/disabled submit, and the project-select\'s own error-clearing onChange are unchanged', () => {
  assert.match(source, /\{fields\.comment\.length\} \/ \{COMMENT_MAX_LENGTH\} characters/);
  assert.match(source, /<Button variant="solid" type="submit" disabled=\{status === 'submitting'\}>/);
  assert.match(source, /if \(value !== selected\) setFieldErrors\(\{\}\);/);
});
