/**
 * GREENWOOD BARBERS — VOUCHER MARKETING & GIFT CARD ENGINE
 * Unified client + cloud engine used across:
 *   - booking.html (guest voucher/gift card code entry & instant discount)
 *   - kasir.html   (auto-applied from booking, manual walk-in entry, auto-redeem & receipt line)
 *   - estate-records.html (Owner/Manager CRUD, 1-click templates, batch generator, WA share, CSV export)
 *
 * Security: All rendered strings strictly HTML-escaped; Cloud calls authenticated via GAS endpoints.
 */
(function (global) {
  'use strict';

  const STORAGE_KEY = 'greenwood_vouchers_v1';
  const DEFAULT_API_BASE = 'https://website-booking-barber.vercel.app';

  function getApiBase() {
    if (global.GREENWOOD_CONFIG && global.GREENWOOD_CONFIG.brand && global.GREENWOOD_CONFIG.brand.apiBaseUrl) {
      return String(global.GREENWOOD_CONFIG.brand.apiBaseUrl).replace(/\/+$/, '');
    }
    return DEFAULT_API_BASE;
  }

  function getAuthToken() {
    try { return (typeof sessionStorage !== 'undefined') ? (sessionStorage.getItem('greenwood_auth_token') || '') : ''; } catch (e) { return ''; }
  }

  const SERVICE_CATALOG = [
    { id: 'pkg-cut', name: 'The Cut', price: 240000, aliases: ['pkg-cut', 'the-cut', 'srv-cut', 'svc-cut', 'the cut'] },
    { id: 'pkg-shave-trim', name: 'The Shave / Trim', price: 180000, aliases: ['pkg-shave-trim', 'the-shave', 'srv-shave', 'srv-shave-trim', 'svc-shave', 'the shave / trim', 'the shave'] },
    { id: 'pkg-cut-shave-trim', name: 'The Cut & Shave / Trim', price: 420000, aliases: ['pkg-cut-shave-trim', 'cut-shave', 'srv-cut-shave', 'svc-cut-shave', 'the cut & shave / trim', 'cut & shave'] },
    { id: 'pkg-ritual', name: 'The Ritual', price: 590000, aliases: ['pkg-ritual', 'the-ritual', 'srv-ritual', 'svc-ritual', 'the ritual'] },
    { id: 'any', name: 'Semua Layanan Utama (Any Main Service)', price: 0, aliases: ['any'] }
  ];

  function canonicalServiceId(rawId) {
    const clean = String(rawId || '').trim().toLowerCase();
    if (!clean) return '';
    const hit = SERVICE_CATALOG.find(s => s.id === clean || (Array.isArray(s.aliases) && s.aliases.includes(clean)));
    return hit ? hit.id : clean;
  }

  function esc(s) {
    return String(s === null || s === undefined ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function rupiah(n) {
    return 'Rp ' + Math.max(0, Math.round(Number(n) || 0)).toLocaleString('id-ID');
  }

  function normalizeCode(raw) {
    return String(raw || '').trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
  }

  function todayDateKey() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  function getActorLabel() {
    try {
      if (global.GreenwoodAdminDB && typeof global.GreenwoodAdminDB.getActiveActorLabel === 'function') {
        return global.GreenwoodAdminDB.getActiveActorLabel();
      }
    } catch (e) {}
    return 'Owner / Admin';
  }

  function loadLocal() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch (e) {
      return [];
    }
  }

  function saveLocal(list) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(Array.isArray(list) ? list : []));
    } catch (e) {}
  }

  function normalizeVoucher(v) {
    if (!v || !v.code) return null;
    const code = normalizeCode(v.code);
    if (!code) return null;
    const type = ['free_service', 'fixed_discount', 'percent_discount', 'gift_card'].includes(String(v.type))
      ? String(v.type)
      : 'fixed_discount';
    const val = Math.max(0, Number(v.value) || 0);
    const rem = (v.remainingBalance !== undefined && v.remainingBalance !== null && v.remainingBalance !== '')
      ? Math.max(0, Number(v.remainingBalance) || 0)
      : (type === 'gift_card' ? val : 0);
    const maxUses = type === 'gift_card' ? Math.max(1, Number(v.maxUses) || 99) : Math.max(1, Number(v.maxUses) || 1);
    const usedCount = Math.max(0, Number(v.usedCount) || 0);
    let status = String(v.status || 'ACTIVE').toUpperCase();
    if (status === 'ACTIVE') {
      if (v.expiresAt && String(v.expiresAt).slice(0, 10) < todayDateKey()) status = 'EXPIRED';
      else if (type === 'gift_card' && rem <= 0) status = 'REDEEMED';
      else if (type !== 'gift_card' && usedCount >= maxUses) status = 'REDEEMED';
    }
    return {
      code,
      type,
      title: String(v.title || defaultTitleFor(type, v.targetPackageId, val)),
      targetPackageId: canonicalServiceId(v.targetPackageId || (type === 'free_service' ? 'pkg-cut' : 'any')) || (type === 'free_service' ? 'pkg-cut' : 'any'),
      value: val,
      remainingBalance: rem,
      maxUses,
      usedCount,
      expiresAt: String(v.expiresAt || ''),
      recipientName: String(v.recipientName || ''),
      recipientPhone: String(v.recipientPhone || ''),
      notes: String(v.notes || ''),
      status,
      reservedBookingCode: String(v.reservedBookingCode || ''),
      createdAt: String(v.createdAt || new Date().toISOString()),
      createdBy: String(v.createdBy || getActorLabel()),
      updatedAt: String(v.updatedAt || new Date().toISOString()),
      redemptions: Array.isArray(v.redemptions) ? v.redemptions : []
    };
  }

  function defaultTitleFor(type, targetPkgId, val) {
    if (type === 'free_service') {
      const canon = canonicalServiceId(targetPkgId);
      const svc = SERVICE_CATALOG.find(s => s.id === canon);
      return svc ? `Gratis ${svc.name}` : 'Gratis Layanan';
    }
    if (type === 'gift_card') return `Gift Card ${rupiah(val)}`;
    if (type === 'percent_discount') return `Diskon ${val}%`;
    return `Potongan ${rupiah(val)}`;
  }

  function getAll() {
    return loadLocal().map(normalizeVoucher).filter(Boolean);
  }

  function findLocal(rawCode) {
    const code = normalizeCode(rawCode);
    if (!code) return null;
    return getAll().find(v => v.code === code) || null;
  }

  function upsertLocal(voucherObj) {
    const norm = normalizeVoucher(voucherObj);
    if (!norm) return null;
    const list = getAll();
    const idx = list.findIndex(x => x.code === norm.code);
    if (idx !== -1) list[idx] = Object.assign({}, list[idx], norm, { updatedAt: new Date().toISOString() });
    else list.unshift(norm);
    saveLocal(list);
    return norm;
  }

  function pushToCloud(action, payload) {
    if (typeof fetch === 'undefined') return Promise.resolve(false);
    const token = getAuthToken();
    if (!token) return Promise.resolve(false);
    try {
      return fetch(`${getApiBase()}/api/admin-proxy`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify(Object.assign({ action }, payload || {}))
      }).then(r => r.ok).catch(() => false);
    } catch (e) {
      return Promise.resolve(false);
    }
  }

  function saveVoucher(voucherObj) {
    const saved = upsertLocal(voucherObj);
    if (!saved) return null;
    pushToCloud('save_voucher', { voucher: saved });
    if (global.GreenwoodAdminDB && typeof global.GreenwoodAdminDB.logActivity === 'function') {
      global.GreenwoodAdminDB.logActivity(
        'Simpan Voucher / Gift Card',
        `Kode ${saved.code} (${saved.title}) dibuat/diperbarui oleh ${getActorLabel()}.`
      );
    }
    return saved;
  }

  function generateCode(prefix) {
    const clean = String(prefix || 'GW').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8) || 'GW';
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let suffix = '';
    for (let i = 0; i < 6; i++) {
      suffix += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    return `${clean}-${suffix}`;
  }

  function createBatchVouchers(opts) {
    const count = Math.max(1, Math.min(25, Number(opts.count) || 1));
    const created = [];
    const existingCodes = new Set(getAll().map(v => v.code));
    for (let i = 0; i < count; i++) {
      let code = (count === 1 && opts.code) ? normalizeCode(opts.code) : '';
      if (!code || existingCodes.has(code)) {
        let guard = 0;
        do {
          code = generateCode(opts.prefix || (opts.type === 'gift_card' ? 'GIFT' : 'GW'));
          guard++;
        } while (existingCodes.has(code) && guard < 30);
      }
      existingCodes.add(code);
      const saved = saveVoucher(Object.assign({}, opts, { code }));
      if (saved) created.push(saved);
    }
    return created;
  }

  function mergeCloudVouchers(cloudList) {
    if (!Array.isArray(cloudList)) return getAll();
    const local = getAll();
    const map = new Map();
    local.forEach(v => map.set(v.code, v));
    cloudList.forEach(raw => {
      const cv = normalizeVoucher(raw);
      if (!cv) return;
      const ex = map.get(cv.code);
      if (!ex) {
        map.set(cv.code, cv);
      } else {
        const exTime = new Date(ex.updatedAt || ex.createdAt || 0).getTime();
        const cvTime = new Date(cv.updatedAt || cv.createdAt || 0).getTime();
        // Keep whichever has higher usage / lower gift card balance / newer timestamp
        if (cv.usedCount > ex.usedCount || (cv.type === 'gift_card' && cv.remainingBalance < ex.remainingBalance) || cvTime >= exTime) {
          map.set(cv.code, Object.assign({}, ex, cv));
        }
      }
    });
    const merged = Array.from(map.values()).sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
    saveLocal(merged);
    return merged;
  }

  async function syncFromCloud() {
    if (typeof fetch === 'undefined') return getAll();
    const token = getAuthToken();
    if (!token) return getAll();
    try {
      const res = await fetch(`${getApiBase()}/api/admin-proxy?action=get_vouchers&t=${Date.now()}`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      const data = await res.json();
      if (data && data.status === 'success' && Array.isArray(data.vouchers)) {
        return mergeCloudVouchers(data.vouchers);
      }
    } catch (e) {}
    return getAll();
  }

  function getServicePrice(packageId, fallbackPrice) {
    if (Number(fallbackPrice) > 0) return Number(fallbackPrice);
    const canon = canonicalServiceId(packageId);
    if (global.GREENWOOD_CONFIG && Array.isArray(global.GREENWOOD_CONFIG.packages)) {
      const found = global.GREENWOOD_CONFIG.packages.find(p => canonicalServiceId(p.id) === canon);
      if (found && Number(found.price) > 0) return Number(found.price);
    }
    const localSvc = SERVICE_CATALOG.find(s => s.id === canon);
    return localSvc ? localSvc.price : 0;
  }

  function calculateBenefit(voucherRaw, ctx) {
    const v = normalizeVoucher(voucherRaw);
    const isEn = Boolean(ctx && ctx.lang === 'en');
    if (!v) {
      return { valid: false, reason: isEn ? 'Voucher code not found.' : 'Kode voucher tidak ditemukan.' };
    }
    if (v.status === 'DISABLED') {
      return { valid: false, reason: isEn ? 'This voucher is no longer active.' : 'Kode voucher ini sudah dinonaktifkan.' };
    }
    if (v.status === 'EXPIRED' || (v.expiresAt && v.expiresAt.slice(0, 10) < todayDateKey())) {
      return { valid: false, reason: isEn ? `Voucher expired on ${v.expiresAt}.` : `Voucher sudah kedaluwarsa pada ${v.expiresAt}.` };
    }
    if (v.status === 'RESERVED') {
      const allowSameBooking = ctx && ctx.bookingCode && v.reservedBookingCode && ctx.bookingCode === v.reservedBookingCode;
      if (!allowSameBooking) {
        return { valid: false, reason: isEn ? 'This single-use voucher is already reserved on another booking.' : 'Voucher sekali pakai ini sudah dipakai pada reservasi lain.' };
      }
    }
    if (v.status === 'REDEEMED' || (v.type !== 'gift_card' && v.usedCount >= v.maxUses) || (v.type === 'gift_card' && v.remainingBalance <= 0)) {
      return { valid: false, reason: isEn ? 'This voucher or gift card has already been fully redeemed.' : 'Voucher atau Gift Card ini sudah habis dipakai.' };
    }

    const subtotal = Math.max(0, Number(ctx && ctx.subtotal) || 0);
    const packageId = String((ctx && ctx.packageId) || '').trim();
    const packagePrice = getServicePrice(packageId, ctx && ctx.packagePrice);
    const items = Array.isArray(ctx && ctx.items) ? ctx.items : null;

    let discountAmount = 0;
    let benefitLabel = v.title;
    let balanceAfter = v.remainingBalance;

    if (v.type === 'free_service') {
      const targetId = canonicalServiceId(v.targetPackageId || 'pkg-cut') || 'pkg-cut';
      const targetSvc = SERVICE_CATALOG.find(s => s.id === targetId);
      if (targetId !== 'any') {
        // Check match on booking packageId OR POS cart items (using canonical service IDs across pkg-*, srv-*, the-*)
        let matchedPrice = 0;
        const canonPkg = canonicalServiceId(packageId);
        if (canonPkg && canonPkg === targetId) {
          matchedPrice = packagePrice || (targetSvc ? targetSvc.price : 0);
        } else if (items && items.length > 0) {
          const matchItem = items.find(it =>
            canonicalServiceId(it.id) === targetId ||
            canonicalServiceId(it.name) === targetId
          );
          if (matchItem) matchedPrice = Number(matchItem.price) || 0;
        }
        if (matchedPrice <= 0) {
          const neededName = targetSvc ? targetSvc.name : targetId;
          return {
            valid: false,
            reason: isEn
              ? `This voucher applies specifically to "${neededName}". Please select "${neededName}" first.`
              : `Voucher ini khusus untuk layanan "${neededName}". Silakan pilih paket "${neededName}" terlebih dahulu.`
          };
        }
        discountAmount = Math.min(subtotal || matchedPrice, matchedPrice);
      } else {
        const freeBase = packagePrice > 0 ? packagePrice : subtotal;
        discountAmount = Math.min(subtotal || freeBase, freeBase);
      }
      benefitLabel = v.title || (isEn ? 'Free Service Voucher' : 'Voucher Gratis Layanan');
    } else if (v.type === 'percent_discount') {
      const pct = Math.max(0, Math.min(100, Number(v.value) || 0));
      discountAmount = Math.min(subtotal, Math.round(subtotal * (pct / 100)));
      benefitLabel = `${v.title || ('Diskon ' + pct + '%')} (${pct}%)`;
    } else if (v.type === 'gift_card') {
      discountAmount = Math.min(subtotal, Math.max(0, v.remainingBalance));
      balanceAfter = Math.max(0, v.remainingBalance - discountAmount);
      benefitLabel = isEn
        ? `Gift Card (${rupiah(discountAmount)} applied · Bal. ${rupiah(balanceAfter)})`
        : `Gift Card (Terpakai ${rupiah(discountAmount)} · Sisa ${rupiah(balanceAfter)})`;
    } else {
      // fixed_discount
      discountAmount = Math.min(subtotal, Math.max(0, Number(v.value) || 0));
      benefitLabel = v.title || `Potongan ${rupiah(discountAmount)}`;
    }

    const finalTotal = Math.max(0, subtotal - discountAmount);
    return {
      valid: true,
      voucher: v,
      code: v.code,
      type: v.type,
      title: v.title,
      discountAmount,
      finalTotal,
      benefitLabel,
      balanceAfter,
      remainingBalance: v.remainingBalance
    };
  }

  /**
   * Validasi kode voucher secara Cloud-First (GAS v15 validate_voucher) dengan fallback lokal instan.
   */
  async function validateCode(rawCode, ctx) {
    const code = normalizeCode(rawCode);
    const isEn = Boolean(ctx && ctx.lang === 'en');
    if (!code) {
      return { valid: false, reason: isEn ? 'Please enter a voucher or gift card code.' : 'Silakan masukkan kode voucher atau gift card.' };
    }

    // 1. Try PII-free Vercel public voucher validator (no admin key in browser!)
    if (typeof fetch !== 'undefined') {
      try {
        const q = [
          'action=validate_voucher',
          'code=' + encodeURIComponent(code),
          'packageId=' + encodeURIComponent((ctx && ctx.packageId) || ''),
          'subtotal=' + encodeURIComponent(String(Number(ctx && ctx.subtotal) || 0)),
          't=' + Date.now()
        ].join('&');
        const res = await fetch(`${getApiBase()}/api/public-slots?${q}`);
        const data = await res.json();
        if (data && data.endpoint === 'validate_voucher') {
          if (data.voucher) upsertLocal(data.voucher);
          if (data.valid && data.voucher) {
            return calculateBenefit(data.voucher, ctx);
          }
          if (data.valid === false && data.found === true) {
            return { valid: false, reason: data.reason || (isEn ? 'Voucher is not valid.' : 'Voucher tidak dapat digunakan.') };
          }
        }
      } catch (e) {
        // Fallback smoothly to local store (e.g. offline or GAS still on v14)
      }
    }

    // 2. Local Voucher Store check
    const localV = findLocal(code);
    if (!localV) {
      return {
        valid: false,
        reason: isEn
          ? `Code "${code}" was not found. Please check the spelling or contact +62 852-8752-3299.`
          : `Kode "${code}" tidak ditemukan. Periksa kembali penulisan kode atau hubungi +62 852-8752-3299.`
      };
    }
    return calculateBenefit(localV, ctx);
  }

  /**
   * Kunci sementara voucher single-use saat reservasi dibuat di booking.html agar tidak dipakai ganda.
   */
  function reserveForBooking(rawCode, bookingCtx) {
    const code = normalizeCode(rawCode);
    if (!code) return null;
    const v = findLocal(code);
    if (v && v.type !== 'gift_card' && v.maxUses === 1 && v.status === 'ACTIVE') {
      v.status = 'RESERVED';
      v.reservedBookingCode = String((bookingCtx && bookingCtx.bookingCode) || '');
      v.updatedAt = new Date().toISOString();
      upsertLocal(v);
    }
    pushToCloud('redeem_voucher', {
      mode: 'reserve',
      code,
      bookingCode: String((bookingCtx && bookingCtx.bookingCode) || ''),
      customerName: String((bookingCtx && bookingCtx.customerName) || ''),
      amountUsed: Number(bookingCtx && bookingCtx.amountUsed) || 0
    });
    return v;
  }

  /**
   * Finalisasi pemakaian (REDEEM) voucher atau pemotongan saldo Gift Card saat checkout di Kasir.
   */
  function redeemVoucher(rawCode, ctx) {
    const code = normalizeCode(rawCode);
    if (!code) return null;
    const amountUsed = Math.max(0, Number(ctx && ctx.amountUsed) || 0);
    const v = findLocal(code);
    if (v) {
      v.usedCount = Number(v.usedCount || 0) + 1;
      if (v.type === 'gift_card') {
        v.remainingBalance = Math.max(0, Number(v.remainingBalance || 0) - amountUsed);
        v.status = v.remainingBalance <= 0 ? 'REDEEMED' : 'ACTIVE';
      } else if (v.usedCount >= v.maxUses) {
        v.status = 'REDEEMED';
      } else {
        v.status = 'ACTIVE';
      }
      v.reservedBookingCode = '';
      v.redemptions = Array.isArray(v.redemptions) ? v.redemptions : [];
      v.redemptions.unshift({
        date: new Date().toISOString(),
        amountUsed,
        bookingCode: String((ctx && ctx.bookingCode) || ''),
        receiptNumber: String((ctx && ctx.receiptNumber) || ''),
        customerName: String((ctx && ctx.customerName) || 'Tamu'),
        actor: getActorLabel()
      });
      v.updatedAt = new Date().toISOString();
      upsertLocal(v);
    }
    pushToCloud('redeem_voucher', {
      mode: 'redeem',
      code,
      amountUsed,
      bookingCode: String((ctx && ctx.bookingCode) || ''),
      receiptNumber: String((ctx && ctx.receiptNumber) || ''),
      customerName: String((ctx && ctx.customerName) || 'Tamu'),
      actor: getActorLabel()
    });
    if (global.GreenwoodAdminDB && typeof global.GreenwoodAdminDB.logActivity === 'function') {
      global.GreenwoodAdminDB.logActivity(
        'Penukaran Voucher / Gift Card',
        `Kode ${code} ditukarkan (${rupiah(amountUsed)}) oleh ${(ctx && ctx.customerName) || 'Tamu'} via ${(ctx && ctx.receiptNumber) || 'POS'}.`
      );
    }
    return v;
  }

  function setStatus(rawCode, nextStatus) {
    const v = findLocal(rawCode);
    if (!v) return null;
    v.status = String(nextStatus || 'ACTIVE').toUpperCase();
    if (v.status === 'ACTIVE') {
      v.reservedBookingCode = '';
      if (v.type !== 'gift_card' && v.usedCount >= v.maxUses) v.usedCount = Math.max(0, v.maxUses - 1);
      if (v.type === 'gift_card' && v.remainingBalance <= 0) v.remainingBalance = v.value;
    }
    v.updatedAt = new Date().toISOString();
    upsertLocal(v);
    pushToCloud(v.status === 'DISABLED' ? 'delete_voucher' : 'save_voucher', { code: v.code, voucher: v });
    return v;
  }

  /**
   * Parse tag [VOUCHER:CODE|DISC:240000|LABEL:...] dari guestNotes booking Cloud
   */
  function parseVoucherFromBooking(booking) {
    if (!booking) return null;
    if (booking.voucherCode) {
      return {
        code: normalizeCode(booking.voucherCode),
        discount: Math.max(0, Number(booking.voucherDiscount) || 0),
        label: String(booking.voucherLabel || booking.voucherCode)
      };
    }
    const notes = String(booking.guestNotes || '');
    const m = notes.match(/\[VOUCHER:([A-Z0-9_-]+)\|DISC:(\d+)(?:\|LABEL:([^\]]+))?\]/i);
    if (m) {
      return {
        code: normalizeCode(m[1]),
        discount: Math.max(0, Number(m[2]) || 0),
        label: String(m[3] || m[1]).trim()
      };
    }
    return null;
  }

  function stripVoucherTag(notes) {
    return String(notes || '').replace(/\s*\[VOUCHER:[^\]]+\]/gi, '').trim();
  }

  function buildBookingUrl(code) {
    return `https://greenwood.id/booking.html?voucher=${encodeURIComponent(normalizeCode(code))}`;
  }

  function extractVoucherCode(raw) {
    const s = String(raw || '').trim();
    if (!s) return '';
    try {
      if (/^https?:\/\//i.test(s)) {
        const u = new URL(s);
        const param = u.searchParams.get('voucher') || u.searchParams.get('code');
        if (param) return normalizeCode(param);
      }
    } catch (e) {}
    const m = s.match(/[?&](?:voucher|code)=([A-Za-z0-9_-]+)/i);
    if (m && m[1]) return normalizeCode(m[1]);
    return normalizeCode(s);
  }

  function formatShareText(v) {
    if (!v) return '';
    const isGift = v.type === 'gift_card';
    const header = isGift ? '🎁 *GREENWOOD BARBERS — GIFT CARD EKSKLUSIF*' : '🎟️ *GREENWOOD BARBERS — VOUCHER SPESIAL*';
    const benefitLine = isGift
      ? `Saldo Gift Card: *${rupiah(v.remainingBalance || v.value)}*`
      : `Benefit: *${v.title}*`;
    const expLine = v.expiresAt ? `\nBerlaku hingga: ${v.expiresAt}` : '';
    const recLine = v.recipientName ? `Untuk: *${v.recipientName}*\n` : '';
    const link = buildBookingUrl(v.code);
    return (
      `${header}\n\n` +
      `${recLine}` +
      `Kode: *${v.code}*\n` +
      `${benefitLine}${expLine}\n\n` +
      `Link Booking Otomatis (Voucher Terpasang):\n${link}\n\n` +
      `Atau tunjukkan QR/kode *${v.code}* saat di kasir.\n` +
      `📍 Ruko PancaTengah, Jl. Parahyangan No. 87, Kota Baru Parahyangan`
    );
  }

  // =========================================================================
  // OWNER & MANAGER UI MODAL: MANAJEMEN VOUCHER MARKETING & GIFT CARD
  // =========================================================================
  let modalMounted = false;
  let activeFilter = 'all';

  function injectManagerStyles() {
    if (document.getElementById('gwVoucherStyles')) return;
    const st = document.createElement('style');
    st.id = 'gwVoucherStyles';
    st.textContent = `
      .gwv-backdrop {
        display: none; position: fixed; inset: 0; z-index: 5000;
        background: rgba(0, 0, 0, 0.78); align-items: center; justify-content: center; padding: 14px;
      }
      .gwv-box {
        width: 100%; max-width: 980px; max-height: 92vh; overflow-y: auto;
        background: #091c13; color: #f3efe6; border: 1px solid rgba(197, 155, 72, 0.55);
        border-radius: 14px; padding: 20px; box-shadow: 0 24px 60px rgba(0,0,0,0.55);
        font-family: 'Open Sans', -apple-system, sans-serif;
      }
      body.light-mode .gwv-box, body.portal-theme-light .gwv-box {
        background: #ffffff; color: #1c1917; border-color: #c59b48;
      }
      .gwv-head {
        display: flex; justify-content: space-between; align-items: center; gap: 10px;
        border-bottom: 1px solid rgba(197, 155, 72, 0.25); padding-bottom: 12px; margin-bottom: 14px;
      }
      .gwv-title { margin: 0; font-family: 'Lora', Georgia, serif; font-size: 19px; color: #e5b95f; }
      body.light-mode .gwv-title, body.portal-theme-light .gwv-title { color: #8c661c; }
      .gwv-close { background: none; border: none; color: #93a89c; font-size: 24px; cursor: pointer; }
      .gwv-presets { display: flex; gap: 8px; flex-wrap: wrap; margin-bottom: 14px; }
      .gwv-preset-btn {
        background: rgba(197, 155, 72, 0.14); border: 1px solid rgba(197, 155, 72, 0.45);
        color: #e5b95f; border-radius: 8px; padding: 7px 12px; font-size: 12px; font-weight: 700; cursor: pointer;
      }
      body.light-mode .gwv-preset-btn, body.portal-theme-light .gwv-preset-btn { color: #7c5914; background: #fef9ec; }
      .gwv-card {
        background: rgba(0, 0, 0, 0.22); border: 1px solid rgba(197, 155, 72, 0.25);
        border-radius: 10px; padding: 14px; margin-bottom: 14px;
      }
      body.light-mode .gwv-card, body.portal-theme-light .gwv-card { background: #faf9f5; border-color: #e2e0d8; }
      .gwv-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(190px, 1fr)); gap: 10px; }
      .gwv-label { display: block; font-size: 10.5px; font-weight: 700; text-transform: uppercase; color: #93a89c; margin-bottom: 4px; }
      .gwv-ctrl {
        width: 100%; padding: 8px 10px; border-radius: 7px; border: 1px solid rgba(197, 155, 72, 0.35);
        background: rgba(0, 0, 0, 0.28); color: #f3efe6; font-size: 12.5px; box-sizing: border-box;
      }
      body.light-mode .gwv-ctrl, body.portal-theme-light .gwv-ctrl { background: #fff; color: #1c1917; border-color: #d6d3c8; }
      .gwv-btn-gold {
        background: linear-gradient(135deg, #c59b48, #e5b95f); color: #030c08; border: none;
        padding: 9px 15px; border-radius: 8px; font-size: 12.5px; font-weight: 700; cursor: pointer;
      }
      .gwv-btn-sm {
        background: transparent; border: 1px solid rgba(197, 155, 72, 0.35); color: inherit;
        padding: 4px 8px; border-radius: 6px; font-size: 11px; font-weight: 600; cursor: pointer;
      }
      .gwv-filters { display: flex; gap: 6px; flex-wrap: wrap; align-items: center; justify-content: space-between; margin-bottom: 10px; }
      .gwv-pill {
        padding: 5px 11px; border-radius: 999px; border: 1px solid rgba(197, 155, 72, 0.3);
        background: transparent; color: inherit; font-size: 11.5px; font-weight: 600; cursor: pointer;
      }
      .gwv-pill.active { background: rgba(197, 155, 72, 0.2); border-color: #c59b48; color: #e5b95f; }
      body.light-mode .gwv-pill.active, body.portal-theme-light .gwv-pill.active { color: #7c5914; }
      .gwv-table-wrap { overflow-x: auto; border: 1px solid rgba(197, 155, 72, 0.25); border-radius: 8px; }
      .gwv-table { width: 100%; border-collapse: collapse; font-size: 12px; }
      .gwv-table th, .gwv-table td { padding: 8px 10px; text-align: left; border-bottom: 1px solid rgba(197, 155, 72, 0.2); }
      .gwv-table th { font-size: 10.5px; text-transform: uppercase; color: #93a89c; }
      .gwv-badge { display: inline-block; padding: 2px 8px; border-radius: 999px; font-size: 10.5px; font-weight: 700; }
      .gwv-badge.ACTIVE { background: rgba(34, 197, 94, 0.18); color: #4ade80; }
      .gwv-badge.RESERVED { background: rgba(245, 158, 11, 0.18); color: #fde68a; }
      .gwv-badge.REDEEMED { background: rgba(56, 189, 248, 0.18); color: #7dd3fc; }
      .gwv-badge.EXPIRED, .gwv-badge.DISABLED { background: rgba(239, 68, 68, 0.18); color: #fca5a5; }
      body.light-mode .gwv-badge.ACTIVE, body.portal-theme-light .gwv-badge.ACTIVE { background: #dcfce7; color: #15803d; }
      body.light-mode .gwv-badge.RESERVED, body.portal-theme-light .gwv-badge.RESERVED { background: #fef3c7; color: #b45309; }
      body.light-mode .gwv-badge.REDEEMED, body.portal-theme-light .gwv-badge.REDEEMED { background: #e0f2fe; color: #0369a1; }
      body.light-mode .gwv-badge.EXPIRED, body.light-mode .gwv-badge.DISABLED,
      body.portal-theme-light .gwv-badge.EXPIRED, body.portal-theme-light .gwv-badge.DISABLED { background: #fee2e2; color: #b91c1c; }
    `;
    document.head.appendChild(st);
  }

  function ensureManagerMounted() {
    if (modalMounted) return;
    injectManagerStyles();
    const wrap = document.createElement('div');
    wrap.id = 'gwvModalRoot';
    wrap.innerHTML = `
      <div class="gwv-backdrop" id="gwvManagerModal">
        <div class="gwv-box">
          <div class="gwv-head">
            <div>
              <h3 class="gwv-title">🎟️ Manajemen Voucher Marketing &amp; Gift Card</h3>
              <div style="font-size:11.5px; color:#93a89c; margin-top:2px;">Buat kode Free Haircut / Free Shave / Diskon / Gift Card Saldo — langsung aktif di Booking Online &amp; Kasir POS.</div>
            </div>
            <button type="button" class="gwv-close" onclick="GreenwoodVouchers.closeManagerModal()">&times;</button>
          </div>

          <div class="gwv-presets">
            <span style="font-size:11.5px; color:#93a89c; align-self:center; font-weight:700;">Template Cepat:</span>
            <button type="button" class="gwv-preset-btn" onclick="GreenwoodVouchers._applyPreset('free_cut')">✂️ Free The Cut</button>
            <button type="button" class="gwv-preset-btn" onclick="GreenwoodVouchers._applyPreset('free_shave')">🪒 Free The Shave</button>
            <button type="button" class="gwv-preset-btn" onclick="GreenwoodVouchers._applyPreset('gift_500k')">🎁 Gift Card Rp 500.000</button>
            <button type="button" class="gwv-preset-btn" onclick="GreenwoodVouchers._applyPreset('disc_50k')">🏷️ Promo Potongan Rp 50.000</button>
          </div>

          <form class="gwv-card" id="gwvCreateForm" onsubmit="GreenwoodVouchers._handleCreateSubmit(event)">
            <div class="gwv-grid">
              <div>
                <label class="gwv-label">Tipe Voucher / Gift Card</label>
                <select id="gwvType" class="gwv-ctrl" onchange="GreenwoodVouchers._onTypeChange()">
                  <option value="free_service">✂️ Gratis Layanan (Free Cut / Free Shave)</option>
                  <option value="gift_card">🎁 Gift Card (Saldo Bisa Dipakai Berkali-kali)</option>
                  <option value="fixed_discount">🏷️ Potongan Nominal (Rp)</option>
                  <option value="percent_discount">💯 Diskon Persen (%)</option>
                </select>
              </div>
              <div id="gwvTargetWrap">
                <label class="gwv-label">Layanan yang Digratiskan</label>
                <select id="gwvTargetPkg" class="gwv-ctrl">
                  <option value="pkg-cut">The Cut (Rp 240.000)</option>
                  <option value="pkg-shave-trim">The Shave / Trim (Rp 180.000)</option>
                  <option value="pkg-cut-shave-trim">The Cut &amp; Shave / Trim (Rp 420.000)</option>
                  <option value="pkg-ritual">The Ritual (Rp 590.000)</option>
                  <option value="any">Bebas Semua Layanan Utama</option>
                </select>
              </div>
              <div id="gwvValueWrap" style="display:none;">
                <label class="gwv-label" id="gwvValueLabel">Nilai Nominal (Rp)</label>
                <input type="number" id="gwvValue" class="gwv-ctrl" min="1" value="50000">
              </div>
              <div>
                <label class="gwv-label">Kode Kustom (kosong = otomatis)</label>
                <input type="text" id="gwvCode" class="gwv-ctrl" placeholder="cth: GW-VIP-01" style="text-transform:uppercase;">
              </div>
              <div>
                <label class="gwv-label">Jumlah Kode (Batch 1–25)</label>
                <input type="number" id="gwvCount" class="gwv-ctrl" min="1" max="25" value="1">
              </div>
              <div id="gwvMaxUsesWrap">
                <label class="gwv-label">Batas Pemakaian / Kode</label>
                <input type="number" id="gwvMaxUses" class="gwv-ctrl" min="1" value="1">
              </div>
              <div>
                <label class="gwv-label">Tanggal Kedaluwarsa (opsional)</label>
                <input type="date" id="gwvExpiry" class="gwv-ctrl">
              </div>
              <div>
                <label class="gwv-label">Label / Nama Penerima (opsional)</label>
                <input type="text" id="gwvRecipient" class="gwv-ctrl" placeholder="cth: Bpk. Budi / Influencer KBP">
              </div>
            </div>
            <div style="display:flex; justify-content:space-between; align-items:center; gap:10px; margin-top:12px; flex-wrap:wrap;">
              <span style="font-size:11px; color:#93a89c;">Tip: Gunakan Batch > 1 untuk mencetak banyak kode unik sekali pakai (anti-penyalahgunaan).</span>
              <button type="submit" class="gwv-btn-gold">+ Buat Voucher / Gift Card</button>
            </div>
          </form>

          <div class="gwv-filters">
            <div style="display:flex; gap:6px; flex-wrap:wrap;">
              <button type="button" class="gwv-pill active" data-vf="all" onclick="GreenwoodVouchers._setFilter('all', this)">Semua</button>
              <button type="button" class="gwv-pill" data-vf="ACTIVE" onclick="GreenwoodVouchers._setFilter('ACTIVE', this)">Aktif</button>
              <button type="button" class="gwv-pill" data-vf="gift_card" onclick="GreenwoodVouchers._setFilter('gift_card', this)">🎁 Gift Card</button>
              <button type="button" class="gwv-pill" data-vf="REDEEMED" onclick="GreenwoodVouchers._setFilter('REDEEMED', this)">Terpakai</button>
            </div>
            <div style="display:flex; gap:6px; flex-wrap:wrap;">
              <button type="button" class="gwv-btn-sm" onclick="GreenwoodVouchers._syncAndRender()">🔄 Sync Cloud</button>
              <button type="button" class="gwv-btn-sm" onclick="GreenwoodVouchers._exportCsv()">📥 Ekspor CSV</button>
            </div>
          </div>

          <div class="gwv-table-wrap">
            <table class="gwv-table">
              <thead>
                <tr>
                  <th>Kode</th>
                  <th>Tipe &amp; Benefit</th>
                  <th>Saldo / Pemakaian</th>
                  <th>Penerima / Kampanye</th>
                  <th>Kadaluarsa</th>
                  <th>Status</th>
                  <th style="text-align:right;">Aksi</th>
                </tr>
              </thead>
              <tbody id="gwvTableBody"></tbody>
            </table>
          </div>
        </div>
      </div>
    `;
    document.body.appendChild(wrap);
    modalMounted = true;
    _onTypeChange();
  }

  function _onTypeChange() {
    const t = document.getElementById('gwvType')?.value || 'free_service';
    const targetWrap = document.getElementById('gwvTargetWrap');
    const valWrap = document.getElementById('gwvValueWrap');
    const valLabel = document.getElementById('gwvValueLabel');
    const maxWrap = document.getElementById('gwvMaxUsesWrap');
    if (targetWrap) targetWrap.style.display = t === 'free_service' ? 'block' : 'none';
    if (valWrap) valWrap.style.display = t === 'free_service' ? 'none' : 'block';
    if (maxWrap) maxWrap.style.display = t === 'gift_card' ? 'none' : 'block';
    if (valLabel) {
      valLabel.textContent = t === 'percent_discount' ? 'Persentase Diskon (1–100%)' : (t === 'gift_card' ? 'Saldo Awal Gift Card (Rp)' : 'Nominal Potongan (Rp)');
    }
  }

  function _applyPreset(key) {
    const typeEl = document.getElementById('gwvType');
    const pkgEl = document.getElementById('gwvTargetPkg');
    const valEl = document.getElementById('gwvValue');
    const maxEl = document.getElementById('gwvMaxUses');
    const codeEl = document.getElementById('gwvCode');
    if (!typeEl) return;
    if (key === 'free_cut') {
      typeEl.value = 'free_service'; pkgEl.value = 'pkg-cut'; maxEl.value = '1'; codeEl.value = generateCode('GWCUT');
    } else if (key === 'free_shave') {
      typeEl.value = 'free_service'; pkgEl.value = 'pkg-shave-trim'; maxEl.value = '1'; codeEl.value = generateCode('GWSHV');
    } else if (key === 'gift_500k') {
      typeEl.value = 'gift_card'; valEl.value = '500000'; codeEl.value = generateCode('GIFT');
    } else if (key === 'disc_50k') {
      typeEl.value = 'fixed_discount'; valEl.value = '50000'; maxEl.value = '1'; codeEl.value = generateCode('GW50K');
    }
    _onTypeChange();
  }

  function _handleCreateSubmit(e) {
    e.preventDefault();
    const type = document.getElementById('gwvType').value;
    const targetPackageId = document.getElementById('gwvTargetPkg').value;
    const value = type === 'free_service'
      ? getServicePrice(targetPackageId, 240000)
      : Math.max(1, Number(document.getElementById('gwvValue').value) || 0);
    const code = document.getElementById('gwvCode').value.trim();
    const count = Math.max(1, Math.min(25, Number(document.getElementById('gwvCount').value) || 1));
    const maxUses = type === 'gift_card' ? 99 : Math.max(1, Number(document.getElementById('gwvMaxUses').value) || 1);
    const expiresAt = document.getElementById('gwvExpiry').value || '';
    const recipientName = document.getElementById('gwvRecipient').value.trim();

    const created = createBatchVouchers({
      type,
      targetPackageId,
      value,
      remainingBalance: type === 'gift_card' ? value : 0,
      code,
      count,
      maxUses,
      expiresAt,
      recipientName,
      prefix: type === 'gift_card' ? 'GIFT' : (type === 'free_service' ? 'GWFREE' : 'GW')
    });
    document.getElementById('gwvCode').value = '';
    document.getElementById('gwvCount').value = '1';
    renderManagerTable();
    alert(`✅ Berhasil membuat ${created.length} kode:\n${created.map(c => c.code).join(', ')}`);
  }

  function _setFilter(f, btn) {
    activeFilter = f;
    document.querySelectorAll('#gwvManagerModal .gwv-pill').forEach(p => p.classList.remove('active'));
    if (btn) btn.classList.add('active');
    renderManagerTable();
  }

  function renderManagerTable() {
    const tbody = document.getElementById('gwvTableBody');
    if (!tbody) return;
    const list = getAll().filter(v => {
      if (activeFilter === 'all') return true;
      if (activeFilter === 'gift_card') return v.type === 'gift_card';
      return v.status === activeFilter;
    });
    if (list.length === 0) {
      tbody.innerHTML = '<tr><td colspan="7" style="text-align:center; padding:22px; color:#93a89c;">Belum ada kode voucher atau gift card. Gunakan Template Cepat atau formulir di atas untuk membuat.</td></tr>';
      return;
    }
    tbody.innerHTML = list.map(v => {
      const safeCode = esc(v.code).replace(/'/g, "\\'");
      const usageText = v.type === 'gift_card'
        ? `<strong>${rupiah(v.remainingBalance)}</strong> / ${rupiah(v.value)}`
        : `${v.usedCount} / ${v.maxUses} pakai`;
      const typeTag = v.type === 'gift_card' ? '🎁 Gift Card'
        : (v.type === 'free_service' ? '✂️ Free Service'
          : (v.type === 'percent_discount' ? '💯 Diskon %' : '🏷️ Potongan Rp'));
      return `
        <tr>
          <td><code style="font-weight:700; color:#e5b95f; font-size:12.5px;">${esc(v.code)}</code></td>
          <td><strong>${esc(v.title)}</strong><div style="font-size:10.5px; color:#93a89c;">${typeTag}</div></td>
          <td>${usageText}</td>
          <td>${esc(v.recipientName || '-')}</td>
          <td>${esc(v.expiresAt || 'Tanpa batas')}</td>
          <td><span class="gwv-badge ${esc(v.status)}">${esc(v.status)}</span></td>
          <td style="text-align:right; white-space:nowrap;">
            <button type="button" class="gwv-btn-sm" style="color:#e5b95f; border-color:rgba(197,155,72,0.55);" onclick="GreenwoodVouchers._showQr('${safeCode}')">📱 QR</button>
            <button type="button" class="gwv-btn-sm" onclick="GreenwoodVouchers._copyCode('${safeCode}')">📋 Salin</button>
            <button type="button" class="gwv-btn-sm" style="color:#4ade80; border-color:rgba(37,211,102,0.45);" onclick="GreenwoodVouchers._shareWa('${safeCode}')">💬 WA</button>
            ${v.status === 'ACTIVE'
              ? `<button type="button" class="gwv-btn-sm" style="color:#fca5a5;" onclick="GreenwoodVouchers._toggleStatus('${safeCode}','DISABLED')">⛔ Nonaktif</button>`
              : `<button type="button" class="gwv-btn-sm" style="color:#7dd3fc;" onclick="GreenwoodVouchers._toggleStatus('${safeCode}','ACTIVE')">🔄 Aktifkan</button>`}
          </td>
        </tr>
      `;
    }).join('');
  }

  function _copyCode(code) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(code).catch(() => {});
    }
    alert(`Kode "${code}" disalin ke clipboard.`);
  }

  function _shareWa(code) {
    const v = findLocal(code);
    if (!v) return;
    const text = formatShareText(v);
    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank', 'noopener');
  }

  function _toggleStatus(code, next) {
    setStatus(code, next);
    renderManagerTable();
  }

  async function _syncAndRender() {
    await syncFromCloud();
    renderManagerTable();
  }

  function _exportCsv() {
    const list = getAll();
    const rows = [['Kode', 'Tipe', 'Benefit', 'Nilai', 'Sisa Saldo', 'Dipakai', 'Batas Pakai', 'Penerima', 'Kadaluarsa', 'Status']];
    list.forEach(v => {
      rows.push([v.code, v.type, v.title, v.value, v.remainingBalance, v.usedCount, v.maxUses, v.recipientName, v.expiresAt, v.status]);
    });
    const csv = '\ufeff' + rows.map(r => r.map(x => `"${String(x === null || x === undefined ? '' : x).replace(/\r?\n/g, ' ').replace(/"/g, '""')}"`).join(',')).join('\r\n') + '\r\n';
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `greenwood-vouchers-${todayDateKey()}.csv`;
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => { try { URL.revokeObjectURL(url); } catch (e) {} }, 2000);
  }

  function openManagerModal() {
    ensureManagerMounted();
    renderManagerTable();
    document.getElementById('gwvManagerModal').style.display = 'flex';
    syncFromCloud().then(() => renderManagerTable());
  }

  function closeManagerModal() {
    const m = document.getElementById('gwvManagerModal');
    if (m) m.style.display = 'none';
  }

  function _closeManagerModalLegacyPlaceholder() {}

  let _activeQrVoucher = null;
  let _qrScanStream = null;
  let _qrScanRaf = null;
  let _qrScanCallback = null;

  function _makeQrDataUrl(text, cellSize) {
    if (typeof qrcode !== 'function') return '';
    try {
      const qr = qrcode(0, 'M');
      qr.addData(text);
      qr.make();
      return qr.createDataURL(cellSize || 6, 8);
    } catch (e) {
      return '';
    }
  }

  function _ensureQrModalMounted() {
    if (document.getElementById('gwvQrModal')) return;
    const wrap = document.createElement('div');
    wrap.id = 'gwvQrModal';
    wrap.style.cssText = 'display:none; position:fixed; inset:0; z-index:10050; background:rgba(3,10,7,0.86); align-items:center; justify-content:center; padding:18px; backdrop-filter:blur(4px);';
    wrap.innerHTML = `
      <div style="width:100%; max-width:380px; background:linear-gradient(160deg,#0c2117,#143324); border:1.5px solid #c5a059; border-radius:16px; padding:22px 20px; color:#f4f0e6; text-align:center; box-shadow:0 24px 60px rgba(0,0,0,0.65); position:relative;">
        <button type="button" onclick="GreenwoodVouchers._closeQrModal()" style="position:absolute; top:12px; right:14px; background:none; border:none; color:#c8d5ce; font-size:22px; cursor:pointer;" aria-label="Tutup">&times;</button>
        <img src="assets/greenwood_monogram_official.png" alt="Greenwood" style="height:36px; margin-bottom:6px;">
        <div id="gwvQrKind" style="font-size:10px; letter-spacing:2px; text-transform:uppercase; color:#e5b95f; font-weight:800;">VOUCHER RESMI</div>
        <div id="gwvQrTitle" style="font-family:Georgia,serif; font-size:19px; font-weight:700; color:#fff; margin-top:4px;"></div>
        <div id="gwvQrMeta" style="font-size:12px; color:#b8ccc1; margin-top:3px;"></div>
        <div style="display:inline-block; background:#ffffff; padding:12px; border-radius:12px; margin:14px auto; border:2px solid #c5a059;">
          <img id="gwvQrImg" src="" alt="QR Code Voucher" style="width:200px; height:200px; display:block; image-rendering:pixelated;">
        </div>
        <div style="font-size:11px; color:#9db5a8; text-transform:uppercase; letter-spacing:1px;">Kode Manual (Cadangan)</div>
        <div id="gwvQrCodeText" style="font-family:ui-monospace,Menlo,monospace; font-size:19px; font-weight:800; color:#f3d284; letter-spacing:1.4px; margin:2px 0 14px;"></div>
        <div style="display:grid; grid-template-columns:1fr 1fr; gap:8px; margin-bottom:8px;">
          <button type="button" onclick="GreenwoodVouchers._downloadQrPng()" style="padding:10px 12px; border-radius:8px; border:none; background:linear-gradient(135deg,#d6b064,#b88e3e); color:#0b1c13; font-weight:800; font-size:12.5px; cursor:pointer;">⬇️ Simpan PNG</button>
          <button type="button" onclick="GreenwoodVouchers._printQrCard()" style="padding:10px 12px; border-radius:8px; border:1px solid #c5a059; background:rgba(197,160,89,0.14); color:#f3d284; font-weight:700; font-size:12.5px; cursor:pointer;">🖨️ Cetak Kartu</button>
        </div>
        <div style="display:grid; grid-template-columns:1fr 1fr; gap:8px;">
          <button type="button" onclick="GreenwoodVouchers._copyActiveQrLink()" style="padding:8px 10px; border-radius:8px; border:1px solid rgba(255,255,255,0.2); background:rgba(255,255,255,0.05); color:#e6eee9; font-weight:600; font-size:11.5px; cursor:pointer;">🔗 Salin Link Booking</button>
          <button type="button" onclick="GreenwoodVouchers._shareActiveQrWa()" style="padding:8px 10px; border-radius:8px; border:1px solid rgba(37,211,102,0.45); background:rgba(37,211,102,0.12); color:#4ade80; font-weight:700; font-size:11.5px; cursor:pointer;">💬 Kirim WA</button>
        </div>
        <div style="font-size:10.5px; color:#8ea699; margin-top:10px;">Scan QR dengan kamera HP untuk booking otomatis, atau scan di Kasir POS.</div>
      </div>
    `;
    wrap.addEventListener('click', (e) => { if (e.target === wrap) _closeQrModal(); });
    document.body.appendChild(wrap);
  }

  function _showQr(code) {
    const v = findLocal(code);
    if (!v) return;
    _activeQrVoucher = v;
    _ensureQrModalMounted();
    const url = buildBookingUrl(v.code);
    const qrSrc = _makeQrDataUrl(url, 6);
    const isGift = v.type === 'gift_card';
    document.getElementById('gwvQrKind').textContent = isGift ? 'GIFT CARD EKSKLUSIF' : 'VOUCHER RESMI GREENWOOD';
    document.getElementById('gwvQrTitle').textContent = isGift ? `Saldo ${rupiah(v.remainingBalance || v.value)}` : v.title;
    const parts = [];
    if (v.recipientName) parts.push(`Untuk: ${v.recipientName}`);
    parts.push(v.expiresAt ? `Berlaku s/d ${v.expiresAt}` : 'Tanpa batas waktu');
    document.getElementById('gwvQrMeta').textContent = parts.join(' • ');
    document.getElementById('gwvQrCodeText').textContent = v.code;
    const imgEl = document.getElementById('gwvQrImg');
    if (imgEl) imgEl.src = qrSrc;
    document.getElementById('gwvQrModal').style.display = 'flex';
  }

  function _closeQrModal() {
    const m = document.getElementById('gwvQrModal');
    if (m) m.style.display = 'none';
  }

  function _copyActiveQrLink() {
    if (!_activeQrVoucher) return;
    const url = buildBookingUrl(_activeQrVoucher.code);
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(url).catch(() => {});
    }
    alert(`Link booking otomatis disalin:\n${url}`);
  }

  function _shareActiveQrWa() {
    if (!_activeQrVoucher) return;
    _shareWa(_activeQrVoucher.code);
  }

  function _drawRoundedRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }

  function _downloadQrPng() {
    const v = _activeQrVoucher;
    if (!v) return;
    const url = buildBookingUrl(v.code);
    const qrSrc = _makeQrDataUrl(url, 8);
    if (!qrSrc) { alert('Generator QR belum termuat.'); return; }
    const canvas = document.createElement('canvas');
    canvas.width = 720;
    canvas.height = 960;
    const ctx = canvas.getContext('2d');

    const grad = ctx.createLinearGradient(0, 0, 720, 960);
    grad.addColorStop(0, '#0a1d14');
    grad.addColorStop(1, '#153827');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 720, 960);

    _drawRoundedRect(ctx, 28, 28, 664, 904, 24);
    ctx.strokeStyle = '#c5a059';
    ctx.lineWidth = 4;
    ctx.stroke();

    const finishRender = (logoImg, qrImg) => {
      if (logoImg) {
        const lh = 64;
        const lw = logoImg.width * (lh / logoImg.height);
        ctx.drawImage(logoImg, (720 - lw) / 2, 64, lw, lh);
      }
      ctx.textAlign = 'center';
      ctx.fillStyle = '#e5b95f';
      ctx.font = 'bold 18px Helvetica, Arial, sans-serif';
      ctx.fillText(v.type === 'gift_card' ? 'GIFT CARD EKSKLUSIF' : 'VOUCHER RESMI GREENWOOD BARBERS', 360, 166);

      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 40px Georgia, serif';
      const titleText = v.type === 'gift_card' ? `Saldo ${rupiah(v.remainingBalance || v.value)}` : v.title;
      ctx.fillText(titleText, 360, 224, 600);

      ctx.fillStyle = '#c3d5ca';
      ctx.font = '22px Helvetica, Arial, sans-serif';
      const metaParts = [];
      if (v.recipientName) metaParts.push(`Untuk: ${v.recipientName}`);
      metaParts.push(v.expiresAt ? `Berlaku s/d ${v.expiresAt}` : 'Tanpa batas waktu');
      ctx.fillText(metaParts.join('  •  '), 360, 266, 600);

      _drawRoundedRect(ctx, 180, 310, 360, 360, 22);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      ctx.strokeStyle = '#c5a059';
      ctx.lineWidth = 5;
      ctx.stroke();
      ctx.drawImage(qrImg, 204, 334, 312, 312);

      ctx.fillStyle = '#9bb3a5';
      ctx.font = 'bold 17px Helvetica, Arial, sans-serif';
      ctx.fillText('KODE MANUAL (CADANGAN)', 360, 722);

      ctx.fillStyle = '#f3d284';
      ctx.font = 'bold 44px Menlo, Consolas, monospace';
      ctx.fillText(v.code, 360, 774, 600);

      ctx.fillStyle = '#d8e3dd';
      ctx.font = '20px Helvetica, Arial, sans-serif';
      ctx.fillText('Scan QR untuk booking online otomatis atau tunjukkan di Kasir POS.', 360, 836, 620);

      ctx.fillStyle = '#9bb3a5';
      ctx.font = '17px Helvetica, Arial, sans-serif';
      ctx.fillText('Ruko PancaTengah, Jl. Parahyangan No. 87, Kota Baru Parahyangan • greenwood.id', 360, 882, 630);

      const a = document.createElement('a');
      a.download = `Voucher_Greenwood_${v.code}.png`;
      a.href = canvas.toDataURL('image/png');
      a.click();
    };

    const qrImg = new Image();
    qrImg.onload = () => {
      const logoImg = new Image();
      logoImg.onload = () => finishRender(logoImg, qrImg);
      logoImg.onerror = () => finishRender(null, qrImg);
      logoImg.src = 'assets/greenwood_monogram_official.png';
    };
    qrImg.src = qrSrc;
  }

  function _printQrCard() {
    const v = _activeQrVoucher;
    if (!v) return;
    const url = buildBookingUrl(v.code);
    const qrSrc = _makeQrDataUrl(url, 6);
    const isGift = v.type === 'gift_card';
    const titleText = isGift ? `Saldo ${rupiah(v.remainingBalance || v.value)}` : v.title;
    const win = window.open('', '_blank', 'width=480,height=640');
    if (!win) { alert('Pop-up diblokir browser. Izinkan pop-up untuk mencetak kartu voucher.'); return; }
    win.document.write(`<!DOCTYPE html><html lang="id"><head><meta charset="UTF-8"><title>Voucher ${esc(v.code)}</title><style>body{font-family:-apple-system,Arial,sans-serif;display:flex;justify-content:center;padding:24px;background:#fff;margin:0;}.card{width:340px;border:3px solid #163726;border-radius:14px;padding:22px;text-align:center;}.k{font-size:10px;letter-spacing:2px;color:#8c6a24;font-weight:800;text-transform:uppercase;}.t{font-family:Georgia,serif;font-size:21px;font-weight:700;color:#102a1d;margin:6px 0 3px;}.m{font-size:12px;color:#4a5c53;margin-bottom:14px;}.qr{width:200px;height:200px;border:1px solid #d5dfd9;padding:8px;border-radius:10px;}.c{font-family:Menlo,monospace;font-size:20px;font-weight:800;color:#102a1d;margin:10px 0 8px;letter-spacing:1.2px;}.f{font-size:10.5px;color:#5c6b63;line-height:1.4;}@media print{body{padding:0;}}</style></head><body><div class="card"><div class="k">${isGift ? 'GIFT CARD EKSKLUSIF' : 'VOUCHER RESMI GREENWOOD BARBERS'}</div><div class="t">${esc(titleText)}</div><div class="m">${v.recipientName ? 'Untuk: ' + esc(v.recipientName) + ' • ' : ''}${v.expiresAt ? 'Berlaku s/d ' + esc(v.expiresAt) : 'Tanpa batas waktu'}</div><img class="qr" src="${qrSrc}" alt="QR"><div class="c">${esc(v.code)}</div><div class="f">Scan QR untuk booking online otomatis<br>atau tunjukkan ke Kasir POS.<br><strong>Ruko PancaTengah, Jl. Parahyangan No. 87</strong></div></div><script>window.onload=function(){window.print();};<\/script></body></html>`);
    win.document.close();
  }

  function _stopQrScanner() {
    if (_qrScanRaf) { cancelAnimationFrame(_qrScanRaf); _qrScanRaf = null; }
    if (_qrScanStream) {
      try { _qrScanStream.getTracks().forEach(t => t.stop()); } catch (e) {}
      _qrScanStream = null;
    }
  }

  function _closeQrScanner() {
    _stopQrScanner();
    const m = document.getElementById('gwvQrScanModal');
    if (m) m.style.display = 'none';
  }

  function _handleScannedValue(raw) {
    const code = extractVoucherCode(raw);
    if (!code) return;
    const cb = _qrScanCallback;
    _closeQrScanner();
    if (typeof cb === 'function') cb(code);
  }

  function openQrScanner(onCode) {
    _qrScanCallback = onCode;
    let m = document.getElementById('gwvQrScanModal');
    if (!m) {
      m = document.createElement('div');
      m.id = 'gwvQrScanModal';
      m.style.cssText = 'display:none; position:fixed; inset:0; z-index:10060; background:rgba(3,10,7,0.88); align-items:center; justify-content:center; padding:18px;';
      m.innerHTML = `
        <div style="width:100%; max-width:380px; background:#0d2218; border:1.5px solid #c5a059; border-radius:14px; padding:18px; color:#f4f0e6; text-align:center; position:relative;">
          <button type="button" onclick="GreenwoodVouchers._closeQrScanner()" style="position:absolute; top:10px; right:12px; background:none; border:none; color:#c8d5ce; font-size:22px; cursor:pointer;" aria-label="Tutup">&times;</button>
          <div style="font-weight:800; color:#e5b95f; font-size:15px; margin-bottom:4px;">📷 Scan QR Voucher / Gift Card</div>
          <div id="gwvQrScanMsg" style="font-size:11.5px; color:#b8ccc1; margin-bottom:10px;">Arahkan kamera ke QR Code voucher tamu...</div>
          <video id="gwvQrScanVideo" autoplay playsinline muted style="width:100%; max-height:240px; border-radius:10px; background:#050f0a; object-fit:cover;"></video>
          <div style="margin-top:10px; display:flex; gap:6px; justify-content:center;">
            <label style="padding:7px 12px; border-radius:7px; border:1px solid #c5a059; color:#f3d284; font-size:11.5px; font-weight:700; cursor:pointer;">
              🖼️ Pilih Foto QR
              <input type="file" id="gwvQrScanFile" accept="image/*" style="display:none;">
            </label>
            <button type="button" onclick="GreenwoodVouchers._closeQrScanner()" style="padding:7px 12px; border-radius:7px; border:1px solid rgba(255,255,255,0.2); background:rgba(255,255,255,0.06); color:#e6eee9; font-size:11.5px; cursor:pointer;">Tutup</button>
          </div>
          <div style="font-size:10.5px; color:#8ea699; margin-top:8px;">Anda juga tetap bisa mengetik kode manual atau memakai USB QR Scanner di kolom kode.</div>
        </div>
      `;
      m.addEventListener('click', (e) => { if (e.target === m) _closeQrScanner(); });
      document.body.appendChild(m);
      const fileInp = m.querySelector('#gwvQrScanFile');
      fileInp.addEventListener('change', async (ev) => {
        const file = ev.target.files && ev.target.files[0];
        ev.target.value = '';
        if (!file) return;
        const msgEl = document.getElementById('gwvQrScanMsg');
        if (!('BarcodeDetector' in window)) {
          if (msgEl) msgEl.textContent = 'Browser ini belum mendukung baca QR dari foto. Silakan ketik kode manual di bawah QR.';
          return;
        }
        try {
          const det = new window.BarcodeDetector({ formats: ['qr_code'] });
          const bmp = await createImageBitmap(file);
          const found = await det.detect(bmp);
          if (found && found[0] && found[0].rawValue) _handleScannedValue(found[0].rawValue);
          else if (msgEl) msgEl.textContent = 'QR tidak terdeteksi di foto. Coba foto lebih dekat/jelas atau ketik kode manual.';
        } catch (err) {
          if (msgEl) msgEl.textContent = 'Gagal membaca gambar QR. Silakan ketik kode manual.';
        }
      });
    }
    m.style.display = 'flex';
    const msgEl = document.getElementById('gwvQrScanMsg');
    const vid = document.getElementById('gwvQrScanVideo');
    if (!('BarcodeDetector' in window)) {
      if (msgEl) msgEl.textContent = 'Browser ini belum mendukung scan kamera otomatis (gunakan Chrome/Android, USB scanner, atau ketik kode manual).';
      if (vid) vid.style.display = 'none';
      return;
    }
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      if (msgEl) msgEl.textContent = 'Kamera tidak tersedia. Gunakan "Pilih Foto QR" atau ketik kode manual.';
      if (vid) vid.style.display = 'none';
      return;
    }
    if (vid) vid.style.display = 'block';
    if (msgEl) msgEl.textContent = 'Arahkan kamera ke QR Code voucher tamu...';
    navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } })
      .then(stream => {
        _qrScanStream = stream;
        vid.srcObject = stream;
        const det = new window.BarcodeDetector({ formats: ['qr_code'] });
        const tick = async () => {
          if (!_qrScanStream) return;
          try {
            if (vid.readyState >= 2) {
              const codes = await det.detect(vid);
              if (codes && codes[0] && codes[0].rawValue) {
                _handleScannedValue(codes[0].rawValue);
                return;
              }
            }
          } catch (e) {}
          _qrScanRaf = requestAnimationFrame(tick);
        };
        _qrScanRaf = requestAnimationFrame(tick);
      })
      .catch(() => {
        if (msgEl) msgEl.textContent = 'Izin kamera ditolak. Gunakan "Pilih Foto QR" atau ketik kode manual.';
      });
  }

  global.GreenwoodVouchers = {
    STORAGE_KEY,
    SERVICE_CATALOG,
    normalizeCode,
    buildBookingUrl,
    extractVoucherCode,
    getAll,
    findLocal,
    saveVoucher,
    createBatchVouchers,
    syncFromCloud,
    calculateBenefit,
    validateCode,
    reserveForBooking,
    redeemVoucher,
    setStatus,
    parseVoucherFromBooking,
    stripVoucherTag,
    formatShareText,
    openManagerModal,
    closeManagerModal,
    openQrScanner,
    _showQr,
    _closeQrModal,
    _downloadQrPng,
    _printQrCard,
    _copyActiveQrLink,
    _shareActiveQrWa,
    _closeQrScanner,
    _onTypeChange,
    _applyPreset,
    _handleCreateSubmit,
    _setFilter,
    _copyCode,
    _shareWa,
    _toggleStatus,
    _syncAndRender,
    _exportCsv
  };
})(window);
