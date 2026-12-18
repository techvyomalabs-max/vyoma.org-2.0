import { DonationModel } from '../donations/donation.model.js';
import { VERIFIED_PAYMENT_STATUSES } from '../donations/donationStatuses.js';
import { zonedDayBounds } from './analyticsQuery.js';

// Authorised aggregate donation figures for the analytics reports: verified
// payments only (paid_verified, receipt_sent), counted by the payment time
// within the report's calendar days in the property time zone, grouped by
// currency. Amounts are never converted or combined across currencies, and
// no donor, payment, order or receipt detail leaves this function.
const MAX_CURRENCIES = 20;

export function createDonationTotals({ timeZone = 'Asia/Kolkata', model = DonationModel } = {}) {
  return {
    async totals({ startDate, endDate }) {
      const { start, end } = zonedDayBounds(startDate, endDate, timeZone);
      const rows = await model
        .aggregate([
          { $match: { status: { $in: [...VERIFIED_PAYMENT_STATUSES] }, paidAt: { $gte: start, $lt: end } } },
          { $group: { _id: { $toUpper: { $ifNull: ['$currency', 'INR'] } }, amount: { $sum: '$amount' }, donations: { $sum: 1 } } },
          { $sort: { _id: 1 } },
          { $limit: MAX_CURRENCIES },
        ])
        .option({ maxTimeMS: 5000 });
      return rows.map((row) => ({ currency: String(row._id), amount: Math.round(row.amount * 100) / 100, donations: row.donations }));
    },
  };
}
