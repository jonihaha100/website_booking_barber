/**
 * GREENWOOD BARBERS — SERVER-SIDE AUTHENTICATION, RBAC & RATE-LIMITING CORE
 * Zero-dependency Node.js 18+ security core shared by /api/auth-*, /api/admin-proxy,
 * /api/public-slots, /api/public-booking, and /api/_pg-core.
 *
 * Required Vercel Environment Variables (NEVER stored in frontend HTML/JS or Git):
 *   GW_SESSION_SECRET      - 64-char hex secret for HMAC-SHA256 signed session tokens
 *   GW_ADMIN_API_KEY       - Server-side shared secret for Google Apps Script Master Vault
 *   GW_STAFF_ACCOUNTS_JSON - Server-side JSON array of staff account hashes (fallback/bootstrap)
 *   GW_GAS_WEBHOOK_URL     - Google Apps Script Web App URL
 */
'use strict';

const crypto = require('crypto');

const DEFAULT_GAS_WEBHOOK =
  'https://script.google.com/macros/s/AKfycbxvB8JCpefyMPQZcOft7U381TAobFqFfZPURUHvVEqRrgL6dRNBthU8Rga-0n1iHoEW/exec';

const ALLOWED_EXACT_ORIGINS = [
  'https://greenwood.id',
  'https://www.greenwood.id',
  'https://website-booking-barber.vercel.app'
];

const SESSION_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours (1 full operational shift)

// In-memory rate-limit & account cache (per serverless instance)
const _rateBuckets = new Map();
let _accountsCache = { ts: 0, list: null };

function getEnv(name, fallback) {
  const val = process.env[name];
  return (val && String(val).trim().length > 0) ? String(val).trim() : (fallback !== undefined ? fallback : '');
}

function isAllowedOrigin(origin) {
  if (!origin || typeof origin !== 'string') return false;
  if (ALLOWED_EXACT_ORIGINS.includes(origin)) return true;
  // Allow only THIS project's Vercel preview deployments (never arbitrary third-party vercel.app domains!)
  if (/^https:\/\/website-booking-barber(-[a-z0-9-]+)?\.vercel\.app$/i.test(origin)) return true;
  // Allow localhost strictly outside Vercel production
  if (getEnv('VERCEL_ENV', 'development') !== 'production' && /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) {
    return true;
  }
  return false;
}

