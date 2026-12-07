/**
 * GREENWOOD BARBERS - PAYMENT GATEWAY CORE ADAPTER (MULTI-PG: MIDTRANS, XENDIT, SANDBOX)
 * Zero-dependency Node.js 18+ module shared by Vercel (/api/*) and Netlify (/netlify/functions/*).
 *
 * Environment Variables (set in Vercel / Netlify Dashboard):
 *   GW_ADMIN_API_KEY      - Shared secret for POS/CRM status checks & sandbox callbacks (default: gw_ledger_sec_2050)
 *   GW_GAS_WEBHOOK_URL    - Google Apps Script Master Vault URL (defaults to Greenwood production webhook)
 *   MIDTRANS_SERVER_KEY   - Midtrans Server Key (SB-Mid-server-... for sandbox, Mid-server-... for production)
 *   MIDTRANS_IS_PROD      - "true" for Midtrans production, otherwise sandbox
 *   XENDIT_SECRET_KEY     - Xendit Secret API Key (xnd_development_... or xnd_production_...)
 *   XENDIT_CALLBACK_TOKEN - Xendit Webhook Verification Token (x-callback-token header)
 */

'use strict';

const crypto = require('crypto');

const DEFAULT_GAS_WEBHOOK =
  'https://script.google.com/macros/s/AKfycbxRBWMlBulc_Dwozi0WopJHzmvQ0Tp0MjagP6bIAMWm-p0bwM2T7vIhJLQ27y4kDDNDHA/exec';

const ALLOWED_ORIGINS = [
  'https://greenwood.id',
  'https://www.greenwood.id',
  'http://localhost:3000',
  'http://localhost:8000',
  'http://127.0.0.1:8000'
];

function getEnv(name, fallback) {
  const val = process.env[name];
  return (val && String(val).trim().length > 0) ? String(val).trim() : fallback;
}

function getCorsHeaders(origin) {
  const allowed =
    origin && (ALLOWED_ORIGINS.includes(origin) || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin))
      ? origin
      : 'https://greenwood.id';
  return {
    'Access-Control-Allow-Origin': allowed,
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization, x-gw-api-key, x-callback-token',
    'Vary': 'Origin',
    'Content-Type': 'application/json; charset=utf-8'
  };
}

function safeEqual(a, b) {
  const sa = Buffer.from(String(a || ''), 'utf8');
  const sb = Buffer.from(String(b || ''), 'utf8');
  if (sa.length === 0 || sa.length !== sb.length) return false;
  return crypto.timingSafeEqual(sa, sb);
}

function sha512Hex(input) {
  return crypto.createHash('sha512').update(String(input || ''), 'utf8').digest('hex');
}

function normalizeHeaderMap(headers) {
  const out = {};
  if (!headers || typeof headers !== 'object') return out;
  for (const [k, v] of Object.entries(headers)) {
    out[String(k).toLowerCase()] = Array.isArray(v) ? v[0] : String(v || '');
  }
  return out;
}

function normalizePgStatus(rawStatus, fraudStatus) {
  const s = String(rawStatus || '').trim().toLowerCase();
  const f = String(fraudStatus || '').trim().toLowerCase();
  if (f === 'deny') return 'FAILED';
  if (['settlement', 'capture', 'paid', 'settled', 'succeeded', 'completed', 'success'].includes(s)) {
    return f === 'challenge' ? 'PENDING' : 'PAID';
  }
  if (['pending', 'waiting', 'unpaid', 'open', 'active', 'in_progress'].includes(s)) return 'PENDING';
  if (['expire', 'expired'].includes(s)) return 'EXPIRED';
  if (['refund', 'refunded', 'partial_refund', 'chargeback'].includes(s)) return 'REFUNDED';
  if (['cancel', 'cancelled', 'canceled', 'deny', 'denied', 'failure', 'failed', 'void'].includes(s)) return 'FAILED';
  return 'PENDING';
}

function detectProvider(body, headers) {
  if (body && body.provider) return String(body.provider).trim().toLowerCase();
  if (headers['x-callback-token']) return 'xendit';
  if (body && (body.signature_key || body.transaction_status || body.status_code)) return 'midtrans';
  if (body && (body.external_id || body.payment_channel || body.qr_id)) return 'xendit';
  return 'sandbox';
}

