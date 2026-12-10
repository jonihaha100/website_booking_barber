/**
 * VERCEL SERVERLESS ENDPOINT: POST /api/public-booking-checkout
 * Endpoint publik aman untuk booking.html (Pola A — Bayar Langsung via iPay88).
 * Harga dihitung & dikunci penuh di server tanpa mengekspos API key admin ke browser tamu.
 */
'use strict';

const { getCorsHeaders, handlePublicBookingCheckout } = require('./_pg-core');

module.exports = async function handler(req, res) {
  const cors = getCorsHeaders(req.headers && req.headers.origin);
  Object.entries(cors).forEach(([k, v]) => res.setHeader(k, v));

  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }

  if (req.method !== 'POST') {
    res.status(405).json({ ok: false, error: 'Method Not Allowed. Gunakan POST.' });
    return;
  }

  try {
    const result = await handlePublicBookingCheckout(req.body, req.headers);
    res.status(result.statusCode || 200).json(result.body);
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message || 'Internal public booking checkout error' });
  }
};
