// BUG-06: Contact page -- at least one valid contact method (email or phone).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  contactMethodErrors,
  isValidPhoneNumber,
  CONTACT_METHOD_REQUIRED,
  CONTACT_EMAIL_INVALID,
  CONTACT_PHONE_INVALID,
  CONTACT_APPLICATION_EMAIL,
} from './contactMethods.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const backendSource = fs.readFileSync(path.join(__dirname, '..', '..', 'Backend', 'src', 'modules', 'forms', 'forms.controller.js'), 'utf8');

test('the seven required scenarios', () => {
  assert.deepEqual(contactMethodErrors({ email: 'asha@example.com' }), {}, '1. valid email only');
  assert.deepEqual(contactMethodErrors({ mobile: '+91 98765 43210' }), {}, '2. valid phone only');
  assert.deepEqual(contactMethodErrors({ email: 'asha@example.com', mobile: '+1-202-555-0143' }), {}, '3. both valid');
  assert.deepEqual(contactMethodErrors({ email: '', mobile: '  ' }), { email: CONTACT_METHOD_REQUIRED, mobile: CONTACT_METHOD_REQUIRED }, '4. both empty');
  assert.deepEqual(contactMethodErrors({ email: 'asha@' }), { email: CONTACT_EMAIL_INVALID }, '5. invalid email only');
  assert.deepEqual(contactMethodErrors({ mobile: '12ab' }), { mobile: CONTACT_PHONE_INVALID }, '6. invalid phone only');
  assert.deepEqual(contactMethodErrors({ email: 'asha@example.com', mobile: '123' }), { mobile: CONTACT_PHONE_INVALID }, '7a. valid email, invalid phone');
  assert.deepEqual(contactMethodErrors({ email: 'bad', mobile: '+44 20 7946 0958' }), { email: CONTACT_EMAIL_INVALID }, '7b. invalid email, valid phone');
});

test('a job application still needs an email; a phone alone is not enough there', () => {
  assert.deepEqual(contactMethodErrors({ mobile: '+91 98765 43210', isApplication: true }), { email: CONTACT_APPLICATION_EMAIL });
  assert.deepEqual(contactMethodErrors({ email: 'asha@example.com', isApplication: true }), {});
});

test('international phone formats are accepted; letters, too few or too many digits are not', () => {
  for (const v of ['9876543210', '+91 98765 43210', '+1-202-555-0143', '(555) 123-4567', '+44 (20) 7946 0958', '+971 50 123 4567', '+123456789012345']) assert.equal(isValidPhoneNumber(v), true, v);
  for (const v of ['abc', '123', '1234567890123456', '++919876543210', '+ 9876543210', '()9876543210', '98765-', 'tel:98765']) assert.equal(isValidPhoneNumber(v), false, v);
});

test('the frontend rules match the backend exactly (messages and phone format)', () => {
  for (const msg of [CONTACT_METHOD_REQUIRED, CONTACT_EMAIL_INVALID, CONTACT_PHONE_INVALID, CONTACT_APPLICATION_EMAIL]) {
    assert.ok(backendSource.includes(`'${msg}'`), msg);
  }
  const start = backendSource.indexOf('export function isValidMobileNumber(raw) {');
  assert.notEqual(start, -1);
  let depth = 0;
  let i = backendSource.indexOf('{', start);
  for (; i < backendSource.length; i++) {
    if (backendSource[i] === '{') depth++;
    else if (backendSource[i] === '}' && --depth === 0) break;
  }
  const backendFn = new Function(`return (${backendSource.slice(start + 'export '.length, i + 1)});`)();
  const corpus = ['9876543210', '+91 98765 43210', '(555) 123-4567', '+44 (20) 7946 0958', '1234567', '123456', '+123456789012345', '1234567890123456', 'abc', '++91 98765', '()9876543210', '---9876543210', '987\t6543210', '  9876543210  ', '(555 123-4567', '555)123(4567', '+ 9876543210', '+91+9876543210', 12345678, null];
  for (const v of corpus) assert.equal(isValidPhoneNumber(v), backendFn(v), String(v));
});

test('the contact page form wires the phone field, its note and the shared rule', () => {
  const form = fs.readFileSync(path.join(__dirname, '..', 'components', 'sections', 'contact', 'ContactPageForm.jsx'), 'utf8');
  assert.match(form, /name="mobile"/);
  assert.match(form, /type="tel"/);
  assert.match(form, /autoComplete="tel"/);
  assert.match(form, /\{t\.phoneLabel\}/);
  assert.match(form, /isCareerApplication \? 'An email address is required for job applications\.' : t\.contactMethodNote/);
  assert.match(form, /contactMethodErrors\(\{ email: values\.email, mobile: values\.mobile, isApplication: isCareerApplicationTopic\(values\.reason\) \}\)/);
  assert.doesNotMatch(form, /'Email ID is required\.'/);
});

test('mandatory fields carry a red asterisk; the email-or-phone pair is explained by its marked note', () => {
  const form = fs.readFileSync(path.join(__dirname, '..', 'components', 'sections', 'contact', 'ContactPageForm.jsx'), 'utf8');
  assert.match(form, /function RequiredMark\(\) \{[\s\S]*?aria-hidden="true" className="ml-0\.5 text-red-600"/);
  for (const labelExpr of ['\\{t\\.nameLabel\\}', '\\{t\\.emailLabel\\}', '\\{t\\.reasonLabel\\}', 'Job \\/ Position Applying For']) {
    assert.match(form, new RegExp(labelExpr + '\\s*<RequiredMark \\/>'), labelExpr);
  }
  assert.match(form, /\{t\.phoneLabel\}\s*\{!isCareerApplication && <RequiredMark \/>\}/);
  assert.match(form, /t\.messageLabel\}\s*<RequiredMark \/>/);
  assert.match(form, /experienceLevel !== 'Fresher' && <RequiredMark \/>/);
  assert.match(form, /Fields marked <span aria-hidden="true" className="font-semibold text-red-600">\*<\/span>/);
  for (const id of ['contact-name', 'contact-reason', 'contact-message']) assert.ok(form.includes(`id="${id}"`), id);
  assert.equal((form.match(/aria-required="true"/g) || []).length, 4, 'name, reason, message and the job role');
  assert.doesNotMatch(form, /Upload Resume[^<]*<RequiredMark/, 'the resume stays optional');
});
