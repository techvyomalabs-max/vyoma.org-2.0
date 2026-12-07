// Donation receipts on email + WhatsApp, including hosted Razorpay Payment
// Pages. Same disposable-only setup as the rest of this suite: a throwaway
// in-memory MongoDB, no SMTP configured (sendMail takes its "log instead of
// sending" path), and the Meta Graph API replaced by a local stub of
// globalThis.fetch -- no real WhatsApp message, email or Razorpay call is
// ever made. Env vars are set before any app module is imported, since
// src/config/env.js reads them once at load time.
process.env.RAZORPAY_WEBHOOK_SECRET = 'test_webhook_secret_for_receipts';
process.env.RAZORPAY_DONATION_PAGE_IDS = 'pl_TestIndianPage1,pl_TestForeignPage2';
process.env.RAZORPAY_FCRA_PAGE_IDS = 'pl_TestForeignPage2';
process.env.WHATSAPP_PHONE_NUMBER_ID = 'test-phone-number-id';
process.env.WHATSAPP_ACCESS_TOKEN = 'test-access-token-never-logged';

import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';

let mem;
let server;
let baseUrl;
let DonationModel;
let sendDonationReceiptIfNeeded;
const realFetch = globalThis.fetch;

// --- Meta Graph API stub -------------------------------------------------
const graphCalls = [];
let graphFails = false;
function graphStub(url, init) {
  graphCalls.push({ url: String(url), init });
  if (String(url).endsWith('/media')) {
    return Promise.resolve(new Response(JSON.stringify({ id: 'media-123' }), { status: 200 }));
  }
  if (graphFails) {
    return Promise.resolve(
      new Response(JSON.stringify({ error: { message: 'Template name does not exist in the translation', code: 132001 } }), { status: 400 })
    );
  }
  return Promise.resolve(new Response(JSON.stringify({ messages: [{ id: 'wamid.test' }] }), { status: 200 }));
}

before(async () => {
  mem = await MongoMemoryServer.create();
  await mongoose.connect(mem.getUri());
  const { createApp } = await import('../../app.js');
  ({ DonationModel } = await import('./donation.model.js'));
  ({ sendDonationReceiptIfNeeded } = await import('./receipt.service.js'));
  // Unique indexes (razorpayPaymentId) must exist before the dedupe tests run.
  await DonationModel.init();
  const app = createApp();
  server = await new Promise((resolve) => {
    const s = app.listen(0, () => resolve(s));
  });
  baseUrl = `http://127.0.0.1:${server.address().port}`;
  // Only graph.facebook.com is stubbed; calls to this test's own server go
  // through the real fetch.
  globalThis.fetch = (url, init) =>
    String(url).startsWith('https://graph.facebook.com/') ? graphStub(url, init) : realFetch(url, init);
});

after(async () => {
  globalThis.fetch = realFetch;
  await new Promise((resolve) => server.close(resolve));
  await mongoose.disconnect();
  await mem.stop();
});

beforeEach(() => {
  graphCalls.length = 0;
  graphFails = false;
});

function sign(bodyString) {
  return crypto.createHmac('sha256', process.env.RAZORPAY_WEBHOOK_SECRET).update(bodyString).digest('hex');
}

async function sendWebhook(body, eventId = `evt_${Math.random()}`) {
  const bodyString = JSON.stringify(body);
  const res = await realFetch(`${baseUrl}/api/v1/webhooks/razorpay`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-razorpay-signature': sign(bodyString), 'x-razorpay-event-id': eventId },
    body: bodyString,
  });
  return { res, body: await res.json() };
}

function pagePayment(id, overrides = {}) {
  return {
    id,
    entity: 'payment',
    amount: 250000,
    currency: 'INR',
    status: 'captured',
    order_id: `order_page_${id}`,
    email: 'donor@example.test',
    contact: '+91 98765 43210',
    created_at: 1764660000,
    payment_page_id: 'pl_TestIndianPage1',
    notes: { 'Full Name': 'Rama Sharma', 'PAN Number': 'abcde1234f', Address: '1 MG Road, Bengaluru' },
    ...overrides,
  };
}

const captured = (payment) => ({ event: 'payment.captured', created_at: Math.floor(Date.now() / 1000), payload: { payment: { entity: payment } } });

