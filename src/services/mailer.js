// Gui email qua SMTP Gmail (SSL cong 465) - khong can cai them thu vien.
// Can: SMTP_USER (dia chi Gmail gui), SMTP_PASS (Mat khau ung dung 16 ky tu cua Google).
const tls = require('tls');
const crypto = require('crypto');

function isConfigured() {
  return Boolean(process.env.SMTP_USER && process.env.SMTP_PASS);
}

function encodeHeader(text) {
  return '=?UTF-8?B?' + Buffer.from(String(text), 'utf8').toString('base64') + '?=';
}

function buildMessage({ from, fromName, to, subject, text }) {
  const body = Buffer.from(text, 'utf8').toString('base64').replace(/(.{76})/g, '$1\r\n');
  return [
    'From: ' + encodeHeader(fromName) + ' <' + from + '>',
    'To: <' + to + '>',
    'Subject: ' + encodeHeader(subject),
    'Date: ' + new Date().toUTCString(),
    'Message-ID: <' + crypto.randomBytes(12).toString('hex') + '@' + (from.split('@')[1] || 'faw') + '>',
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset=UTF-8',
    'Content-Transfer-Encoding: base64',
    '',
    body,
    ''
  ].join('\r\n');
}

// conn (tuy chon) chi dung khi kiem thu: { host, port, tlsOptions }
function sendMail({ to, subject, text }, conn = {}) {
  return new Promise((resolve, reject) => {
    if (!isConfigured()) return reject(new Error('SMTP chua duoc cau hinh'));
    const user = process.env.SMTP_USER;
    const pass = String(process.env.SMTP_PASS).replace(/\s+/g, '');
    const host = conn.host || process.env.SMTP_HOST || 'smtp.gmail.com';
    const port = Number(conn.port || process.env.SMTP_PORT || 465);

    const socket = tls.connect(Object.assign({ host, port, servername: host }, conn.tlsOptions || {}));
    socket.setEncoding('utf8');
    socket.setTimeout(20000);

    let buffer = '';
    let lines = [];
    const responses = [];
    const waiters = [];
    let finished = false;

    function fail(err) {
      if (finished) return;
      finished = true;
      socket.destroy();
      reject(err);
    }

    function deliver(resp) {
      const waiter = waiters.shift();
      if (waiter) waiter(resp);
      else responses.push(resp);
    }

    socket.on('data', (chunk) => {
      buffer += chunk;
      let idx;
      while ((idx = buffer.indexOf('\r\n')) >= 0) {
        const line = buffer.slice(0, idx);
        buffer = buffer.slice(idx + 2);
        lines.push(line);
        if (/^\d{3}( |$)/.test(line)) {
          deliver({ code: Number(line.slice(0, 3)), text: lines.join('\n') });
          lines = [];
        }
      }
    });
    socket.on('error', fail);
    socket.on('timeout', () => fail(new Error('SMTP timeout')));
    socket.on('close', () => fail(new Error('SMTP ket noi bi dong')));

    function read() {
      return new Promise((res) => {
        const queued = responses.shift();
        if (queued) res(queued);
        else waiters.push(res);
      });
    }

    async function expect(codes, command) {
      if (command !== undefined) socket.write(command + '\r\n');
      const resp = await read();
      if (codes.indexOf(resp.code) === -1) {
        throw new Error('SMTP ' + resp.code + ': ' + resp.text.replace(/\s+/g, ' ').slice(0, 200));
      }
      return resp;
    }

    socket.once('secureConnect', async () => {
      try {
        await expect([220]);
        await expect([250], 'EHLO faw.local');
        await expect([334], 'AUTH LOGIN');
        await expect([334], Buffer.from(user).toString('base64'));
        await expect([235], Buffer.from(pass).toString('base64'));
        await expect([250], 'MAIL FROM:<' + user + '>');
        await expect([250, 251], 'RCPT TO:<' + to + '>');
        await expect([354], 'DATA');
        const message = buildMessage({ from: user, fromName: 'FAW Admin', to, subject, text });
        await expect([250], message + '\r\n.');
        socket.write('QUIT\r\n');
        finished = true;
        socket.end();
        resolve();
      } catch (err) {
        fail(err);
      }
    });
  });
}