function getStrictCorsHeaders(origin) {
  const allowed = isAllowedOrigin(origin) ? origin : 'https://greenwood.id';
  return {
    'Access-Control-Allow-Origin': allowed,
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization, x-gw-api-key, x-callback-token',
    'Vary': 'Origin',
    'X-Content-Type-Options': 'nosniff',
    'Cache-Control': 'no-store',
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

function hashAccountPin(username, pin) {
  const u = String(username || '').trim().toLowerCase();
  const p = String(pin || '').trim();
  return sha256Hex(`gw_ledger_v1:${u}:${p}`);
}

function base64UrlEncode(bufOrStr) {
  const buf = Buffer.isBuffer(bufOrStr) ? bufOrStr : Buffer.from(String(bufOrStr), 'utf8');
  return buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlDecode(str) {
  const clean = String(str || '').replace(/-/g, '+').replace(/_/g, '/');
  const pad = clean.length % 4 === 0 ? '' : '='.repeat(4 - (clean.length % 4));
  return Buffer.from(clean + pad, 'base64').toString('utf8');
}

function getSessionSecret() {
  const secret = getEnv('GW_SESSION_SECRET', '');
  if (secret && secret.length >= 24) return secret;
  // Derive deterministic fallback from server-only GW_ADMIN_API_KEY + IPAY88_MERCHANT_KEY if GW_SESSION_SECRET not yet set
  const adminKey = getEnv('GW_ADMIN_API_KEY', '');
  const pgKey = getEnv('IPAY88_MERCHANT_KEY', '');
  if (!adminKey) throw new Error('Server security misconfiguration: GW_SESSION_SECRET / GW_ADMIN_API_KEY missing.');
  return sha256Hex(`gw_session_derived:${adminKey}:${pgKey}`);
}

function signSessionToken(account) {
  const now = Date.now();
  const exp = now + SESSION_TTL_MS;
  const payloadObj = {
    v: 1,
    u: String(account.username || '').toLowerCase(),
    role: String(account.role || 'Cashier'),
    name: String(account.displayName || account.username || ''),
    job: String(account.jobTitle || ''),
    shift: String(account.shiftLabel || ''),
    barberId: String(account.barberId || ''),
    chair: String(account.chair || '-'),
    iat: now,
    exp: exp,
    jti: crypto.randomBytes(8).toString('hex')
  };
  const payloadB64 = base64UrlEncode(JSON.stringify(payloadObj));
  const sig = crypto.createHmac('sha256', getSessionSecret()).update(payloadB64).digest();
  const sigB64 = base64UrlEncode(sig);
  return { token: `${payloadB64}.${sigB64}`, expiresAt: new Date(exp).toISOString(), payload: payloadObj };
}

function verifySessionToken(rawToken) {
  try {
    const token = String(rawToken || '').trim();
    const parts = token.split('.');
    if (parts.length !== 2) return null;
    const [payloadB64, sigB64] = parts;
    if (!payloadB64 || !sigB64) return null;
    const expectedSig = base64UrlEncode(
      crypto.createHmac('sha256', getSessionSecret()).update(payloadB64).digest()
    );
    if (!safeEqual(sigB64, expectedSig)) return null;
    const payload = JSON.parse(base64UrlDecode(payloadB64));
    if (!payload || !payload.u || !payload.role || !payload.exp) return null;
    if (Date.now() > Number(payload.exp)) return null;
    return payload;
  } catch (e) {
    return null;
  }
}

function extractBearerToken(headers) {
  const h = headers || {};
  const auth = h.authorization || h.Authorization || '';
  const m = String(auth).match(/^Bearer\s+(.+)$/i);
  return m ? m[1].trim() : '';
}

function requireStaffSession(headers, allowedRoles) {
  const token = extractBearerToken(headers);
  if (!token) {
    return { ok: false, statusCode: 401, error: 'Sesi login diperlukan. Silakan masuk terlebih dahulu.' };
  }
  const session = verifySessionToken(token);
  if (!session) {
    return { ok: false, statusCode: 401, error: 'Sesi tidak valid atau sudah berakhir. Silakan login ulang.' };
  }
  if (Array.isArray(allowedRoles) && allowedRoles.length > 0) {
    const allowedLower = allowedRoles.map(r => String(r).toLowerCase());
    if (!allowedLower.includes(String(session.role || '').toLowerCase())) {
      return { ok: false, statusCode: 403, error: `Akses ditolak untuk peran ${session.role}.` };
    }
  }
  return { ok: true, session };
}

function getClientIp(req) {
  const h = (req && req.headers) || {};
  const xff = h['x-forwarded-for'] || h['X-Forwarded-For'] || '';
  if (xff) return String(xff).split(',')[0].trim();
  const realIp = h['x-real-ip'] || h['X-Real-Ip'] || '';
  if (realIp) return String(realIp).trim();
  return (req && req.socket && req.socket.remoteAddress) || 'unknown';
}

function checkRateLimit(bucket, key, maxHits, windowMs) {
  const now = Date.now();
  const fullKey = `${bucket}:${String(key || 'anon').toLowerCase()}`;
  const entry = _rateBuckets.get(fullKey) || { hits: [] };
  entry.hits = entry.hits.filter(ts => (now - ts) < windowMs);
  if (entry.hits.length >= maxHits) {
    const oldest = entry.hits[0];
    const retryAfterSec = Math.max(1, Math.ceil((windowMs - (now - oldest)) / 1000));
    _rateBuckets.set(fullKey, entry);
    return { allowed: false, remaining: 0, retryAfterSec };
  }
  entry.hits.push(now);
  _rateBuckets.set(fullKey, entry);
  // Keep memory bounded
  if (_rateBuckets.size > 1500) {
    const firstKey = _rateBuckets.keys().next().value;
    if (firstKey) _rateBuckets.delete(firstKey);
  }
  return { allowed: true, remaining: Math.max(0, maxHits - entry.hits.length), retryAfterSec: 0 };
}

function resetRateLimit(bucket, key) {
  _rateBuckets.delete(`${bucket}:${String(key || 'anon').toLowerCase()}`);
}

function getBootstrapStaffAccounts() {
  const rawJson = getEnv('GW_STAFF_ACCOUNTS_JSON', '');
  if (!rawJson) return [];
  try {
    const parsed = JSON.parse(rawJson);
    if (!Array.isArray(parsed)) return [];
    return parsed.map(acc => {
      const u = String(acc.username || '').trim().toLowerCase();
      if (!u) return null;
      const pinHash = acc.pinHash
        ? String(acc.pinHash).trim()
        : (acc.pin ? hashAccountPin(u, acc.pin) : '');
      return {
        username: u,
        displayName: String(acc.displayName || u),
        jobTitle: String(acc.jobTitle || acc.role || 'Staff'),
        role: String(acc.role || 'Cashier'),
        shiftLabel: String(acc.shiftLabel || ''),
        barberId: String(acc.barberId || ''),
        chair: String(acc.chair || '-'),
        pinHash,
        active: acc.active !== false
      };
    }).filter(Boolean);
  } catch (e) {
    return [];
  }
}

function invalidateAccountsCache() {
  _accountsCache = { ts: 0, list: null };
}

async function loadAuthoritativeAccounts(forceRefresh) {
  const now = Date.now();
  if (!forceRefresh && _accountsCache.list && (now - _accountsCache.ts) < 30000) {
    return _accountsCache.list;
  }

  const bootstrap = getBootstrapStaffAccounts();
  const byUser = new Map();
  bootstrap.forEach(a => byUser.set(a.username, Object.assign({}, a)));

  // Merge with live Google Sheets Accounts tab (Owner PIN changes live here!)
  const gasUrl = getEnv('GW_GAS_WEBHOOK_URL', DEFAULT_GAS_WEBHOOK);
  const adminKey = getEnv('GW_ADMIN_API_KEY', '');
  if (gasUrl && adminKey) {
    try {
      const sep = gasUrl.includes('?') ? '&' : '?';
      const url = `${gasUrl}${sep}action=get_accounts&key=${encodeURIComponent(adminKey)}&t=${now}`;
      const res = await Promise.race([
        fetch(url),
        new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), 4500))
      ]);
      const data = await res.json().catch(() => null);
      if (data && data.status === 'success' && Array.isArray(data.accounts)) {
        data.accounts.forEach(raw => {
          const u = String((raw && raw.username) || '').trim().toLowerCase();
          if (!u) return;
          const prev = byUser.get(u) || {};
          byUser.set(u, {
            username: u,
            displayName: CANONICAL_DISPLAY_NAMES[u] || String(raw.displayName || prev.displayName || u),
            jobTitle: String(raw.jobTitle || prev.jobTitle || raw.role || 'Staff'),
            role: String(raw.role || prev.role || 'Cashier'),
            shiftLabel: String(raw.shiftLabel || prev.shiftLabel || ''),
            barberId: String(raw.barberId || prev.barberId || ''),
            chair: String(raw.chair || prev.chair || '-'),
            pinHash: String(raw.pinHash || prev.pinHash || ''),
            active: raw.active !== undefined ? Boolean(raw.active) : (prev.active !== false),
            updatedAt: raw.updatedAt || prev.updatedAt || ''
          });
        });
      }
    } catch (e) {}
  }

  const merged = Array.from(byUser.values());
  _accountsCache = { ts: now, list: merged };
  return merged;
}

