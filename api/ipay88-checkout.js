/**
 * VERCEL SERVERLESS ENDPOINT: POST /api/ipay88-checkout
 * Memanggil iPay88 Seamless Payment API v2.0 sesuai judul Postman:
 *   - "Payment Request - Credit Card (Seamless)"    (PaymentId: 52, RequestType: SEAMLESS)
 *   - "Payment Request - Virtual Account (Seamless)" (PaymentId: 140/61/119/9/112, RequestType: SEAMLESS)
 *   - "Payment Request - QRIS (Seamless)"           (PaymentId: 120/141, RequestType: QRCustomerScan)
 */
'use strict';

const { getCorsHeaders, handleIpay88Checkout } = require('./_pg-core');

module.exports = async function handler(req, res) {
  const cors = getCorsHeaders(req.headers && req.headers.origin);
  Object.entries(cors).forEach(([k, v]) => res.setHeader(k, v));

  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }

  if (req.method !== 'POST') {
    res.status(405).json({ ok: false, error: 'Method Not Allowed. Gunakan POST untuk iPay88 Checkout.' });
    return;
  }

  try {
    const result = await handleIpay88Checkout(req.body, req.headers);
    res.status(result.statusCode || 200).json(result.body);
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message || 'Internal iPay88 checkout error' });
  }
};