test('a captured payment from a configured Payment Page is recorded as a donation and the receipt goes out on WhatsApp with the PDF', async () => {
  const { res } = await sendWebhook(captured(pagePayment('pay_page_1')));
  assert.equal(res.status, 200);

  const d = await DonationModel.findOne({ razorpayPaymentId: 'pay_page_1' }).lean();
  assert.ok(d, 'a donation must be recorded for the Payment Page payment');
  assert.equal(d.source, 'payment_page');
  assert.equal(d.razorpayPaymentPageId, 'pl_TestIndianPage1');
  assert.equal(d.status, 'paid_verified');
  assert.equal(d.amount, 2500);
  assert.equal(d.fcra, false);
  assert.deepEqual(
    { name: d.donor.name, email: d.donor.email, phone: d.donor.phone, pan: d.donor.pan },
    { name: 'Rama Sharma', email: 'donor@example.test', phone: '919876543210', pan: 'ABCDE1234F' }
  );
  assert.match(d.receipt.receiptNo, /^VLLF\/\d{4}-\d{2}\/00001$/);

  // WhatsApp: PDF uploaded as media, then the approved template sent with it.
  assert.equal(d.receipt.whatsapp.status, 'sent');
  assert.equal(d.receipt.whatsapp.messageId, 'wamid.test');
  const upload = graphCalls.find((c) => c.url.endsWith('/media'));
  assert.ok(upload, 'the receipt PDF must be uploaded to Meta');
  const msgCall = graphCalls.find((c) => c.url.endsWith('/messages'));
  const msg = JSON.parse(msgCall.init.body);
  assert.equal(msg.to, '919876543210');
  assert.equal(msg.type, 'template');
  assert.equal(msg.template.name, 'donation_receipt');
  assert.equal(msg.template.components[0].parameters[0].type, 'document');
  assert.equal(msg.template.components[0].parameters[0].document.id, 'media-123');
  assert.deepEqual(
    msg.template.components[1].parameters.map((p) => p.text),
    ['Rama Sharma', '₹2,500.00', d.receipt.receiptNo]
  );

  // Email: SMTP is deliberately unconfigured here, so it is recorded as
  // failed (never a false "sent"), and the overall receipt stays retryable.
  assert.equal(d.receipt.email.status, 'failed');
  assert.equal(d.receipt.status, 'failed');
  assert.ok(!JSON.stringify(d).includes('test-access-token-never-logged'), 'the WhatsApp token must never be stored');
});

test('a redelivered webhook for the same Payment Page payment never creates a second donation or a second WhatsApp message', async () => {
  await sendWebhook(captured(pagePayment('pay_page_2')), 'evt_dup_a');
  await sendWebhook(captured(pagePayment('pay_page_2')), 'evt_dup_b'); // same payment, new event id
  assert.equal(await DonationModel.countDocuments({ razorpayPaymentId: 'pay_page_2' }), 1);
  assert.equal(graphCalls.filter((c) => c.url.endsWith('/messages')).length, 1);
});

test('a captured payment that belongs to no configured Payment Page and no known order is ignored', async () => {
  const before = await DonationModel.countDocuments();
  const { res } = await sendWebhook(captured(pagePayment('pay_other_product', { payment_page_id: undefined, order_id: null, notes: { course: 'Gita' } })));
  assert.equal(res.status, 200);
  assert.equal(await DonationModel.countDocuments(), before, 'a non-donation payment on the same Razorpay account must not become a donation');
  assert.equal(graphCalls.length, 0);
});

// Real Razorpay payment.captured payloads for Payment Pages do not name the
// page; the order does. order.paid carries the order, so no API call (and no
// API IP whitelist) is involved.
const orderPaid = (payment, order) => ({
  event: 'order.paid',
  created_at: Math.floor(Date.now() / 1000),
  payload: { payment: { entity: payment }, order: { entity: order } },
});

test('order.paid matches the Payment Page from the order in the payload, without fetching anything from Razorpay', async () => {
  const payment = pagePayment('pay_order_paid_1', { payment_page_id: undefined });
  const order = { id: payment.order_id, entity: 'order', status: 'paid', payment_page_id: 'pl_TestIndianPage1', notes: {} };
  const { res } = await sendWebhook(orderPaid(payment, order));
  assert.equal(res.status, 200);
  const d = await DonationModel.findOne({ razorpayPaymentId: 'pay_order_paid_1' }).lean();
  assert.ok(d, 'the donation is recorded');
  assert.equal(d.razorpayPaymentPageId, 'pl_TestIndianPage1');
  assert.equal(graphCalls.filter((c) => !c.url.includes('graph.facebook.com')).length, 0, 'no call other than WhatsApp');
});