const CANONICAL_DISPLAY_NAMES = {
  kasir1: 'Nifsi',
  kasir2: 'Asha',
  bellboy: 'Pirman'
};

function sanitizeAccountForClient(acc) {
  if (!acc) return null;
  const u = String(acc.username || '').toLowerCase();
  return {
    username: u,
    displayName: CANONICAL_DISPLAY_NAMES[u] || String(acc.displayName || acc.username || ''),
    jobTitle: String(acc.jobTitle || ''),
    role: String(acc.role || 'Cashier'),
    shiftLabel: String(acc.shiftLabel || ''),
    barberId: String(acc.barberId || ''),
    chair: String(acc.chair || '-'),
    active: acc.active !== false,
    updatedAt: acc.updatedAt || ''
  };
}

function parseJsonBody(rawBody) {
  if (!rawBody) return {};
  if (typeof rawBody === 'object') return rawBody;
  try {
    return JSON.parse(String(rawBody));
  } catch (e) {
    return {};
  }
}

module.exports = {
  DEFAULT_GAS_WEBHOOK,
  SESSION_TTL_MS,
  getEnv,
  isAllowedOrigin,
  getStrictCorsHeaders,
  safeEqual,
  sha256Hex,
  hashAccountPin,
  signSessionToken,
  verifySessionToken,
  extractBearerToken,
  requireStaffSession,
  getClientIp,
  checkRateLimit,
  resetRateLimit,
  loadAuthoritativeAccounts,
  invalidateAccountsCache,
  sanitizeAccountForClient,
  parseJsonBody
};
