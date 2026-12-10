/**
 * GREENWOOD BARBERS - PAYMENT GATEWAY CORE ADAPTER
 * Supports: iPay88 / AsteriPay API v2.0 Seamless (Credit Card, Virtual Account, QRIS),
 *           Midtrans (SHA-512), Xendit (x-callback-token), and Sandbox Simulator.
 * Zero-dependency Node.js 18+ module shared by Vercel (/api/*) and Netlify (/.netlify/functions/*).
 *
 * Environment Variables (set in Vercel / Netlify Dashboard):
 *   GW_ADMIN_API_KEY      - Shared secret for POS/CRM status checks & checkout proxy (default: gw_ledger_sec_2050)
 *   GW_GAS_WEBHOOK_URL    - Google Apps Script Master Vault URL (defaults to Greenwood official webhook)
 *
 *   --- iPay88 / AsteriPay (Postman: "AsteriPay x Syam Barber Collection") ---
 *   IPAY88_ENV            - "sandbox" (default -> https://sandbox.ipay88.co.id) | "production" (-> https://www.ipay88.co.id)
 *   IPAY88_BASE_URL       - Optional explicit override for base_url
 *   IPAY88_MERCHANT_CODE  - MerchantCode assigned by iPay88 (default: ID02395)
 *   IPAY88_MERCHANT_KEY   - MerchantKey for SHA-256 Request & BackendPost signature verification
 *   IPAY88_PUBLIC_DOMAIN  - Domain URL for ResponseURL & BackendURL (e.g. https://greenwood.id or Vercel/Netlify domain)
 *   IPAY88_RESPONSE_URL   - Optional explicit override for ResponseURL
 *   IPAY88_BACKEND_URL    - Optional explicit override for BackendURL
 *
 *   --- Midtrans / Xendit (Multi-PG Compatibility) ---
 *   MIDTRANS_SERVER_KEY   - Midtrans Server Key
 *   MIDTRANS_IS_PROD      - "true" for Midtrans production
 *   XENDIT_SECRET_KEY     - Xendit Secret API Key
 *   XENDIT_CALLBACK_TOKEN - Xendit Webhook Verification Token
 */

'use strict';

const crypto = require('crypto');

const DEFAULT_GAS_WEBHOOK =
  'https://script.google.com/macros/s/AKfycbxjKdlml4XDliRE9Y6tIdSe0_ighyR9S82bf0e0K6B4rXJQOZTxTHXbwrSmI2pVpX1s/exec';

const IPAY88_SANDBOX_BASE_URL = 'https://sandbox.ipay88.co.id';
const IPAY88_PROD_BASE_URL = 'https://www.ipay88.co.id';

// Exact Postman Request Titles & Live Verified PaymentId defaults on ID02395
const IPAY88_CHANNELS = {
  credit: {
    key: 'credit',
    apiTitle: 'Payment Request - Credit Card (Seamless)',
    paymentId: '35', // Live verified subscribed CC channel on ID02395 (also supports 52 if enabled)
    requestType: 'SEAMLESS',
    refPrefix: 'GWDCC',
    label: 'Credit Card (iPay88)'
  },
  va: {
    key: 'va',
    apiTitle: 'Payment Request - Virtual Account (Seamless)',
    paymentId: '140', // Live verified on ID02395: 140 BCA VA, 61 BRI VA, 112 Permata VA, 9 Maybank VA (119 Mandiri VA)
    requestType: 'SEAMLESS',
    refPrefix: 'GWDVA',
    label: 'Virtual Account (iPay88)'
  },
  qris: {
    key: 'qris',
    apiTitle: 'Payment Request - QRIS (Seamless)',
    paymentId: '120', // Live verified: PaymentId 120 + RequestType SEAMLESS returns real EMVCo QR string in VirtualAccountAssigned
    requestType: 'SEAMLESS',
    refPrefix: 'GWDQRIS',
    label: 'QRIS (iPay88)'
  }
};

const IPAY88_PAYMENT_ID_LABELS = {
  '35': 'CREDIT_CARD',
  '52': 'CREDIT_CARD',
  '140': 'BCA_VA',
  '61': 'BRI_VA',
  '119': 'MANDIRI_VA',
  '9': 'MAYBANK_VA',
  '112': 'PERMATA_VA',
  '120': 'QRIS',
  '141': 'QRIS_STATIC'
};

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
    origin && (
      ALLOWED_ORIGINS.includes(origin) ||
      /^https:\/\/[a-z0-9-]+\.(vercel\.app|netlify\.app)$/i.test(origin) ||
      /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)
    )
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

