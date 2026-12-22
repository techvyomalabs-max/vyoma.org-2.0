// Shared-image sharing, Finance receipt resend and featured blog posts:
// display rules (the server decides every request) and screen wiring. The
// screens contain JSX, which plain Node cannot load, so their wiring is
// checked by source assertions.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { canShareWithBlog, isSharedWithBlog, sharingRequestBody } from './mediaSharing.js';
import { canRetryReceiptDelivery, resendOutcomeMessage, RECEIPT_RESEND_PERMISSION } from './receiptResend.js';
import { canToggleFeatured, featuredButtonLabel, featuredRequestBody, isFeatured } from './blogFeatured.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const code = (rel) => fs.readFileSync(path.join(root, rel), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/\{\/\*[\s\S]*?\*\/\}/g, '');

// --- Shared images -----------------------------------------------------------------------

test('only images can be shared with the Blog Editor, and only the sharing field is sent', () => {
  assert.equal(canShareWithBlog({ kind: 'image', mimeType: 'image/png' }), true);
  assert.equal(canShareWithBlog({ kind: 'pdf', mimeType: 'application/pdf' }), false);
  assert.equal(canShareWithBlog({ kind: 'image', mimeType: 'application/pdf' }), false);
  assert.equal(canShareWithBlog(null), false);
  assert.equal(isSharedWithBlog({ sharedWithDepartments: ['blog'] }), true);
  assert.equal(isSharedWithBlog({ sharedWithDepartments: [] }), false);
  assert.equal(isSharedWithBlog({}), false);
  assert.deepEqual(sharingRequestBody(true), { sharedWithDepartments: ['blog'] });
  assert.deepEqual(sharingRequestBody(false), { sharedWithDepartments: [] });
});

test('the sharing control appears only on the core media screen; department media screens never offer it', () => {
  const library = code('components/admin/media/MediaLibrary.jsx');
  assert.match(library, /\{onToggleBlogSharing && canShareWithBlog\(m\) && \(/);
  assert.match(library, /onClick=\{\(\) => onToggleBlogSharing\(m, !isSharedWithBlog\(m\)\)\}/);
  const core = code('app/admin/media/page.js');
  assert.match(core, /apiFetch\(`\/admin\/media\/\$\{item\._id\}\/sharing`, \{ method: 'PATCH', body: sharingRequestBody\(share\) \}\)/);
  assert.match(core, /onToggleBlogSharing=\{handleToggleBlogSharing\}/);
  for (const rel of fs.readdirSync(path.join(root, 'app/admin/departments/[department]/media'))) {
    if (!rel.endsWith('.js')) continue;
    assert.doesNotMatch(code(`app/admin/departments/[department]/media/${rel}`), /onToggleBlogSharing|\/sharing/, rel);
  }
});

// --- Finance receipt resend ------------------------------------------------------------------

test('retrying delivery is offered only for a verified payment whose receipt is pending or failed', () => {
  assert.equal(canRetryReceiptDelivery({ status: 'paid_verified', receipt: { status: 'pending' } }), true);
  assert.equal(canRetryReceiptDelivery({ status: 'paid_verified', receipt: { status: 'failed' } }), true);
  assert.equal(canRetryReceiptDelivery({ status: 'paid_verified' }), true, 'no receipt yet counts as pending');
  assert.equal(canRetryReceiptDelivery({ status: 'paid_verified', receipt: { status: 'sent' } }), false);
  assert.equal(canRetryReceiptDelivery({ status: 'paid_verified', receipt: { status: 'processing' } }), false);
  assert.equal(canRetryReceiptDelivery({ status: 'receipt_sent', receipt: { status: 'sent' } }), false);
  assert.equal(canRetryReceiptDelivery({ status: 'order_created', receipt: { status: 'pending' } }), false);
  assert.equal(canRetryReceiptDelivery(null), false);
  assert.equal(RECEIPT_RESEND_PERMISSION, 'receipts:resend');
});

test('the outcome message uses delivery statuses only', () => {
  assert.equal(resendOutcomeMessage({ attempted: true, sent: true, channels: { email: 'sent', whatsapp: 'skipped' } }), 'Receipt delivered. Email: sent · WhatsApp: skipped.');
  assert.match(resendOutcomeMessage({ attempted: true, sent: false, channels: { email: 'failed' } }), /not every channel succeeded\. Email: failed\./);
  assert.equal(resendOutcomeMessage({ attempted: false }), 'The receipt was not sent.');
});

test('the Finance transaction screen offers the retry only with receipts:resend and an eligible receipt, and shows statuses only', () => {
  const page = code('app/admin/departments/[department]/transactions/[id]/page.js');
  assert.match(page, /const canResend = hasPermission\(profile, RECEIPT_RESEND_PERMISSION\) && canRetryReceiptDelivery\(\{ \.\.\.donation, receipt \}\);/);
  assert.match(page, /\{canResend && \(/);
  assert.match(page, /apiFetch\(`\/admin\/donations\/\$\{donation\._id\}\/resend-receipt`, \{ method: 'POST', body: \{\} \}\)/);
  assert.match(page, /setResendNotice\(resendOutcomeMessage\(outcome\.result\)\)/);
});

// --- Featured blog posts -----------------------------------------------------------------------

test('only published posts can be featured; any featured post can be un-featured; only the flag is sent', () => {
  assert.equal(canToggleFeatured({ status: 'published' }), true);
  assert.equal(canToggleFeatured({ status: 'draft' }), false);
  assert.equal(canToggleFeatured({ status: 'draft', featured: true }), true, 'a leftover flag can always be removed');
  assert.equal(isFeatured({ featured: true }), true);
  assert.equal(isFeatured({}), false, 'existing posts without the field are not featured');
  assert.deepEqual(featuredRequestBody(1), { featured: true });
  assert.deepEqual(featuredRequestBody(undefined), { featured: false });
  assert.equal(featuredButtonLabel({ featured: true }), 'Featured ★ (remove)');
  assert.equal(featuredButtonLabel({}), 'Feature');
});

test('the blog list toggles the flag without opening the editor; the public blog is untouched', () => {
  const list = code('app/admin/content/blog/page.js');
  assert.match(list, /apiFetch\(`\/admin\/blog\/\$\{post\._id\}\/featured`, \{ method: 'PATCH', body: featuredRequestBody\(!isFeatured\(post\)\) \}\)/);
  assert.match(list, /e\.stopPropagation\(\);/);
  assert.match(list, /canToggleFeatured\(p\) \? \(/);
  for (const rel of ['app/(public)/media/blog/page.js', 'app/(public)/media/blog/[slug]/page.js']) {
    if (fs.existsSync(path.join(root, rel))) assert.doesNotMatch(code(rel), /featured\b(?!Image)/, `${rel}: public layout unchanged`);
  }
});
