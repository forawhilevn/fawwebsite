const db = require('../db');
const path = require('path');
const multer = require('multer');
const mailer = require('../services/mailer');
const priv = require('../utils/privateStorage');
const { ensureOrderShippingSchema, ensureOrderDepositSchema, ensureComplaintSchema } = require('../services/orderSchema');

const STEPS = ['pending', 'confirmed', 'shipping', 'completed'];
const REASONS = ['paidNotConfirmed', 'notReceived', 'late', 'damaged', 'wrongItem', 'size', 'payment', 'other'];
const RESOLUTIONS = ['confirmPayment', 'resend', 'exchange', 'refund', 'advice'];

// Tiny in-memory throttle (per IP) so order codes cannot be guessed in bulk and the form cannot be spammed.
const hits = new Map();
function limited(req, bucket, max, windowMs) {
  const fwd = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
  const key = bucket + ':' + (fwd || req.ip || '');
  const now = Date.now();
  const list = (hits.get(key) || []).filter((ts) => now - ts < windowMs);
  list.push(now);
  hits.set(key, list);
  if (hits.size > 5000) { for (const [k, v] of hits) { if (!v.length || now - v[v.length - 1] > windowMs) hits.delete(k); } }
  return list.length > max;
}

// Optional photos (payment receipt etc.): up to 3 images, private storage, parsed before the form fields.
const IMG_EXT = ['.jpg', '.jpeg', '.png', '.webp', '.gif', '.heic', '.heif'];
const proofUpload = multer({
  storage: multer.diskStorage({
    destination: (req, file, cb) => cb(null, priv.DIR),
    filename: (req, file, cb) => cb(null, Date.now() + '-' + Math.round(Math.random() * 1e9) + path.extname(file.originalname).toLowerCase())
  }),
  fileFilter: (req, file, cb) => {
    const ok = IMG_EXT.includes(path.extname(file.originalname).toLowerCase()) && /^image\//.test(file.mimetype || '');
    if (!ok) req.proofRejected = true;
    cb(null, ok);
  },
  limits: { fileSize: 8 * 1024 * 1024, files: 3 }
}).array('proof', 3);

function uploadProof(req, res, next) {
  proofUpload(req, res, (err) => {
    if (err) { req.proofError = true; }
    next();
  });
}
function savedNames(req) { return (req.files || []).map((f) => f.filename); }

function toDate(v) {
  if (!v) return null;
  if (v instanceof Date) return v;
  let s = String(v);
  if (/^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d/.test(s)) s = s.replace(' ', 'T') + 'Z';
  const d = new Date(s);
  return isNaN(d.getTime()) ? null : d;
}
function fmtDate(v, locale) {
  const d = toDate(v);
  if (!d) return '';
  try {
    return d.toLocaleDateString(locale === 'en' ? 'en-GB' : 'vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', day: '2-digit', month: '2-digit', year: 'numeric' });
  } catch (e) { return ''; }
}
function cleanCode(v) { return String(v || '').trim().toUpperCase().replace(/\s+/g, ''); }
function validCode(c) { return /^FAW[A-Z0-9]{4,30}$/.test(c); }

async function loadOrderView(code) {
  await ensureOrderShippingSchema();
  await ensureOrderDepositSchema();
  const order = await db('orders').where({ order_code: code }).first();
  if (!order) return null;
  const items = await db('order_items').where({ order_id: order.id });
  return { order, items };
}

async function showTrack(req, res, next) {
  try {
    const locale = res.locals.locale;
    const t = res.locals.t;
    const raw = cleanCode(req.query.code);
    const view = {
      title: `${t('track.title')} — FOR A WHILE`,
      bodyClass: 'page-track',
      code: raw,
      order: null, items: [], steps: STEPS, stepIndex: 0, cancelled: false, placedAt: '', trackUrl: '',
      error: ''
    };
    if (raw) {
      if (limited(req, 'lookup', 30, 10 * 60 * 1000)) {
        view.error = t('track.tooMany');
      } else if (!validCode(raw)) {
        view.error = t('track.notFound');
      } else {
        const found = await loadOrderView(raw);
        if (!found) {
          view.error = t('track.notFound');
        } else {
          const order = found.order;
          view.order = order;
          view.items = found.items;
          view.cancelled = order.status === 'cancelled';
          view.stepIndex = Math.max(0, STEPS.indexOf(order.status));
          view.placedAt = fmtDate(order.created_at, locale);
          view.trackUrl = /^https?:\/\//i.test(order.tracking_url || '') ? order.tracking_url : '';
        }
      }
    }
    res.status(view.error ? 404 : 200).render('track', view);
  } catch (err) {
    next(err);
  }
}

