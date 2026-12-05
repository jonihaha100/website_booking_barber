/**
 * VERCEL SERVERLESS ENDPOINT: GET / POST /api/pg-check-status
 * Dipanggil dari POS Kasir & CRM Kartu Tamu untuk mengecek status transaksi ke Payment Gateway.
 */
'use strict';

const { getCorsHeaders, handlePgCheckStatus } = require('./_pg-core');

module.exports = async function handler(req, res) {
  const cors = getCorsHeaders(req.headers && req.headers.origin);
  Object.entries(cors).forEach(([k, v]) => res.setHeader(k, v));

  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }

  if (req.method !== 'GET' && req.method !== 'POST') {
    res.status(405).json({ ok: false, error: 'Method Not Allowed' });
    return;
  }

  try {
    const params = req.method === 'GET'
      ? (req.query || {})
      : (typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {}));
    const result = await handlePgCheckStatus(params, req.headers);
    res.status(result.statusCode || 200).json(result.body);
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message || 'Internal status check error' });
  }
};
