/**
 * VERCEL SERVERLESS ENDPOINT: POST /api/public-review
 * Anti-spam, rate-limited public guest review relay for review.html.
 * - Hides the Google Apps Script Web App URL completely from frontend HTML/JS
 * - Honeypot bot trap (_hp / website_hp)
 * - Rate limit: max 5 reviews per 15 minutes per IP
 * - Strict input validation, rating bounds (1-5), and length caps
 * - Forces action='submit_review' and strips any injected key/admin fields
 */
'use strict';

const {
  DEFAULT_GAS_WEBHOOK,
  getEnv,
  getStrictCorsHeaders,
  checkRateLimit,
  getClientIp,
  parseJsonBody
} = require('./_auth-core');

function cleanStr(val, maxLen) {
  return String(val === null || val === undefined ? '' : val)
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, '')
    .trim()
    .slice(0, maxLen || 200);
}

module.exports = async function handler(req, res) {
  const cors = getStrictCorsHeaders(req.headers && req.headers.origin);
  Object.entries(cors).forEach(([k, v]) => res.setHeader(k, v));

  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }

  if (req.method !== 'POST') {
    res.status(405).json({ status: 'error', error: 'Method Not Allowed. Gunakan POST.' });
    return;
  }

  try {
    const body = parseJsonBody(req.body);

    // Silent honeypot trap for automated spam bots
    if (body._hp || body.website_hp) {
      res.status(200).json({ status: 'success', message: 'Review received.' });
      return;
    }

    const rating = Math.round(Number(body.rating));
    if (!Number.isFinite(rating) || rating < 1 || rating > 5) {
      res.status(400).json({ status: 'error', error: 'Rating bintang harus antara 1 sampai 5.' });
      return;
    }

    // Anti review-bombing rate limit: max 5 reviews per 15 minutes per IP
    const ip = getClientIp(req);
    const rl = checkRateLimit('public_review_ip', ip, 5, 15 * 60 * 1000);
    if (!rl.allowed) {
      res.status(429).json({
        status: 'error',
        error: `Terlalu banyak pengiriman ulasan dalam waktu singkat. Coba lagi dalam ${rl.retryAfterSec} detik.`,
        retryAfterSec: rl.retryAfterSec
      });
      return;
    }

    const rawTags = Array.isArray(body.tags) ? body.tags : [];
    const safeTags = rawTags
      .slice(0, 10)
      .map(t => cleanStr(t, 60))
      .filter(Boolean);

    const safePayload = {
      action: 'submit_review',
      receiptId: cleanStr(body.receiptId || 'GW-PARLOUR', 60) || 'GW-PARLOUR',
      guestName: cleanStr(body.guestName || 'Tamu Anonim', 80) || 'Tamu Anonim',
      guestPhone: cleanStr(body.guestPhone || '', 25).replace(/[^0-9+\-\s]/g, ''),
      barberName: cleanStr(body.barberName || 'Aden', 40) || 'Aden',
      rating,
      tags: safeTags,
      feedback: cleanStr(body.feedback || '', 600),
      submittedAt: new Date().toISOString()
    };

    const gasUrl = getEnv('GW_GAS_WEBHOOK_URL', DEFAULT_GAS_WEBHOOK);
    const upstream = await fetch(gasUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(safePayload),
      redirect: 'follow'
    });

    const text = await upstream.text();
    let data = null;
    try { data = JSON.parse(text); } catch (e) { data = { status: upstream.ok ? 'success' : 'error' }; }

    res.status(200).json(data && data.status ? data : { status: 'success' });
  } catch (err) {
    res.status(502).json({ status: 'error', error: 'Gagal mengirim ulasan ke server: ' + (err.message || 'network error') });
  }
};
