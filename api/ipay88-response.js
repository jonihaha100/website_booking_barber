/**
 * VERCEL SERVERLESS ENDPOINT: GET / POST /api/ipay88-response
 * ResponseURL resmi untuk menerima redirect/POST MerchantCode & RefNo dari https://sandbox.ipay88.co.id
 */
'use strict';

const { getCorsHeaders, handleIpay88Response } = require('./_pg-core');

module.exports = async function handler(req, res) {
  const cors = getCorsHeaders(req.headers && req.headers.origin);
  Object.entries(cors).forEach(([k, v]) => {
    if (k.toLowerCase() !== 'content-type') res.setHeader(k, v);
  });

  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }

  try {
    const result = await handleIpay88Response(req.body, req.query, req.headers);
    res.setHeader('Content-Type', result.contentType || 'text/html; charset=utf-8');
    if (typeof result.body === 'string') {
      res.status(result.statusCode || 200).send(result.body);
    } else {
      res.status(result.statusCode || 200).json(result.body);
    }
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message || 'Internal ResponseURL error' });
  }
};