function complaintView(res, found, extra) {
  const t = res.locals.t;
  return Object.assign({
    title: `${t('complaint.title')} — FOR A WHILE`,
    bodyClass: 'page-track page-complaint',
    code: found.order.order_code,
    order: found.order, items: found.items,
    placedAt: fmtDate(found.order.created_at, res.locals.locale),
    reasons: REASONS, resolutions: RESOLUTIONS,
    errors: [], form: {}, sent: false, ref: ''
  }, extra || {});
}

async function showComplaint(req, res, next) {
  try {
    const prefix = res.locals.locale === 'en' ? '/en' : '';
    const code = cleanCode(req.query.code);
    if (!validCode(code)) return res.redirect(`${prefix}/track`);
    if (limited(req, 'lookup', 30, 10 * 60 * 1000)) return res.redirect(`${prefix}/track?code=${encodeURIComponent(code)}`);
    const found = await loadOrderView(code);
    if (!found) return res.redirect(`${prefix}/track?code=${encodeURIComponent(code)}`);
    const errors = req.query.err === 'many' ? [res.locals.t('track.tooMany')] : [];
    const ref = /^\d{1,9}$/.test(String(req.query.ref || '')) ? String(req.query.ref) : '';
    res.render('complaint', complaintView(res, found, { sent: req.query.sent === '1', ref, errors }));
  } catch (err) {
    next(err);
  }
}

async function submitComplaint(req, res, next) {
  try {
    const t = res.locals.t;
    const prefix = res.locals.locale === 'en' ? '/en' : '';
    const code = cleanCode(req.body.code);
    const base = `${prefix}/track/complaint?code=${encodeURIComponent(code)}`;
    const files = savedNames(req);
    if (String(req.body.website || '').trim()) { priv.remove(files); return res.redirect(base + '&sent=1'); } // honeypot
    if (limited(req, 'complaint', 5, 60 * 60 * 1000)) { priv.remove(files); return res.redirect(base + '&err=many'); }
    if (!validCode(code)) { priv.remove(files); return res.redirect(`${prefix}/track`); }

    await ensureComplaintSchema();
    const found = await loadOrderView(code);
    if (!found) { priv.remove(files); return res.redirect(`${prefix}/track?code=${encodeURIComponent(code)}`); }
    const order = found.order;

    const b = req.body;
    const name = String(b.customerName || '').trim().slice(0, 120);
    const email = String(b.email || '').trim().slice(0, 160);
    const phone = String(b.phone || '').trim().slice(0, 40);
    const reason = REASONS.includes(b.reason) ? b.reason : '';
    const resolution = RESOLUTIONS.includes(b.resolution) ? b.resolution : '';
    const message = String(b.message || '').trim().slice(0, 3000);
    const picked = [].concat(b.itemIds || []).map((x) => String(x));
    const itemsText = found.items.filter((it) => picked.includes(String(it.id)))
      .map((it) => it.product_name + (it.variant_label ? ' (' + it.variant_label + ')' : '') + ' x' + it.quantity).join('\n');
    const payLines = [
      ['Số tiền đã chuyển', String(b.payAmount || '').trim().slice(0, 40)],
      ['Thời gian chuyển', String(b.payTime || '').trim().slice(0, 60)],
      ['Ngân hàng chuyển', String(b.payBank || '').trim().slice(0, 80)],
      ['Nội dung chuyển khoản', String(b.payNote || '').trim().slice(0, 160)]
    ].filter((p) => p[1]).map((p) => p[0] + ': ' + p[1]);

    const errors = [];
    if (!name) errors.push(t('complaint.err.name'));
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) errors.push(t('complaint.err.email'));
    if (phone && !/^(\+?84|0)\d{8,10}$/.test(phone.replace(/[\s.\-]/g, ''))) errors.push(t('complaint.err.phone'));
    if (!reason) errors.push(t('complaint.err.reason'));
    if (!resolution) errors.push(t('complaint.err.resolution'));
    if (message.length < 10) errors.push(t('complaint.err.message'));
    if (req.proofError || req.proofRejected) errors.push(t('track.complaint.errImage'));
    if (errors.length) {
      priv.remove(files);
      return res.status(400).render('complaint', complaintView(res, found, {
        errors, form: Object.assign({}, b, { itemIds: picked, customerName: name, email, phone, message })
      }));
    }

    const inserted = await db('order_complaints').insert({
      order_id: order.id, order_code: order.order_code, customer_name: name, contact: email, phone: phone || null,
      reason, resolution, items_text: itemsText || null, pay_info: payLines.length ? payLines.join('\n') : null,
      message, status: 'new', locale: res.locals.locale, images: files.length ? JSON.stringify(files) : null
    }).returning('id');
    const id = typeof inserted[0] === 'object' ? inserted[0].id : inserted[0];
    mailer.sendComplaint(id); // fire and forget: mail trouble must never block the customer
    return res.redirect(base + '&sent=1&ref=' + id);
  } catch (err) {
    next(err);
  }
}

module.exports = { showTrack, showComplaint, submitComplaint, uploadProof, REASONS };
