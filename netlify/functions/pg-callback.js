/**
 * NETLIFY FUNCTION: POST /.netlify/functions/pg-callback
 * Menerima webhook callback langsung (HTTP 200 OK) dari Midtrans, Xendit, atau Sandbox Simulator.
 */
'use strict';

const { getCorsHeaders, handlePgCallback } = require('../../api/_pg-core');

exports.handler = async function (event) {
  const cors = getCorsHeaders(event.headers && (event.headers.origin || event.headers.Origin));

  if (event.httpMethod === 'OPTIONS') {
    return { statusCode: 204, headers: cors, body: '' };
  }

  if (event.httpMethod !== 'POST') {
    return {
      statusCode: 405,
      headers: cors,
      body: JSON.stringify({ ok: false, error: 'Method Not Allowed' })
    };
  }

  try {
    const result = await handlePgCallback(event.body, event.headers);
    return {
      statusCode: result.statusCode || 200,
      headers: cors,
      body: JSON.stringify(result.body)
    };
  } catch (err) {
    return {
      statusCode: 500,
      headers: cors,
      body: JSON.stringify({ ok: false, error: err.message || 'Internal callback error' })
    };
  }
};