function sha256Hex(input) {
  return crypto.createHash('sha256').update(String(input || ''), 'utf8').digest('hex');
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

function parseIncomingBody(rawBody, rawHeaders) {
  if (rawBody && typeof rawBody === 'object' && !Buffer.isBuffer(rawBody)) {
    return rawBody;
  }
  const str = Buffer.isBuffer(rawBody) ? rawBody.toString('utf8') : String(rawBody || '').trim();
  if (!str) return {};
  const headers = normalizeHeaderMap(rawHeaders);
  const ct = String(headers['content-type'] || '').toLowerCase();

  if (ct.includes('application/x-www-form-urlencoded') || (!str.startsWith('{') && !str.startsWith('[') && str.includes('='))) {
    const params = new URLSearchParams(str);
    const obj = {};
    for (const [k, v] of params.entries()) {
      obj[k] = v;
    }
    return obj;
  }
  try {
    return JSON.parse(str);
  } catch (e) {
    return { _raw: str };
  }
}

function normalizePgStatus(rawStatus, fraudStatus) {
  const s = String(rawStatus === null || rawStatus === undefined ? '' : rawStatus).trim().toLowerCase();
  const f = String(fraudStatus || '').trim().toLowerCase();
  if (f === 'deny') return 'FAILED';
  if (s === '1' || s === '00') return 'PAID';
  if (s === '6') return 'PENDING';
  if (s === '0') return 'FAILED';
  if (['settlement', 'capture', 'paid', 'settled', 'succeeded', 'completed', 'success'].includes(s)) {
    return f === 'challenge' ? 'PENDING' : 'PAID';
  }
  if (['pending', 'waiting', 'unpaid', 'open', 'active', 'in_progress', 'payment pending', 'payment in progress'].includes(s)) {
    return 'PENDING';
  }
  if (['expire', 'expired'].includes(s)) return 'EXPIRED';
  if (['refund', 'refunded', 'partial_refund', 'chargeback'].includes(s)) return 'REFUNDED';
  if (['cancel', 'cancelled', 'canceled', 'deny', 'denied', 'failure', 'failed', 'void', 'payment fail', 'incorrect amount', 'invalid parameters'].includes(s)) {
    return 'FAILED';
  }
  return 'PENDING';
}

// =========================================================================
// iPay88 / AsteriPay API v2.0 HELPERS (Sections 3.2, 6.2, 6.5, 7.1-7.2)
// =========================================================================
function getIpay88BaseUrl(envOverride) {
  const explicit = getEnv('IPAY88_BASE_URL', '');
  if (explicit) return explicit.replace(/\/+$/, '');
  const env = String(envOverride || getEnv('IPAY88_ENV', 'sandbox')).trim().toLowerCase();
  return env === 'production' || env === 'prod' ? IPAY88_PROD_BASE_URL : IPAY88_SANDBOX_BASE_URL;
}

function resolvePublicDomain(rawHeaders, requestedDomain) {
  const explicit = String(requestedDomain || getEnv('IPAY88_PUBLIC_DOMAIN', '')).trim().replace(/\/+$/, '');
  if (explicit) return explicit;
  const headers = normalizeHeaderMap(rawHeaders);
  const host = headers['x-forwarded-host'] || headers['host'] || '';
  const proto = headers['x-forwarded-proto'] || (host.includes('localhost') || host.includes('127.0.0.1') ? 'http' : 'https');
  if (host) return `${proto}://${host}`.replace(/\/+$/, '');
  return 'https://greenwood.id';
}

function resolveIpay88CallbackUrls(rawHeaders, requestedDomain) {
  const domain = resolvePublicDomain(rawHeaders, requestedDomain);
  const isNetlify = domain.includes('netlify.app') || Boolean(process.env.NETLIFY);
  const defaultResponse = isNetlify ? `${domain}/.netlify/functions/ipay88-response` : `${domain}/api/ipay88-response`;
  const defaultBackend = isNetlify ? `${domain}/.netlify/functions/ipay88-backend` : `${domain}/api/ipay88-backend`;
  return {
    domain,
    responseUrl: getEnv('IPAY88_RESPONSE_URL', defaultResponse),
    backendUrl: getEnv('IPAY88_BACKEND_URL', defaultBackend)
  };
}

// Section 3.2: SHA256('||' + MerchantKey + '||' + MerchantCode + '||' + RefNo + '||' + Amount + '||' + Currency + '||')
function computeIpay88RequestSignature(merchantKey, merchantCode, refNo, amount, currency) {
  const raw = `||${merchantKey}||${merchantCode}||${refNo}||${amount}||${currency || 'IDR'}||`;
  return { raw, signature: sha256Hex(raw) };
}

// Section 6.2: SHA256('||' + MerchantKey + '||' + MerchantCode + '||' + PaymentId + '||' + RefNo + '||' + Amount + '||' + Currency + '||' + TransactionStatus + '||')
function computeIpay88BackendSignature(merchantKey, merchantCode, paymentId, refNo, amount, currency, transactionStatus) {
  const raw = `||${merchantKey}||${merchantCode}||${paymentId}||${refNo}||${amount}||${currency || 'IDR'}||${transactionStatus}||`;
  return { raw, signature: sha256Hex(raw) };
}

function verifyIpay88BackendSignature(body, merchantKey) {
  if (!merchantKey) {
    return { ok: false, reason: 'IPAY88_MERCHANT_KEY belum dikonfigurasi di environment server.' };
  }
  const merchantCode = String(body.MerchantCode || '').trim();
  const paymentId = String(body.PaymentId || '').trim();
  const refNo = String(body.RefNo || '').trim();
  const amount = String(body.Amount || '').trim();
  const currency = String(body.Currency || 'IDR').trim();
  const txStatus = String(body.TransactionStatus !== undefined ? body.TransactionStatus : (body.Status !== undefined ? body.Status : '')).trim();
  const incomingSig = String(body.Signature || '').trim().toLowerCase();

  if (!merchantCode || !paymentId || !refNo || !amount || txStatus === '' || !incomingSig) {
    return { ok: false, reason: 'Field wajib BackendPost iPay88 (MerchantCode/PaymentId/RefNo/Amount/TransactionStatus/Signature) tidak lengkap.' };
  }
  const expected = computeIpay88BackendSignature(merchantKey, merchantCode, paymentId, refNo, amount, currency, txStatus).signature.toLowerCase();
  if (safeEqual(expected, incomingSig)) {
    return { ok: true };
  }
  // Tolerance for integer vs ".00" decimal formatting differences in Amount
  const altAmount = amount.includes('.') ? amount.replace(/\.00$/, '') : `${amount}.00`;
  const altExpected = computeIpay88BackendSignature(merchantKey, merchantCode, paymentId, refNo, altAmount, currency, txStatus).signature.toLowerCase();
  if (safeEqual(altExpected, incomingSig)) {
    return { ok: true };
  }
  return { ok: false, reason: 'Signature SHA-256 BackendPost iPay88 tidak valid.' };
}

// Requery amount format per Postman Section 7.1/7.2: 2 decimals using comma (e.g. 165000,00)
function formatIpay88RequeryAmount(amount) {
  const num = Number(String(amount || '0').replace(/[^0-9.,]/g, '').replace(',', '.')) || 0;
  return num.toFixed(2).replace('.', ',');
}

function sanitizeIpay88RefNo(rawRef, prefix) {
  const clean = String(rawRef || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 30);
  if (clean) return clean;
  const now = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  const stamp = `${String(now.getFullYear()).slice(-2)}${pad(now.getMonth() + 1)}${pad(now.getDate())}${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
  return `${prefix || 'GWD'}${stamp}`.slice(0, 30);
}

function buildIpay88ItemTransactions(items, finalTotalInt, prodDesc) {
  const list = Array.isArray(items) ? items : [];
  const mapped = [];
  let sum = 0;

  list.forEach((it, idx) => {
    const qty = Math.max(1, Math.round(Number(it.qty || it.Quantity || 1)));
    const unitAmt = Math.max(0, Math.round(Number(it.price || it.Amount || 0)));
    if (unitAmt <= 0) return;
    sum += unitAmt * qty;
    mapped.push({
      Id: String(it.id || String(idx + 1).padStart(5, '0')).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 20) || String(idx + 1).padStart(5, '0'),
      Name: String(it.name || it.Name || 'Layanan Greenwood Barbers').slice(0, 100),
      Quantity: String(qty),
      Amount: String(unitAmt),
      ParentType: 'SELLER',
      ParentId: 'GREENWOOD_KBP'
    });
  });

  if (mapped.length > 0 && sum === finalTotalInt) {
    return mapped;
  }
  // If discount or tip adjusted final total, reconcile cleanly so ItemTransactions sum === Amount
  return [{
    Id: '00001',
    Name: String(prodDesc || 'Greenwood Barbers POS').slice(0, 100),
    Quantity: '1',
    Amount: String(finalTotalInt),
    ParentType: 'SELLER',
    ParentId: 'GREENWOOD_KBP'
  }];
}

function splitCustomerName(fullName) {
  const clean = String(fullName || 'Walk-In Guest').trim() || 'Walk-In Guest';
  const parts = clean.split(/\s+/);
  return {
    firstName: parts[0].slice(0, 50),
    lastName: (parts.slice(1).join(' ') || 'Guest').slice(0, 50)
  };
}

function extractIpay88CheckoutDisplay(respData, channelKey, refNo, amountStr, paymentId, baseUrl) {
  const d = (respData && typeof respData === 'object') ? respData : {};
  const nested = (d.Data && typeof d.Data === 'object') ? d.Data : d;
  const pick = (...keys) => {
    for (const k of keys) {
      if (d[k] !== undefined && d[k] !== null && String(d[k]).trim() !== '') return String(d[k]).trim();
      if (nested[k] !== undefined && nested[k] !== null && String(nested[k]).trim() !== '') return String(nested[k]).trim();
    }
    return '';
  };

  const checkoutId = pick('CheckoutID', 'checkoutId', 'checkout_id', 'TransId', 'TransactionId');
  const signature = pick('Signature', 'signature');
  const rawVaOrQr = pick('VirtualAccountAssigned', 'VANumber', 'VirtualAccount', 'AccountNo', 'VaNumber', 'va_number', 'PaymentCode');
  const isEmvQris = rawVaOrQr.startsWith('000201');
  const qrString = pick('QRCode', 'QRString', 'QrCode', 'QrString', 'qr_code', 'qr_string', 'QRContent', 'RawQR') || (isEmvQris ? rawVaOrQr : '');
  const qrImageUrl = pick('QRUrl', 'QRImage', 'QrUrl', 'QrImage', 'qr_url', 'qr_image_url');
  const vaNumber = isEmvQris ? '' : rawVaOrQr;
  const pgRedirectBase = baseUrl && baseUrl.includes('sandbox') ? 'https://sandbox.ipay88.co.id/PG/' : 'https://payment.ipay88.co.id/PG/';
  const checkoutUrl = pick('CheckoutURL', 'PaymentURL', 'RedirectURL', 'Url', 'checkout_url', 'payment_url') || (checkoutId ? pgRedirectBase : '');
  const expiredDate = pick('TransactionExpiryDate', 'ExpiredDate', 'ExpiryDate', 'ExpiredAt', 'expired_at');
  const responseCode = pick('Code', 'ResponseCode', 'Status');
  const responseMsg = pick('ErrDesc', 'Message', 'ResponseMessage', 'Description');

  return {
    channel: channelKey,
    paymentId: String(paymentId || ''),
    paymentLabel: IPAY88_PAYMENT_ID_LABELS[String(paymentId || '')] || channelKey.toUpperCase(),
    refNo,
    amount: Number(amountStr) || 0,
    checkoutId,
    signature,
    qrString,
    qrImageUrl,
    vaNumber,
    checkoutUrl,
    pgRedirectUrl: pgRedirectBase,
    expiredDate,
    responseCode,
    responseMessage: responseMsg
  };
}

// =========================================================================
// MIDTRANS / XENDIT VERIFICATION HELPERS
// =========================================================================
function detectProvider(body, headers) {
  if (body && body.provider) return String(body.provider).trim().toLowerCase();
  if (body && body.MerchantCode && (body.RefNo !== undefined) && (body.TransactionStatus !== undefined || body.PaymentId !== undefined || body.TransId !== undefined)) {
    return 'ipay88';
  }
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

// =========================================================================
// GOOGLE APPS SCRIPT MASTER VAULT SYNC (PG_Transactions)
// =========================================================================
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

// =========================================================================
// 1. iPay88 SEAMLESS CHECKOUT HANDLER (Credit / VA / QRIS from POS)
//    Exact Postman titles:
//      - "Payment Request - Credit Card (Seamless)"
//      - "Payment Request - Virtual Account (Seamless)"
//      - "Payment Request - QRIS (Seamless)"
// =========================================================================
async function handleIpay88Checkout(rawBody, rawHeaders) {
  const headers = normalizeHeaderMap(rawHeaders);
  const body = parseIncomingBody(rawBody, headers);
  const adminKey = getEnv('GW_ADMIN_API_KEY', 'gw_ledger_sec_2050');
  const incomingKey = headers['x-gw-api-key'] || String(body.key || '');

  if (!safeEqual(adminKey, incomingKey)) {
    return { statusCode: 401, body: { ok: false, error: 'Akses ditolak: x-gw-api-key tidak valid.' } };
  }

  // Resolve channel from channel key or exact Postman API title
  const rawChannel = String(body.channel || body.method || '').trim().toLowerCase();
  const rawTitle = String(body.apiTitle || '').trim().toLowerCase();
  let channelCfg = IPAY88_CHANNELS.qris;
  if (rawChannel === 'credit' || rawChannel === 'cc' || rawChannel === 'card' || rawTitle.includes('credit card')) {
    channelCfg = IPAY88_CHANNELS.credit;
  } else if (rawChannel === 'va' || rawChannel === 'virtual_account' || rawTitle.includes('virtual account')) {
    channelCfg = IPAY88_CHANNELS.va;
  } else if (rawChannel === 'qris' || rawTitle.includes('qris')) {
    channelCfg = IPAY88_CHANNELS.qris;
  }

  const amountInt = Math.round(Number(body.amount || body.Amount || 0));
  if (!amountInt || amountInt <= 0) {
    return { statusCode: 400, body: { ok: false, error: 'Amount transaksi POS harus lebih dari Rp 0.' } };
  }

  const merchantCode = String(body.merchantCode || body.MerchantCode || getEnv('IPAY88_MERCHANT_CODE', 'ID02395')).trim();
  const merchantKey = getEnv('IPAY88_MERCHANT_KEY', '');
  const envName = String(body.environment || getEnv('IPAY88_ENV', 'sandbox')).trim().toLowerCase();
  const baseUrl = getIpay88BaseUrl(envName);
  const paymentId = String(body.paymentId || body.PaymentId || channelCfg.paymentId).trim();
  const requestType = String(body.requestType || body.RequestType || channelCfg.requestType).trim();
  const currency = String(body.currency || body.Currency || 'IDR').trim().toUpperCase();
  const refNo = sanitizeIpay88RefNo(body.refNo || body.RefNo || body.orderId, channelCfg.refPrefix);
  const amountStr = String(amountInt);
  const prodDesc = String(body.prodDesc || body.ProdDesc || `Greenwood Barbers POS ${refNo}`).slice(0, 100);
  const userName = String(body.userName || body.UserName || body.customerName || 'Walk-In Guest').trim().slice(0, 100);
  const userEmail = String(body.userEmail || body.UserEmail || body.customerEmail || 'salretailventures@gmail.com').trim().slice(0, 100);
  const userContact = String(body.userContact || body.UserContact || body.customerPhone || '081991153322').replace(/[^0-9+]/g, '').slice(0, 20) || '081991153322';
  const remark = String(body.remark || body.Remark || `POS:${body.receiptId || refNo}`).slice(0, 100);

  const cbUrls = resolveIpay88CallbackUrls(headers, body.domainUrl || body.apiBaseUrl);
  const responseUrl = String(body.responseUrl || body.ResponseURL || cbUrls.responseUrl).trim();
  const backendUrl = String(body.backendUrl || body.BackendURL || cbUrls.backendUrl).trim();

  const { signature } = computeIpay88RequestSignature(merchantKey || 'SANDBOX_PREVIEW_KEY', merchantCode, refNo, amountStr, currency);
  const nameParts = splitCustomerName(userName);

  const ipay88Payload = {
    APIVersion: '2.0',
    MerchantCode: merchantCode,
    PaymentId: paymentId,
    Currency: currency,
    RefNo: refNo,
    Amount: amountStr,
    ProdDesc: prodDesc,
    RequestType: requestType,
    UserName: userName,
    UserEmail: userEmail,
    UserContact: userContact,
    Remark: remark,
    Lang: 'ISO-8859-1',
    ResponseURL: responseUrl,
    BackendURL: backendUrl,
    Signature: signature,
    ItemTransactions: buildIpay88ItemTransactions(body.items || body.ItemTransactions, amountInt, prodDesc),
    ShippingAddress: {
      FirstName: nameParts.firstName,
      LastName: nameParts.lastName,
      Address: 'Ruko PancaTengah Jl. Parahyangan No. 87, Kota Baru Parahyangan',
      City: 'Bandung Barat',
      State: 'Jawa Barat',
      PostalCode: '40553',
      Phone: userContact,
      CountryCode: 'ID'
    },
    BillingAddress: {
      FirstName: nameParts.firstName,
      LastName: nameParts.lastName,
      Address: 'Ruko PancaTengah Jl. Parahyangan No. 87, Kota Baru Parahyangan',
      City: 'Bandung Barat',
      State: 'Jawa Barat',
      PostalCode: '40553',
      Phone: userContact,
      CountryCode: 'ID'
    },
    Sellers: [
      {
        Id: 'GREENWOOD_KBP',
        Name: 'Greenwood Barbers',
        LegalId: '3274011001900001',
        SellerIdNumber: null,
        Email: 'salretailventures@gmail.com',
        Url: 'https://greenwood.id',
        Address: {
          FirstName: 'Greenwood',
          LastName: 'Barbers',
          Address: 'Ruko PancaTengah Jl. Parahyangan No. 87, Kota Baru Parahyangan',
          City: 'Bandung Barat',
          State: 'Jawa Barat',
          PostalCode: '40553',
          Phone: '081991153322',
          CountryCode: 'IDN'
        }
      }
    ],
    SettingField: Array.isArray(body.settingField || body.SettingField) ? (body.settingField || body.SettingField) : []
  };

  const checkoutEndpoint = `${baseUrl}/ePayment/WebService/PaymentAPI/Checkout`;

  // If IPAY88_MERCHANT_KEY is missing, refuse to call real iPay88 with invalid signature and explain clearly
  if (!merchantKey) {
    const previewRecord = {
      orderId: refNo,
      pgReference: '',
      provider: 'ipay88',
      channel: IPAY88_PAYMENT_ID_LABELS[paymentId] || channelCfg.key.toUpperCase(),
      amount: amountInt,
      status: 'PENDING',
      customerName: userName,
      customerPhone: userContact,
      receiptId: String(body.receiptId || refNo),
      paidAt: '',
      verifiedBy: `ipay88-preview (${channelCfg.apiTitle})`,
      raw: { note: 'IPAY88_MERCHANT_KEY belum diset di environment server', apiTitle: channelCfg.apiTitle, endpoint: checkoutEndpoint, refNo, amount: amountStr, paymentId, requestType, responseUrl, backendUrl }
    };
    await syncPgRecordToGas(previewRecord);
    return {
      statusCode: 200,
      body: {
        ok: true,
        mode: 'sandbox_preview_no_key',
        apiTitle: channelCfg.apiTitle,
        endpoint: checkoutEndpoint,
        environment: envName,
        merchantCode,
        paymentId,
        requestType,
        refNo,
        amount: amountInt,
        status: 'PENDING',
        responseUrl,
        backendUrl,
        checkout: {
          channel: channelCfg.key,
          paymentId,
          paymentLabel: IPAY88_PAYMENT_ID_LABELS[paymentId] || channelCfg.key.toUpperCase(),
          refNo,
          amount: amountInt,
          checkoutId: `PREVIEW-${refNo}`,
          qrString: channelCfg.key === 'qris' ? `00020101021226580014ID.CO.IPAY88.WWW01189360000000000${merchantCode}0215${refNo}520472305303360540${amountStr.length}${amountStr}5802ID5917GREENWOOD BARBERS6007BANDUNG6304` : '',
          qrImageUrl: '',
          vaNumber: channelCfg.key === 'va' ? `88${paymentId.padStart(3, '0')}${refNo.replace(/[^0-9]/g, '').slice(-10).padStart(10, '0')}` : '',
          checkoutUrl: '',
          responseMessage: 'IPAY88_MERCHANT_KEY belum diset di Vercel/Netlify Environment Variables. Mode preview aktif.'
        },
        warning: 'Set IPAY88_MERCHANT_KEY di Environment Variables Vercel/Netlify untuk menembak langsung https://sandbox.ipay88.co.id.'
      }
    };
  }

  try {
    const resp = await fetch(checkoutEndpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Accept': 'application/json'
      },
      body: JSON.stringify(ipay88Payload)
    });

    const rawText = await resp.text();
    let respJson = null;
    try {
      respJson = JSON.parse(rawText);
    } catch (e) {
      respJson = { rawText: rawText.slice(0, 1000) };
    }

    const display = extractIpay88CheckoutDisplay(respJson, channelCfg.key, refNo, amountStr, paymentId, baseUrl);
    const explicitFailCode = respJson && String(respJson.Code || '').trim() === '0';
    const hasErr = explicitFailCode || Boolean(respJson && respJson.ErrDesc && String(respJson.ErrDesc).trim() !== '' && !display.checkoutId && !display.qrString && !display.vaNumber);
    const pgRecord = {
      orderId: refNo,
      pgReference: display.checkoutId || '',
      provider: 'ipay88',
      channel: display.paymentLabel,
      amount: amountInt,
      status: hasErr ? 'FAILED' : 'PENDING',
      customerName: userName,
      customerPhone: userContact,
      receiptId: String(body.receiptId || refNo),
      paidAt: '',
      verifiedBy: `ipay88-checkout (${channelCfg.apiTitle})`,
      raw: {
        apiTitle: channelCfg.apiTitle,
        endpoint: checkoutEndpoint,
        paymentId,
        requestType,
        responseUrl,
        backendUrl,
        httpStatus: resp.status,
        response: respJson
      }
    };
    await syncPgRecordToGas(pgRecord);

    return {
      statusCode: 200,
      body: {
        ok: resp.ok && !hasErr,
        mode: envName === 'production' ? 'ipay88_production_live' : 'ipay88_sandbox_live',
        apiTitle: channelCfg.apiTitle,
        endpoint: checkoutEndpoint,
        httpStatus: resp.status,
        environment: envName,
        merchantCode,
        paymentId,
        requestType,
        refNo,
        amount: amountInt,
        status: pgRecord.status,
        responseUrl,
        backendUrl,
        checkout: display,
        rawResponse: respJson,
        error: hasErr ? String((respJson && (respJson.ErrDesc || respJson.Message)) || 'iPay88 rejected checkout') : (resp.ok ? '' : `iPay88 HTTP ${resp.status}`)
      }
    };
  } catch (err) {
    return {
      statusCode: 502,
      body: {
        ok: false,
        apiTitle: channelCfg.apiTitle,
        endpoint: checkoutEndpoint,
        refNo,
        error: `Gagal menghubungi iPay88 (${checkoutEndpoint}): ${err.message}`
      }
    };
  }
}

// =========================================================================
// 2. iPay88 ResponseURL HANDLER (Requirement #4: Browser Return / Form POST)
//    Matches Postman: "Simulate Payment Response to Merchant ResponseURL"
// =========================================================================
async function handleIpay88Response(rawBody, queryParams, rawHeaders) {
  const headers = normalizeHeaderMap(rawHeaders);
  const body = parseIncomingBody(rawBody, headers);
  const q = queryParams || {};

  const merchantCode = String(body.MerchantCode || q.MerchantCode || getEnv('IPAY88_MERCHANT_CODE', 'ID02395')).trim();
  const refNo = String(body.RefNo || q.RefNo || q.orderId || '').trim();
  const rawTxStatus = body.TransactionStatus !== undefined ? body.TransactionStatus : (q.TransactionStatus !== undefined ? q.TransactionStatus : '');
  const transId = String(body.TransId || q.TransId || '').trim();
  const amount = String(body.Amount || q.Amount || '').trim();

  let vaultRecord = null;
  if (refNo) {
    try {
      const gasRes = await fetchPgRecordFromGas(refNo);
      const list = Array.isArray(gasRes.transactions) ? gasRes.transactions : [];
      vaultRecord = list.find(t => String(t.orderId || '').toLowerCase() === refNo.toLowerCase()) || null;
    } catch (e) {}
  }

  const resolvedStatus = rawTxStatus !== ''
    ? normalizePgStatus(rawTxStatus)
    : (vaultRecord && vaultRecord.status ? String(vaultRecord.status).toUpperCase() : 'PENDING');

  const acceptsJson = String(headers['accept'] || '').toLowerCase().includes('application/json');
  const payload = {
    ok: true,
    endpoint: 'ResponseURL',
    merchantCode,
    refNo,
    transId: transId || (vaultRecord && vaultRecord.pgReference) || '',
    amount: amount || (vaultRecord && vaultRecord.amount) || 0,
    status: resolvedStatus,
    message: resolvedStatus === 'PAID'
      ? 'Pembayaran iPay88 berhasil terkonfirmasi.'
      : (resolvedStatus === 'FAILED' ? 'Pembayaran iPay88 gagal atau dibatalkan.' : 'Menunggu konfirmasi akhir (BackendPost) dari iPay88.')
  };

  if (acceptsJson) {
    return { statusCode: 200, contentType: 'application/json; charset=utf-8', body: payload };
  }

  const esc = (s) => String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const isPublicBooking = String(refNo || '').toUpperCase().startsWith('GWBOOK');
  const badgeColor = resolvedStatus === 'PAID' ? '#22c55e' : (resolvedStatus === 'FAILED' ? '#ef4444' : '#f59e0b');
  const badgeLabel = resolvedStatus === 'PAID' ? '✓ PEMBAYARAN BERHASIL (PAID)' : (resolvedStatus === 'FAILED' ? '✕ PEMBAYARAN GAGAL' : '⏳ MENUNGGU KONFIRMASI (PENDING)');
  const actionButtonsHtml = isPublicBooking
    ? `<div style="display:flex;gap:10px;justify-content:center;flex-wrap:wrap;margin-top:20px;">
         <a class="btn" style="margin-top:0;" href="https://greenwood.id/booking.html">Kembali ke Greenwood Barbers &rarr;</a>
         <button type="button" class="btn" style="margin-top:0;background:transparent;color:#e5b95f;border:1px solid rgba(197,155,72,.55);cursor:pointer;" onclick="window.close()">Tutup Tab Ini</button>
       </div>`
    : `<div style="display:flex;gap:10px;justify-content:center;flex-wrap:wrap;margin-top:20px;">
         <a class="btn" style="margin-top:0;" href="https://greenwood.id/kasir.html">Kembali ke Terminal Kasir &rarr;</a>
         <a class="btn" style="margin-top:0;background:transparent;color:#e5b95f;border:1px solid rgba(197,155,72,.55);" href="https://greenwood.id/estate-records.html">Dashboard Owner</a>
       </div>`;
  const html = `<!DOCTYPE html>
<html lang="id"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Status Pembayaran iPay88 · Greenwood Barbers</title>
<style>
  body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#030c08;color:#f3efe6;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;padding:20px;}
  .card{max-width:460px;width:100%;background:#091c13;border:1px solid rgba(197,155,72,.45);border-radius:12px;padding:28px;text-align:center;box-shadow:0 16px 40px rgba(0,0,0,.5);}
  .brand{font-size:13px;letter-spacing:2.5px;color:#e5b95f;font-weight:700;margin-bottom:14px;}
  .badge{display:inline-block;padding:6px 14px;border-radius:999px;font-weight:700;font-size:12px;color:${badgeColor};border:1px solid ${badgeColor};background:rgba(255,255,255,.04);margin-bottom:16px;}
  .row{display:flex;justify-content:space-between;padding:8px 0;border-bottom:1px dashed rgba(255,255,255,.12);font-size:13px;}
  .btn{display:inline-block;margin-top:20px;padding:11px 22px;background:#c59b48;color:#030c08;font-weight:700;border-radius:6px;text-decoration:none;font-size:13px;}
</style></head><body><div class="card">
  <div class="brand">GREENWOOD BARBERS · iPay88</div>
  <div class="badge">${badgeLabel}</div>
  <div class="row"><span>RefNo / Order ID</span><strong>${esc(refNo || '-')}</strong></div>
  <div class="row"><span>Merchant Code</span><strong>${esc(merchantCode)}</strong></div>
  ${payload.transId ? `<div class="row"><span>Trans ID</span><strong>${esc(payload.transId)}</strong></div>` : ''}
  <p style="font-size:12.5px;color:#cbd5e1;margin-top:16px;line-height:1.5;">${esc(payload.message)}</p>
  ${actionButtonsHtml}
</div></body></html>`;

  return { statusCode: 200, contentType: 'text/html; charset=utf-8', body: html };
}

// =========================================================================
// 3. iPay88 BackendURL WEBHOOK HANDLER (Requirement #4 & #5)
//    Matches Postman: "Simulate BackendPost - Standard" & "Simulate BackendPost - QRIS Static"
//    Returns exact Section 6.5 JSON: { Code: "1", Message: { English, Indonesian } }
// =========================================================================
async function handleIpay88BackendCallback(rawBody, rawHeaders) {
  const headers = normalizeHeaderMap(rawHeaders);
  const body = parseIncomingBody(rawBody, headers);
  const merchantKey = getEnv('IPAY88_MERCHANT_KEY', '');
  const adminKey = getEnv('GW_ADMIN_API_KEY', 'gw_ledger_sec_2050');

  // Allow valid iPay88 SHA-256 Signature ALWAYS; allow authenticated Sandbox Simulator (x-gw-api-key) strictly outside production!
  const activeEnv = getEnv('IPAY88_ENV', 'sandbox').toLowerCase();
  const incomingAdminKey = headers['x-gw-api-key'] || String(body.key || '');
  const isAdminSimulated = (activeEnv !== 'production') && Boolean(incomingAdminKey && safeEqual(adminKey, incomingAdminKey));

  let verifiedBy = 'ipay88-sha256-backendpost';
  if (!isAdminSimulated) {
    const sigCheck = verifyIpay88BackendSignature(body, merchantKey);
    if (!sigCheck.ok) {
      return {
        statusCode: 401,
        body: {
          Code: '0',
          Message: {
            English: sigCheck.reason,
            Indonesian: sigCheck.reason
          }
        }
      };
    }
  } else {
    verifiedBy = 'ipay88-sandbox-simulator';
  }

  const refNo = String(body.RefNo || body.orderId || body.order_id || '').trim();
  if (!refNo) {
    return {
      statusCode: 400,
      body: {
        Code: '0',
        Message: { English: 'Missing RefNo', Indonesian: 'RefNo wajib diisi' }
      }
    };
  }

  const paymentId = String(body.PaymentId || '').trim();
  const txStatusRaw = body.TransactionStatus !== undefined ? body.TransactionStatus : (body.Status !== undefined ? body.Status : body.status);
  const normStatus = normalizePgStatus(txStatusRaw);
  const parsedAmount = Math.round(Number(String(body.Amount || body.amount || '0').replace(/,/g, '')) || 0);
  const qrisResp = (body.QRISResponse && typeof body.QRISResponse === 'object') ? body.QRISResponse : null;

  const channelLabel = IPAY88_PAYMENT_ID_LABELS[paymentId] || (qrisResp ? 'QRIS_STATIC' : String(body.channel || 'IPAY88').toUpperCase());

  // Skip redundant pre-GET to GAS when customerName/amount already provided (keeps webhook <3s & avoids Vercel 10s timeout!)
  let prev = {};
  if (!body.customerName && !body.customerPhone && !parsedAmount) {
    try {
      const existingRes = await Promise.race([
        fetchPgRecordFromGas(refNo),
        new Promise(resolve => setTimeout(() => resolve({}), 2800))
      ]);
      const list = Array.isArray(existingRes.transactions) ? existingRes.transactions : [];
      const hit = list.find(t => String(t.orderId || '').toLowerCase() === refNo.toLowerCase());
      if (hit) prev = hit;
    } catch (e) {}
  }

  const record = {
    orderId: refNo,
    pgReference: String(body.TransId || body.pgReference || prev.pgReference || '').trim(),
    provider: 'ipay88',
    channel: channelLabel,
    paymentId: paymentId,
    amount: parsedAmount || Number(prev.amount) || 0,
    status: normStatus,
    transactionStatus: String(txStatusRaw !== undefined ? txStatusRaw : ''),
    authCode: String(body.AuthCode || '').trim(),
    issuerBank: String(body.IssuerBank || '').trim(),
    paymentDate: String(body.PaymentDate || '').trim(),
    rrn: qrisResp ? String(qrisResp.RRN || '').trim() : '',
    tid: qrisResp ? String(qrisResp.TID || '').trim() : '',
    errDesc: String(body.ErrDesc || '').trim(),
    customerName: String(body.customerName || prev.customerName || '').trim(),
    customerPhone: String(body.customerPhone || prev.customerPhone || '').trim(),
    receiptId: String(body.receiptId || prev.receiptId || refNo).trim(),
    paidAt: normStatus === 'PAID' ? (String(body.PaymentDate || '').trim() || new Date().toISOString()) : '',
    verifiedBy: verifiedBy,
    raw: body
  };

  // Cap GAS sync wait to 5.5s so iPay88 BackendPost ALWAYS gets HTTP 200 { Code: "1" } well inside timeout!
  try {
    await Promise.race([
      syncPgRecordToGas(record),
      new Promise(resolve => setTimeout(resolve, 5500))
    ]);
  } catch (e) {}

  // Exact Section 6.5 Merchant Response expected by iPay88 BackendPost
  return {
    statusCode: 200,
    body: {
      Code: '1',
      Message: {
        English: 'Status Received',
        Indonesian: 'Pembayaran diterima'
      },
      RefNo: refNo,
      Status: normStatus,
      TransId: record.pgReference
    }
  };
}

// =========================================================================
// 4. UNIFIED PG CALLBACK HANDLER (iPay88 / Midtrans / Xendit / Sandbox)
// =========================================================================
async function handlePgCallback(rawBody, rawHeaders) {
  const headers = normalizeHeaderMap(rawHeaders);
  const body = parseIncomingBody(rawBody, headers);
  const provider = detectProvider(body, headers);

  if (provider === 'ipay88') {
    return handleIpay88BackendCallback(body, headers);
  }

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
    const incomingKey = headers['x-gw-api-key'] || String(body.key || '');
    if (!safeEqual(adminKey, incomingKey)) {
      return { statusCode: 401, body: { ok: false, provider: 'sandbox', error: 'API Key tidak valid untuk Sandbox Callback.' } };
    }
    const orderId = String(body.orderId || body.order_id || body.RefNo || '').trim();
    if (!orderId) {
      return { statusCode: 400, body: { ok: false, error: 'orderId / RefNo wajib diisi.' } };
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
    return { statusCode: 400, body: { ok: false, error: 'orderId / RefNo tidak ditemukan di payload callback.' } };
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

// =========================================================================
// 5. CHECK STATUS / REQUERY HANDLER (iPay88 enquiry.asp, Midtrans, Xendit, Vault)
// =========================================================================
async function handlePgCheckStatus(params, rawHeaders) {
  const headers = normalizeHeaderMap(rawHeaders);
  const adminKey = getEnv('GW_ADMIN_API_KEY', 'gw_ledger_sec_2050');
  const incomingKey = headers['x-gw-api-key'] || String((params && params.key) || '');

  if (!safeEqual(adminKey, incomingKey)) {
    return { statusCode: 401, body: { ok: false, error: 'Akses ditolak: x-gw-api-key tidak valid.' } };
  }

  const orderId = String((params && (params.orderId || params.order_id || params.RefNo || params.refNo)) || '').trim();
  const provider = String((params && params.provider) || 'ipay88').trim().toLowerCase();
  const referenceId = String((params && params.referenceId) || '').trim();
  const amountVal = Number((params && (params.amount || params.Amount)) || 0);

  if (!orderId && !referenceId) {
    return { statusCode: 400, body: { ok: false, error: 'Parameter orderId / RefNo wajib diisi.' } };
  }

  // 0 & 1. Run Google Sheets PG_Transactions Vault check AND Live iPay88 Requery API IN PARALLEL (2x faster!)
  //        If PG_Transactions already recorded PAID via verified BackendPost webhook, PAID ALWAYS wins!
  const merchantCode = String((params && params.merchantCode) || getEnv('IPAY88_MERCHANT_CODE', 'ID02395')).trim();
  const shouldRequeryIpay88 = (provider === 'ipay88' || provider === 'auto') && Boolean(merchantCode && amountVal > 0);

  const gasPromise = (async () => {
    try {
      const existingGas = await fetchPgRecordFromGas(orderId);
      const gasList = Array.isArray(existingGas.transactions) ? existingGas.transactions : [];
      return gasList.find(t => String(t.orderId || '').toLowerCase() === orderId.toLowerCase()) || null;
    } catch (e) {
      return null;
    }
  })();

  const requeryPromise = shouldRequeryIpay88 ? (async () => {
    const baseUrl = getIpay88BaseUrl(params && params.environment);
    const requeryUrl = `${baseUrl}/epayment/enquiry.asp`;
    const formBody = new URLSearchParams({
      MerchantCode: merchantCode,
      RefNo: orderId,
      Amount: formatIpay88RequeryAmount(amountVal)
    });
    try {
      const res = await fetch(requeryUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: formBody.toString()
      });
      const rawTxt = String(await res.text()).trim();
      return { ok: res.ok, rawTxt, requeryUrl };
    } catch (e) {
      return null;
    }
  })() : Promise.resolve(null);

  const [gasVaultHit, requeryRes] = await Promise.all([gasPromise, requeryPromise]);

  if (gasVaultHit && normalizePgStatus(gasVaultHit.status) === 'PAID') {
    return {
      statusCode: 200,
      body: Object.assign({ ok: true, source: 'google_sheets_pg_vault' }, gasVaultHit, { status: 'PAID' })
    };
  }

  if (requeryRes && requeryRes.ok && requeryRes.rawTxt && requeryRes.rawTxt.toLowerCase() !== 'record not found' && !requeryRes.rawTxt.toLowerCase().includes('<html')) {
    const normStatus = normalizePgStatus(requeryRes.rawTxt);
    const record = {
      orderId: orderId,
      pgReference: referenceId || (gasVaultHit && gasVaultHit.pgReference) || '',
      provider: 'ipay88',
      channel: String((params && params.channel) || (gasVaultHit && gasVaultHit.channel) || 'IPAY88').toUpperCase(),
      amount: Math.round(amountVal),
      status: normStatus,
      customerName: String((params && params.customerName) || (gasVaultHit && gasVaultHit.customerName) || ''),
      customerPhone: String((params && params.customerPhone) || (gasVaultHit && gasVaultHit.customerPhone) || ''),
      receiptId: String((params && params.receiptId) || (gasVaultHit && gasVaultHit.receiptId) || orderId),
      paidAt: normStatus === 'PAID' ? new Date().toISOString() : '',
      verifiedBy: 'ipay88-requery-api',
      raw: { requeryUrl: requeryRes.requeryUrl, requeryRaw: requeryRes.rawTxt }
    };
    if (normStatus === 'PAID' || normStatus === 'FAILED') {
      await syncPgRecordToGas(record);
    }
    return {
      statusCode: 200,
      body: Object.assign({ ok: true, source: 'ipay88_requery_api', requeryRaw: requeryRes.rawTxt }, record)
    };
  }

  // 2. Live Midtrans Status API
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

  // 3. Live Xendit Invoice Status API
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

  // 4. Fallback: Query Google Sheets PG_Transactions Master Vault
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
      provider: provider === 'auto' ? 'ipay88' : provider,
      status: 'PENDING',
      source: 'google_sheets_pg_vault',
      message: 'Belum ada callback PG yang masuk untuk RefNo / Order ID ini (status masih PENDING).'
    }
  };
}

// =========================================================================
// 6. PUBLIC BOOKING ONLINE CHECKOUT & STATUS (POLA A — TAMPER-PROOF PRICING)
//    Digunakan oleh https://greenwood.id/booking.html TANPA mengekspos admin key.
//    Harga layanan & add-on dihitung & dikunci penuh di server!
// =========================================================================
const PUBLIC_BOOKING_PACKAGES = {
  'pkg-cut': { id: 'pkg-cut', name: 'The Cut', price: 240000 },
  'pkg-shave-trim': { id: 'pkg-shave-trim', name: 'The Shave / Trim', price: 180000 },
  'pkg-cut-shave-trim': { id: 'pkg-cut-shave-trim', name: 'The Cut & Shave / Trim', price: 420000 },
  'pkg-ritual': { id: 'pkg-ritual', name: 'The Ritual', price: 590000 }
};

const PUBLIC_BOOKING_ADDONS = {
  'addon-massage': { id: 'addon-massage', name: 'Back & Shoulder Massage', price: 60000 },
  'addon-mask': { id: 'addon-mask', name: 'Black Mask', price: 90000 },
  'addon-spa': { id: 'addon-spa', name: 'Hair Spa', price: 90000 }
};

function computeAuthoritativeBookingAmount(packageId, addonIds) {
  const pkg = PUBLIC_BOOKING_PACKAGES[String(packageId || '').trim()];
  if (!pkg) return null;
  const cleanAddons = Array.isArray(addonIds)
    ? Array.from(new Set(addonIds.map(id => String(id || '').trim()).filter(id => Boolean(PUBLIC_BOOKING_ADDONS[id]))))
    : [];

  // Smart Ritual auto-upgrade safeguard matching booking.html & GAS
  if (pkg.id === 'pkg-cut-shave-trim' && cleanAddons.includes('addon-mask') && cleanAddons.includes('addon-spa')) {
    return {
      packageId: 'pkg-ritual',
      serviceDesc: 'The Ritual',
      grossAmount: 590000,
      packagePrice: 590000
    };
  }

  const addonsTotal = cleanAddons.reduce((sum, id) => sum + PUBLIC_BOOKING_ADDONS[id].price, 0);
  const addonNames = cleanAddons.map(id => PUBLIC_BOOKING_ADDONS[id].name);
  return {
    packageId: pkg.id,
    serviceDesc: addonNames.length > 0 ? `${pkg.name} + ${addonNames.join(', ')}` : pkg.name,
    grossAmount: pkg.price + addonsTotal,
    packagePrice: pkg.price
  };
}

async function resolvePublicVoucherDiscount(voucherCode, pricing) {
  const cleanCode = String(voucherCode || '').trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
  if (!cleanCode) return { ok: true, discount: 0 };

  // Authoritative Cloud GAS v15 validate_voucher — NEVER trust client-supplied voucherDiscount!
  const gasUrl = getEnv('GW_GAS_WEBHOOK_URL', DEFAULT_GAS_WEBHOOK);
  try {
    const sep = gasUrl.includes('?') ? '&' : '?';
    const res = await Promise.race([
      fetch(`${gasUrl}${sep}action=validate_voucher&code=${encodeURIComponent(cleanCode)}&packageId=${encodeURIComponent(pricing.packageId)}&subtotal=${pricing.grossAmount}`),
      new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), 3500))
    ]);
    const data = await res.json().catch(() => null);
    if (data && data.endpoint === 'validate_voucher') {
      if (!data.valid || !data.voucher) {
        return {
          ok: false,
          statusCode: 400,
          error: String(data.error || 'Kode voucher tidak valid atau sudah habis digunakan.')
        };
      }
      const v = data.voucher;
      if (v.type === 'free_service') {
        const target = String(v.targetPackageId || 'pkg-cut').toLowerCase();
        if (target !== 'any' && target !== pricing.packageId) {
          return { ok: false, statusCode: 400, error: 'Voucher ini tidak berlaku untuk paket layanan yang dipilih.' };
        }
        return { ok: true, discount: Math.min(pricing.grossAmount, pricing.packagePrice) };
      }
      if (v.type === 'percent_discount') {
        const pct = Math.max(0, Math.min(100, Number(v.value) || 0));
        return { ok: true, discount: Math.min(pricing.grossAmount, Math.round(pricing.grossAmount * (pct / 100))) };
      }
      if (v.type === 'gift_card') {
        return { ok: true, discount: Math.min(pricing.grossAmount, Math.max(0, Number(v.remainingBalance) || 0)) };
      }
      return { ok: true, discount: Math.min(pricing.grossAmount, Math.max(0, Number(v.value) || 0)) };
    }
  } catch (e) {}

  return {
    ok: false,
    statusCode: 400,
    error: 'Verifikasi voucher online membutuhkan Cloud Voucher aktif. Gunakan Bayar di Tempat agar kasir memotong voucher Anda, atau hapus kode voucher untuk bayar online.'
  };
}

async function handlePublicBookingCheckout(rawBody, rawHeaders) {
  const headers = normalizeHeaderMap(rawHeaders);
  const body = parseIncomingBody(rawBody, headers);

  const pricing = computeAuthoritativeBookingAmount(body.packageId, body.addonIds);
  if (!pricing) {
    return { statusCode: 400, body: { ok: false, error: 'Paket layanan tidak valid.' } };
  }

  const voucherCode = String(body.voucherCode || '').trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
  const voucherRes = await resolvePublicVoucherDiscount(voucherCode, pricing);
  if (!voucherRes.ok) {
    return { statusCode: voucherRes.statusCode || 400, body: { ok: false, error: voucherRes.error } };
  }
  const voucherDisc = voucherRes.discount || 0;
  const finalAmount = Math.max(0, pricing.grossAmount - voucherDisc);
  if (finalAmount <= 0) {
    return {
      statusCode: 200,
      body: {
        ok: true,
        freeCovered: true,
        amount: 0,
        status: 'PAID',
        message: 'Tagihan Rp 0 tertutup penuh oleh Voucher / Gift Card.'
      }
    };
  }

  const rawChannel = String(body.channel || 'qris').trim().toLowerCase();
  const channel = ['qris', 'va', 'credit'].includes(rawChannel) ? rawChannel : 'qris';
  const allowedPaymentIds = {
    qris: ['120', '141'],
    va: ['140', '61', '119', '9', '112'],
    credit: ['35', '52']
  };
  const reqPid = String(body.paymentId || '').trim();
  const paymentId = allowedPaymentIds[channel].includes(reqPid) ? reqPid : IPAY88_CHANNELS[channel].paymentId;

  const cleanBookingCode = String(body.bookingCode || '').trim().toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 24) || ('GWB' + Date.now().toString().slice(-8));
  const refDigits = cleanBookingCode.replace(/[^A-Z0-9]/g, '').slice(-12);
  const refNo = ('GWBOOK' + refDigits + String(Date.now()).slice(-4)).slice(0, 24);
  const prodDesc = `Greenwood ${pricing.serviceDesc} (${cleanBookingCode})`.slice(0, 100);
  const remark = `BOOKING:${cleanBookingCode}${voucherCode ? `|V:${voucherCode}` : ''}`.slice(0, 100);

  // Inject server-side admin key internally — NEVER exposed to public browser!
  const internalHeaders = Object.assign({}, headers, {
    'x-gw-api-key': getEnv('GW_ADMIN_API_KEY', 'gw_ledger_sec_2050')
  });

  const checkoutPayload = {
    channel: channel,
    paymentId: paymentId,
    amount: finalAmount,
    refNo: refNo,
    prodDesc: prodDesc,
    remark: remark,
    receiptId: cleanBookingCode,
    customerName: String(body.guestName || 'Online Guest').trim().slice(0, 80),
    customerEmail: String(body.guestEmail || 'salretailventures@gmail.com').trim().slice(0, 100),
    customerPhone: String(body.guestPhone || '081991153322').replace(/[^0-9+]/g, '').slice(0, 20) || '081991153322'
  };

  const res = await handleIpay88Checkout(checkoutPayload, internalHeaders);
  if (res && res.body) {
    res.body.bookingCode = cleanBookingCode;
    res.body.grossAmount = pricing.grossAmount;
    res.body.voucherDiscount = voucherDisc;
    res.body.publicBooking = true;
  }
  return res;
}

async function handlePublicBookingStatus(params, rawHeaders) {
  const headers = normalizeHeaderMap(rawHeaders);
  const orderId = String((params && (params.orderId || params.refNo || params.RefNo)) || '').trim().toUpperCase();
  if (!orderId || !orderId.startsWith('GWBOOK')) {
    return { statusCode: 400, body: { ok: false, error: 'RefNo booking online tidak valid.' } };
  }
  const amount = Math.max(0, Math.round(Number((params && params.amount) || 0)));
  const internalHeaders = Object.assign({}, headers, {
    'x-gw-api-key': getEnv('GW_ADMIN_API_KEY', 'gw_ledger_sec_2050')
  });
  const res = await handlePgCheckStatus({
    orderId: orderId,
    provider: 'ipay88',
    amount: amount
  }, internalHeaders);
  const b = (res && res.body) || {};
  // Strip any PII — return ONLY public non-sensitive payment status
  return {
    statusCode: 200,
    body: {
      ok: Boolean(b.ok),
      orderId: orderId,
      status: String(b.status || 'PENDING').toUpperCase(),
      channel: b.channel || '',
      pgReference: b.pgReference || '',
      paidAt: b.paidAt || '',
      source: b.source || 'ipay88'
    }
  };
}

module.exports = {
  IPAY88_CHANNELS,
  IPAY88_PAYMENT_ID_LABELS,
  getCorsHeaders,
  safeEqual,
  sha256Hex,
  sha512Hex,
  parseIncomingBody,
  normalizePgStatus,
  getIpay88BaseUrl,
  resolveIpay88CallbackUrls,
  computeIpay88RequestSignature,
  computeIpay88BackendSignature,
  verifyIpay88BackendSignature,
  formatIpay88RequeryAmount,
  verifyMidtransSignature,
  verifyXenditToken,
  handleIpay88Checkout,
  handleIpay88Response,
  handleIpay88BackendCallback,
  handlePgCallback,
  handlePgCheckStatus,
  handlePublicBookingCheckout,
  handlePublicBookingStatus
};