function verifyMidtransSignature(body, serverKey) {
  if (!serverKey) return { ok: false, reason: 'MIDTRANS_SERVER_KEY belum dikonfigurasi di server.' };
  const orderId = String(body.order_id || '');
  const statusCode = String(body.status_code || '');
  const grossAmount = String(body.gross_amount || '');
  const incomingSig = String(body.signature_key || '').toLowerCase();
  if (!orderId || !statusCode || !grossAmount || !incomingSig) {
    return { ok: false, reason: 'Field verifikasi Midtrans (order_id/status_code/gross_amount/signature_key) tidak lengkap.' };
  }
  const expected = sha512Hex(orderId + statusCode + grossAmount + serverKey).toLowerCase();
  return safeEqual(expected, incomingSig)
    ? { ok: true }
    : { ok: false, reason: 'Signature SHA-512 Midtrans tidak valid.' };
}

function verifyXenditToken(headers, expectedToken) {
  if (!expectedToken) return { ok: false, reason: 'XENDIT_CALLBACK_TOKEN belum dikonfigurasi di server.' };
  const incoming = headers['x-callback-token'] || '';
  return safeEqual(expectedToken, incoming)
    ? { ok: true }
    : { ok: false, reason: 'Header x-callback-token Xendit tidak valid.' };
}

async function syncPgRecordToGas(record) {
  const gasUrl = getEnv('GW_GAS_WEBHOOK_URL', DEFAULT_GAS_WEBHOOK);
  const apiKey = getEnv('GW_ADMIN_API_KEY', 'gw_ledger_sec_2050');
  try {
    const res = await fetch(gasUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      redirect: 'follow',
      body: JSON.stringify({
        action: 'pg_callback_sync',
        key: apiKey,
        record: record
      })
    });
    const text = await res.text();
    try {
      return JSON.parse(text);
    } catch (e) {
      return { status: res.ok ? 'success' : 'error', raw: text.slice(0, 200) };
    }
  } catch (err) {
    return { status: 'error', message: err.message };
  }
}

async function fetchPgRecordFromGas(orderId) {
  const gasUrl = getEnv('GW_GAS_WEBHOOK_URL', DEFAULT_GAS_WEBHOOK);
  const apiKey = getEnv('GW_ADMIN_API_KEY', 'gw_ledger_sec_2050');
  const sep = gasUrl.includes('?') ? '&' : '?';
  const url = `${gasUrl}${sep}action=get_pg_transactions&key=${encodeURIComponent(apiKey)}${orderId ? '&orderId=' + encodeURIComponent(orderId) : ''}&t=${Date.now()}`;
  const res = await fetch(url, { method: 'GET', redirect: 'follow' });
  const text = await res.text();
  try {
    return JSON.parse(text);
  } catch (e) {
    return { status: 'error', transactions: [], message: 'Invalid GAS response' };
  }
}

/**
 * Process incoming Payment Gateway Webhook Callback (POST)
 */
