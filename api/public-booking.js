/**
 * VERCEL SERVERLESS ENDPOINT: POST /api/public-booking
 * Anti-spam, rate-limited public booking relay for booking.html.
 * - Honeypot bot trap (_hp / website field)
 * - Rate limits: max 3 bookings per 10 minutes per IP AND per phone number
 * - Strict input validation & length bounds
 * - Relays cleanly to Google Apps Script create_booking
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
      res.status(200).json({ status: 'success', calendarStatus: 'Accepted', message: 'Booking received.' });
      return;
    }

    const guestName = cleanStr(body.guestName || body.name, 80);
    const guestPhone = cleanStr(body.guestPhone || body.guestPhoneRaw, 25).replace(/[^0-9+]/g, '');
    const dateKey = cleanStr(body.dateKey, 20);
    const timeSlot = cleanStr(body.timeSlot || body.start, 10);

    if (!guestName || guestName.length < 2) {
      res.status(400).json({ status: 'error', error: 'Nama tamu wajib diisi.' });
      return;
    }
    if (!guestPhone || guestPhone.replace(/[^0-9]/g, '').length < 8) {
      res.status(400).json({ status: 'error', error: 'Nomor WhatsApp tidak valid.' });
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey) || !/^\d{2}:\d{2}$/.test(timeSlot)) {
      res.status(400).json({ status: 'error', error: 'Tanggal atau jam jadwal tidak valid.' });
      return;
    }

    // Dual rate-limit: per-IP AND per-phone (max 3 bookings per 10 minutes)
    const ip = getClientIp(req);
    const phoneDigits = guestPhone.replace(/[^0-9]/g, '');
    const rlIp = checkRateLimit('booking_ip', ip, 3, 10 * 60 * 1000);
    const rlPhone = checkRateLimit('booking_phone', phoneDigits, 3, 10 * 60 * 1000);
    if (!rlIp.allowed || !rlPhone.allowed) {
      const wait = Math.max(rlIp.retryAfterSec, rlPhone.retryAfterSec);
      res.status(429).json({
        status: 'error',
        error: `Terlalu banyak permintaan reservasi dalam waktu singkat. Coba lagi dalam ${wait} detik.`,
        retryAfterSec: wait
      });
      return;
    }

    // Force safe action 'create_booking' — NEVER allow callers to inject admin actions via public endpoint!
    const safePayload = Object.assign({}, body, {
      action: 'create_booking',
      guestName,
      name: guestName,
      guestPhone,
      dateKey,
      timeSlot,
      start: timeSlot,
      guestEmail: cleanStr(body.guestEmail, 100),
      guestNotes: cleanStr(body.guestNotes || body.notes, 300),
      notes: cleanStr(body.notes || body.guestNotes, 300)
    });
    delete safePayload.key;
    delete safePayload._hp;
    delete safePayload.website_hp;

    const gasUrl = getEnv('GW_GAS_WEBHOOK_URL', DEFAULT_GAS_WEBHOOK);
    const upstream = await fetch(gasUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(safePayload),
      redirect: 'follow'
    });
    const text = await upstream.text();
    let data = null;
    try { data = JSON.parse(text); } catch (e) { data = { status: upstream.ok ? 'success' : 'error', raw: text.slice(0, 300) }; }

    res.status(200).json(data);
  } catch (err) {
    res.status(502).json({ status: 'error', error: 'Gagal meneruskan reservasi ke sistem jadwal: ' + (err.message || 'network error') });
  }
};
