/**
 * VERCEL SERVERLESS ENDPOINT: POST /api/ipay88-backend
 * Webhook BackendURL resmi untuk menangkap callback BackendPost dari https://sandbox.ipay88.co.id
 * (atau https://www.ipay88.co.id saat IPAY88_ENV=production).
 * Memverifikasi SHA-256 Signature (Section 6.2), menyimpan ke CRM / Google Sheets PG_Transactions,
 * dan membalas JSON Section 6.5 ({ Code: "1", Message: { English, Indonesian } }).
 */
'use strict';

const { getCorsHeaders, handleIpay88BackendCallback } = require('./_pg-core');

module.exports = async function handler(req, res) {
  const cors = getCorsHeaders(req.headers && req.headers.origin);
  Object.entries(cors).forEach(([k, v]) => res.setHeader(k, v));

  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }

  if (req.method !== 'POST') {
    res.status(405).json({ Code: '0', Message: { English: 'Method Not Allowed', Indonesian: 'Metode tidak diizinkan' } });
    return;
  }

  try {
    const result = await handleIpay88BackendCallback(req.body, req.headers);
    res.status(result.statusCode || 200).json(result.body);
  } catch (err) {
    res.status(500).json({ Code: '0', Message: { English: err.message || 'Internal error', Indonesian: 'Terjadi kesalahan server' } });
  }
};
