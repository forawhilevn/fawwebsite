function formatVND(amount) {
  return new Intl.NumberFormat('vi-VN').format(amount) + '₫';
}

function discountPercent(price, salePrice) {
  if (!salePrice || salePrice >= price) return 0;
  return Math.round(((price - salePrice) / price) * 100);
}

// Order codes look like FAWLUVU + 7 random characters (no 0/O/1/I so they are easy to read and type).
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
function generateOrderCode() {
  const bytes = require('crypto').randomBytes(7);
  let s = 'FAWLUVU';
  for (let i = 0; i < bytes.length; i++) s += CODE_CHARS[bytes[i] % CODE_CHARS.length];
  return s;
}

module.exports = { formatVND, discountPercent, generateOrderCode };
