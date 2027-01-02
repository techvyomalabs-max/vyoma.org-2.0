import { FormSubmissionModel } from './formSubmission.model.js';
import { FormResumeModel } from './formResume.model.js';
import { NewsletterWelcomeKeyModel } from './newsletterWelcomeKey.model.js';
import { resolvePublicFormRecipient, resolvePublicFormReplyTo } from './publicFormRouting.js';
import { parseAndValidateResume } from './resumeValidation.js';
import { sendMail } from '../../services/mailer.js';
import { sendSuccess, ApiError } from '../../utils/apiResponse.js';
import {
  buildFormNotificationEmail,
  buildFormAutoReplyEmail,
  buildNewsletterSubscriberConfirmationEmail,
} from '../../services/emailTemplates/formNotification.js';

function escapeRegex(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
// Mirrors the frontend's NAME_RE (ContactForm.jsx, ContactPageForm.jsx,
// CSRProjectsBoard.jsx) — Unicode letters (any language/script) plus
// spaces, apostrophes (straight or curly), and hyphens, starting with a
// letter. Enforced server-side too so the API can't be used to submit a
// name the UI itself would reject.
const NAME_RE = /^\p{L}[\p{L}\s'’-]*$/u;
const MAX_FIELD_LENGTH = 5000;

// QA Bug 18 — Mobile Number (CSR Partner Enquiry only). Mirrors the
// frontend's identical check (CSRProjectsBoard.jsx's isValidMobileNumber)
// so the two never drift. Accepts digits with common international
// formatting and nothing else: an optional SINGLE leading + immediately
// followed by a digit, no + or hyphen leading/trailing the value, balanced
// non-nested parentheses that each contain at least one digit (never
// empty or separator-only), and (after stripping all formatting) between
// 7 and 15 digits -- an application-specific basic format rule, not an
// official universal E.164 minimum, chosen because Vyoma serves
// international donors/partners and must not assume one country's fixed
// length. This is a format check only; it does not claim the number is
// assigned, reachable, or valid under any specific national numbering
// plan. Checks typeof before calling any string method, so a
// missing/null/non-string value (number, array, object) is rejected
// safely, never thrown on.
export function isValidMobileNumber(raw) {
  if (typeof raw !== 'string') return false;
  // Strips only surrounding ORDINARY spaces (ASCII U+0020) -- a tab,
  // newline, or any other whitespace character is never stripped, even
  // at the very start/end, so it still fails the character-class check
  // below like any other unsupported character. (The separate "is this
  // empty/whitespace-only" required-field check in validate() uses a
  // normal .trim() and runs before this function is ever called, so an
  // all-whitespace value never reaches here in the first place.)
  const value = raw.replace(/^ +| +$/g, '');
  if (!value) return false;
  if (value.startsWith('-') || value.endsWith('-')) return false;
  if (!/^\+?[0-9()\- ]*$/.test(value)) return false;
  if (value[0] === '+' && !/[0-9]/.test(value[1] || '')) return false;

  let depth = 0;
  let parenHasDigit = false;
  for (const ch of value) {
    if (ch === '(') {
      depth += 1;
      if (depth > 1) return false;
      parenHasDigit = false;
    } else if (ch === ')') {
      if (depth === 0) return false;
      if (!parenHasDigit) return false;
      depth -= 1;
    } else if (depth === 1 && /[0-9]/.test(ch)) {
      parenHasDigit = true;
    }
  }
  if (depth !== 0) return false;

  const digitCount = (value.match(/[0-9]/g) || []).length;
  return digitCount >= 7 && digitCount <= 15;
}

// Mirrors the frontend's MESSAGE_MAX_LENGTH/COMMENT_MAX_LENGTH (ContactForm.jsx,
// ContactPageForm.jsx, CSRProjectsBoard.jsx) — the message/comment textareas
// specifically are capped tighter than the generic per-field 5000 guard above.
const MESSAGE_MAX_LENGTH = 2000;

// Contact form (formKey 'contact'): at least one valid way to reach the
// sender -- an email address or a phone number (stored as `mobile`, the key
// the CSR form, exports and notifications already use). Whatever is given
// must be valid. A job application (Careers / Internship topic, a chosen
// role or an attached resume) still needs an email address, because HR
// replies to applicants by email. Empty values are removed, so a
// phone-only submission never carries a blank email.
export const CONTACT_METHOD_REQUIRED = 'Please provide an email address or a phone number.';
const CONTACT_EMAIL_INVALID = 'Enter a valid email address.';
const CONTACT_PHONE_INVALID = 'Enter a valid phone number, including the country code if outside India.';
const CONTACT_APPLICATION_EMAIL = 'An email address is required for job applications.';

function isContactApplication(values) {
  const topic = String(values.subject || values.reason || '').trim().toLowerCase();
  return (
    topic.startsWith('careers') ||
    topic.startsWith('internship') ||
    (typeof values.appliedRole === 'string' && values.appliedRole.trim() !== '') ||
    (values.resume !== undefined && values.resume !== null)
  );
}

function validateContactMethods(values, fieldErrors) {
  const emailGiven = values.email !== undefined && values.email !== null && !(typeof values.email === 'string' && !values.email.trim());
  const phoneGiven = values.mobile !== undefined && values.mobile !== null && !(typeof values.mobile === 'string' && !values.mobile.trim());
  if (emailGiven) {
    if (typeof values.email !== 'string' || !EMAIL_RE.test(values.email.trim())) fieldErrors.email = CONTACT_EMAIL_INVALID;
    else values.email = values.email.trim();
  } else {
    delete values.email;
  }
  if (phoneGiven) {
    if (!isValidMobileNumber(values.mobile)) fieldErrors.mobile = CONTACT_PHONE_INVALID;
    else values.mobile = values.mobile.trim();
  } else {
    delete values.mobile;
  }
  if (!emailGiven && !phoneGiven) {
    fieldErrors.email = CONTACT_METHOD_REQUIRED;
    fieldErrors.mobile = CONTACT_METHOD_REQUIRED;
  } else if (!emailGiven && isContactApplication(values)) {
    fieldErrors.email = CONTACT_APPLICATION_EMAIL;
  }
}

// LLD Section 8.1/14: required fields, email format, length limits, basic
// sanitization. Not tied to one exact per-formKey shape — both the site-wide
// Contact page form and the modal Contact form send slightly different
// field sets (organization/reason are optional extras), so this validates
// the fields every form actually needs: name, email, message.
//
// "newsletter" is a deliberate exception (Batch 7): it is a one-field
// email sign-up, not a name+message contact form — requiring name/message
// for it would reject every real submission. Every other formKey keeps
// the original, unchanged requirements.
export function validate(values, formKey) {
  const fieldErrors = {};
  if (typeof values !== 'object' || values === null) {
    return { name: 'Invalid submission.' };
  }
  for (const [key, val] of Object.entries(values)) {
    if (key === 'resume') continue;
    if (typeof val === 'string' && val.length > MAX_FIELD_LENGTH) {
      fieldErrors[key] = 'Too long.';
    }
  }
  if (formKey === 'contact') {
    validateContactMethods(values, fieldErrors);
  } else if (!values.email || typeof values.email !== 'string' || !EMAIL_RE.test(values.email.trim())) {
    fieldErrors.email = 'A valid email is required.';
  } else {
    values.email = formKey === 'newsletter' ? values.email.trim().toLowerCase() : values.email.trim();
  }
  if (formKey !== 'newsletter') {
    const name = typeof values.name === 'string' ? values.name.trim() : '';
    if (!name) {
      fieldErrors.name = 'Name is required.';
    } else if (!NAME_RE.test(name)) {
      fieldErrors.name = 'Please enter a valid name without numbers or special characters.';
    } else {
      values.name = name;
    }
    if (!values.message || typeof values.message !== 'string' || !values.message.trim()) {
      fieldErrors.message = 'Message is required.';
    } else if (values.message.length > MESSAGE_MAX_LENGTH) {
      fieldErrors.message = `Message must be ${MESSAGE_MAX_LENGTH} characters or fewer.`;
    }
  }
  // QA Bug 18 — only the CSR Partner Enquiry form (CSRProjectsBoard.jsx)
  // collects a mobile number; every other formKey's requirements are
  // unchanged by this check.
  if (formKey === 'csr-enquiry') {
    if (typeof values.mobile !== 'string' || !values.mobile.trim()) {
      fieldErrors.mobile = 'Mobile number is required.';
    } else if (!isValidMobileNumber(values.mobile)) {
      fieldErrors.mobile = 'Enter a valid mobile number.';
    }
  }
  return Object.keys(fieldErrors).length ? fieldErrors : null;
}

// Returns true exactly once per normalised address: for its first-ever
// newsletter sign-up. Addresses that subscribed before this welcome email
// existed are recognised from their earlier sign-ups and never get it late.
// Concurrent first sign-ups are safe: the welcome key's _id is the address,
// so only one insert can succeed (duplicate key error 11000 for the others).
export async function claimNewsletterWelcome(email) {
  const normalizedEmail = email.trim().toLowerCase();
  const earlierSignup = await FormSubmissionModel.exists({
    formKey: 'newsletter',
    'values.email': { $regex: new RegExp(`^\\s*${escapeRegex(normalizedEmail)}\\s*$`, 'i') },
  });
  try {
    await NewsletterWelcomeKeyModel.create({ _id: normalizedEmail });
  } catch (err) {
    if (err?.code === 11000) return false;
    throw err;
  }
  return !earlierSignup;
}

// POST /api/v1/forms/:formKey/submissions — LLD 8.1.
export async function submitFormHandler(req, res, next) {
  try {
    const { formKey } = req.params;
    const { values: rawValues, consent, sourceUrl } = req.body || {};

    const values = rawValues && typeof rawValues === 'object' && !Array.isArray(rawValues) ? { ...rawValues } : rawValues;
    const fieldErrors = validate(values, formKey);
    if (fieldErrors) {
      throw new ApiError(422, 'VALIDATION_ERROR', 'Please check the highlighted fields.', fieldErrors);
    }

    let parsedResume = null;
    if (values.resume !== undefined && values.resume !== null) {
      parsedResume = parseAndValidateResume(values.resume);
      delete values.resume;
    }

    if (typeof values.appliedRole === 'string') {
      values.appliedRole = values.appliedRole.trim().slice(0, 200);
      if (!values.appliedRole) delete values.appliedRole;
    }
    if (typeof values.experienceLevel === 'string') {
      const exp = values.experienceLevel.trim().toLowerCase();
      if (exp === 'fresher') values.experienceLevel = 'Fresher';
      else if (exp === 'experienced' || exp === 'experience') values.experienceLevel = 'Experienced';
    }
    if (
      formKey === 'contact' &&
      values.appliedRole &&
      values.appliedRole.toLowerCase() !== 'open application' &&
      values.appliedRole.toLowerCase() !== 'other / open application' &&
      (!values.subject || values.subject === 'Careers')
    ) {
      values.subject = `Careers: ${values.appliedRole}`;
    }

    // Newsletter: decide BEFORE recording this sign-up whether the address
    // gets the one-time welcome email. The response is identical either way
    // (the form must never reveal whether an address is already on the list),
    // and the sign-up itself is always recorded, as before.
    const sendWelcome = formKey === 'newsletter' ? await claimNewsletterWelcome(values.email) : false;

    const submission = await FormSubmissionModel.create({
      formKey,
      values,
      consent,
      sourceUrl,
    });

    if (parsedResume) {
      const resumeDoc = await FormResumeModel.create({
        submissionId: submission._id,
        filename: parsedResume.filename,
        mimeType: parsedResume.mimeType,
        sizeBytes: parsedResume.sizeBytes,
        sha256: parsedResume.sha256,
        data: parsedResume.buffer,
      });
      submission.values = {
        ...values,
        resume: {
          resumeId: resumeDoc._id.toString(),
          filename: parsedResume.filename,
          mimeType: parsedResume.mimeType,
          sizeBytes: parsedResume.sizeBytes,
        },
      };
      submission.markModified('values');
      await submission.save();
    }

    // Best-effort notifications: a mail failure must not fail the submission
    // itself (LLD 8.1 step 7: "Return accessible success/error response").
    try {
      // MAIL-01/02/03: a professional, form-specific template, built from
      // an escaped copy of the submitted values -- the `values` object
      // already stored on `submission` above is untouched either way.
      const { subject, html, text } = buildFormNotificationEmail(formKey, submission.values, submission.createdAt);
      const attachments = parsedResume
        ? [{ filename: parsedResume.filename, content: parsedResume.buffer, contentType: parsedResume.mimeType }]
        : undefined;
      // Recipient: publicFormRouting.js (support@vyomalabs.in, never a
      // stored setting). Reply-To: the submitter, so staff can answer
      // directly; the sender account itself is unchanged.
      const result = await sendMail({
        to: resolvePublicFormRecipient(),
        replyTo: resolvePublicFormReplyTo(formKey, submission.values),
        subject,
        html,
        text,
        attachments,
      });
      submission.notificationSent = !!result.sent;
      await submission.save();
    } catch (mailErr) {
      console.error('[forms] notification failed:', mailErr);
    }

    // Separate from the administrator notification, so one failing never
    // stops the other.
    if (sendWelcome) {
      try {
        const welcome = buildNewsletterSubscriberConfirmationEmail(values.email, submission.createdAt);
        await sendMail({ to: values.email, subject: welcome.subject, html: welcome.html, text: welcome.text });
      } catch (mailErr) {
        console.error('[forms] newsletter welcome email failed:', mailErr);
      }
    } else if (formKey !== 'newsletter' && typeof submission.values?.email === 'string' && submission.values.email) {
      // A phone-only contact message has no address to acknowledge; the
      // team notification above still goes out and shows the phone number.
      try {
        const autoReply = buildFormAutoReplyEmail(formKey, submission.values, submission.createdAt);
        const autoResult = await sendMail({
          to: submission.values.email,
          subject: autoReply.subject,
          html: autoReply.html,
          text: autoReply.text,
        });
        submission.autoReplySent = !!autoResult.sent;
        await submission.save();
      } catch (mailErr) {
        console.error('[forms] auto-reply email failed:', mailErr);
      }
    }

    return sendSuccess(res, { submissionId: submission._id.toString() }, { status: 201 });
  } catch (err) {
    next(err);
  }
}
