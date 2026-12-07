/**
 * NETLIFY FUNCTION: GET / POST /.netlify/functions/ipay88-response
 */
'use strict';

const { getCorsHeaders, handleIpay88Response } = require('../../api/_pg-core');

exports.handler = async (event) => {
  const cors = getCorsHeaders(event.headers && (event.headers.origin || event.headers.Origin));
  if (event.httpMethod === 'OPTIONS') return { statusCode: 204, headers: cors, body: '' };
  try {
    const result = await handleIpay88Response(event.body, event.queryStringParameters || {}, event.headers || {});
    const headers = Object.assign({}, cors, { 'Content-Type': result.contentType || 'text/html; charset=utf-8' });
    return {
      statusCode: result.statusCode || 200,
      headers,
      body: typeof result.body === 'string' ? result.body : JSON.stringify(result.body)
    };
  } catch (err) {
    return { statusCode: 500, headers: cors, body: JSON.stringify({ ok: false, error: err.message || 'Internal error' }) };
  }
};
