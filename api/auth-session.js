/**
 * VERCEL SERVERLESS ENDPOINT: GET /api/auth-session
 * Verifies Authorization: Bearer <token> HMAC-SHA256 signature & expiration on the server.
 * Prevents DevTools sessionStorage spoofing across kasir.html, barber.html & estate-records.html.
 */
'use strict';

const { getStrictCorsHeaders, requireStaffSession } = require('./_auth-core');

module.exports = async function handler(req, res) {
  const cors = getStrictCorsHeaders(req.headers && req.headers.origin);
  Object.entries(cors).forEach(([k, v]) => res.setHeader(k, v));

  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }

  const check = requireStaffSession(req.headers);
  if (!check.ok) {
    res.status(check.statusCode).json({ ok: false, error: check.error });
    return;
  }

  const s = check.session;
  res.status(200).json({
    ok: true,
    expiresAt: new Date(s.exp).toISOString(),
    account: {
      username: s.u,
      displayName: s.name,
      jobTitle: s.job,
      role: s.role,
      shiftLabel: s.shift,
      barberId: s.barberId,
      chair: s.chair,
      active: true
    }
  });
};