async function handlePgCallback(rawBody, rawHeaders) {
  const headers = normalizeHeaderMap(rawHeaders);
  const body = typeof rawBody === 'string' ? JSON.parse(rawBody || '{}') : (rawBody || {});
  const provider = detectProvider(body, headers);
  const adminKey = getEnv('GW_ADMIN_API_KEY', 'gw_ledger_sec_2050');

  let record = null;

  if (provider === 'midtrans') {
    const serverKey = getEnv('MIDTRANS_SERVER_KEY', '');
    const check = verifyMidtransSignature(body, serverKey);
    if (!check.ok) {
      return { statusCode: 401, body: { ok: false, provider: 'midtrans', error: check.reason } };
    }
    const status = normalizePgStatus(body.transaction_status, body.fraud_status);
    record = {
      orderId: String(body.order_id || '').trim(),
      pgReference: String(body.transaction_id || body.approval_code || '').trim(),
      provider: 'midtrans',
      channel: String(body.payment_type || 'midtrans').toUpperCase(),
      amount: Math.round(Number(body.gross_amount) || 0),
      status: status,
      customerName: String((body.customer_details && body.customer_details.first_name) || body.custom_field1 || '').trim(),
      customerPhone: String((body.customer_details && body.customer_details.phone) || body.custom_field2 || '').trim(),
      receiptId: String(body.custom_field3 || body.order_id || '').trim(),
      paidAt: status === 'PAID' ? String(body.settlement_time || body.transaction_time || new Date().toISOString()) : '',
      verifiedBy: 'midtrans-sha512-callback',
      raw: body
    };
  } else if (provider === 'xendit') {
    const cbToken = getEnv('XENDIT_CALLBACK_TOKEN', '');
    const check = verifyXenditToken(headers, cbToken);
    if (!check.ok) {
      return { statusCode: 401, body: { ok: false, provider: 'xendit', error: check.reason } };
    }
    const dataObj = (body.data && typeof body.data === 'object') ? body.data : body;
    const status = normalizePgStatus(dataObj.status || body.status || body.event);
    record = {
      orderId: String(dataObj.external_id || dataObj.reference_id || body.external_id || dataObj.id || '').trim(),
      pgReference: String(dataObj.id || body.id || '').trim(),
      provider: 'xendit',
      channel: String(dataObj.payment_channel || dataObj.payment_method || body.payment_channel || 'XENDIT').toUpperCase(),
      amount: Math.round(Number(dataObj.paid_amount || dataObj.amount || body.amount) || 0),
      status: status,
      customerName: String(dataObj.payer_name || (dataObj.customer && dataObj.customer.given_names) || '').trim(),
      customerPhone: String((dataObj.customer && dataObj.customer.mobile_number) || '').trim(),
      receiptId: String(dataObj.external_id || dataObj.reference_id || '').trim(),
      paidAt: status === 'PAID' ? String(dataObj.paid_at || body.paid_at || new Date().toISOString()) : '',
      verifiedBy: 'xendit-callback-token',
      raw: body
    };
  } else {
    // Sandbox / Manual Simulator Callback (requires GW_ADMIN_API_KEY)
    const incomingKey = headers['x-gw-api-key'] || String(body.key || '');
    if (!safeEqual(adminKey, incomingKey)) {
      return { statusCode: 401, body: { ok: false, provider: 'sandbox', error: 'API Key tidak valid untuk Sandbox Callback.' } };
    }
    const orderId = String(body.orderId || body.order_id || '').trim();
    if (!orderId) {
      return { statusCode: 400, body: { ok: false, error: 'orderId wajib diisi.' } };
    }
    const status = normalizePgStatus(body.status || 'PAID');
    record = {
      orderId: orderId,
      pgReference: String(body.pgReference || ('SBX-' + Date.now().toString().slice(-8))).trim(),
      provider: 'sandbox',
      channel: String(body.channel || 'QRIS_SANDBOX').toUpperCase(),
      amount: Math.round(Number(body.amount) || 0),
      status: status,
      customerName: String(body.customerName || '').trim(),
      customerPhone: String(body.customerPhone || '').trim(),
      receiptId: String(body.receiptId || orderId).trim(),
      paidAt: status === 'PAID' ? new Date().toISOString() : '',
      verifiedBy: 'sandbox-callback-api',
      raw: body
    };
  }

  if (!record.orderId) {
    return { statusCode: 400, body: { ok: false, error: 'orderId / external_id tidak ditemukan di payload callback.' } };
  }

  const gasSync = await syncPgRecordToGas(record);

  return {
    statusCode: 200,
    body: {
      ok: true,
      received: true,
      orderId: record.orderId,
      status: record.status,
      provider: record.provider,
      pgReference: record.pgReference,
      amount: record.amount,
      channel: record.channel,
      paidAt: record.paidAt,
      vaultSync: gasSync && gasSync.status ? gasSync.status : 'queued'
    }
  };
}

/**
 * Check Transaction Status against Live PG API (Midtrans / Xendit) or Google Sheets PG Vault (POS Kasir & CRM)
 */
