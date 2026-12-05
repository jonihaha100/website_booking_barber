/**
 * VERCEL SERVERLESS ENDPOINT: POST /api/pg-callback
 * Menerima webhook callback langsung (HTTP 200 OK) dari Midtrans, Xendit, atau Sandbox Simulator.
 */
'use strict';

const { getCorsHeaders, handlePgCallback } = require('./_pg-core');

module.exports = async function handler(req, res) {
  const cors = getCorsHeaders(req.headers && req.headers.origin);
  Object.entries(cors).forEach(([k, v]) => res.setHeader(k, v));

  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }

  if (req.method !== 'POST') {
    res.status(405).json({ ok: false, error: 'Method Not Allowed. Gunakan POST untuk callback Payment Gateway.' });
    return;
  }

  try {
    const result = await handlePgCallback(req.body, req.headers);
    res.status(result.statusCode || 200).json(result.body);
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message || 'Internal callback error' });
  }
};
