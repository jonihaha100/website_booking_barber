/**
 * VERCEL SERVERLESS ENDPOINT: GET /api/public-slots
 * PII-FREE public endpoint for booking.html!
 * - Default: returns ONLY anonymized busy schedule windows (dateKey, timeSlot, barberId,
 *   totalDuration, status, startedAt, completedAt, actualDuration) — ZERO guestName,
 *   ZERO guestPhone, ZERO guestEmail, ZERO guestNotes, ZERO bookingCode, ZERO prices!
 * - Optional (?action=validate_voucher&code=...): public voucher validation relay without exposing admin keys.
 */
'use strict';

const {
  DEFAULT_GAS_WEBHOOK,
  getEnv,
  getStrictCorsHeaders,
  checkRateLimit,
  getClientIp
} = require('./_auth-core');

function toPiiFreeSlot(raw) {
  if (!raw) return null;
  const code = String(raw.bookingCode || '').trim();
  const calStatus = String(raw.calendarStatus || '').toLowerCase();
  // Skip standalone POS receipts
  if (code.startsWith('RCP-') || calStatus.includes('pos walk-in') || raw.isPosTransaction === true) return null;

  const dateKey = String(raw.dateKey || '').trim();
  const timeSlot = String(raw.timeSlot || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey) || !/^\d{2}:\d{2}$/.test(timeSlot)) return null;

  const st = String(raw.status || 'Confirmed').trim();
  const stLower = st.toLowerCase();
  if (stLower === 'cancelled' || stLower === 'no-show') return null;

  const barberRaw = String(raw.assignedBarberName || raw.barberName || raw.barberId || '').trim();
  let barberId = 'jay';
  const low = barberRaw.toLowerCase();
  if (low.includes('aden')) barberId = 'aden';
  else if (low.includes('nando') || low.includes('rizki')) barberId = 'nando';
  else if (low.includes('slot4') || low.includes('barber 4')) barberId = 'slot4';
  else if (low.includes('slot5') || low.includes('barber 5')) barberId = 'slot5';
  else if (low.includes('jay')) barberId = 'jay';

  return {
    dateKey,
    timeSlot,
    barberId,
    assignedBarberId: barberId,
    assignedBarberName: barberId === 'jay' ? 'Jay' : (barberId === 'aden' ? 'Aden' : (barberId === 'nando' ? 'Nando' : barberRaw || 'Jay')),
    totalDuration: Math.max(15, Math.min(240, Number(raw.totalDuration) || 45)),
    status: st,
    startedAt: Number(raw.startedAt) > 0 ? Number(raw.startedAt) : null,
    completedAt: Number(raw.completedAt) > 0 ? Number(raw.completedAt) : null,
    actualDuration: Number(raw.actualDuration) > 0 ? Number(raw.actualDuration) : null
  };
}

module.exports = async function handler(req, res) {
  const cors = getStrictCorsHeaders(req.headers && req.headers.origin);
  Object.entries(cors).forEach(([k, v]) => res.setHeader(k, v));

  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }

  if (req.method !== 'GET') {
    res.status(405).json({ ok: false, error: 'Method Not Allowed.' });
    return;
  }

  const ip = getClientIp(req);
  const rl = checkRateLimit('public_slots', ip, 60, 60 * 1000);
  if (!rl.allowed) {
    res.status(429).json({ ok: false, error: 'Terlalu banyak permintaan. Coba sebentar lagi.' });
    return;
  }

  const gasUrl = getEnv('GW_GAS_WEBHOOK_URL', DEFAULT_GAS_WEBHOOK);
  const adminKey = getEnv('GW_ADMIN_API_KEY', '');
  const q = req.query || {};
  const action = String(q.action || 'get_busy_slots').trim();

  try {
    // Public Voucher validation (rate-limited, strips recipient PII!)
    if (action === 'validate_voucher') {
      const vrl = checkRateLimit('validate_voucher', ip, 20, 60 * 1000);
      if (!vrl.allowed) {
        res.status(429).json({ ok: false, valid: false, error: 'Terlalu banyak percobaan kode voucher.' });
        return;
      }
      const code = String(q.code || '').trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 40);
      if (!code) {
        res.status(400).json({ ok: false, valid: false, error: 'Masukkan kode voucher.' });
        return;
      }
      const sep = gasUrl.includes('?') ? '&' : '?';
      const url = `${gasUrl}${sep}action=validate_voucher&code=${encodeURIComponent(code)}&packageId=${encodeURIComponent(String(q.packageId || ''))}&subtotal=${encodeURIComponent(String(q.subtotal || 0))}&t=${Date.now()}`;
      const upstream = await fetch(url, { redirect: 'follow' });
      const data = await upstream.json().catch(() => null);
      if (data && data.endpoint === 'validate_voucher') {
        if (data.voucher) {
          // Strip recipient phone/name PII on public endpoint
          delete data.voucher.recipientPhone;
          delete data.voucher.recipientName;
          delete data.voucher.notes;
          delete data.voucher.createdBy;
        }
        res.status(200).json(data);
        return;
      }
      res.status(200).json({ status: 'offline', endpoint: 'validate_voucher', valid: false });
      return;
    }

    // Default: PII-FREE busy slots for booking.html calendar availability
    // Uses server-side authenticated get_bookings (exact Sheet columns) and strips 100% of PII on Vercel!
    const sep = gasUrl.includes('?') ? '&' : '?';
    let rawList = null;
    if (adminKey) {
      const r2 = await fetch(`${gasUrl}${sep}action=get_bookings&key=${encodeURIComponent(adminKey)}&t=${Date.now()}`, { redirect: 'follow' });
      const j2 = await r2.json().catch(() => null);
      if (j2 && j2.status === 'success' && Array.isArray(j2.bookings)) {
        rawList = j2.bookings;
      }
    }
    if (!rawList) {
      try {
        const r1 = await fetch(`${gasUrl}${sep}action=get_busy_slots&t=${Date.now()}`, { redirect: 'follow' });
        const j1 = await r1.json().catch(() => null);
        if (j1 && j1.status === 'success' && Array.isArray(j1.slots)) {
          rawList = j1.slots;
        }
      } catch (e) {}
    }

    const slots = Array.isArray(rawList) ? rawList.map(toPiiFreeSlot).filter(Boolean) : [];
    res.status(200).json({
      status: 'success',
      piiProtected: true,
      count: slots.length,
      slots
    });
  } catch (err) {
    res.status(502).json({ status: 'error', slots: [], error: 'Gagal memuat jadwal slot.' });
  }
};
