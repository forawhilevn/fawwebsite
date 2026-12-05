const db = require('../db');

// Orders paid by COD put down a deposit first: remember how much (lazy, safe to repeat).
let ready = null;
function ensureOrderDepositSchema() {
  if (!ready) {
    ready = db.schema.hasColumn('orders', 'deposit_amount').then((has) => {
      if (has) return null;
      return db.schema.alterTable('orders', (t) => { t.integer('deposit_amount').unsigned().notNullable().defaultTo(0); });
    }).catch((err) => { ready = null; throw err; });
  }
  return ready;
}

// Shipping hand-over info typed by the admin (carrier + tracking code) and when the customer was e-mailed.
let shipReady = null;
function ensureOrderShippingSchema() {
  if (!shipReady) {
    shipReady = db.schema.hasColumn('orders', 'tracking_code').then((has) => {
      if (has) return null;
      return db.schema.alterTable('orders', (t) => {
        t.string('carrier', 80).nullable();
        t.string('tracking_code', 120).nullable();
        t.string('tracking_url', 500).nullable();
        t.timestamp('shipped_notified_at').nullable();
      });
    }).catch((err) => { shipReady = null; throw err; });
  }
  return shipReady;
}

module.exports = { ensureOrderDepositSchema, ensureOrderShippingSchema };