test('the same payment arriving as payment.captured and order.paid is recorded once and receipted once', async () => {
  const payment = pagePayment('pay_both_events');
  const order = { id: payment.order_id, entity: 'order', status: 'paid', notes: {} };
  await sendWebhook(captured(payment));
  await sendWebhook(orderPaid(payment, order));
  assert.equal(await DonationModel.countDocuments({ razorpayPaymentId: 'pay_both_events' }), 1);
  assert.equal(graphCalls.filter((c) => c.url.endsWith('/messages')).length, 1);
});

test('an order.paid for another product on the same account is ignored', async () => {
  const before = await DonationModel.countDocuments();
  const payment = pagePayment('pay_other_order_paid', { payment_page_id: undefined, notes: { course: 'Gita' } });
  const order = { id: payment.order_id, entity: 'order', status: 'paid', notes: {} };
  const { res } = await sendWebhook(orderPaid(payment, order));
  assert.equal(res.status, 200);
  assert.equal(await DonationModel.countDocuments(), before);
});

test('an FCRA Payment Page donation is flagged fcra even when charged in INR', async () => {
  await sendWebhook(captured(pagePayment('pay_page_fcra', { payment_page_id: 'pl_TestForeignPage2' })));
  const d = await DonationModel.findOne({ razorpayPaymentId: 'pay_page_fcra' }).lean();
  assert.equal(d.fcra, true);
});

test('a failed WhatsApp send is recorded per channel, and a retry re-sends only WhatsApp with the same receipt number', async () => {
  graphFails = true;
  await sendWebhook(captured(pagePayment('pay_page_retry')));
  let d = await DonationModel.findOne({ razorpayPaymentId: 'pay_page_retry' }).lean();
  assert.equal(d.receipt.whatsapp.status, 'failed');
  assert.match(d.receipt.whatsapp.failureReason, /132001/);
  assert.equal(d.receipt.status, 'failed');
  const firstReceiptNo = d.receipt.receiptNo;

  graphFails = false;
  graphCalls.length = 0;
  await sendDonationReceiptIfNeeded(d._id);
  d = await DonationModel.findById(d._id).lean();
  assert.equal(d.receipt.whatsapp.status, 'sent');
  assert.equal(d.receipt.receiptNo, firstReceiptNo, 'a retry must keep the original receipt number');
  assert.equal(graphCalls.filter((c) => c.url.endsWith('/messages')).length, 1);

  // Third attempt: WhatsApp already sent, so it must not be sent again.
  graphCalls.length = 0;
  await sendDonationReceiptIfNeeded(d._id);
  assert.equal(graphCalls.filter((c) => c.url.endsWith('/messages')).length, 0);
});

test('a site-checkout donation with a phone number also gets the WhatsApp receipt', async () => {
  const d0 = await DonationModel.create({
    donor: { name: 'Sita Devi', email: 'sita@example.test', phone: '919000000000' },
    schemeId: new mongoose.Types.ObjectId(),
    schemeSlug: 'vidya-daanam',
    amount: 1000,
    currency: 'INR',
    razorpayOrderId: 'order_site_receipt_1',
    status: 'order_created',
  });
  await sendWebhook({
    event: 'payment.captured',
    created_at: Math.floor(Date.now() / 1000),
    payload: { payment: { entity: { id: 'pay_site_1', order_id: 'order_site_receipt_1', status: 'captured', amount: 100000, currency: 'INR' } } },
  });
  const d = await DonationModel.findById(d0._id).lean();
  assert.equal(d.status, 'paid_verified');
  assert.equal(d.source, 'checkout');
  assert.equal(d.receipt.whatsapp.status, 'sent');
});

test('POST /donations/orders rejects a malformed WhatsApp number or PAN, and still accepts a donor with neither (older clients)', async () => {
  const post = async (donor) => {
    const res = await realFetch(`${baseUrl}/api/v1/donations/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ schemeSlug: 'any-scheme', amount: 500, currency: 'INR', donor }),
    });
    return { res, body: await res.json() };
  };

  const badPhone = await post({ name: 'Jane Doe', email: 'jane@example.test', phone: '123' });
  assert.equal(badPhone.res.status, 422);
  assert.ok(badPhone.body.details?.phone || JSON.stringify(badPhone.body).includes('phone'));

  const badPan = await post({ name: 'Jane Doe', email: 'jane@example.test', pan: 'NOTAPAN' });
  assert.equal(badPan.res.status, 422);
  assert.ok(JSON.stringify(badPan.body).includes('pan'));

  // Valid donor (no phone/PAN) passes donor validation and fails later on the
  // unknown scheme -- i.e. it is NOT a validation error.
  const ok = await post({ name: 'Jane Doe', email: 'jane@example.test' });
  assert.notEqual(ok.body.code, 'VALIDATION_ERROR');
});
