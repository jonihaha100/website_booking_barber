/**
 * NETLIFY FUNCTION: POST /.netlify/functions/ipay88-checkout
 */
'use strict';

const { getCorsHeaders, handleIpay88Checkout } = require('../../api/_pg-core');

exports.handler = async (event) => {
  const headers = getCorsHeaders(event.headers && (event.headers.origin || event.headers.Origin));
  if (event.httpMethod === 'OPTIONS') return { statusCode: 204, headers, body: '' };
  if (event.httpMethod !== 'POST') {
    return { statusCode: 405, headers, body: JSON.stringify({ ok: false, error: 'Method Not Allowed' }) };
  }
  try {
    const result = await handleIpay88Checkout(event.body, event.headers || {});
    return { statusCode: result.statusCode || 200, headers, body: JSON.stringify(result.body) };
  } catch (err) {
    return { statusCode: 500, headers, body: JSON.stringify({ ok: false, error: err.message || 'Internal error' }) };
  }
};
