const db = require('../../db');
const { ensureComplaintSchema } = require('../../services/orderSchema');

const priv = require('../../utils/privateStorage');
const options = require('../../services/complaintOptions');

const REASON_LABELS = {
  paidNotConfirmed: 'Đã thanh toán nhưng FAW chưa xác nhận',
  notReceived: 'Chưa nhận được hàng', late: 'Giao hàng chậm', damaged: 'Hàng lỗi / hư hỏng', wrongItem: 'Giao sai sản phẩm',
  size: 'Đổi size / không vừa', payment: 'Vấn đề thanh toán', other: 'Khác'
};

function parseImages(v) {
  try { const a = JSON.parse(v || '[]'); return Array.isArray(a) ? a.filter((n) => priv.filePath(n)) : []; } catch (e) { return []; }
}

// Payment proofs are private: only reachable here, behind the admin login.
function serveProof(req, res) {
  const p = priv.filePath(req.params.file);
  if (!p) return res.status(404).end();
  res.set('X-Content-Type-Options', 'nosniff');
  res.set('Cache-Control', 'private, no-store');
  res.sendFile(p, (err) => { if (err && !res.headersSent) res.status(404).end(); });
}

const RESOLUTION_LABELS = { confirmPayment: 'Xác nhận thanh toán', resend: 'Giao lại / gửi bù hàng', exchange: 'Đổi hàng', refund: 'Hoàn tiền', advice: 'Chỉ cần tư vấn' };

async function listComplaints(req, res, next) {
  try {
    await ensureComplaintSchema();
    const rows = await db('order_complaints').orderBy('created_at', 'desc').limit(300);
    const ids = rows.map((r) => r.order_id).filter(Boolean);
    const orders = ids.length ? await db('orders').whereIn('id', ids).select('id') : [];
    const exist = new Set(orders.map((o) => o.id));
    res.render('admin/complaints', {
      title: 'Khiếu nại - FAW Admin',
      complaints: rows.map((r) => Object.assign({}, r, { orderExists: exist.has(r.order_id), reasonLabel: r.reason_label || REASON_LABELS[r.reason] || r.reason, imageList: parseImages(r.images), resolutionLabel: r.resolution_label || RESOLUTION_LABELS[r.resolution] || '' })),
      newCount: rows.filter((r) => r.status === 'new').length
    });
  } catch (err) {
    next(err);
  }
}

async function toggleHandled(req, res, next) {
  try {
    await ensureComplaintSchema();
    const row = await db('order_complaints').where('id', req.params.id).first();
    if (row) {
      const done = row.status === 'handled';
      await db('order_complaints').where('id', row.id).update({ status: done ? 'new' : 'handled', handled_at: done ? null : db.fn.now() });
    }
    res.redirect('/admin/khieu-nai');
  } catch (err) {
    next(err);
  }
}

async function showOptions(req, res, next) {
  try {
    res.render('admin/complaint-options', {
      title: 'Tuỳ chọn khiếu nại - FAW Admin',
      reasons: await options.list('reason', { all: true }),
      resolutions: await options.list('resolution', { all: true }),
      saved: req.query.saved === '1'
    });
  } catch (err) {
    next(err);
  }
}

async function saveOptions(req, res, next) {
  try {
    if (req.params.kind) {
      await options.saveKind(req.params.kind, req.body);
    } else {
      // one form for the whole page: { reason: {opt, nw}, resolution: {opt, nw} }
      for (const kind of options.KINDS) {
        if (req.body && req.body[kind]) await options.saveKind(kind, req.body[kind]);
      }
    }
    res.redirect('/admin/khieu-nai/tuy-chon?saved=1');
  } catch (err) {
    next(err);
  }
}

module.exports = { listComplaints, toggleHandled, serveProof, showOptions, saveOptions };
