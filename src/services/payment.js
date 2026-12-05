// Every order is paid through a VietQR code:
//  - vietqr: the customer pays 100% of the order.
//  - cod:    the customer pays a 10% deposit (on the goods) by QR now, the rest to the courier on delivery.
function listMethods(t) {
  return [
    { key: 'vietqr', label: t('checkout.paymentMethod.vietqr') },
    { key: 'cod', label: t('checkout.paymentMethod.cod') }
  ];
}

// How much the QR code asks for right now.
function amountDueNow(order) {
  const deposit = Number(order.deposit_amount) || 0;
  if (order.payment_method === 'cod' && deposit > 0) return deposit;
  return order.total;
}

function buildVietQrUrl(order) {
  const bankId = process.env.VIETQR_BANK_ID || '';
  const accountNo = process.env.VIETQR_ACCOUNT_NO || '';
  const template = process.env.VIETQR_TEMPLATE || 'compact2';
  const accountName = encodeURIComponent(process.env.VIETQR_ACCOUNT_NAME || '');
  const addInfo = encodeURIComponent(order.order_code);
  return `https://img.vietqr.io/image/${bankId}-${accountNo}-${template}.png?amount=${amountDueNow(order)}&addInfo=${addInfo}&accountName=${accountName}`;
}

function getInstructions(order, t) {
  const deposit = Number(order.deposit_amount) || 0;
  const isCodDeposit = order.payment_method === 'cod' && deposit > 0;

  if (order.payment_method === 'vietqr' || isCodDeposit) {
    return {
      method: 'vietqr',
      isDeposit: isCodDeposit,
      amount: amountDueNow(order),
      remaining: isCodDeposit ? Math.max(0, order.total - deposit) : 0,
      qrImageUrl: buildVietQrUrl(order),
      bankName: process.env.VIETQR_BANK_ID || '',
      accountName: process.env.VIETQR_ACCOUNT_NAME || '',
      accountNumber: process.env.VIETQR_ACCOUNT_NO || '',
      note: order.order_code
    };
  }

  // old COD orders (placed before the deposit rule)
  return {
    method: 'cod',
    lines: [t('order.codInstructions'), `${t('order.code')}: ${order.order_code}`]
  };
}

module.exports = { listMethods, buildVietQrUrl, getInstructions, amountDueNow };
