/**
 * VERCEL SERVERLESS ENDPOINT: GET / POST /api/admin-proxy
 * Authenticated RBAC gateway to Google Apps Script Master Vault.
 * - Requires valid HMAC-SHA256 staff token (Authorization: Bearer <token>)
 * - Enforces strict Role-Based Access Control (RBAC) server-side
 * - PERMANENTLY blocks destructive clear_all_bookings
 * - Injects server-only GW_ADMIN_API_KEY so the browser NEVER sees or stores any API key
 */
'use strict';

const {
  DEFAULT_GAS_WEBHOOK,
  getEnv,
  getStrictCorsHeaders,
  requireStaffSession,
  loadAuthoritativeAccounts,
  invalidateAccountsCache,
  sanitizeAccountForClient,
  parseJsonBody
} = require('./_auth-core');

// Server-side RBAC matrix for Google Apps Script actions
const ALLOWED_GET_ACTIONS = {
  get_bookings: ['Owner', 'Manager', 'Cashier', 'Barber'],
  get_ledger: ['Owner', 'Manager', 'Cashier'],
  get_guest_cards: ['Owner', 'Manager', 'Cashier', 'Barber'],
  get_accounts: ['Owner', 'Manager', 'Cashier', 'Barber', 'Bellboy'],
  get_pg_transactions: ['Owner', 'Manager', 'Cashier'],
  get_vouchers: ['Owner', 'Manager', 'Cashier'],
  get_attendance: ['Owner', 'Manager', 'Cashier', 'Barber', 'Bellboy'],
  get_prep_board: ['Owner', 'Manager', 'Cashier', 'Barber', 'Bellboy'],
  get_incidents: ['Owner', 'Manager', 'Cashier', 'Barber'],
  get_shift_events: ['Owner', 'Manager', 'Cashier'],
  health: ['Owner', 'Manager'],
  status: ['Owner', 'Manager'],
  trigger_passive_reminders: ['Owner', 'Manager']
};

const ALLOWED_POST_ACTIONS = {
  save_pos_transaction: ['Owner', 'Manager', 'Cashier'],
  update_booking_session: ['Owner', 'Manager', 'Cashier', 'Barber'],
  save_walkin_booking: ['Owner', 'Manager', 'Cashier'],
  save_guest_card: ['Owner', 'Manager', 'Cashier', 'Barber'],
  pg_callback_sync: ['Owner', 'Manager', 'Cashier'],
  sync_accounts: ['Owner', 'Manager'],
  save_voucher: ['Owner', 'Manager'],
  delete_voucher: ['Owner', 'Manager'],
  redeem_voucher: ['Owner', 'Manager', 'Cashier'],
  log_moderation_event: ['Owner', 'Manager', 'Cashier'],
  log_attendance: ['Owner', 'Manager', 'Cashier', 'Barber', 'Bellboy'],
  save_prep_order: ['Owner', 'Manager', 'Cashier', 'Barber', 'Bellboy'],
  save_incident: ['Owner', 'Manager', 'Cashier', 'Barber'],
  save_shift_event: ['Owner', 'Manager', 'Cashier']
};

const BLOCKED_ACTIONS = ['clear_all_bookings'];

