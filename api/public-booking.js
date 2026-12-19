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
  requireStaffSession,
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

    // Enforce SOP booking rules server-side:
    // 1. Closed Tuesdays (dayOfWeek === 2)
    const [yy, mm, dd] = dateKey.split('-').map(Number);
    const localDateObj = new Date(yy, mm - 1, dd);
    if (localDateObj.getDay() === 2) {
      res.status(400).json({ status: 'error', error: 'Greenwood Barbers tutup setiap hari Selasa. Silakan pilih hari lain.' });
      return;
    }
    // 2. Compute authoritative SOP duration & enforce 20:00 closing deadline
    const svcLow = String(body.packageName || body.serviceName || '').toLowerCase();
    let baseDur = 50;
    if (svcLow.includes('ritual')) baseDur = 100;
    else if (svcLow.includes('cut') && (svcLow.includes('shave') || svcLow.includes('trim'))) baseDur = 80;
    else if (svcLow.includes('shave') || svcLow.includes('trim') || svcLow.includes('beard')) baseDur = 30;
    const addonsStr = String(body.addons || '').toLowerCase();
    let addonDur = 0;
    if (!svcLow.includes('ritual')) {
      if ((addonsStr.includes('massage') || addonsStr.includes('pijat')) && baseDur < 80) addonDur += 15;
      if (addonsStr.includes('mask')) addonDur += 20;
      if (addonsStr.includes('spa')) addonDur += 20;
    }
    const effectiveDur = Math.max(baseDur + addonDur, Math.min(240, Number(body.totalDuration) || 0));
    const [sh, sm] = timeSlot.split(':').map(Number);
    const startMins = (sh * 60) + sm;
    if (startMins < 600 || (startMins + effectiveDur) > 1200) {
      res.status(400).json({
        status: 'error',
        error: `Jadwal selesai melebihi jam tutup 20:00 WIB (durasi ${effectiveDur} mnt). Pilih slot lebih awal.`
      });
      return;
    }

    // Smart rate-limit:
    // - Authenticated staff (e.g. Cashier rebooking at desk): 60 / 10 min safety cap
    // - Public guest: max 3 / 10 min per phone number AND 15 / 10 min per shared IP (shop/office Wi-Fi safe)
    const staffAuth = requireStaffSession(req.headers);
    const isAuthenticatedStaff = Boolean(staffAuth && staffAuth.ok);
    const ip = getClientIp(req);
    const phoneDigits = guestPhone.replace(/[^0-9]/g, '');
    if (isAuthenticatedStaff) {
      const rlStaff = checkRateLimit('booking_staff', staffAuth.session.u || ip, 60, 10 * 60 * 1000);
      if (!rlStaff.allowed) {
        res.status(429).json({
          status: 'error',
          error: `Batas keamanan sementara tercapai. Coba lagi dalam ${rlStaff.retryAfterSec} detik.`,
          retryAfterSec: rlStaff.retryAfterSec
        });
        return;
      }
    } else {
      const rlIp = checkRateLimit('booking_ip', ip, 15, 10 * 60 * 1000);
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
    }

    const voucherCode = cleanStr(body.voucherCode, 40).toUpperCase().replace(/[^A-Z0-9_-]/g, '');
    const voucherDiscount = Math.max(0, Math.round(Number(body.voucherDiscount) || 0));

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
      notes: cleanStr(body.notes || body.guestNotes, 300),
      voucherCode,
      voucherDiscount
    });
    delete safePayload.key;
    delete safePayload._hp;
    delete safePayload.website_hp;

    const gasUrl = getEnv('GW_GAS_WEBHOOK_URL', DEFAULT_GAS_WEBHOOK);
    const adminKey = getEnv('GW_ADMIN_API_KEY', '');

    // 3. Server-side double-booking conflict guard against live Cloud bookings (prevents 2 guests grabbing same chair/slot simultaneously!)
    if (adminKey && gasUrl) {
      try {
        const slotCheckRes = await Promise.race([
          fetch(`${gasUrl}?action=get_bookings&key=${encodeURIComponent(adminKey)}&t=${Date.now()}`, { redirect: 'follow' }),
          new Promise((_, rej) => setTimeout(() => rej(new Error('conflict_check_timeout')), 4500))
        ]);
        const slotJson = await slotCheckRes.json().catch(() => null);
        const rows = (slotJson && Array.isArray(slotJson.bookings)) ? slotJson.bookings : [];
        const normBarber = (rawId, rawName) => {
          const s = `${rawId || ''} ${rawName || ''}`.toLowerCase();
          if (s.includes('ardi')) return 'ardi';
          if (s.includes('dio')) return 'dio';
          if (s.includes('ridwan')) return 'ridwan';
          if (s.includes('aden')) return 'aden';
          if (s.includes('any') || s.includes('first available') || s.includes('pertama')) return 'any';
          return '';
        };
        const reqBarber = normBarber(body.barberId || body.assignedBarberId, body.barberName || body.assignedBarberName);
        const reqEnd = startMins + effectiveDur;
        const activeRowsSameDay = rows.filter(r => {
          if (!r) return false;
          const st = String(r.status || '').toLowerCase();
          if (st.includes('cancel') || st.includes('batal') || st.includes('complet') || st.includes('selesai') || st.includes('no-show')) return false;
          const bCode = String(r.bookingCode || r.pass_code || '').toUpperCase();
          if (bCode.startsWith('RCP-')) return false;
          const dk = String(r.dateKey || r.date || '').slice(0, 10);
          return dk === dateKey;
        });
        const overlaps = activeRowsSameDay.filter(r => {
          const ts = String(r.timeSlot || r.start || '').trim();
          const m = ts.match(/^(\d{1,2}):(\d{2})/);
          if (!m) return false;
          const bStart = (Number(m[1]) * 60) + Number(m[2]);
          const bDur = Math.max(30, Math.min(240, Number(r.totalDuration || r.duration) || 50));
          const bEnd = bStart + bDur;
          return startMins < bEnd && bStart < reqEnd;
        });

        if (reqBarber && reqBarber !== 'any') {
          const sameBarberConflict = overlaps.some(r => {
            const bKey = normBarber(r.assignedBarberId || r.barberId, r.assignedBarberName || r.barberName) || 'aden';
            return bKey === reqBarber;
          });
          if (sameBarberConflict) {
            res.status(409).json({
              status: 'error',
              conflict: true,
              error: 'Maaf, jadwal barber tersebut di jam ini baru saja terisi. Silakan pilih jam atau barber lain.'
            });
            return;
          }
        } else if (overlaps.length >= 4) {
          res.status(409).json({
            status: 'error',
            conflict: true,
            error: 'Maaf, seluruh 4 kursi barber sudah penuh pada jam tersebut. Silakan pilih jam lain.'
          });
          return;
        }
      } catch (conflictErr) {
        // Non-fatal: if Cloud check times out, proceed so guest booking isn't blocked by GAS latency
      }
    }

    const upstream = await fetch(gasUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(safePayload),
      redirect: 'follow'
    });
    const text = await upstream.text();
    let data = null;
    try { data = JSON.parse(text); } catch (e) { data = { status: upstream.ok ? 'success' : 'error', raw: text.slice(0, 300) }; }

    // Server-side single-use voucher reservation in Cloud Vault (guests have no staff token)
    if (voucherCode && adminKey && data && data.status === 'success') {
      try {
        const reservePayload = {
          action: 'redeem_voucher',
          key: adminKey,
          mode: 'reserve',
          code: voucherCode,
          bookingCode: cleanStr(safePayload.bookingCode || safePayload.pass_code || '', 60),
          customerName: guestName,
          amountUsed: voucherDiscount
        };
        const rRes = await Promise.race([
          fetch(gasUrl, {
            method: 'POST',
            headers: { 'Content-Type': 'text/plain;charset=utf-8' },
            body: JSON.stringify(reservePayload),
            redirect: 'follow'
          }),
          new Promise((_, rej) => setTimeout(() => rej(new Error('reserve_timeout')), 4000))
        ]);
        const rJson = await rRes.json().catch(() => null);
        data.voucherReservedCloud = Boolean(rJson && rJson.status === 'success');
      } catch (e) {
        data.voucherReservedCloud = false;
      }
    }

    res.status(200).json(data);
  } catch (err) {
    res.status(502).json({ status: 'error', error: 'Gagal meneruskan reservasi ke sistem jadwal: ' + (err.message || 'network error') });
  }
};
