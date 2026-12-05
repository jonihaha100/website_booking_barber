/**
 * NETLIFY FUNCTION: GET / POST /.netlify/functions/pg-check-status
 * Dipanggil dari POS Kasir & CRM Kartu Tamu untuk mengecek status transaksi ke Payment Gateway.
 */
'use strict';

const { getCorsHeaders, handlePgCheckStatus } = require('../../api/_pg-core');

exports.handler = async function (event) {
  const cors = getCorsHeaders(event.headers && (event.headers.origin || event.headers.Origin));

  if (event.httpMethod === 'OPTIONS') {
    return { statusCode: 204, headers: cors, body: '' };
  }

  if (event.httpMethod !== 'GET' && event.httpMethod !== 'POST') {
    return {
      statusCode: 405,
      headers: cors,
      body: JSON.stringify({ ok: false, error: 'Method Not Allowed' })
    };
  }

  try {
    const params = event.httpMethod === 'GET'
      ? (event.queryStringParameters || {})
      : JSON.parse(event.body || '{}');
    const result = await handlePgCheckStatus(params, event.headers);
    return {
      statusCode: result.statusCode || 200,
      headers: cors,
      body: JSON.stringify(result.body)
    };
  } catch (err) {
    return {
      statusCode: 500,
      headers: cors,
      body: JSON.stringify({ ok: false, error: err.message || 'Internal status check error' })
    };
  }
};