module.exports = async function handler(req, res) {
  const cors = getStrictCorsHeaders(req.headers && req.headers.origin);
  Object.entries(cors).forEach(([k, v]) => res.setHeader(k, v));

  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }

  const auth = requireStaffSession(req.headers);
  if (!auth.ok) {
    res.status(auth.statusCode).json({ ok: false, error: auth.error });
    return;
  }

  const gasUrl = getEnv('GW_GAS_WEBHOOK_URL', DEFAULT_GAS_WEBHOOK);
  const adminKey = getEnv('GW_ADMIN_API_KEY', '');
  if (!adminKey) {
    res.status(500).json({ ok: false, error: 'Server misconfiguration: GW_ADMIN_API_KEY belum diset.' });
    return;
  }

  try {
    if (req.method === 'GET') {
      const q = req.query || {};
      const action = String(q.action || '').trim();
      if (!action || BLOCKED_ACTIONS.includes(action)) {
        res.status(403).json({ ok: false, error: 'Aksi tidak diizinkan.' });
        return;
      }
      const allowedRoles = ALLOWED_GET_ACTIONS[action];
      if (!allowedRoles) {
        res.status(400).json({ ok: false, error: 'Action GET tidak dikenali.' });
        return;
      }
      if (!allowedRoles.includes(auth.session.role)) {
        res.status(403).json({ ok: false, error: `Peran ${auth.session.role} tidak berhak menjalankan ${action}.` });
        return;
      }

      const params = new URLSearchParams();
      params.set('action', action);
      params.set('key', adminKey);
      if (q.orderId) params.set('orderId', String(q.orderId).trim().slice(0, 64));
      if (q.code) params.set('code', String(q.code).trim().slice(0, 64));
      params.set('t', String(Date.now()));

      const sep = gasUrl.includes('?') ? '&' : '?';
      const upstream = await fetch(`${gasUrl}${sep}${params.toString()}`, { redirect: 'follow' });
      const text = await upstream.text();
      let data = null;
      try { data = JSON.parse(text); } catch (e) { data = { status: 'error', raw: text.slice(0, 300) }; }

      // Never leak pinHash to non-Owner browsers; filter retired placeholder barbers
      if (action === 'get_accounts' && data && Array.isArray(data.accounts)) {
        const retiredUsers = new Set(['barber4', 'barber5']);
        data.accounts = data.accounts
          .filter(a => a && !retiredUsers.has(String(a.username || '').trim().toLowerCase()))
          .map(sanitizeAccountForClient);
      }

      // Bellboy privacy isolation: strictly strip any phone/email/price/notes fields if ever present
      if (auth.session.role === 'Bellboy' && action === 'get_prep_board' && data && Array.isArray(data.orders)) {
        data.orders = data.orders.map(o => ({
          bookingCode: o.bookingCode,
          chairId: o.chairId,
          barberName: o.barberName,
          guestFirstName: String(o.guestFirstName || 'Tamu').split(/\s+/)[0],
          serviceName: o.serviceName,
          addons: Array.isArray(o.addons) ? o.addons : [],
          shaveOrTrim: o.shaveOrTrim || '',
          startedAt: Number(o.startedAt) || 0,
          pickupAt: Number(o.pickupAt) || 0,
          consultationDoneAt: Number(o.consultationDoneAt) || 0,
          bellboyReadyAt: Number(o.bellboyReadyAt) || 0,
          status: o.status || '',
          updatedAt: Number(o.updatedAt) || 0
        }));
      }

      res.status(200).json(data);
      return;
    }

    if (req.method === 'POST') {
      const body = parseJsonBody(req.body);
      const action = String(body.action || (body.isPosTransaction === true ? 'save_pos_transaction' : '')).trim();
      if (!action || BLOCKED_ACTIONS.includes(action)) {
        res.status(403).json({ ok: false, error: 'Aksi destruktif dinonaktifkan demi keamanan produksi.' });
        return;
      }
      const allowedRoles = ALLOWED_POST_ACTIONS[action];
      if (!allowedRoles) {
        res.status(400).json({ ok: false, error: 'Action POST tidak dikenali.' });
        return;
      }
      if (!allowedRoles.includes(auth.session.role)) {
        res.status(403).json({ ok: false, error: `Peran ${auth.session.role} tidak berhak menjalankan ${action}.` });
        return;
      }

      // Preserve authoritative server-side pinHash when Owner updates displayName/shift/active status without rotating PIN
      let safeBody = body;
      if (action === 'sync_accounts' && Array.isArray(body.accounts)) {
        const existingList = await loadAuthoritativeAccounts(false).catch(() => []);
        const existingByUser = new Map();
        existingList.forEach(a => {
          if (a && a.username) existingByUser.set(String(a.username).toLowerCase(), a);
        });
        safeBody = Object.assign({}, body, {
          accounts: body.accounts.map(raw => {
            if (!raw || !raw.username) return raw;
            const u = String(raw.username).trim().toLowerCase();
            const cleanHash = String(raw.pinHash || '').trim();
            if (/^[a-f0-9]{64}$/i.test(cleanHash)) return raw;
            const prev = existingByUser.get(u);
            if (prev && prev.pinHash && /^[a-f0-9]{64}$/i.test(prev.pinHash)) {
              return Object.assign({}, raw, { pinHash: prev.pinHash });
            }
            return raw;
          })
        });
      }

      // Inject server-side admin key & authenticated actor stamp
      const forwardPayload = Object.assign({}, safeBody, {
        action,
        key: adminKey,
        _verifiedActor: `${auth.session.name} (@${auth.session.u} · ${auth.session.role})`
      });

      const upstream = await fetch(gasUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify(forwardPayload),
        redirect: 'follow'
      });
      const text = await upstream.text();
      let data = null;
      try { data = JSON.parse(text); } catch (e) { data = { status: upstream.ok ? 'success' : 'error', raw: text.slice(0, 300) }; }

      if (action === 'sync_accounts') invalidateAccountsCache();

      res.status(200).json(data);
      return;
    }

    res.status(405).json({ ok: false, error: 'Method Not Allowed.' });
  } catch (err) {
    res.status(502).json({ ok: false, error: 'Gagal menghubungi Cloud Vault: ' + (err.message || 'upstream error') });
  }
};
