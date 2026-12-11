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

// Customer complaints sent from the order-tracking page.
let complaintReady = null;
function ensureComplaintSchema() {
  if (!complaintReady) {
    complaintReady = db.schema.hasTable('order_complaints').then((has) => {
      if (has) return null;
      return db.schema.createTable('order_complaints', (t) => {
        t.increments('id');
        t.integer('order_id').unsigned().nullable();
        t.string('order_code', 40).notNullable();
        t.string('customer_name', 120).notNullable();
        t.string('contact', 160).notNullable();
        t.string('reason', 40).notNullable();
        t.text('message').notNullable();
        t.string('status', 20).notNullable().defaultTo('new');
        t.string('locale', 5).nullable();
        t.text('images').nullable();
        t.string('phone', 40).nullable();
        t.string('resolution', 40).nullable();
        t.text('items_text').nullable();
        t.text('pay_info').nullable();
        t.string('reason_label', 160).nullable();
        t.string('resolution_label', 160).nullable();
        t.timestamp('created_at').defaultTo(db.fn.now());
        t.timestamp('handled_at').nullable();
      });
    }).then(() => db.schema.hasColumn('order_complaints', 'images')).then((has) => {
      if (has) return null;
      return db.schema.alterTable('order_complaints', (t) => { t.text('images').nullable(); });
    }).then(() => db.schema.hasColumn('order_complaints', 'resolution')).then((has) => {
      if (has) return null;
      return db.schema.alterTable('order_complaints', (t) => {
        t.string('phone', 40).nullable();
        t.string('resolution', 40).nullable();
        t.text('items_text').nullable();
        t.text('pay_info').nullable();
      });
    }).then(() => db.schema.hasColumn('order_complaints', 'reason_label')).then((has) => {
      if (has) return null;
      return db.schema.alterTable('order_complaints', (t) => {
        t.string('reason_label', 160).nullable();
        t.string('resolution_label', 160).nullable();
      });
    }).catch((err) => { complaintReady = null; throw err; });
  }
  return complaintReady;
}

// Which ad / link the customer came from (UTM tags saved by /js/pixel.js). Only shown in the admin.
let utmReady = null;
function ensureOrderUtmSchema() {
  if (!utmReady) {
    utmReady = db.schema.hasColumn('orders', 'utm_source').then((has) => {
      if (has) return null;
      return db.schema.alterTable('orders', (t) => {
        t.string('utm_source', 100).nullable();
        t.string('utm_medium', 100).nullable();
        t.string('utm_campaign', 100).nullable();
        t.string('utm_content', 100).nullable();
        t.string('utm_term', 100).nullable();
      });
    }).catch((err) => { utmReady = null; throw err; });
  }
  return utmReady;
}

module.exports = { ensureOrderDepositSchema, ensureOrderShippingSchema, ensureComplaintSchema, ensureOrderUtmSchema };