async function handlePgCheckStatus(params, rawHeaders) {
  const headers = normalizeHeaderMap(rawHeaders);
  const adminKey = getEnv('GW_ADMIN_API_KEY', 'gw_ledger_sec_2050');
  const incomingKey = headers['x-gw-api-key'] || String((params && params.key) || '');

  if (!safeEqual(adminKey, incomingKey)) {
    return { statusCode: 401, body: { ok: false, error: 'Akses ditolak: x-gw-api-key tidak valid.' } };
  }

  const orderId = String((params && (params.orderId || params.order_id)) || '').trim();
  const provider = String((params && params.provider) || 'auto').trim().toLowerCase();
  const referenceId = String((params && params.referenceId) || '').trim();

  if (!orderId && !referenceId) {
    return { statusCode: 400, body: { ok: false, error: 'Parameter orderId wajib diisi.' } };
  }

  // 1. Live Midtrans Status API
  const midtransKey = getEnv('MIDTRANS_SERVER_KEY', '');
  if ((provider === 'midtrans' || (provider === 'auto' && midtransKey)) && midtransKey) {
    const isProd = getEnv('MIDTRANS_IS_PROD', 'false').toLowerCase() === 'true' ||
      (params && params.environment === 'production');
    const baseUrl = isProd ? 'https://api.midtrans.com' : 'https://api.sandbox.midtrans.com';
    const authHeader = 'Basic ' + Buffer.from(midtransKey + ':', 'utf8').toString('base64');
    const res = await fetch(`${baseUrl}/v2/${encodeURIComponent(orderId)}/status`, {
      method: 'GET',
      headers: { Authorization: authHeader, Accept: 'application/json' }
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok && data && data.order_id) {
      const status = normalizePgStatus(data.transaction_status, data.fraud_status);
      const record = {
        orderId: String(data.order_id),
        pgReference: String(data.transaction_id || ''),
        provider: 'midtrans',
        channel: String(data.payment_type || 'MIDTRANS').toUpperCase(),
        amount: Math.round(Number(data.gross_amount) || 0),
        status: status,
        customerName: String((params && params.customerName) || ''),
        customerPhone: String((params && params.customerPhone) || ''),
        receiptId: String((params && params.receiptId) || data.order_id),
        paidAt: status === 'PAID' ? String(data.settlement_time || data.transaction_time || new Date().toISOString()) : '',
        verifiedBy: 'midtrans-status-api',
        raw: data
      };
      await syncPgRecordToGas(record);
      return { statusCode: 200, body: Object.assign({ ok: true, source: 'midtrans_live_api' }, record) };
    }
    if (provider === 'midtrans') {
      return {
        statusCode: 200,
        body: {
          ok: false,
          provider: 'midtrans',
          orderId: orderId,
          status: 'NOT_FOUND',
          source: 'midtrans_live_api',
          error: (data && data.status_message) || 'Transaksi belum ditemukan di Midtrans.'
        }
      };
    }
  }

  // 2. Live Xendit Invoice Status API
  const xenditKey = getEnv('XENDIT_SECRET_KEY', '');
  if ((provider === 'xendit' || (provider === 'auto' && xenditKey)) && xenditKey) {
    const authHeader = 'Basic ' + Buffer.from(xenditKey + ':', 'utf8').toString('base64');
    const endpoint = referenceId
      ? `https://api.xendit.co/v2/invoices/${encodeURIComponent(referenceId)}`
      : `https://api.xendit.co/v2/invoices?external_id=${encodeURIComponent(orderId)}`;
    const res = await fetch(endpoint, {
      method: 'GET',
      headers: { Authorization: authHeader, Accept: 'application/json' }
    });
    const data = await res.json().catch(() => null);
    const inv = Array.isArray(data) ? data[0] : data;
    if (res.ok && inv && inv.id) {
      const status = normalizePgStatus(inv.status);
      const record = {
        orderId: String(inv.external_id || orderId),
        pgReference: String(inv.id),
        provider: 'xendit',
        channel: String(inv.payment_channel || inv.payment_method || 'XENDIT').toUpperCase(),
        amount: Math.round(Number(inv.paid_amount || inv.amount) || 0),
        status: status,
        customerName: String((params && params.customerName) || inv.payer_name || ''),
        customerPhone: String((params && params.customerPhone) || ''),
        receiptId: String((params && params.receiptId) || inv.external_id || orderId),
        paidAt: status === 'PAID' ? String(inv.paid_at || new Date().toISOString()) : '',
        verifiedBy: 'xendit-status-api',
        raw: inv
      };
      await syncPgRecordToGas(record);
      return { statusCode: 200, body: Object.assign({ ok: true, source: 'xendit_live_api' }, record) };
    }
    if (provider === 'xendit') {
      return {
        statusCode: 200,
        body: {
          ok: false,
          provider: 'xendit',
          orderId: orderId,
          status: 'NOT_FOUND',
          source: 'xendit_live_api',
          error: (data && data.message) || 'Invoice belum ditemukan di Xendit.'
        }
      };
    }
  }

  // 3. Fallback: Query Google Sheets PG_Transactions Master Vault (works for Sandbox & cached callbacks!)
  const gasRes = await fetchPgRecordFromGas(orderId);
  const list = Array.isArray(gasRes.transactions) ? gasRes.transactions : [];
  const match = list.find(t => String(t.orderId || '').toLowerCase() === orderId.toLowerCase());
  if (match) {
    return {
      statusCode: 200,
      body: Object.assign({ ok: true, source: 'google_sheets_pg_vault' }, match)
    };
  }

  return {
    statusCode: 200,
    body: {
      ok: true,
      found: false,
      orderId: orderId,
      provider: provider === 'auto' ? 'sandbox' : provider,
      status: 'PENDING',
      source: 'google_sheets_pg_vault',
      message: 'Belum ada callback PG yang masuk untuk Order ID ini (status masih PENDING).'
    }
  };
}

module.exports = {
  getCorsHeaders,
  safeEqual,
  sha512Hex,
  normalizePgStatus,
  verifyMidtransSignature,
  verifyXenditToken,
  handlePgCallback,
  handlePgCheckStatus
};
