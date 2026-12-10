/**
 * VERCEL SERVERLESS ENDPOINT: POST /api/auth-login
 * Server-side staff login for Owner, Manager, Cashier & Barber portals.
 * - Verifies username + PIN strictly on server against Google Sheets + Vercel env hashes
 * - Enforces brute-force rate limit (5 failed attempts / 5 min per IP + username)
 * - Issues HMAC-SHA256 signed 12-hour session token (NEVER exposes PINs or API keys!)
 */
'use strict';

const {
  getStrictCorsHeaders,
  safeEqual,
  hashAccountPin,
  signSessionToken,
  getClientIp,
  checkRateLimit,
  resetRateLimit,
  loadAuthoritativeAccounts,
  sanitizeAccountForClient,
  parseJsonBody
} = require('./_auth-core');

module.exports = async function handler(req, res) {
  const cors = getStrictCorsHeaders(req.headers && req.headers.origin);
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
    const body = parseJsonBody(req.body);
    const username = String(body.username || '').trim().toLowerCase();
    const pin = String(body.pin || '').trim();

    if (!username || !pin) {
      res.status(400).json({ ok: false, error: 'Username dan PIN wajib diisi.' });
      return;
    }

    const ip = getClientIp(req);
    const rateKey = `${ip}:${username}`;
    const rl = checkRateLimit('login_fail', rateKey, 5, 5 * 60 * 1000);
    if (!rl.allowed) {
      res.status(429).json({
        ok: false,
        error: `Terlalu banyak percobaan login gagal. Coba lagi dalam ${rl.retryAfterSec} detik.`,
        retryAfterSec: rl.retryAfterSec
      });
      return;
    }

    const accounts = await loadAuthoritativeAccounts(false);
    let acc = accounts.find(a => a.username === username);
    if (!acc) {
      // Force refresh once in case Owner just added/updated an account
      const fresh = await loadAuthoritativeAccounts(true);
      acc = fresh.find(a => a.username === username);
    }

    if (!acc) {
      res.status(401).json({ ok: false, error: 'Username atau PIN tidak sesuai.' });
      return;
    }

    if (acc.active === false) {
      res.status(403).json({ ok: false, error: 'Akun ini sedang dinonaktifkan oleh Owner.' });
      return;
    }

    const submittedHash = hashAccountPin(username, pin);
    let pinValid = Boolean(acc.pinHash && safeEqual(submittedHash, acc.pinHash));

    // If hash failed, force refresh once in case Owner just rotated this staff PIN in Cloud
    if (!pinValid) {
      const fresh = await loadAuthoritativeAccounts(true);
      const freshAcc = fresh.find(a => a.username === username);
      if (freshAcc && freshAcc.active !== false && freshAcc.pinHash && safeEqual(submittedHash, freshAcc.pinHash)) {
        acc = freshAcc;
        pinValid = true;
      }
    }

    if (!pinValid) {
      res.status(401).json({ ok: false, error: 'Username atau PIN tidak sesuai.' });
      return;
    }

    // Valid login — clear brute-force counter & issue signed HMAC-SHA256 session token
    resetRateLimit('login_fail', rateKey);
    const issued = signSessionToken(acc);

    res.status(200).json({
      ok: true,
      token: issued.token,
      expiresAt: issued.expiresAt,
      account: sanitizeAccountForClient(acc)
    });
  } catch (err) {
    res.status(500).json({ ok: false, error: 'Gagal memverifikasi login server: ' + (err.message || 'internal error') });
  }
};
