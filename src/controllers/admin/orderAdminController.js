const db = require('../../db');
const mailer = require('../../services/mailer');
const { ensureOrderShippingSchema } = require('../../services/orderSchema');

const CARRIERS = ['GHTK', 'GHN', 'Viettel Post', 'J&T Express', 'Ninja Van', 'SPX Express', 'VNPost', 'Ahamove / Grab', 'Khác'];
const STATUSES = ['pending', 'confirmed', 'shipping', 'completed', 'cancelled'];

async function listOrders(req, res, next) {
  try {
    const orders = await db('orders').orderBy('created_at', 'desc');
    res.render('admin/orders', {
      title: 'Quản lý đơn hàng - FAW Admin',
      orders,
      statuses: STATUSES
    });
  } catch (err) {
    next(err);
  }
}

async function showOrder(req, res, next) {
  try {
    const order = await db('orders').where('id', req.params.id).first();
    if (!order) return res.redirect('/admin/don-hang');

    const items = await db('order_items').where('order_id', order.id);
    await ensureOrderShippingSchema();
    const fresh = await db('orders').where('id', order.id).first();

    res.render('admin/order-detail', {
      title: `Đơn hàng ${order.order_code} - FAW Admin`,
      order: fresh || order,
      items,
      statuses: STATUSES,
      carriers: CARRIERS,
      flash: req.query.msg ? { ok: req.query.ok === '1', text: String(req.query.msg).slice(0, 300) } : null
    });
  } catch (err) {
    next(err);
  }
}

async function updateStatus(req, res, next) {
  try {
    const { status } = req.body;
    if (!STATUSES.includes(status)) {
      return res.redirect('/admin/don-hang');
    }
    await db('orders').where('id', req.params.id).update({ status });
    res.redirect(req.body.redirectTo || `/admin/don-hang/${req.params.id}`);
  } catch (err) {
    next(err);
  }
}

async function markPaid(req, res, next) {
  try {
    await db('orders').where('id', req.params.id).update({ payment_status: 'paid' });
    res.redirect(req.body.redirectTo || `/admin/don-hang/${req.params.id}`);
  } catch (err) {
    next(err);
  }
}

async function markUnpaid(req, res, next) {
  try {
    await db('orders').where('id', req.params.id).update({ payment_status: 'unpaid' });
    res.redirect(req.body.redirectTo || `/admin/don-hang/${req.params.id}`);
  } catch (err) {
    next(err);
  }
}

// Admin types the carrier + tracking code; optionally e-mails the customer a second message.
async function saveShipping(req, res, next) {
  try {
    await ensureOrderShippingSchema();
    const id = req.params.id;
    const order = await db('orders').where('id', id).first();
    if (!order) return res.redirect('/admin/don-hang');
    let carrier = String(req.body.carrier || '').trim();
    if (carrier === 'Khác') carrier = String(req.body.carrierOther || '').trim() || 'Khác';
    const tracking = String(req.body.trackingCode || '').trim().slice(0, 120);
    let url = String(req.body.trackingUrl || '').trim().slice(0, 500);
    if (url && !/^https?:\/\//i.test(url)) url = 'https://' + url;
    const back = (ok, msg) => res.redirect('/admin/don-hang/' + id + '?ok=' + (ok ? '1' : '0') + '&msg=' + encodeURIComponent(msg));
    if (!carrier || !tracking) return back(false, 'Vui lòng chọn đơn vị vận chuyển và nhập mã vận đơn.');

    const patch = { carrier: carrier.slice(0, 80), tracking_code: tracking, tracking_url: url || null };
    if (req.body.setShipping === '1' && (order.status === 'pending' || order.status === 'confirmed')) patch.status = 'shipping';
    await db('orders').where('id', id).update(patch);

    if (req.body.notify !== '1') return back(true, 'Đã lưu mã vận đơn (chưa gửi email cho khách).');
    const r = await mailer.sendShippingUpdate(id);
    if (r.ok) {
      await db('orders').where('id', id).update({ shipped_notified_at: db.fn.now() });
      return back(true, 'Đã lưu và gửi email mã vận đơn cho khách.');
    }
    return back(false, 'Đã lưu mã vận đơn nhưng chưa gửi được email: ' + r.reason);
  } catch (err) {
    next(err);
  }
}

module.exports = { saveShipping, listOrders, showOrder, updateStatus, markPaid, markUnpaid };