// ===== New-order e-mails (nodemailer) =====
// New-order e-mails: one to the shop owner (Gmail) and one confirmation to the customer.
// Needs the `nodemailer` package and these environment variables (set them on Hostinger, never in git):
//   MAIL_USER  = Gmail address that sends the mails
//   MAIL_PASS  = Gmail "App password" (16 characters, needs 2-step verification)
//   MAIL_TO    = address that receives the "new order" mail (defaults to MAIL_USER)
//   SITE_URL   = https://forawhile.world   (used for the order link; optional)
// If anything is missing the site keeps working and just logs why no mail was sent.
const db = require('../db');
const { formatVND } = require('../utils/format');

let transport = null;
// order mails reuse the admin OTP Gmail (SMTP_USER / SMTP_PASS) when MAIL_USER / MAIL_PASS are not set
function mailUser() { return process.env.MAIL_USER || process.env.SMTP_USER || ''; }
let warned = false;

function warnOnce(msg) {
  if (warned) return;
  warned = true;
  console.warn('[mailer] ' + msg);
}

function getTransport() {
  if (transport) return transport;
  const user = mailUser();
  const pass = String(process.env.MAIL_PASS || process.env.SMTP_PASS || '').replace(/\s+/g, '');
  if (!user || !pass) { warnOnce('MAIL_USER / MAIL_PASS chưa được cấu hình, bỏ qua gửi email.'); return null; }
  let nodemailer;
  try { nodemailer = require('nodemailer'); } catch (e) { warnOnce('Chưa cài package "nodemailer" (chạy npm install), bỏ qua gửi email.'); return null; }
  transport = nodemailer.createTransport({
    host: 'smtp.gmail.com',
    port: 465,
    secure: true,
    auth: { user, pass }
  });
  return transport;
}

