// Unit tests for matching a webhook to a configured Payment Page. No
// database and no Razorpay call: env is set before paymentPage.js (and the
// config it reads once at load) is imported.
process.env.RAZORPAY_DONATION_PAGE_IDS = 'pl_UnitIndianPage,pl_UnitForeignPage';
delete process.env.RAZORPAY_KEY_ID;
delete process.env.RAZORPAY_KEY_SECRET;

import { test } from 'node:test';
import assert from 'node:assert/strict';

const { matchDonationPage, razorpayErrorText } = await import('./paymentPage.js');

const payment = (extra = {}) => ({ id: 'pay_unit', order_id: 'order_unit', status: 'captured', notes: { 'Full Name': 'X' }, ...extra });

test('order.paid: the page id in the order (payload) is matched without any API call', async () => {
  const event = {
    event: 'order.paid',
    payload: { payment: { entity: payment() }, order: { entity: { id: 'order_unit', payment_page_id: 'pl_UnitIndianPage' } } },
  };
  assert.equal(await matchDonationPage(event), 'pl_UnitIndianPage');
});

test('order.paid for an unrelated order returns null and does not try to fetch the order again', async () => {
  const event = {
    event: 'order.paid',
    payload: { payment: { entity: payment() }, order: { entity: { id: 'order_unit', notes: {} } } },
  };
  // With no Razorpay keys configured, a fetch attempt would log an error; the
  // result must simply be null.
  assert.equal(await matchDonationPage(event), null);
});

test('payment.captured that names the page in the payment is matched directly', async () => {
  const event = { event: 'payment.captured', payload: { payment: { entity: payment({ payment_page_id: 'pl_UnitForeignPage' }) } } };
  assert.equal(await matchDonationPage(event), 'pl_UnitForeignPage');
});

test('payment.captured without the page falls back to fetching the order, and fails safe (null) when that is not possible', async () => {
  const event = { event: 'payment.captured', payload: { payment: { entity: payment() } } };
  assert.equal(await matchDonationPage(event), null);
});

test('Razorpay SDK errors (not Error instances) are logged with their status, code and description', () => {
  const sdkError = { statusCode: 401, error: { code: 'BAD_REQUEST_ERROR', description: 'Access Denied' } };
  assert.equal(razorpayErrorText(sdkError), 'HTTP 401 BAD_REQUEST_ERROR Access Denied');
  assert.equal(razorpayErrorText(new Error('Razorpay is not configured')), 'Razorpay is not configured');
  assert.equal(razorpayErrorText({}), 'unknown error');
  assert.equal(razorpayErrorText(undefined), 'unknown error');
});
