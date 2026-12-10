/**
 * VERCEL SERVERLESS ENDPOINT: GET / POST /api/public-booking-status
 * Endpoint publik read-only untuk mengecek status bayar booking online (RefNo GWBOOK...) tanpa PII.
 */
'use strict';

const { getCorsHeaders, handlePublicBookingStatus } = require('./_pg-core');

module.exports = async function handler(req, res) {
  const cors = getCorsHeaders(req.headers && req.headers.origin);
  Object.entries(cors).forEach(([k, v]) => res.setHeader(k, v));

  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }

  if (req.method !== 'GET' && req.method !== 'POST') {
    res.status(405).json({ ok: false, error: 'Method Not Allowed.' });
    return;
  }

  try {
    const params = req.method === 'GET'
      ? (req.query || {})
      : (typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {}));
    const result = await handlePublicBookingStatus(params, req.headers);
    res.status(result.statusCode || 200).json(result.body);
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message || 'Internal public booking status error' });
  }
};