function esc(v) {
  return String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

const COPY = {
  vi: {
    payCod: 'COD — cọc 10% tiền hàng qua QR', payQr: 'Chuyển khoản QR (100%)', deposit: 'Cọc trước (10% tiền hàng)', remaining: 'Còn lại khi nhận hàng',
    item: 'Sản phẩm', qty: 'SL', price: 'Giá', subtotal: 'Tạm tính', ship: 'Phí vận chuyển', discount: 'Giảm giá', total: 'Tổng cộng',
    name: 'Họ tên', phone: 'Điện thoại', email: 'Email', address: 'Địa chỉ', note: 'Ghi chú', payment: 'Thanh toán',
    custSubject: (c) => 'FAW — Xác nhận đơn hàng ' + c,
    custTitle: 'Cảm ơn bạn đã đặt hàng!',
    custIntro: 'FOR A WHILE đã nhận được đơn của bạn. Chúng mình sẽ liên hệ xác nhận và giao hàng sớm nhất.',
    viewOrder: 'Xem đơn hàng',
    trackIntro: 'Để theo dõi đơn hàng, hãy vào link bên dưới và dán mã đơn hàng ở trên vào ô tra cứu.', track: 'Theo dõi đơn hàng',
    adminTitle: 'Có đơn hàng mới',
    summary: 'Tổng hợp đơn hàng', payInfo: 'Thanh toán', payStatus: 'Trạng thái', paidNo: 'Chưa ghi nhận thanh toán', paidDep: 'Đã nhận tiền cọc', paidFull: 'Đã thanh toán đủ', payNow: 'Đã thanh toán', toPay: 'Cần thanh toán'
  },
  en: {
    payCod: 'COD — 10% deposit by QR', payQr: 'QR bank transfer (100%)', deposit: 'Deposit (10% of goods)', remaining: 'Remaining on delivery',
    item: 'Item', qty: 'Qty', price: 'Price', subtotal: 'Subtotal', ship: 'Shipping', discount: 'Discount', total: 'Total',
    name: 'Name', phone: 'Phone', email: 'Email', address: 'Address', note: 'Note', payment: 'Payment',
    custSubject: (c) => 'FAW — Order confirmation ' + c,
    custTitle: 'Thank you for your order!',
    custIntro: 'FOR A WHILE has received your order. We will contact you to confirm and ship it as soon as possible.',
    viewOrder: 'View your order',
    trackIntro: 'To follow your order, open the link below and paste the order code above into the lookup box.', track: 'Track your order',
    adminTitle: 'New order',
    summary: 'Order summary', payInfo: 'Payment', payStatus: 'Status', paidNo: 'No payment recorded yet', paidDep: 'Deposit received', paidFull: 'Paid in full', payNow: 'Paid', toPay: 'To pay'
  }
};

// Summary block shown at the bottom of every customer e-mail: products + totals + payment.
function summaryBlock(order, items, c) {
  const pay = order.payment_method === 'vietqr' ? c.payQr : c.payCod;
  const dep = Number(order.deposit_amount) || 0;
  const isCodDep = order.payment_method === 'cod' && dep > 0;
  const paid = order.payment_status === 'paid';
  const paidAmount = paid ? (isCodDep ? dep : Number(order.total) || 0) : 0;
  const due = Math.max(0, (Number(order.total) || 0) - paidAmount);
  const status = !paid ? c.paidNo : (isCodDep ? c.paidDep : c.paidFull);
  const dueLabel = paid && due > 0 ? c.remaining : c.toPay;
  const lines = items.map((i) =>
    '<tr><td style="padding:8px 0;border-bottom:1px solid #eee;">' + esc(i.product_name) + (i.variant_label ? '<br><span style="color:#777;font-size:12px;">' + esc(i.variant_label) + '</span>' : '') +
    '</td><td style="padding:8px 8px;border-bottom:1px solid #eee;text-align:center;">' + esc(i.quantity) +
    '</td><td style="padding:8px 0;border-bottom:1px solid #eee;text-align:right;white-space:nowrap;">' + esc(formatVND(i.price * i.quantity)) + '</td></tr>'
  ).join('');
  const tot = (a, b, bold) => '<tr><td colspan="2" style="padding:4px 8px 4px 0;text-align:right;' + (bold ? 'font-weight:700;' : 'color:#555;') + '">' + esc(a) + '</td><td style="padding:4px 0;text-align:right;white-space:nowrap;' + (bold ? 'font-weight:700;' : '') + '">' + esc(b) + '</td></tr>';
  const prow = (a, b, bold) => '<tr><td style="padding:4px 12px 4px 0;' + (bold ? 'font-weight:700;' : 'color:#777;') + '">' + esc(a) + '</td><td style="padding:4px 0;text-align:right;' + (bold ? 'font-weight:700;' : '') + '">' + esc(b) + '</td></tr>';
  const html =
    '<div style="margin-top:24px;padding-top:16px;border-top:1px solid #ddd;">' +
    '<h3 style="font-size:15px;margin:0 0 10px;">' + esc(c.summary) + '</h3>' +
    '<table style="width:100%;border-collapse:collapse;font-size:14px;"><tr><th style="text-align:left;padding:6px 0;border-bottom:2px solid #111;">' + esc(c.item) + '</th><th style="padding:6px 8px;border-bottom:2px solid #111;">' + esc(c.qty) + '</th><th style="text-align:right;padding:6px 0;border-bottom:2px solid #111;">' + esc(c.price) + '</th></tr>' +
      lines +
      tot(c.subtotal, formatVND(order.subtotal)) +
      tot(c.ship, formatVND(order.shipping_fee || 0)) +
      (order.discount_amount ? tot(c.discount, '-' + formatVND(order.discount_amount)) : '') +
      tot(c.total, formatVND(order.total), true) +
    '</table>' +
    '<table style="width:100%;border-collapse:collapse;font-size:14px;margin-top:14px;">' +
      prow(c.payInfo, pay) + prow(c.payStatus, status) +
      (paid ? prow(c.payNow, formatVND(paidAmount)) : '') +
      (!paid && isCodDep ? prow(c.deposit, formatVND(dep), true) + prow(c.remaining, formatVND(Math.max(0, order.total - dep)))
        : prow(dueLabel, formatVND(due), true)) +
    '</table></div>';
  const text = ['', '== ' + c.summary + ' ==',
    items.map((i) => '- ' + i.product_name + (i.variant_label ? ' (' + i.variant_label + ')' : '') + ' x' + i.quantity + ' = ' + formatVND(i.price * i.quantity)).join('\n'),
    c.subtotal + ': ' + formatVND(order.subtotal), c.ship + ': ' + formatVND(order.shipping_fee || 0),
    order.discount_amount ? c.discount + ': -' + formatVND(order.discount_amount) : '',
    c.total + ': ' + formatVND(order.total),
    c.payInfo + ': ' + pay + ' — ' + status,
    !paid && isCodDep ? c.deposit + ': ' + formatVND(dep) + ' | ' + c.remaining + ': ' + formatVND(Math.max(0, order.total - dep)) : dueLabel + ': ' + formatVND(due)].filter((x) => x !== '').join('\n');
  return { html, text };
}

function build(order, items, lang, kind) {
  const c = COPY[lang] || COPY.vi;
  const base = String(process.env.SITE_URL || 'https://forawhile.world').replace(/\/+$/, '');
  const trackLink = base + (order.locale === 'en' ? '/en' : '') + '/track?code=' + encodeURIComponent(order.order_code);
  const pay = order.payment_method === 'vietqr' ? c.payQr : c.payCod;
  const row = (a, b) => '<tr><td style="padding:4px 12px 4px 0;color:#777;vertical-align:top;">' + esc(a) + '</td><td style="padding:4px 0;">' + b + '</td></tr>';
  const lines = items.map((i) =>
    '<tr><td style="padding:8px 0;border-bottom:1px solid #eee;">' + esc(i.product_name) + (i.variant_label ? '<br><span style="color:#777;font-size:12px;">' + esc(i.variant_label) + '</span>' : '') +
    '</td><td style="padding:8px 8px;border-bottom:1px solid #eee;text-align:center;">' + esc(i.quantity) +
    '</td><td style="padding:8px 0;border-bottom:1px solid #eee;text-align:right;white-space:nowrap;">' + esc(formatVND(i.price * i.quantity)) + '</td></tr>'
  ).join('');
  const tot = (a, b, bold) => '<tr><td colspan="2" style="padding:4px 8px 4px 0;text-align:right;' + (bold ? 'font-weight:700;' : 'color:#555;') + '">' + esc(a) + '</td><td style="padding:4px 0;text-align:right;white-space:nowrap;' + (bold ? 'font-weight:700;' : '') + '">' + esc(b) + '</td></tr>';
  const sum = summaryBlock(order, items, c);
  const html =
    '<div style="font-family:Arial,Helvetica,sans-serif;color:#111;max-width:560px;margin:0 auto;padding:24px;">' +
    '<h1 style="font-size:20px;margin:0 0 4px;color:#eb252a;">FOR A WHILE</h1>' +
    '<h2 style="font-size:18px;margin:0 0 12px;">' + esc(kind === 'admin' ? c.adminTitle + ' — ' + order.order_code : c.custTitle) + '</h2>' +
    (kind === 'customer' ? '<p style="margin:0 0 16px;line-height:1.5;">' + esc(c.custIntro) + '</p><p style="margin:0 0 16px;"><b>' + esc(order.order_code) + '</b></p>' : '') +
    '<table style="width:100%;border-collapse:collapse;font-size:14px;margin-bottom:16px;">' +
      row(c.name, esc(order.customer_name)) + row(c.phone, esc(order.phone)) + (order.email ? row(c.email, esc(order.email)) : '') +
      row(c.address, esc(order.address)) + (order.note ? row(c.note, esc(order.note)) : '') + row(c.payment, esc(pay)) +
    '</table>' +
    (kind === 'customer'
      ? '<p style="margin:20px 0 8px;line-height:1.5;color:#555;font-size:13px;">' + esc(c.trackIntro) + '</p>'
      : '') +
    '<p style="margin:' + (kind === 'customer' ? '0' : '20px 0 0') + ';"><a href="' + esc(trackLink) + '" style="display:inline-block;padding:10px 18px;background:#eb252a;color:#fff;text-decoration:none;border-radius:999px;font-size:13px;">' + esc(kind === 'customer' ? c.track : c.viewOrder) + '</a></p>' +
    sum.html +
    '</div>';
  const text = [
    kind === 'admin' ? c.adminTitle + ' ' + order.order_code : c.custTitle + ' ' + order.order_code,
    c.name + ': ' + order.customer_name, c.phone + ': ' + order.phone, c.address + ': ' + order.address, c.payment + ': ' + pay, '',
    kind === 'customer' ? c.trackIntro : '', trackLink,
    sum.text
  ].join('\n');
  return { html, text, subject: kind === 'admin' ? '[FAW] ' + c.adminTitle + ' ' + order.order_code + ' — ' + formatVND(order.total) : c.custSubject(order.order_code) };
}

// Called after an order is saved. Never throws: a mail problem must not break checkout.
async function sendNewOrder(orderId) {
  try {
    const t = getTransport();
    if (!t) return;
    const order = await db('orders').where({ id: orderId }).first();
    if (!order) return;
    const items = await db('order_items').where({ order_id: order.id });
    const from = '"FOR A WHILE" <' + mailUser() + '>';
    const jobs = [];
    const adminTo = process.env.MAIL_TO || process.env.ADMIN_EMAIL || mailUser();
    const a = build(order, items, 'vi', 'admin');
    jobs.push(t.sendMail({ from, to: adminTo, subject: a.subject, html: a.html, text: a.text, replyTo: order.email || undefined }));
    if (order.email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(order.email)) {
      const lang = order.locale === 'en' ? 'en' : 'vi';
      const c = build(order, items, lang, 'customer');
      jobs.push(t.sendMail({ from, to: order.email, subject: c.subject, html: c.html, text: c.text }));
    }
    const results = await Promise.allSettled(jobs);
    results.forEach((r) => { if (r.status === 'rejected') console.error('[mailer] gửi email lỗi:', r.reason && r.reason.message ? r.reason.message : r.reason); });
  } catch (err) {
    console.error('[mailer]', err && err.message ? err.message : err);
  }
}

const SHIP_COPY = {
  vi: {
    subject: (c) => 'FAW — Đơn hàng ' + c + ' đã được giao cho đơn vị vận chuyển',
    title: 'Đơn hàng của bạn đang trên đường giao!',
    intro: 'FOR A WHILE đã bàn giao đơn hàng cho đơn vị vận chuyển. Bạn có thể dùng mã vận đơn bên dưới để theo dõi.',
    brandCode: 'Mã đơn hàng FAW', carrier: 'Đơn vị vận chuyển', tracking: 'Mã vận đơn', track: 'Tra cứu vận đơn', view: 'Theo dõi đơn hàng',
    cod: 'Số tiền thu khi nhận hàng', item: 'Sản phẩm'
  },
  en: {
    subject: (c) => 'FAW — Order ' + c + ' has been handed to the carrier',
    title: 'Your order is on its way!',
    intro: 'FOR A WHILE has handed your order to the carrier. Use the tracking code below to follow it.',
    brandCode: 'FAW order code', carrier: 'Carrier', tracking: 'Tracking code', track: 'Track parcel', view: 'Track your order',
    cod: 'Amount to pay on delivery', item: 'Item'
  }
};

const PAY_COPY = {
  vi: {
    title: 'Xác nhận thanh toán',
    full: (a) => 'FAW xác nhận đã nhận được 100% thanh toán cho đơn hàng (' + a + ').',
    deposit: (p, a, r) => 'FAW xác nhận đã nhận được khoản thanh toán cọc' + (p ? ' ' + p + '%' : '') + ' (' + a + '). Chi phí còn lại (' + r + ') sẽ được thanh toán khi nhận hàng.',
    codOnly: (a) => 'Bạn thanh toán ' + a + ' khi nhận hàng.',
    unpaid: 'FAW chưa ghi nhận khoản thanh toán nào cho đơn hàng này. Nếu bạn đã chuyển khoản, vui lòng gửi yêu cầu hỗ trợ kèm hình biên lai.',
    complaint: 'Nếu cần hỗ trợ, vui lòng truy cập link:'
  },
  en: {
    title: 'Payment confirmation',
    full: (a) => 'FAW confirms we have received your full payment (' + a + ').',
    deposit: (p, a, r) => 'FAW confirms we have received your deposit' + (p ? ' (' + p + '%)' : '') + ' of ' + a + '. The remaining amount (' + r + ') is paid on delivery.',
    codOnly: (a) => 'You pay ' + a + ' on delivery.',
    unpaid: 'FAW has not recorded any payment for this order yet. If you already transferred the money, please send a complaint with a photo of the receipt.',
    complaint: 'If you have any complaint, please visit:'
  }
};

// Second e-mail to the customer: shipping carrier + tracking code (sent from the admin order page).
// Returns { ok, reason } so the admin can see what happened.
async function sendShippingUpdate(orderId) {
  try {
    const t = getTransport();
    if (!t) return { ok: false, reason: 'Chưa cấu hình gửi email (MAIL_USER / MAIL_PASS).' };
    const order = await db('orders').where({ id: orderId }).first();
    if (!order) return { ok: false, reason: 'Không tìm thấy đơn hàng.' };
    if (!order.email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(order.email)) return { ok: false, reason: 'Khách không để email nên không gửi được.' };
    if (!order.tracking_code) return { ok: false, reason: 'Chưa có mã vận đơn.' };
    const items = await db('order_items').where({ order_id: order.id });
    const lang = order.locale === 'en' ? 'en' : 'vi';
    const c = SHIP_COPY[lang];
    const base = String(process.env.SITE_URL || 'https://forawhile.world').replace(/\/+$/, '');
    const link = base + (order.locale === 'en' ? '/en' : '') + '/track?code=' + encodeURIComponent(order.order_code);
    const codDue = order.payment_method === 'cod' && Number(order.deposit_amount) > 0 ? Math.max(0, order.total - order.deposit_amount) : 0;
    const row = (a, b) => '<tr><td style="padding:6px 14px 6px 0;color:#777;vertical-align:top;">' + esc(a) + '</td><td style="padding:6px 0;font-weight:600;">' + b + '</td></tr>';
    const trackUrl = /^https?:\/\//i.test(order.tracking_url || '') ? order.tracking_url : '';
    const pc = PAY_COPY[lang];
    const goods = Math.max(0, Number(order.subtotal || 0) - Number(order.discount_amount || 0));
    const dep = Number(order.deposit_amount) || 0;
    const isCodDep = order.payment_method === 'cod' && dep > 0;
    let payMsg;
    if (order.payment_status === 'paid') {
      payMsg = isCodDep ? pc.deposit(goods > 0 ? Math.round(dep / goods * 100) : 0, formatVND(dep), formatVND(Math.max(0, order.total - dep))) : pc.full(formatVND(order.total));
    } else if (order.payment_method === 'cod' && !isCodDep) {
      payMsg = pc.codOnly(formatVND(order.total));
    } else {
      payMsg = pc.unpaid;
    }
    const complaintLink = base + (order.locale === 'en' ? '/en' : '') + '/support?code=' + encodeURIComponent(order.order_code);
    const sumShip = summaryBlock(order, items, COPY[lang]);
    const html =
      '<div style="font-family:Arial,Helvetica,sans-serif;color:#111;max-width:560px;margin:0 auto;padding:24px;">' +
      '<h1 style="font-size:20px;margin:0 0 4px;color:#eb252a;">FOR A WHILE</h1>' +
      '<h2 style="font-size:18px;margin:0 0 12px;">' + esc(c.title) + '</h2>' +
      '<p style="margin:0 0 16px;line-height:1.5;">' + esc(c.intro) + '</p>' +
      '<table style="width:100%;border-collapse:collapse;font-size:14px;margin-bottom:16px;">' +
        row(c.brandCode, esc(order.order_code)) + row(c.carrier, esc(order.carrier || '')) + row(c.tracking, esc(order.tracking_code)) +
        (codDue ? row(c.cod, esc(formatVND(codDue))) : '') +
      '</table>' +
      '<div style="margin:0 0 18px;padding:12px 14px;border-radius:10px;background:#f4f4f5;font-size:14px;line-height:1.5;"><b>' + esc(pc.title) + '</b><br>' + esc(payMsg) + '</div>' +
      '<p style="margin:0;">' +
        (trackUrl ? '<a href="' + esc(trackUrl) + '" style="display:inline-block;margin-right:8px;padding:10px 18px;background:#eb252a;color:#fff;text-decoration:none;border-radius:999px;font-size:13px;">' + esc(c.track) + '</a>' : '') +
        '<a href="' + esc(link) + '" style="display:inline-block;padding:10px 18px;background:#111;color:#fff;text-decoration:none;border-radius:999px;font-size:13px;">' + esc(c.view) + '</a></p>' +
      '<p style="margin:18px 0 0;font-size:13px;color:#555;line-height:1.5;">' + esc(pc.complaint) + ' <a href="' + esc(complaintLink) + '" style="color:#eb252a;">' + esc(complaintLink) + '</a></p>' +
      sumShip.html +
      '</div>';
    const text = [c.title, '', c.intro, '', pc.title + ': ' + payMsg, '', c.brandCode + ': ' + order.order_code, c.carrier + ': ' + (order.carrier || ''), c.tracking + ': ' + order.tracking_code,
      codDue ? c.cod + ': ' + formatVND(codDue) : '', trackUrl ? c.track + ': ' + trackUrl : '', c.view + ': ' + link, '', pc.complaint + ' ' + complaintLink, sumShip.text].filter((x) => x !== '').join('\n');
    await t.sendMail({ from: '"FOR A WHILE" <' + mailUser() + '>', to: order.email, subject: c.subject(order.order_code), html, text, replyTo: process.env.MAIL_TO || mailUser() });
    return { ok: true };
  } catch (err) {
    const reason = err && err.message ? err.message : String(err);
    console.error('[mailer] gửi mã vận đơn lỗi:', reason);
    return { ok: false, reason: 'Gửi email lỗi: ' + reason };
  }
}

const RLBL = { paidNotConfirmed: 'Đã thanh toán nhưng FAW chưa xác nhận', notReceived: 'Chưa nhận được hàng', late: 'Giao hàng chậm', damaged: 'Hàng lỗi / hư hỏng', wrongItem: 'Giao sai sản phẩm', size: 'Đổi size / không vừa', payment: 'Vấn đề thanh toán', other: 'Khác' };
const SLBL = { confirmPayment: 'Xác nhận thanh toán', resend: 'Giao lại / gửi bù hàng', exchange: 'Đổi hàng', refund: 'Hoàn tiền', advice: 'Chỉ cần tư vấn' };

// New complaint from the tracking page: mail to FAW (+ a receipt to the customer when they left an e-mail).
async function sendComplaint(complaintId) {
  try {
    const t = getTransport();
    if (!t) return;
    const c = await db('order_complaints').where({ id: complaintId }).first();
    if (!c) return;
    const from = '"FOR A WHILE" <' + mailUser() + '>';
    const adminTo = process.env.MAIL_TO || process.env.ADMIN_EMAIL || mailUser();
    const isMail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(c.contact);
    const base = String(process.env.SITE_URL || 'https://forawhile.world').replace(/\/+$/, '');
    const jobs = [];
    const adminHtml = '<div style="font-family:Arial,Helvetica,sans-serif;color:#111;max-width:560px;margin:0 auto;padding:24px;">' +
      '<h1 style="font-size:20px;margin:0 0 4px;color:#eb252a;">FOR A WHILE</h1>' +
      '<h2 style="font-size:18px;margin:0 0 12px;">Khiếu nại mới — ' + esc(c.order_code) + '</h2>' +
      '<p style="margin:0 0 6px;"><b>Khách:</b> ' + esc(c.customer_name) + '</p>' +
      '<p style="margin:0 0 6px;"><b>Liên hệ:</b> ' + esc(c.contact) + '</p>' +
      '<p style="margin:0 0 6px;"><b>Vấn đề:</b> ' + esc(c.reason_label || RLBL[c.reason] || c.reason) + '</p>' +
      '<p style="margin:0 0 6px;"><b>Ảnh đính kèm:</b> ' + (c.images ? JSON.parse(c.images).length : 0) + '</p>' +
      (c.phone ? '<p style="margin:0 0 6px;"><b>SĐT:</b> ' + esc(c.phone) + '</p>' : '') +
      (c.resolution ? '<p style="margin:0 0 6px;"><b>Mong muốn:</b> ' + esc(c.resolution_label || SLBL[c.resolution] || c.resolution) + '</p>' : '') +
      (c.items_text ? '<p style="margin:0 0 6px;white-space:pre-wrap;"><b>Sản phẩm liên quan:</b><br>' + esc(c.items_text) + '</p>' : '') +
      (c.pay_info ? '<p style="margin:0 0 6px;white-space:pre-wrap;"><b>Thông tin chuyển khoản:</b><br>' + esc(c.pay_info) + '</p>' : '') +
      '<p style="margin:12px 0;white-space:pre-wrap;line-height:1.5;">' + esc(c.message) + '</p>' +
      '<p><a href="' + esc(base + '/admin/khieu-nai') + '">Mở trang quản trị</a></p></div>';
    let files = [];
    try { files = JSON.parse(c.images || '[]'); } catch (e) { files = []; }
    const priv = require('../utils/privateStorage');
    // Gmail refuses messages over ~25MB: attach photos only while the total stays small; all of them stay viewable in the admin
    const fsx = require('fs');
    let used = 0;
    const attachments = [];
    files.forEach((n) => {
      const p = priv.filePath(n);
      if (!p) return;
      let size = 0;
      try { size = fsx.statSync(p).size; } catch (e) { return; }
      if (used + size > 16 * 1024 * 1024) return;
      used += size;
      attachments.push({ filename: n, path: p });
    });
    jobs.push(t.sendMail({ from, to: adminTo, subject: '[FAW] Khiếu nại mới ' + c.order_code + (attachments.length ? ' (có ảnh)' : ''), html: adminHtml, attachments,
      text: 'Khiếu nại mới ' + c.order_code + '\nKhách: ' + c.customer_name + '\nLiên hệ: ' + c.contact + '\nVấn đề: ' + c.reason + '\n\n' + c.message,
      replyTo: isMail ? c.contact : undefined }));
    if (isMail) {
      const en = c.locale === 'en';
      const title = en ? 'We received your request' : 'FAW đã nhận được yêu cầu hỗ trợ của bạn';
      const body = en ? 'Thank you. Our team will review order ' + c.order_code + ' and get back to you as soon as possible.'
                      : 'Cảm ơn bạn. FAW sẽ kiểm tra đơn hàng ' + c.order_code + ' và liên hệ lại với bạn sớm nhất.';
      const html = '<div style="font-family:Arial,Helvetica,sans-serif;color:#111;max-width:560px;margin:0 auto;padding:24px;">' +
        '<h1 style="font-size:20px;margin:0 0 4px;color:#eb252a;">FOR A WHILE</h1>' +
        '<h2 style="font-size:18px;margin:0 0 12px;">' + esc(title) + '</h2><p style="line-height:1.5;">' + esc(body) + '</p></div>';
      jobs.push(t.sendMail({ from, to: c.contact, subject: 'FAW — ' + title + ' ' + c.order_code, html, text: title + '\n' + body, replyTo: adminTo }));
    }
    const results = await Promise.allSettled(jobs);
    results.forEach((r) => { if (r.status === 'rejected') console.error('[mailer] gửi email khiếu nại lỗi:', r.reason && r.reason.message ? r.reason.message : r.reason); });
  } catch (err) {
    console.error('[mailer]', err && err.message ? err.message : err);
  }
}

module.exports = { sendMail, isConfigured, buildMessage, sendNewOrder, sendShippingUpdate, sendComplaint };
