const db = require('../db');
const path = require('path');
const multer = require('multer');
const mailer = require('../services/mailer');
const priv = require('../utils/privateStorage');
const { ensureOrderShippingSchema, ensureOrderDepositSchema, ensureComplaintSchema } = require('../services/orderSchema');

const STEPS = ['pending', 'confirmed', 'shipping', 'completed'];
const REASONS = ['paidNotConfirmed', 'notReceived', 'late', 'damaged', 'wrongItem', 'size', 'payment', 'other'];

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

async function showTrack(req, res, next) {
  try {
    const locale = res.locals.locale;
    const t = res.locals.t;
    const raw = cleanCode(req.query.code);
    const view = {
      title: `${t('track.title')} — FOR A WHILE`,
      bodyClass: 'page-track',
      code: raw,
      order: null, items: [], steps: STEPS, stepIndex: 0, cancelled: false, placedAt: '',
      error: '', sent: req.query.sent === '1', complaintError: req.query.err === 'many' ? t('track.tooMany') : '', reasons: REASONS, form: {}
    };
    if (raw) {
      if (limited(req, 'lookup', 30, 10 * 60 * 1000)) {
        view.error = t('track.tooMany');
      } else if (!validCode(raw)) {
        view.error = t('track.notFound');
      } else {
        await ensureOrderShippingSchema();
        await ensureOrderDepositSchema();
        const order = await db('orders').where({ order_code: raw }).first();
        if (!order) {
          view.error = t('track.notFound');
        } else {
          view.order = order;
          view.items = await db('order_items').where({ order_id: order.id });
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

async function submitComplaint(req, res, next) {
  try {
    const t = res.locals.t;
    const prefix = res.locals.locale === 'en' ? '/en' : '';
    const code = cleanCode(req.body.code);
    const back = (q) => res.redirect(`${prefix}/track?code=${encodeURIComponent(code)}${q || ''}#complaint`);
    const files = savedNames(req);
    if (String(req.body.website || '').trim()) { priv.remove(files); return back('&sent=1'); } // honeypot: pretend it worked
    if (limited(req, 'complaint', 5, 60 * 60 * 1000)) { priv.remove(files); return back('&err=many'); }
    if (!validCode(code)) { priv.remove(files); return res.redirect(`${prefix}/track`); }

    await ensureComplaintSchema();
    const order = await db('orders').where({ order_code: code }).first();
    if (!order) { priv.remove(files); return res.redirect(`${prefix}/track?code=${encodeURIComponent(code)}`); }

    const name = String(req.body.customerName || '').trim().slice(0, 120);
    const contact = String(req.body.contact || '').trim().slice(0, 160);
    const reason = REASONS.includes(req.body.reason) ? req.body.reason : '';
    const message = String(req.body.message || '').trim().slice(0, 3000);
    const okContact = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contact) || /^(\+?84|0)\d{8,10}$/.test(contact.replace(/[\s.\-]/g, ''));
    const imgBad = req.proofError || req.proofRejected;
    if (!name || !okContact || !reason || message.length < 10 || imgBad) {
      priv.remove(files);
      // re-render the page with the typed values and a message in the right language
      const items = await db('order_items').where({ order_id: order.id });
      await ensureOrderShippingSchema();
      const o = await db('orders').where({ id: order.id }).first();
      return res.status(400).render('track', {
        title: `${t('track.title')} — FOR A WHILE`, bodyClass: 'page-track', code,
        order: o, items, steps: STEPS, stepIndex: Math.max(0, STEPS.indexOf(o.status)), cancelled: o.status === 'cancelled',
        placedAt: fmtDate(o.created_at, res.locals.locale), trackUrl: /^https?:\/\//i.test(o.tracking_url || '') ? o.tracking_url : '',
        error: '', sent: false, complaintError: imgBad ? t('track.complaint.errImage') : t('track.complaint.err'), reasons: REASONS,
        form: { customerName: name, contact, reason, message }
      });
    }

    const inserted = await db('order_complaints').insert({
      order_id: order.id, order_code: order.order_code, customer_name: name, contact, reason, message, status: 'new', locale: res.locals.locale,
      images: files.length ? JSON.stringify(files) : null
    }).returning('id');
    const id = typeof inserted[0] === 'object' ? inserted[0].id : inserted[0];
    mailer.sendComplaint(id); // fire and forget: mail trouble must never block the customer
    return back('&sent=1');
  } catch (err) {
    next(err);
  }
}

module.exports = { showTrack, submitComplaint, uploadProof, REASONS };
