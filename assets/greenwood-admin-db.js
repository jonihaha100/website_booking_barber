/**
 * Greenwood Barbers: POS, CRM and Management Database Engine
 * Acuan: Minutes App & Luxury Barbershop Workflow
 * 
 * Modul Didukung:
 * - Modul D: CRM & Profil Pelanggan (Internal Notes, Riwayat Kunjungan, Filter Last Visit, Birthday, Tag Pasif)
 * - Modul B: Point of Sale (POS Kasir Cepat, Pembayaran Manual, Tip, Diskon, Nota Digital)
 * - Modul C: Manajemen Staf & Komisi Akuntan (Shift, Absensi Clock-in/out, Perhitungan Komisi)
 * - Modul G & H: Laporan Analitik, Retensi, Export CSV/Excel, RBAC, Multi-cabang branch_id
 * - Modul A: Google API Sandbox & Testing Environment
 */

(function (window) {
  'use strict';

  const DB_PREFIX = 'greenwood_pos_crm_';
  const KEYS = {
    CUSTOMERS: DB_PREFIX + 'customers_v2',
    CUSTOMERS_LEGACY: DB_PREFIX + 'customers_v1',
    TRANSACTIONS: DB_PREFIX + 'transactions_v1',
    STAFF: DB_PREFIX + 'staff_v1',
    ATTENDANCE: DB_PREFIX + 'attendance_v1',
    LOGS: DB_PREFIX + 'activity_logs_v1',
    CONFIG: DB_PREFIX + 'system_config_v1',
    SANDBOX: DB_PREFIX + 'sandbox_state_v1',
    ROLES: DB_PREFIX + 'role_permissions_v3',
    ROLE_PINS: DB_PREFIX + 'role_pins_v1',
    BARBER_PINS: DB_PREFIX + 'barber_pins_v1',
    INVENTORY: DB_PREFIX + 'inventory_v1',
    SHIFTS: DB_PREFIX + 'shifts_v1',
    ACTIVE_SHIFT: DB_PREFIX + 'active_shift_v1',
    ACCOUNTS: DB_PREFIX + 'accounts_v1',
    ACTIVE_ACCOUNT_SESSION: 'greenwood_active_account_v1',
    PG_TRANSACTIONS: DB_PREFIX + 'pg_transactions_v1',
    OPEN_BILLS: DB_PREFIX + 'open_bills_v1',
    PREP_BOARD: DB_PREFIX + 'prep_board_v1',
    INCIDENTS: DB_PREFIX + 'incidents_v1',
    SHIFT_EVENTS: DB_PREFIX + 'shift_events_v1',
    SHIFT_ROTATION: DB_PREFIX + 'shift_rotation_v1'
  };

  // Synchronous pure-JS SHA-256 (per-username salted PIN hashing; works identically on HTTP & HTTPS)
  function sha256Hex(ascii) {
    function rightRotate(value, amount) {
      return (value >>> amount) | (value << (32 - amount));
    }
    const maxWord = Math.pow(2, 32);
    const words = [];
    const utf8 = unescape(encodeURIComponent(String(ascii)));
    const bitLen = utf8.length * 8;
    let hash = sha256Hex._h || [];
    const k = sha256Hex._k || [];
    let primeCounter = k.length;
    const isComposite = {};
    for (let candidate = 2; primeCounter < 64; candidate++) {
      if (!isComposite[candidate]) {
        for (let i = 0; i < 313; i += candidate) isComposite[i] = candidate;
        hash[primeCounter] = (Math.pow(candidate, 0.5) * maxWord) | 0;
        k[primeCounter++] = (Math.pow(candidate, 1 / 3) * maxWord) | 0;
      }
    }
    sha256Hex._h = hash.slice(0, 8);
    sha256Hex._k = k;
    hash = sha256Hex._h.slice(0);
    const padded = utf8 + '\x80';
    for (let i = 0; i < padded.length; i++) {
      words[i >> 2] |= padded.charCodeAt(i) << ((3 - i) % 4) * 8;
    }
    const totalWords = (((padded.length + 8) >> 6) + 1) * 16;
    while (words.length < totalWords) words.push(0);
    words[words.length - 2] = Math.floor(bitLen / maxWord);
    words[words.length - 1] = bitLen | 0;
    for (let j = 0; j < words.length;) {
      const w = words.slice(j, j += 16);
      const oldHash = hash.slice(0);
      for (let i = 0; i < 64; i++) {
        const w15 = w[i - 15], w2 = w[i - 2];
        const a = hash[0], e = hash[4];
        const temp1 = hash[7]
          + (rightRotate(e, 6) ^ rightRotate(e, 11) ^ rightRotate(e, 25))
          + ((e & hash[5]) ^ ((~e) & hash[6]))
          + k[i]
          + (w[i] = (i < 16) ? w[i] : (
            w[i - 16]
            + (rightRotate(w15, 7) ^ rightRotate(w15, 18) ^ (w15 >>> 3))
            + w[i - 7]
            + (rightRotate(w2, 17) ^ rightRotate(w2, 19) ^ (w2 >>> 10))
          ) | 0);
        const temp2 = (rightRotate(a, 2) ^ rightRotate(a, 13) ^ rightRotate(a, 22))
          + ((a & hash[1]) ^ (a & hash[2]) ^ (hash[1] & hash[2]));
        hash = [(temp1 + temp2) | 0].concat(hash);
        hash[4] = (hash[4] + temp1) | 0;
        hash.length = 8;
      }
      for (let i = 0; i < 8; i++) hash[i] = (hash[i] + oldHash[i]) | 0;
    }
    let result = '';
    for (let i = 0; i < 8; i++) {
      for (let j = 3; j + 1; j--) {
        const b = (hash[i] >> (j * 8)) & 255;
        result += (b < 16 ? '0' : '') + b.toString(16);
      }
    }
    return result;
  }

  function hashAccountPin(username, pin) {
    const u = String(username || '').trim().toLowerCase();
    const p = String(pin || '').trim();
    return sha256Hex(`gw_ledger_v1:${u}:${p}`);
  }

  const AUTH_TOKEN_KEY = 'greenwood_auth_token';
  const DEFAULT_SECURITY_API_BASE = 'https://website-booking-barber.vercel.app';

  function getSecurityApiBaseUrl() {
    if (typeof window !== 'undefined' && window.GREENWOOD_CONFIG && window.GREENWOOD_CONFIG.brand && window.GREENWOOD_CONFIG.brand.apiBaseUrl) {
      return String(window.GREENWOOD_CONFIG.brand.apiBaseUrl).replace(/\/+$/, '');
    }
    return DEFAULT_SECURITY_API_BASE;
  }

  function getSessionAuthToken() {
    try { return (typeof sessionStorage !== 'undefined') ? (sessionStorage.getItem(AUTH_TOKEN_KEY) || '') : ''; } catch (e) { return ''; }
  }

  function buildAuthHeaders(extra) {
    const h = Object.assign({}, extra || {});
    const tok = getSessionAuthToken();
    if (tok) h['Authorization'] = `Bearer ${tok}`;
    return h;
  }

  // Metadata roster saja — ZERO PIN / ZERO pinHash di kode publik! Semua verifikasi PIN dilakukan di server Vercel (/api/auth-login).
  function buildDefaultAccounts() {
    const nowIso = new Date().toISOString();
    const defs = [
      { username: 'owner', displayName: 'Owner', jobTitle: 'Owner (Super Admin)', role: 'Owner', shiftLabel: 'Akses Penuh', barberId: '', chair: '-', active: true },
      { username: 'manager', displayName: 'Store Manager', jobTitle: 'Store Manager', role: 'Manager', shiftLabel: 'Operasional Penuh', barberId: '', chair: '-', active: true },
      { username: 'kasir1', displayName: 'Nifsi', jobTitle: 'Kasir Shift 1', role: 'Cashier', shiftLabel: 'Bergilir Mingguan', barberId: '', chair: 'Meja Kasir', active: true },
      { username: 'kasir2', displayName: 'Asha', jobTitle: 'Kasir Shift 2', role: 'Cashier', shiftLabel: 'Bergilir Mingguan', barberId: '', chair: 'Meja Kasir', active: true },
      { username: 'bellboy', displayName: 'Pirman', jobTitle: 'Bellboy / Prep Board', role: 'Bellboy', shiftLabel: '10:30 - 20:00', barberId: '', chair: 'Prep Station', active: true },
      { username: 'barber1', displayName: 'Aden', jobTitle: 'Barber 1', role: 'Barber', shiftLabel: '09:30 - 20:00', barberId: 'barber-aden', chair: 'Kursi #1', active: true },
      { username: 'barber2', displayName: 'Ardi', jobTitle: 'Barber 2', role: 'Barber', shiftLabel: '09:30 - 20:00', barberId: 'barber-ardi', chair: 'Kursi #2', active: true },
      { username: 'barber3', displayName: 'Dio', jobTitle: 'Barber 3', role: 'Barber', shiftLabel: '09:30 - 20:00', barberId: 'barber-dio', chair: 'Kursi #3', active: true },
      { username: 'barber4', displayName: 'Ridwan', jobTitle: 'Barber 4', role: 'Barber', shiftLabel: '09:30 - 20:00', barberId: 'barber-ridwan', chair: 'Kursi #4', active: true }
    ];
    return defs.map(d => ({
      username: d.username,
      displayName: d.displayName,
      jobTitle: d.jobTitle,
      role: d.role,
      shiftLabel: d.shiftLabel,
      barberId: d.barberId,
      chair: d.chair,
      pinHash: '',
      active: d.active !== false,
      updatedAt: nowIso,
      updatedBy: 'system'
    }));
  }

  function getDbCloudWebhookUrl() {
    return `${getSecurityApiBaseUrl()}/api/admin-proxy`;
  }

  const DEFAULT_ROLE_PINS = { Owner: "", Manager: "", Cashier: "", Barber: "" };
  const DEFAULT_BARBER_PINS = {};

  const DEFAULT_BRANCH_ID = 'kbp-main'; // Kota Baru Parahyangan Main Branch

  // Initial Seed Inventory for Grooming Apothecary Products (Stock & Thresholds)
  const SEED_INVENTORY = [
    { id: "prd-shave-cream", name: "Mayfair Sandalwood Shaving Cream", category: "Apothecary", stock: 24, minStockAlert: 5, unit: "tub", price: 220000 },
    { id: "prd-pre-shave", name: "Botanical Pre-Shave Glaze Oil", category: "Apothecary", stock: 18, minStockAlert: 4, unit: "dropper", price: 175000 },
    { id: "prd-brush", name: "Silvertip Badger Shaving Brush", category: "Tools", stock: 8, minStockAlert: 2, unit: "pcs", price: 350000 },
    { id: "prd-balm", name: "Post-Shave Soothing Relief Balm", category: "Apothecary", stock: 15, minStockAlert: 3, unit: "jar", price: 185000 },
    { id: "prd-tonic", name: "Botanical Scalp Tonic", category: "Apothecary", stock: 20, minStockAlert: 5, unit: "dropper", price: 195000 },
    { id: "prd-pomade", name: "Classic Matte Dressing Pomade", category: "Styling", stock: 30, minStockAlert: 6, unit: "jar", price: 160000 }
  ];

  // Production clean-slate mode: zero dummy customer profiles (populated automatically from real bookings & POS)
  const SEED_CUSTOMERS = [];

  const SEED_STAFF = [
    {
      id: "barber-aden",
      username: "barber1",
      name: "Aden",
      role: "Barber",
      phone: "085287523299",
      serviceCommissionRate: 10,
      productCommissionRate: 0,
      shift: "09:30 - 20:00",
      offDays: ["Tuesday"],
      isClockedIn: false,
      clockInTime: null,
      lastClockOutTime: null,
      branch_id: DEFAULT_BRANCH_ID
    },
    {
      id: "barber-ardi",
      username: "barber2",
      name: "Ardi",
      role: "Barber",
      phone: "085287523299",
      serviceCommissionRate: 10,
      productCommissionRate: 0,
      shift: "09:30 - 20:00",
      offDays: ["Tuesday"],
      isClockedIn: false,
      clockInTime: null,
      lastClockOutTime: null,
      branch_id: DEFAULT_BRANCH_ID
    },
    {
      id: "barber-dio",
      username: "barber3",
      name: "Dio",
      role: "Barber",
      phone: "085287523299",
      serviceCommissionRate: 10,
      productCommissionRate: 0,
      shift: "09:30 - 20:00",
      offDays: ["Tuesday"],
      isClockedIn: false,
      clockInTime: null,
      lastClockOutTime: null,
      branch_id: DEFAULT_BRANCH_ID
    },
    {
      id: "barber-ridwan",
      username: "barber4",
      name: "Ridwan",
      role: "Barber",
      phone: "085287523299",
      serviceCommissionRate: 10,
      productCommissionRate: 0,
      shift: "09:30 - 20:00",
      offDays: ["Tuesday"],
      isClockedIn: false,
      clockInTime: null,
      lastClockOutTime: null,
      branch_id: DEFAULT_BRANCH_ID
    }
  ];

  // Production clean-slate mode: zero dummy POS transactions
  const SEED_TRANSACTIONS = [];
  // Role permissions matrix (Zoho and Minutes App RBAC model)
  const DEFAULT_ROLE_PERMISSIONS = {
    Owner: {
      id: "Owner",
      name: "Owner",
      badge: "Super Admin",
      title: "Owner (Pemilik Toko)",
      subtitle: "Akses Penuh Tanpa Batas (Super Admin)",
      description: "Memiliki wewenang tertinggi untuk seluruh data omzet finansial, audit trail, resep pangkas kartu tamu, pengaturan peran dan ekspor CSV akuntan.",
      isSuperAdmin: true,
      permissions: {
        pos_view: true,
        pos_create: true,
        pos_discount: true,
        pos_tip: true,
        pos_void: true,
        pos_inventory: true,
        pos_shift: true,
        crm_view: true,
        crm_notes: true,
        crm_phone: true,
        crm_create: true,
        crm_export: true,
        booking_view: true,
        booking_create: true,
        booking_edit: true,
        booking_cancel: true,
        staff_clockin: true,
        staff_comm_self: true,
        staff_comm_all: true,
        staff_comm_export: true,
        analytics_view: true,
        analytics_export: true,
        settings_sandbox: true,
        settings_passkey: true,
        settings_roles: true,
        // Client Spec: Guest Card & UU PDP Access
        guest_card_view: true,
        guest_card_photo_upload: true,
        guest_card_photo_delete: true,
        guest_card_hospitality_edit: true,
        guest_card_rapport_add: true,
        guest_card_personal_notes: true,
        guest_card_manager_notes: true,
        team_gainshare_view: true
      }
    },
    Manager: {
      id: "Manager",
      name: "Manager",
      badge: "Store Manager",
      title: "👔 Store Manager (Kepala Toko)",
      subtitle: "Operasional Kasir, Staf & Komisi",
      description: "Mengawasi operasional harian kasir, menyetujui diskon & void transaksi, kartu tamu, kelola jadwal shift absensi, serta rekap komisi akuntan.",
      isSuperAdmin: false,
      permissions: {
        pos_view: true,
        pos_create: true,
        pos_discount: true,
        pos_tip: true,
        pos_void: true,
        pos_inventory: true,
        pos_shift: true,
        crm_view: true,
        crm_notes: true,
        crm_phone: true,
        crm_create: true,
        crm_export: false, // Client spec: Reports only (no CSV export)
        booking_view: true,
        booking_create: true,
        booking_edit: true,
        booking_cancel: true,
        staff_clockin: true,
        staff_comm_self: true,
        staff_comm_all: true,
        staff_comm_export: true,
        analytics_view: true,
        analytics_export: false, // Client spec: Reports only
        settings_sandbox: true,
        settings_passkey: false,
        settings_roles: false,
        // Client Spec: Guest Card & UU PDP Access
        guest_card_view: true,
        guest_card_photo_upload: true,
        guest_card_photo_delete: true, // logged
        guest_card_hospitality_edit: true,
        guest_card_rapport_add: true,
        guest_card_personal_notes: true, // audit only, logged
        guest_card_manager_notes: true,
        team_gainshare_view: true
      }
    },
    Cashier: {
      id: "Cashier",
      name: "Cashier",
      badge: "Front Desk",
      title: "💳 Kasir (Front of House)",
      subtitle: "POS Kasir, Order & Kartu Tamu",
      description: "Operasional meja depan: melayani checkout POS, jadwal reservasi semua kursi, buka kartu tamu & hospitalitas minuman, dan rebooking tamu.",
      isSuperAdmin: false,
      permissions: {
        pos_view: true,
        pos_create: true,
        pos_discount: false,
        pos_tip: true,
        pos_void: false,
        pos_inventory: false,
        pos_shift: true,
        crm_view: true, // Client spec: Cashier sees Guest Cards (all chairs)
        crm_notes: true,
        crm_phone: true, // Client spec: Cashier can view phone for contact
        crm_create: true,
        crm_export: false,
        booking_view: true, // All chairs
        booking_create: true,
        booking_edit: true,
        booking_cancel: false,
        staff_clockin: true,
        staff_comm_self: false,
        staff_comm_all: false,
        staff_comm_export: false,
        analytics_view: false,
        analytics_export: false,
        settings_sandbox: false,
        settings_passkey: false,
        settings_roles: false,
        // Client Spec: Guest Card & UU PDP Access
        guest_card_view: true, // All chairs
        guest_card_photo_upload: false, // Kasir tidak upload foto pangkas di cermin
        guest_card_photo_delete: false,
        guest_card_hospitality_edit: true, // Kasir mencatat pesanan minuman & preferensi
        guest_card_rapport_add: false, // Read only
        guest_card_personal_notes: false, // Dilarang mengintip obrolan privat barber
        guest_card_manager_notes: false,
        team_gainshare_view: true // Client spec: team gainshare visible to all
      }
    },
    Barber: {
      id: "Barber",
      name: "Barber",
      badge: "Stylist",
      title: "💈 Barber / Hair Stylist (Station)",
      subtitle: "Cermin Konsultasi 10 Detik & Komisi Pribadi",
      description: "Akses teknis cermin pangkas (station mirror): konsultasi resep kartu tamu, unggah foto 4 sudut berizin UU PDP, catat topik obrolan, dan pantau komisi mandiri.",
      isSuperAdmin: false,
      permissions: {
        pos_view: false, // Barber tidak melayani kasir
        pos_create: false,
        pos_discount: false,
        pos_tip: false,
        pos_void: false,
        pos_inventory: false,
        pos_shift: false,
        crm_view: true, // Client spec: Barber accesses Guest Cards for own chair & served guests
        crm_notes: false,
        crm_phone: false, // Client spec: Phone is masked / hidden for Barber
        crm_create: false,
        crm_export: false,
        booking_view: true, // Own chair, today & tomorrow
        booking_create: false,
        booking_edit: false,
        booking_cancel: false,
        staff_clockin: true,
        staff_comm_self: true, // Komisi pribadi
        staff_comm_all: false,
        staff_comm_export: false,
        analytics_view: false,
        analytics_export: false,
        settings_sandbox: false,
        settings_passkey: false,
        settings_roles: false,
        // Client Spec: Guest Card & UU PDP Access
        guest_card_view: true, // Own chair / served guests
        guest_card_photo_upload: true, // Ya, dengan consent on file
        guest_card_photo_delete: false, // Barber tidak boleh hapus foto
        guest_card_hospitality_edit: false, // Read only
        guest_card_rapport_add: true, // Read and add topics
        guest_card_personal_notes: true, // Own notes only
        guest_card_manager_notes: false,
        team_gainshare_view: false
      }
    },
    Bellboy: {
      id: "Bellboy",
      name: "Bellboy",
      badge: "Prep Station",
      title: "🔔 Bellboy (Papan Persiapan)",
      subtitle: "Papan Persiapan Alat & Handuk (Tanpa Harga/Kontak)",
      description: "Melihat kartu kursi aktif (nama depan tamu, layanan, add-on, Shave/Trim, waktu mulai), menekan tombol Siap, dan absen masuk/keluar.",
      isSuperAdmin: false,
      permissions: {
        pos_view: false,
        pos_create: false,
        pos_discount: false,
        pos_tip: false,
        pos_void: false,
        pos_inventory: false,
        pos_shift: false,
        crm_view: false,
        crm_notes: false,
        crm_phone: false,
        crm_create: false,
        crm_export: false,
        booking_view: false,
        booking_create: false,
        booking_edit: false,
        booking_cancel: false,
        staff_clockin: true,
        staff_comm_self: false,
        staff_comm_all: false,
        staff_comm_export: false,
        analytics_view: false,
        analytics_export: false,
        settings_sandbox: false,
        settings_passkey: false,
        settings_roles: false,
        guest_card_view: false,
        guest_card_photo_upload: false,
        guest_card_photo_delete: false,
        guest_card_hospitality_edit: false,
        guest_card_rapport_add: false,
        guest_card_personal_notes: false,
        guest_card_manager_notes: false,
        team_gainshare_view: false
      }
    }
  };
  // Storage helpers
  function getStorage(key, fallback) {
    try {
      if (typeof localStorage !== 'undefined') {
        const val = localStorage.getItem(key);
        return val ? JSON.parse(val) : fallback;
      }
      return fallback;
    } catch (e) {
      console.warn("Storage read error:", key, e);
      return fallback;
    }
  }

  function setStorage(key, value) {
    try {
      if (typeof localStorage !== 'undefined') {
        const serialized = JSON.stringify(value);
        if (localStorage.getItem(key) !== serialized) {
          localStorage.setItem(key, serialized);
        }
      }
    } catch (e) {
      console.warn("Storage write error:", key, e);
    }
  }

  // Extract linked GWB booking code from booking/receipt/notes markers (e.g. [SESSION:GWB-...|ACT:4|STD:50])
  function extractLinkedBookingCode(input) {
    if (!input) return '';
    if (typeof input === 'string') {
      const m = input.match(/\[SESSION:(GWB-[A-Z0-9-]+)(?:\||])/i) || input.match(/\b(GWB-[A-Z0-9-]+)\b/i);
      return m ? m[1] : '';
    }
    const direct = String(input.linkedBookingCode || input.sourceBookingCode || '').trim();
    if (/^GWB-/i.test(direct)) return direct;
    const bc = String(input.bookingCode || '').trim();
    if (/^GWB-/i.test(bc)) return bc;
    const notesStr = `${input.notes || ''} ${input.guestNotes || ''} ${input.internalNotes || ''}`;
    const m = notesStr.match(/\[SESSION:(GWB-[A-Z0-9-]+)(?:\||])/i) || notesStr.match(/\b(GWB-[A-Z0-9-]+)\b/i);
    return m ? m[1] : '';
  }

  function stripSessionMarker(text) {
    return String(text || '').replace(/\s*\[SESSION:[^\]]+\]\s*/gi, ' ').replace(/\s{2,}/g, ' ').trim();
  }

  function normalizeAttendanceDate(raw) {
    if (!raw && raw !== 0) return '';
    const s = String(raw).trim();
    if (!s) return '';
    if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
    const isoMatch = s.match(/^(\d{4}-\d{2}-\d{2})T/);
    if (isoMatch) return isoMatch[1];
    const d = new Date(s);
    if (!isNaN(d.getTime())) {
      const pad = n => String(n).padStart(2, '0');
      return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
    }
    return s;
  }

  function normalizeAttendanceTime(raw) {
    if (!raw && raw !== 0) return '';
    const s = String(raw).trim();
    if (!s) return '';
    const hhmm = s.match(/^(\d{1,2}):(\d{2})(?::\d{2})?(?:\s*WIB)?$/i);
    if (hhmm) return `${String(hhmm[1]).padStart(2, '0')}:${hhmm[2]}`;
    const jsTime = s.match(/\b(\d{2}):(\d{2}):\d{2}\b/);
    if (jsTime) return `${jsTime[1]}:${jsTime[2]}`;
    const d = new Date(s);
    if (!isNaN(d.getTime())) {
      const pad = n => String(n).padStart(2, '0');
      return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
    }
    return s;
  }

  function computeEffectiveVisitCount(cust) {
    if (!cust) return 0;
    const history = Array.isArray(cust.visitHistory) ? cust.visitHistory : [];
    if (!history.length) return Number(cust.visitCount) || 0;
    // Count ONLY unique completed/paid visits (deduplicated by linked GWB-/RCP- code).
    // Cancelled/No-Show and unpaid Confirmed/In-Progress bookings never inflate a first-time guest to "2x"!
    const paidKeys = new Set();
    history.forEach((v, idx) => {
      if (!v) return;
      const st = String(v.status || '').toLowerCase();
      if (st === 'cancelled' || st === 'no-show' || st === 'dibatalkan') return;
      const rid = String(v.receiptId || '').trim();
      const isPaid = st === 'completed' || rid.startsWith('RCP-') || Boolean(v.paymentCountedInSpend);
      if (!isPaid) return;
      const linked = extractLinkedBookingCode(v);
      const code = String(v.bookingCode || rid || '').trim();
      const key = linked || (code && code !== 'BK-ONLINE' ? code : `${v.date || ''}|${v.barberName || ''}|${idx}`);
      paidKeys.add(key);
    });
    return paidKeys.size;
  }

  function computeEffectiveTotalSpend(cust) {
    if (!cust) return 0;
    const history = Array.isArray(cust.visitHistory) ? cust.visitHistory : [];
    if (history.length === 0) return Number(cust.totalSpend) || 0;
    const maxByKey = new Map();
    history.forEach((v, idx) => {
      if (!v) return;
      const st = String(v.status || '').toLowerCase();
      if (st === 'cancelled' || st === 'no-show' || st === 'dibatalkan') return;
      const rid = String(v.receiptId || '').trim();
      const isPaid = st === 'completed' || rid.startsWith('RCP-') || Boolean(v.paymentCountedInSpend);
      if (!isPaid) return;
      const amt = Number(v.total) || 0;
      if (amt <= 0) return;
      const linked = extractLinkedBookingCode(v);
      const code = String(v.bookingCode || rid || '').trim();
      const key = linked || (code && code !== 'BK-ONLINE' ? code : `${v.date || ''}|${v.barberName || ''}|${idx}`);
      const prev = maxByKey.get(key) || 0;
      if (amt > prev) maxByKey.set(key, amt);
    });
    let fromHistory = 0;
    maxByKey.forEach(val => { fromHistory += val; });
    return fromHistory;
  }
  // Core database API
  const GreenwoodAdminDB = {
    extractLinkedBookingCode: extractLinkedBookingCode,
    stripSessionMarker: stripSessionMarker,
    normalizeAttendanceDate: normalizeAttendanceDate,
    normalizeAttendanceTime: normalizeAttendanceTime,
    getEffectiveVisitCount: computeEffectiveVisitCount,
    getEffectiveTotalSpend: computeEffectiveTotalSpend,
    DEFAULT_BRANCH_ID: DEFAULT_BRANCH_ID,
    init: function () {
      // Ensure one-time clean-slate migration runs before initializing admin tables
      if (window.GreenwoodBookingStore && typeof window.GreenwoodBookingStore.ensureCleanProductionReset === 'function') {
        window.GreenwoodBookingStore.ensureCleanProductionReset();
      }
      if (!localStorage.getItem(KEYS.CUSTOMERS)) {
        setStorage(KEYS.CUSTOMERS, []);
      }
      if (!localStorage.getItem(KEYS.TRANSACTIONS)) {
        setStorage(KEYS.TRANSACTIONS, []);
      }
      if (!localStorage.getItem(KEYS.STAFF)) {
        setStorage(KEYS.STAFF, SEED_STAFF.map(s => Object.assign({}, s)));
      }
      if (!localStorage.getItem(KEYS.LOGS)) {
        setStorage(KEYS.LOGS, []);
      }
      if (!localStorage.getItem(KEYS.ATTENDANCE)) {
        setStorage(KEYS.ATTENDANCE, []);
      }

      if (!localStorage.getItem(KEYS.CONFIG)) {
        setStorage(KEYS.CONFIG, {
          shopName: "Greenwood Barbers",
          branchName: "Kota Baru Parahyangan (KBP)",
          branchId: DEFAULT_BRANCH_ID,
          passiveThresholdDays: 35,
          defaultServiceCommission: 10,
          defaultProductCommission: 0,
          enableBarberTips: false,
          breakEvenTarget: 0,
          targetAvgTicket: 0,
          gcalSyncEnabled: true,
          waReminderEnabled: true
        });
      }
      // SOP 2027 migration: commission 10% services only, tips disabled everywhere, bellboy account added, barber4-5 retired
      const SOP_2027_MIG_KEY = 'greenwood_sop_2027_v1_done';
      if (localStorage.getItem(SOP_2027_MIG_KEY) !== 'done') {
        try {
          const curCfg = getStorage(KEYS.CONFIG, {}) || {};
          curCfg.defaultServiceCommission = 10;
          curCfg.defaultProductCommission = 0;
          curCfg.enableBarberTips = false;
          if (curCfg.breakEvenTarget === undefined || curCfg.breakEvenTarget === 35000000) curCfg.breakEvenTarget = 0;
          if (curCfg.targetAvgTicket === undefined || curCfg.targetAvgTicket === 380000) curCfg.targetAvgTicket = 0;
          setStorage(KEYS.CONFIG, curCfg);

          const curStaff = getStorage(KEYS.STAFF, SEED_STAFF);
          if (Array.isArray(curStaff)) {
            const nextStaff = curStaff.map(s => Object.assign({}, s, {
              serviceCommissionRate: 10,
              productCommissionRate: 0,
              shift: '09:30 - 20:00'
            }));
            setStorage(KEYS.STAFF, nextStaff);
          }

          const curAccs = getStorage(KEYS.ACCOUNTS, []);
          if (Array.isArray(curAccs) && curAccs.length > 0) {
            const cleaned = curAccs.filter(a => a && a.username !== 'barber5');
            if (!cleaned.some(a => a.username === 'bellboy')) {
              cleaned.splice(4, 0, {
                username: 'bellboy', displayName: 'Pirman', jobTitle: 'Bellboy / Prep Board',
                role: 'Bellboy', shiftLabel: '10:30 - 20:00', barberId: '', chair: 'Prep Station',
                pinHash: '', active: true, updatedAt: new Date().toISOString(), updatedBy: 'system'
              });
            }
            setStorage(KEYS.ACCOUNTS, cleaned);
          }
          localStorage.setItem(SOP_2027_MIG_KEY, 'done');
        } catch (sopErr) { }
      }
      if (!localStorage.getItem(KEYS.SANDBOX)) {
        setStorage(KEYS.SANDBOX, {
          enabled: false,
          mockDelayMs: 600,
          mockCalendarSuccess: true,
          mockWaSuccess: true,
          lastSimulationPayload: null,
          lastSimulationResponse: null
        });
      }
      // Always ensure latest Role Access Matrix v3
      setStorage(KEYS.ROLES, DEFAULT_ROLE_PERMISSIONS);

      if (!localStorage.getItem(KEYS.ROLE_PINS)) {
        const legacyPin = localStorage.getItem('greenwood_ledger_passkey_v1');
        const initialPins = Object.assign({}, DEFAULT_ROLE_PINS);
        if (legacyPin && legacyPin.trim()) {
          initialPins.Owner = legacyPin.trim();
        }
        setStorage(KEYS.ROLE_PINS, initialPins);
      }
      if (!localStorage.getItem(KEYS.INVENTORY)) {
        setStorage(KEYS.INVENTORY, SEED_INVENTORY);
      }
      if (!localStorage.getItem(KEYS.SHIFTS)) {
        setStorage(KEYS.SHIFTS, []);
      }
      if (!localStorage.getItem(KEYS.ACCOUNTS)) {
        setStorage(KEYS.ACCOUNTS, buildDefaultAccounts());
      }
      if (!localStorage.getItem(KEYS.PG_TRANSACTIONS)) {
        setStorage(KEYS.PG_TRANSACTIONS, []);
      }
      // One-time safe migration: switch cached roster to 4 active barbers (Aden, Ardi, Dio, Ridwan) while preserving custom PIN hashes
      const ROSTER_MIG_KEY = 'greenwood_barber_roster_4_aden_ardi_dio_ridwan_v1';
      if (localStorage.getItem(ROSTER_MIG_KEY) !== 'done') {
        try {
          setStorage(KEYS.STAFF, SEED_STAFF.map(s => Object.assign({}, s)));
          const curAccs = getStorage(KEYS.ACCOUNTS, []);
          const defaultAccs = buildDefaultAccounts();
          if (Array.isArray(curAccs) && curAccs.length > 0) {
            const migMap = {
              barber1: { displayName: 'Aden', barberId: 'barber-aden', jobTitle: 'Barber 1', chair: 'Kursi #1', shiftLabel: '09:30 - 20:00', active: true },
              barber2: { displayName: 'Ardi', barberId: 'barber-ardi', jobTitle: 'Barber 2', chair: 'Kursi #2', shiftLabel: '09:30 - 20:00', active: true },
              barber3: { displayName: 'Dio', barberId: 'barber-dio', jobTitle: 'Barber 3', chair: 'Kursi #3', shiftLabel: '09:30 - 20:00', active: true },
              barber4: { displayName: 'Ridwan', barberId: 'barber-ridwan', jobTitle: 'Barber 4', chair: 'Kursi #4', shiftLabel: '09:30 - 20:00', active: true }
            };
            const nextAccs = curAccs
              .filter(a => a && a.username !== 'barber5')
              .map(a => {
                const patch = migMap[a.username];
                return patch ? Object.assign({}, a, patch, { updatedAt: new Date().toISOString() }) : a;
              });
            if (!nextAccs.some(a => a.username === 'barber4')) {
              const defB4 = defaultAccs.find(a => a.username === 'barber4');
              if (defB4) nextAccs.push(defB4);
            }
            setStorage(KEYS.ACCOUNTS, nextAccs);
          } else {
            setStorage(KEYS.ACCOUNTS, defaultAccs);
          }
          localStorage.setItem(ROSTER_MIG_KEY, 'done');
        } catch (migErr) { }
      }
      // One-time safe migration: assign real names (Nifsi, Asha, Pirman) to kasir1, kasir2, bellboy
      const NAME_MIG_KEY = 'greenwood_staff_names_nifsi_asha_pirman_v1';
      if (localStorage.getItem(NAME_MIG_KEY) !== 'done') {
        try {
          const curAccs = getStorage(KEYS.ACCOUNTS, []);
          const nameMap = { kasir1: 'Nifsi', kasir2: 'Asha', bellboy: 'Pirman' };
          if (Array.isArray(curAccs) && curAccs.length > 0) {
            const nextAccs = curAccs.map(a => (a && nameMap[a.username]) ? Object.assign({}, a, { displayName: nameMap[a.username] }) : a);
            setStorage(KEYS.ACCOUNTS, nextAccs);
          }
          localStorage.setItem(NAME_MIG_KEY, 'done');
        } catch (nameMigErr) { }
      }
      // Always enforce canonical staff display names & active 4-barber roster on every load (prevents stale Kasir Shift 1 / Jay on old laptops)
      try {
        const canonicalMap = {
          kasir1: { displayName: 'Nifsi' },
          kasir2: { displayName: 'Asha' },
          bellboy: { displayName: 'Pirman' },
          barber1: { displayName: 'Aden', barberId: 'barber-aden', chair: 'Kursi #1' },
          barber2: { displayName: 'Ardi', barberId: 'barber-ardi', chair: 'Kursi #2' },
          barber3: { displayName: 'Dio', barberId: 'barber-dio', chair: 'Kursi #3' },
          barber4: { displayName: 'Ridwan', barberId: 'barber-ridwan', chair: 'Kursi #4' }
        };
        const curAccs = getStorage(KEYS.ACCOUNTS, []);
        if (Array.isArray(curAccs) && curAccs.length > 0) {
          let accDirty = false;
          const nextAccs = curAccs
            .filter(a => {
              if (!a) return false;
              if (a.username === 'barber5') { accDirty = true; return false; }
              return true;
            })
            .map(a => {
              const patch = canonicalMap[a.username];
              if (!patch) return a;
              const need = Object.keys(patch).some(k => a[k] !== patch[k]);
              if (need) { accDirty = true; return Object.assign({}, a, patch); }
              return a;
            });
          if (accDirty) setStorage(KEYS.ACCOUNTS, nextAccs);
        }
      } catch (canonErr) {}

      // Auto-deduplicate any existing phone-format duplicates in local CRM (e.g. "8981222717" vs "08981222717" for Rudy!)
      try {
        const curCust = getStorage(KEYS.CUSTOMERS, []);
        if (Array.isArray(curCust) && curCust.length > 0) {
          const deduped = this._dedupeLocalCustomersByPhone(curCust);
          if (deduped.changed) setStorage(KEYS.CUSTOMERS, deduped.list);
        }
      } catch (dedupeErr) {}

      this.recalculatePassiveCustomers();
    },
    // Owner Clean-Slate Reset: clears all operational testing data while keeping barbers, inventory catalog, and PINs intact
    resetAllOperationalData: function (options) {
      const opts = options || {};
      setStorage(KEYS.CUSTOMERS, []);
      localStorage.removeItem(KEYS.CUSTOMERS_LEGACY);
      setStorage(KEYS.TRANSACTIONS, []);
      setStorage(KEYS.ATTENDANCE, []);
      setStorage(KEYS.LOGS, []);
      setStorage(KEYS.SHIFTS, []);
      setStorage(KEYS.PG_TRANSACTIONS, []);
      setStorage(KEYS.OPEN_BILLS, {});
      setStorage(KEYS.PREP_BOARD, []);
      setStorage(KEYS.INCIDENTS, []);
      setStorage(KEYS.SHIFT_EVENTS, []);
      localStorage.removeItem(KEYS.ACTIVE_SHIFT);
      localStorage.removeItem('greenwood_guest_feedbacks_v1');
      // Reset staff clock-in status to cleanly clocked out while keeping commission & shift config
      const curStaff = getStorage(KEYS.STAFF, SEED_STAFF);
      const resetStaff = curStaff.map(s => Object.assign({}, s, {
        isClockedIn: false,
        clockInTime: null,
        lastClockOutTime: null
      }));
      setStorage(KEYS.STAFF, resetStaff);
      if (opts.resetInventory) {
        setStorage(KEYS.INVENTORY, SEED_INVENTORY.map(i => Object.assign({}, i)));
      }
      if (window.GreenwoodBookingStore) {
        window.GreenwoodBookingStore.saveBookings([]);
        if (typeof window.GreenwoodBookingStore.setCloudCutoffMs === 'function') {
          window.GreenwoodBookingStore.setCloudCutoffMs(Date.now());
        }
      }
      return true;
    },
    // CRM and customer management
    markVisitVoided: function (customerId, visitKey, reason) {
      const role = this.getActiveRole();
      if (!['Owner', 'Manager', 'Cashier'].includes(role)) {
        return { ok: false, error: 'Hanya Kasir, Manager, atau Owner yang dapat membatalkan salah input kunjungan.' };
      }
      const list = getStorage(KEYS.CUSTOMERS, []);
      const idx = list.findIndex(c => c.id === customerId);
      if (idx === -1) return { ok: false, error: 'Data tamu tidak ditemukan.' };
      const cust = list[idx];
      cust.visitHistory = Array.isArray(cust.visitHistory) ? cust.visitHistory : [];
      const targetKey = String(visitKey || '').trim();
      const vIdx = cust.visitHistory.findIndex((v, i) => {
        if (!v) return false;
        const k1 = String(v.receiptId || '').trim();
        const k2 = String(v.bookingCode || '').trim();
        const k3 = String(v.visitId || '').trim();
        const k4 = String(extractLinkedBookingCode(v) || '').trim();
        return targetKey && (targetKey === k1 || targetKey === k2 || targetKey === k3 || targetKey === k4 || targetKey === `idx:${i}`);
      });
      if (vIdx === -1) return { ok: false, error: 'Baris kunjungan tidak ditemukan.' };
      const prevV = cust.visitHistory[vIdx];
      const nowIso = new Date().toISOString();
      cust.visitHistory[vIdx] = Object.assign({}, prevV, {
        prevStatusBeforeVoid: prevV.status || 'Completed',
        status: 'Cancelled',
        paymentCountedInSpend: false,
        voidReason: String(reason || 'Salah input kasir').trim(),
        voidedAt: nowIso,
        restoredAt: ''
      });
      cust.visitCount = computeEffectiveVisitCount(cust);
      cust.totalSpend = computeEffectiveTotalSpend(cust);
      cust.updatedAt = nowIso;
      list[idx] = cust;
      setStorage(KEYS.CUSTOMERS, list);
      if (typeof this.logActivity === 'function') {
        this.logActivity(
          'Koreksi Kunjungan Salah Input',
          `${cust.name}: ${prevV.receiptId || prevV.bookingCode || prevV.date} ditandai Dibatalkan/Salah Input. Kunjungan aktif menjadi ${cust.visitCount}x.`
        );
      }
      if (typeof this.pushGuestCardToCloud === 'function') {
        try { this.pushGuestCardToCloud(cust); } catch (e) {}
      }
      return { ok: true, customer: cust, visitCount: cust.visitCount, totalSpend: cust.totalSpend };
    },

    restoreVoidedVisit: function (customerId, visitKey) {
      const role = this.getActiveRole();
      if (!['Owner', 'Manager'].includes(role)) {
        return { ok: false, error: 'Hanya Manager atau Owner yang dapat memulihkan kunjungan.' };
      }
      const list = getStorage(KEYS.CUSTOMERS, []);
      const idx = list.findIndex(c => c.id === customerId);
      if (idx === -1) return { ok: false, error: 'Data tamu tidak ditemukan.' };
      const cust = list[idx];
      cust.visitHistory = Array.isArray(cust.visitHistory) ? cust.visitHistory : [];
      const targetKey = String(visitKey || '').trim();
      const vIdx = cust.visitHistory.findIndex((v, i) => {
        if (!v) return false;
        const k1 = String(v.receiptId || '').trim();
        const k2 = String(v.bookingCode || '').trim();
        const k3 = String(v.visitId || '').trim();
        const k4 = String(extractLinkedBookingCode(v) || '').trim();
        return targetKey && (targetKey === k1 || targetKey === k2 || targetKey === k3 || targetKey === k4 || targetKey === `idx:${i}`);
      });
      if (vIdx === -1) return { ok: false, error: 'Baris kunjungan tidak ditemukan.' };
      const prevV = cust.visitHistory[vIdx];
      const restoredStatus = prevV.prevStatusBeforeVoid && !['cancelled', 'no-show', 'dibatalkan'].includes(String(prevV.prevStatusBeforeVoid).toLowerCase())
        ? prevV.prevStatusBeforeVoid
        : 'Completed';
      const nowIso = new Date().toISOString();
      cust.visitHistory[vIdx] = Object.assign({}, prevV, {
        status: restoredStatus,
        paymentCountedInSpend: restoredStatus === 'Completed' || String(prevV.receiptId || '').startsWith('RCP-'),
        restoredAt: nowIso
      });
      cust.visitCount = computeEffectiveVisitCount(cust);
      cust.totalSpend = computeEffectiveTotalSpend(cust);
      cust.updatedAt = nowIso;
      list[idx] = cust;
      setStorage(KEYS.CUSTOMERS, list);
      if (typeof this.logActivity === 'function') {
        this.logActivity(
          'Pulihkan Kunjungan CRM',
          `${cust.name}: ${prevV.receiptId || prevV.bookingCode || prevV.date} dipulihkan (${restoredStatus}). Kunjungan aktif menjadi ${cust.visitCount}x.`
        );
      }
      if (typeof this.pushGuestCardToCloud === 'function') {
        try { this.pushGuestCardToCloud(cust); } catch (e) {}
      }
      return { ok: true, customer: cust, visitCount: cust.visitCount, totalSpend: cust.totalSpend };
    },

    getCustomers: function (filterOptions) {
      let rawList = getStorage(KEYS.CUSTOMERS, []);
      const deduped = this._dedupeLocalCustomersByPhone(rawList);
      let list = deduped.list;
      if (deduped.changed) {
        try { setStorage(KEYS.CUSTOMERS, list); } catch (e) {}
      }
      const opts = filterOptions || {};

      // Auto update passive flag based on lastVisit
      const now = new Date();
      const thresholdDays = this.getConfig().passiveThresholdDays || 35;

      list.forEach(c => {
        if (c.lastVisit) {
          const diffDays = Math.floor((now - new Date(c.lastVisit)) / (1000 * 60 * 60 * 24));
          c.passiveFlag = diffDays > thresholdDays;
          c.daysSinceLastVisit = diffDays;
        } else {
          c.passiveFlag = false;
          c.daysSinceLastVisit = 0;
        }
      });
      if (opts.keyword) {
        const kw = opts.keyword.toLowerCase().trim();
        list = list.filter(c =>
          (c.name && c.name.toLowerCase().includes(kw)) ||
          (c.phone && c.phone.includes(kw)) ||
          (c.internalNotes && c.internalNotes.toLowerCase().includes(kw))
        );
      }
      if (opts.category) {
        if (opts.category === 'passive') {
          list = list.filter(c => c.passiveFlag === true);
        } else if (opts.category === 'vip') {
          list = list.filter(c => c.tags && c.tags.includes('VIP'));
        } else if (opts.category === 'birthday_this_month') {
          const currentMonth = (now.getMonth() + 1).toString().padStart(2, '0');
          list = list.filter(c => c.birthday && c.birthday.split('-')[1] === currentMonth);
        }
      }
      if (opts.sortBy) {
        if (opts.sortBy === 'spend_desc') {
          list.sort((a, b) => (b.totalSpend || 0) - (a.totalSpend || 0));
        } else if (opts.sortBy === 'visits_desc') {
          list.sort((a, b) => (b.visitCount || 0) - (a.visitCount || 0));
        } else if (opts.sortBy === 'last_visit_desc') {
          list.sort((a, b) => new Date(b.lastVisit || 0) - new Date(a.lastVisit || 0));
        } else if (opts.sortBy === 'last_visit_asc') {
          list.sort((a, b) => new Date(a.lastVisit || 0) - new Date(b.lastVisit || 0));
        }
      }

      return list;
    },

    getCustomerById: function (id) {
      const list = getStorage(KEYS.CUSTOMERS, []);
      return list.find(c => c.id === id) || null;
    },

    normalizePhoneDigits: function (rawPhone) {
      let digits = String(rawPhone || '').replace(/[^0-9]/g, '');
      if (!digits) return '';
      if (digits.startsWith('0')) digits = '62' + digits.slice(1);
      else if (digits.startsWith('8')) digits = '62' + digits;
      return digits;
    },

    findCustomerByPhoneOrName: function (query) {
      if (!query) return null;
      const rawStr = String(query).trim();
      const qDigits = this.normalizePhoneDigits(rawStr);
      const qAlpha = rawStr.toLowerCase().replace(/[^0-9a-z]/g, "");
      const list = getStorage(KEYS.CUSTOMERS, []);
      if (qDigits && qDigits.length >= 8) {
        const byPhone = list.find(c => {
          const cDigits = this.normalizePhoneDigits(c.phone);
          return cDigits && (cDigits === qDigits || cDigits.endsWith(qDigits.slice(-9)) || qDigits.endsWith(cDigits.slice(-9)));
        });
        if (byPhone) return byPhone;
      }
      return list.find(c => {
        const cleanPhone = (c.phone || "").replace(/[^0-9]/g, "");
        const cleanName = (c.name || "").toLowerCase().replace(/[^a-z0-9]/g, "");
        return (qAlpha && cleanPhone && cleanPhone.includes(qAlpha)) || (qAlpha && cleanName && cleanName.includes(qAlpha));
      }) || null;
    },

    findCustomerForBooking: function (phone, name) {
      const list = getStorage(KEYS.CUSTOMERS, []);
      const targetPhone = this.normalizePhoneDigits(phone);
      const targetName = String(name || '').trim().toLowerCase().replace(/\s+/g, ' ');
      if (targetPhone && targetName) {
        const exactBoth = list.find(c =>
          this.normalizePhoneDigits(c.phone) === targetPhone &&
          String(c.name || '').trim().toLowerCase().replace(/\s+/g, ' ') === targetName
        );
        if (exactBoth) return exactBoth;
        // Jika nomor HP sama tetapi nama berbeda (mis. booking untuk anggota keluarga / uji beberapa nama),
        // buat profil terpisah agar kedua nama muncul jelas di Kasir & Barber.
        return null;
      }
      if (targetPhone) {
        return list.find(c => this.normalizePhoneDigits(c.phone) === targetPhone) || null;
      }
      if (targetName) {
        return list.find(c => String(c.name || '').trim().toLowerCase().replace(/\s+/g, ' ') === targetName) || null;
      }
      return null;
    },

    upsertCustomerFromBooking: function (booking) {
      if (!booking) return { customer: null, changed: false };
      const guestName = String(booking.guestName || booking.name || '').trim();
      const guestPhoneRaw = String(booking.guestPhone || booking.phone || '').trim();
      if (!guestName || guestName.toLowerCase() === 'guest' || guestName === '-') {
        return { customer: null, changed: false };
      }
      const code = String(booking.bookingCode || '').trim();
      const barberName = String(booking.assignedBarberName || booking.barberName || 'Aden').trim();
      const serviceName = String(booking.serviceName || booking.packageName || 'The Cut').trim();
      const dateKey = String(booking.dateKey || new Date().toISOString().slice(0, 10)).trim();
      const totalPrice = Number(booking.totalPrice || booking.total) || 0;
      const guestNotes = String(booking.guestNotes || booking.notes || '').trim();
      const cleanNotes = (guestNotes && guestNotes !== '-' && guestNotes.toLowerCase() !== 'none') ? guestNotes : '';
      const bookingStatus = String(booking.status || 'Confirmed').trim();
      const isPaid = bookingStatus === 'Completed' || Boolean(booking.isPosReceipt) || code.startsWith('RCP-');

      let list = getStorage(KEYS.CUSTOMERS, []);
      let existing = this.findCustomerForBooking(guestPhoneRaw, guestName);
      if (existing) {
        const idx = list.findIndex(c => c.id === existing.id);
        if (idx === -1) return { customer: existing, changed: false };
        const cust = Object.assign({}, list[idx]);
        cust.visitHistory = Array.isArray(cust.visitHistory) ? cust.visitHistory.slice() : [];
        let changed = false;

        if (booking.guestEmail && !cust.email) {
          cust.email = String(booking.guestEmail).trim();
          changed = true;
        }
        if (guestPhoneRaw && !cust.phone) {
          cust.phone = guestPhoneRaw;
          changed = true;
        }
        if (code) {
          const linkedCode = extractLinkedBookingCode(booking);
          const vIdx = cust.visitHistory.findIndex(v => {
            if (!v) return false;
            if (v.receiptId === code || v.bookingCode === code) return true;
            if (linkedCode && (v.bookingCode === linkedCode || v.receiptId === linkedCode || extractLinkedBookingCode(v) === linkedCode)) return true;
            return false;
          });
          const displayNote = stripSessionMarker(cleanNotes);
          if (vIdx === -1) {
            cust.visitHistory.unshift({
              date: dateKey,
              timeSlot: booking.timeSlot || '',
              bookingCode: linkedCode || code,
              receiptId: code,
              barberName: barberName,
              serviceName: serviceName,
              total: totalPrice,
              tip: 0,
              status: bookingStatus,
              notes: displayNote || 'Online reservation'
            });
            cust.visitCount = computeEffectiveVisitCount(cust);
            if (!cust.lastVisit || dateKey >= cust.lastVisit) {
              cust.lastVisit = dateKey;
              cust.lastBarber = barberName;
              cust.lastService = serviceName;
            }
            if (isPaid) {
              cust.totalSpend = computeEffectiveTotalSpend(cust);
            }
            if (displayNote && (!cust.internalNotes || !cust.internalNotes.includes(displayNote))) {
              cust.internalNotes = cust.internalNotes ? `${cust.internalNotes} | ${displayNote}` : displayNote;
            }
            changed = true;
          } else {
            const prevV = cust.visitHistory[vIdx];
            const nextReceipt = code.startsWith('RCP-') ? code : (prevV.receiptId || code);
            const isCancelledIncoming = bookingStatus.toLowerCase() === 'cancelled' || bookingStatus.toLowerCase() === 'no-show' || bookingStatus.toLowerCase() === 'dibatalkan';
            const nextStatus = isCancelledIncoming
              ? bookingStatus
              : ((bookingStatus === 'Completed' || prevV.status === 'Completed') ? 'Completed' : bookingStatus);
            const nextTotal = Math.max(Number(prevV.total) || 0, totalPrice);
            const nextNote = stripSessionMarker(prevV.notes || displayNote || '');
            const nextPaidFlag = isCancelledIncoming ? false : (prevV.paymentCountedInSpend || nextStatus === 'Completed');
            const needsUpdate = prevV.status !== nextStatus ||
              prevV.receiptId !== nextReceipt ||
              prevV.total !== nextTotal ||
              prevV.barberName !== barberName ||
              prevV.serviceName !== serviceName ||
              Boolean(prevV.paymentCountedInSpend) !== Boolean(nextPaidFlag) ||
              (prevV.notes !== nextNote && /\[SESSION:/i.test(String(prevV.notes || '')));
            if (needsUpdate) {
              cust.visitHistory[vIdx] = Object.assign({}, prevV, {
                bookingCode: prevV.bookingCode || linkedCode || code,
                receiptId: nextReceipt,
                status: nextStatus,
                total: nextTotal,
                barberName: barberName,
                serviceName: serviceName,
                paymentCountedInSpend: nextPaidFlag,
                notes: nextNote || prevV.notes || ''
              });
              cust.visitCount = computeEffectiveVisitCount(cust);
              cust.totalSpend = computeEffectiveTotalSpend(cust);
              changed = true;
            }
          }
        }
        if (changed) {
          list[idx] = cust;
          setStorage(KEYS.CUSTOMERS, list);
        }
        return { customer: list[idx], changed: changed };
      }

      const cleanNewNote = stripSessionMarker(cleanNotes);
      const newCust = {
        name: guestName,
        phone: guestPhoneRaw || '-',
        email: String(booking.guestEmail || '').trim(),
        internalNotes: cleanNewNote || `Reservasi online (${code || 'Web'}). Layanan: ${serviceName} bersama ${barberName}.`,
        tags: ['Reguler', 'Online Booking'],
        lastVisit: dateKey,
        lastBarber: barberName,
        lastService: serviceName,
        totalSpend: isPaid ? totalPrice : 0,
        visitCount: isPaid ? 1 : 0,
        visitHistory: [{
          date: dateKey,
          timeSlot: booking.timeSlot || '',
          bookingCode: code || 'BK-ONLINE',
          receiptId: code || 'BK-ONLINE',
          barberName: barberName,
          serviceName: serviceName,
          total: totalPrice,
          tip: 0,
          status: bookingStatus,
          notes: cleanNewNote || 'Online reservation'
        }]
      };
      const saved = this.saveCustomer(newCust);
      return { customer: saved, changed: true };
    },

    saveCustomer: function (customerData) {
      let list = getStorage(KEYS.CUSTOMERS, []);
      if (!customerData.id) {
        this._custIdSeq = (this._custIdSeq || 0) + 1;
        const randPart = Math.random().toString(36).slice(2, 5).toUpperCase();
        customerData.id = `CUST-${Date.now().toString().slice(-6)}-${this._custIdSeq}${randPart}`;
        customerData.firstVisit = customerData.firstVisit || new Date().toISOString().split('T')[0];
        customerData.totalSpend = customerData.totalSpend || 0;
        customerData.visitCount = customerData.visitCount || 0;
        customerData.visitHistory = customerData.visitHistory || [];
        customerData.branch_id = customerData.branch_id || DEFAULT_BRANCH_ID;
        list.unshift(customerData);
        this.logActivity("Tambah Pelanggan Baru", `Menambahkan profil ${customerData.name} (${customerData.phone})`);
      } else {
        const idx = list.findIndex(c => c.id === customerData.id);
        if (idx !== -1) {
          list[idx] = Object.assign({}, list[idx], customerData);
          this.logActivity("Perbarui Data Pelanggan", `Mengubah profil ${customerData.name}`);
        } else {
          list.unshift(customerData);
        }
      }
      setStorage(KEYS.CUSTOMERS, list);
      return customerData;
    },

    updateInternalNotes: function (customerId, notesText, moderationReason) {
      const role = this.getActiveRole();
      let list = getStorage(KEYS.CUSTOMERS, []);
      const item = list.find(c => c.id === customerId);
      if (!item) return false;
      const beforeText = item.internalNotes || '';
      const cleanNew = String(notesText || '');
      const isRemoving = cleanNew.trim().length === 0 && beforeText.trim().length > 0;
      if (role === 'Barber' && isRemoving) {
        return false; // Append-only policy: Barber tidak diperbolehkan menghapus catatan tamu
      }
      const risk = this.scanNoteRisk(cleanNew);
      item.internalNotes = cleanNew;
      item.internalNotesRisk = risk;
      item.updatedAt = new Date().toISOString();
      if ((role === 'Owner' || role === 'Manager') && beforeText && beforeText !== cleanNew) {
        item.internalNotesModeratedBy = this.getActiveActorLabel();
        item.internalNotesModeratedAt = item.updatedAt;
      }
      setStorage(KEYS.CUSTOMERS, list);
      if ((role === 'Owner' || role === 'Manager') && beforeText !== cleanNew && moderationReason) {
        this.logActivity(
          "Moderasi Catatan Internal",
          `Tamu ${item.name} (${customerId}): "${beforeText}" -> "${cleanNew}". Alasan: ${moderationReason}`,
          "moderation"
        );
        this.pushModerationEventToCloud({
          eventType: isRemoving ? 'INTERNAL_NOTE_DELETED' : 'INTERNAL_NOTE_EDITED',
          customerId: customerId,
          customerName: item.name,
          originalAuthor: item.lastBarber || '-',
          severity: risk.isRisky ? risk.severity : 'info',
          matchedKeywords: risk.matchedKeywords.join(', '),
          beforeText: beforeText,
          afterText: cleanNew,
          reason: moderationReason
        });
      } else {
        this.logActivity(
          risk.isRisky ? "Peringatan Catatan Berisiko" : "Update Catatan Internal",
          `Catatan formula/preferensi ${item.name} diperbarui oleh ${this.getActiveActorLabel()}${risk.isRisky ? ` [RISIKO ${risk.categories.join(', ')}: ${risk.matchedKeywords.join(', ')}]` : ''}.`,
          risk.isRisky ? "risk" : "system"
        );
        if (risk.isRisky) {
          this.pushModerationEventToCloud({
            eventType: 'RISKY_NOTE_FLAGGED',
            customerId: customerId,
            customerName: item.name,
            originalAuthor: this.getActiveActorLabel(),
            severity: risk.severity,
            matchedKeywords: `${risk.categories.join(' / ')}: ${risk.matchedKeywords.join(', ')}`,
            beforeText: '',
            afterText: cleanNew,
            reason: 'Terdeteksi otomatis oleh sistem pada catatan internal'
          });
        }
      }
      this.pushGuestCardToCloud(item);
      return true;
    },

    recalculatePassiveCustomers: function () {
      const now = new Date();
      const thresholdDays = this.getConfig().passiveThresholdDays || 35;
      let list = getStorage(KEYS.CUSTOMERS, []);
      list.forEach(c => {
        if (c.lastVisit) {
          const diffDays = Math.floor((now - new Date(c.lastVisit)) / (1000 * 60 * 60 * 24));
          c.passiveFlag = diffDays > thresholdDays;
        }
      });
      setStorage(KEYS.CUSTOMERS, list);
    },
    // Point of Sale transactions
    createTransaction: function (txData) {
      let transactions = getStorage(KEYS.TRANSACTIONS, []);
      const now = new Date();
      const dateStr = now.toISOString().split('T')[0].replace(/-/g, "");
      const countToday = transactions.filter(t => t.id && t.id.includes(dateStr)).length + 1;

      const receiptNum = `RCP-${dateStr}-${String(countToday).padStart(2, '0')}`;
      const txId = `TX-${dateStr}-${String(countToday).padStart(3, '0')}`;

      // Ambil rasio komisi barber (SOP: default 10% hanya dari omzet layanan setelah diskon; produk 0%, tanpa tip)
      const cfg = this.getConfig ? this.getConfig() : {};
      const staffList = this.getStaff();
      const barber = staffList.find(s => s.id === txData.barberId || s.name === txData.barberName);
      const configuredSvcRate = Number(cfg.defaultServiceCommission);
      const servRate = (!isNaN(configuredSvcRate) && configuredSvcRate >= 0)
        ? configuredSvcRate
        : (barber && typeof barber.serviceCommissionRate === 'number' ? barber.serviceCommissionRate : 10);
      const prodRate = 0; // SOP #6: produk tidak mendapat komisi

      // Hitung omzet jasa & produk
      let serviceSubtotal = 0;
      let productSubtotal = 0;
      (txData.items || []).forEach(it => {
        const itemTotal = (it.price || 0) * (it.qty || 1);
        if (it.type === 'product') {
          productSubtotal += itemTotal;
        } else {
          serviceSubtotal += itemTotal;
        }
      });

      // Terapkan diskon proporsional / penuh ke omzet layanan (after discounts)
      const totalDiscount = Math.max(0, Number(txData.discount || 0) + Number(txData.voucherDiscount || 0));
      const grossAll = serviceSubtotal + productSubtotal;
      const serviceShareDiscount = grossAll > 0
        ? Math.min(serviceSubtotal, Math.round(totalDiscount * (serviceSubtotal / grossAll)))
        : 0;
      const netServiceRevenue = Math.max(0, serviceSubtotal - serviceShareDiscount);

      const serviceComm = Math.round(netServiceRevenue * (servRate / 100));
      const productComm = 0;
      const tipAmount = 0; // SOP #7: hapus tip di mana pun
      const totalBarberComm = serviceComm;

      const pmStr = String(txData.paymentMethod || '');
      const isIpay88Method = /ipay88|credit card|virtual account|qris \(ipay88\)/i.test(pmStr) || String(txData.pgProvider || '').toLowerCase() === 'ipay88';
      const isPgMethod = /payment gateway|pg\b|qris|transfer|card|virtual account|credit/i.test(pmStr) && (Boolean(txData.pgOrderId) || isIpay88Method);
      const isExplicitPg = /^payment gateway/i.test(pmStr) || isIpay88Method;
      const pgCfg = this.getPgConfig ? this.getPgConfig() : { provider: 'ipay88', environment: 'sandbox', merchantCode: 'ID02395' };
      const resolvedPgOrderId = (txData.pgOrderId && String(txData.pgOrderId).trim())
        ? String(txData.pgOrderId).trim()
        : (isExplicitPg ? `GWD${dateStr.slice(-6)}${String(countToday).padStart(3, '0')}` : '');
      const initialPgStatus = (isExplicitPg || isPgMethod)
        ? String(txData.pgStatus || 'PENDING').toUpperCase()
        : 'PAID';

      const activeCashierAcc = this.getActiveAccount ? this.getActiveAccount() : null;
      const resolvedCashierName = String(txData.cashierName || (activeCashierAcc && activeCashierAcc.displayName) || 'Kasir Greenwood').trim();
      const resolvedCashierUsername = String(txData.cashierUsername || (activeCashierAcc && activeCashierAcc.username) || '').trim();

      const record = {
        id: txId,
        receiptNumber: receiptNum,
        timestamp: Date.now(),
        dateFormatted: UtilitiesFormatDate(now),
        timeFormatted: UtilitiesFormatTime(now),
        cashierName: resolvedCashierName,
        cashierUsername: resolvedCashierUsername,
        customerId: txData.customerId || null,
        customerName: txData.customerName || "Walk-In Guest",
        customerPhone: txData.customerPhone || "-",
        customerEmail: txData.customerEmail || "",
        barberId: txData.barberId,
        barberName: txData.barberName,
        items: txData.items || [],
        subtotal: txData.subtotal || 0,
        voucherCode: txData.voucherCode || '',
        voucherDiscount: Number(txData.voucherDiscount || 0),
        voucherLabel: txData.voucherLabel || '',
        discount: txData.discount || 0,
        tip: tipAmount,
        total: txData.total || 0,
        paymentMethod: txData.paymentMethod || "Cash",
        pgOrderId: resolvedPgOrderId,
        pgProvider: resolvedPgOrderId ? (txData.pgProvider || (isIpay88Method ? 'ipay88' : (pgCfg.provider || 'ipay88'))) : '',
        pgStatus: initialPgStatus,
        pgChannel: txData.pgChannel || (isIpay88Method ? pmStr : ''),
        pgPaymentId: txData.pgPaymentId || '',
        pgApiTitle: txData.pgApiTitle || '',
        pgCheckoutId: txData.pgCheckoutId || '',
        pgSignature: txData.pgSignature || '',
        pgExpiredDate: txData.pgExpiredDate || '',
        pgError: txData.pgError || '',
        pgReference: txData.pgReference || txData.pgCheckoutId || '',
        pgQrString: txData.pgQrString || '',
        pgQrImageUrl: txData.pgQrImageUrl || '',
        pgVaNumber: txData.pgVaNumber || '',
        pgCheckoutUrl: txData.pgCheckoutUrl || '',
        pgResponseUrl: txData.pgResponseUrl || '',
        pgBackendUrl: txData.pgBackendUrl || '',
        pgMode: txData.pgMode || '',
        pgAuthCode: txData.pgAuthCode || '',
        pgIssuerBank: txData.pgIssuerBank || '',
        pgRrn: txData.pgRrn || '',
        pgPaidAt: initialPgStatus === 'PAID' ? now.toISOString() : '',
        pgCheckedAt: '',
        pendingBookingCode: txData.pendingBookingCode || '',
        rebooked: Boolean(txData.rebooked),
        rebookBookingCode: txData.rebookBookingCode || '',
        rebookScheduleLabel: txData.rebookScheduleLabel || '',
        cashTendered: txData.cashTendered || 0,
        changeDue: txData.changeDue || 0,
        barberServiceCommission: serviceComm,
        barberProductCommission: productComm,
        totalBarberCommission: totalBarberComm,
        status: initialPgStatus === 'PENDING' ? "Pending PG" : (initialPgStatus === 'FAILED' ? 'FAILED' : "Paid"),
        notes: txData.notes || "",
        branch_id: DEFAULT_BRANCH_ID
      };

      transactions.unshift(record);
      setStorage(KEYS.TRANSACTIONS, transactions);

      if (resolvedPgOrderId && this.upsertPgTransaction) {
        this.upsertPgTransaction({
          orderId: resolvedPgOrderId,
          pgReference: record.pgReference || '',
          provider: record.pgProvider || 'ipay88',
          channel: record.pgChannel || record.paymentMethod,
          paymentId: record.pgPaymentId || '',
          apiTitle: record.pgApiTitle || '',
          checkoutId: record.pgCheckoutId || '',
          qrString: record.pgQrString || '',
          qrImageUrl: record.pgQrImageUrl || '',
          vaNumber: record.pgVaNumber || '',
          checkoutUrl: record.pgCheckoutUrl || '',
          responseUrl: record.pgResponseUrl || '',
          backendUrl: record.pgBackendUrl || '',
          amount: record.total,
          status: initialPgStatus,
          customerId: record.customerId || '',
          customerName: record.customerName,
          customerPhone: record.customerPhone,
          receiptId: receiptNum,
          paidAt: record.pgPaidAt,
          verifiedBy: record.pgApiTitle ? `pos-checkout (${record.pgApiTitle})` : 'pos-checkout'
        }, !txData.skipCloudPgPush);
      }

      // Kurangi stok produk secara otomatis dan catat pergerakan inventory
      (txData.items || []).forEach(it => {
        if (it.type === 'product' && it.id) {
          this.deductStock(it.id, it.qty || 1);
        }
      });

      // Sinkronkan riwayat transaksi ke Profil CRM Pelanggan
      if ((txData.customerPhone && txData.customerPhone !== "-") || txData.customerId) {
        this.syncTransactionToCustomer(record);
      }

      this.logActivity("Transaksi Kasir Baru", `${receiptNum} senilai Rp ${Number(record.total).toLocaleString('id-ID')} via ${record.paymentMethod}${resolvedPgOrderId ? ` [RefNo: ${resolvedPgOrderId} • ${initialPgStatus}]` : ''} (${record.barberName})`);

      return record;
    },

    syncTransactionToCustomer: function (txRecord) {
      let customers = getStorage(KEYS.CUSTOMERS, []);
      let cust = customers.find(c => (txRecord.customerId && c.id === txRecord.customerId) || (txRecord.customerPhone && txRecord.customerPhone !== '-' && c.phone === txRecord.customerPhone));

      const itemSummary = txRecord.items.map(i => i.name).join(', ');
      const todayKey = new Date().toISOString().split('T')[0];
      const isPaidNow = String(txRecord.pgStatus || 'PAID').toUpperCase() === 'PAID';
      const visitEntry = {
        date: todayKey,
        receiptId: txRecord.receiptNumber,
        barberName: txRecord.barberName,
        serviceName: itemSummary,
        total: txRecord.total,
        tip: txRecord.tip,
        paymentMethod: txRecord.paymentMethod || 'Cash',
        pgOrderId: txRecord.pgOrderId || '',
        pgProvider: txRecord.pgProvider || '',
        pgChannel: txRecord.pgChannel || '',
        pgPaymentId: txRecord.pgPaymentId || '',
        pgApiTitle: txRecord.pgApiTitle || '',
        pgCheckoutId: txRecord.pgCheckoutId || '',
        pgStatus: String(txRecord.pgStatus || 'PAID').toUpperCase(),
        pgReference: txRecord.pgReference || '',
        pgAuthCode: txRecord.pgAuthCode || '',
        pgIssuerBank: txRecord.pgIssuerBank || '',
        pgPaidAt: txRecord.pgPaidAt || '',
        paymentCountedInSpend: isPaidNow,
        rebookedAtCheckout: Boolean(txRecord.rebooked),
        rebookBookingCode: txRecord.rebookBookingCode || '',
        notes: txRecord.notes
      };

      if (cust) {
        cust.visitHistory = Array.isArray(cust.visitHistory) ? cust.visitHistory : [];
        const txLinkedBooking = extractLinkedBookingCode(txRecord);
        const existingIdx = txLinkedBooking
          ? cust.visitHistory.findIndex(v => v && (v.bookingCode === txLinkedBooking || v.receiptId === txLinkedBooking || extractLinkedBookingCode(v) === txLinkedBooking))
          : -1;
        if (existingIdx >= 0) {
          const prevV = cust.visitHistory[existingIdx];
          const wasCounted = Boolean(prevV.paymentCountedInSpend);
          if (isPaidNow && !wasCounted) {
            cust.totalSpend = (cust.totalSpend || 0) + txRecord.total;
            cust.lastVisit = todayKey;
            cust.passiveFlag = false;
          }
          cust.visitHistory[existingIdx] = Object.assign({}, prevV, visitEntry, {
            bookingCode: prevV.bookingCode || txLinkedBooking,
            cutRecord: prevV.cutRecord || visitEntry.cutRecord,
            notes: stripSessionMarker(visitEntry.notes || prevV.notes || '')
          });
          cust.visitCount = computeEffectiveVisitCount(cust);
          if (isPaidNow && (cust.totalSpend >= 1500000 || cust.visitCount >= 5) && (!cust.tags || !cust.tags.includes('VIP'))) {
            cust.tags = Array.isArray(cust.tags) ? cust.tags : [];
            cust.tags.push('VIP');
          }
        } else {
          if (isPaidNow) {
            cust.totalSpend = (cust.totalSpend || 0) + txRecord.total;
            cust.visitCount = (cust.visitCount || 0) + 1;
            cust.lastVisit = todayKey;
            cust.passiveFlag = false;
            if ((cust.totalSpend >= 1500000 || cust.visitCount >= 5) && (!cust.tags || !cust.tags.includes('VIP'))) {
              cust.tags = Array.isArray(cust.tags) ? cust.tags : [];
              cust.tags.push('VIP');
            }
          } else {
            cust.pendingSpend = (cust.pendingSpend || 0) + txRecord.total;
            if (!cust.lastVisit) cust.lastVisit = todayKey;
          }
          cust.visitHistory.unshift(visitEntry);
          cust.visitCount = computeEffectiveVisitCount(cust);
        }
        cust.lastBarber = txRecord.barberName;
        cust.lastService = txRecord.items[0] ? txRecord.items[0].name : "The Cut";
      } else {
        // Buat otomatis profil pelanggan baru jika belum terdaftar
        const newCust = {
          id: "CUST-" + Date.now().toString().slice(-6),
          name: txRecord.customerName,
          phone: txRecord.customerPhone,
          email: txRecord.customerEmail || "",
          birthday: "",
          internalNotes: txRecord.notes || "Pelanggan baru dari kasir POS",
          tags: isPaidNow && txRecord.total >= 1500000 ? ["VIP"] : ["Baru"],
          totalSpend: isPaidNow ? txRecord.total : 0,
          pendingSpend: isPaidNow ? 0 : txRecord.total,
          visitCount: isPaidNow ? 1 : 0,
          firstVisit: todayKey,
          lastVisit: todayKey,
          lastBarber: txRecord.barberName,
          lastService: itemSummary,
          passiveFlag: false,
          branch_id: DEFAULT_BRANCH_ID,
          visitHistory: [visitEntry]
        };
        customers.unshift(newCust);
      }
      setStorage(KEYS.CUSTOMERS, customers);
      const syncedCust = cust || customers[0];
      if (syncedCust && isPaidNow && syncedCust.name && syncedCust.name !== 'Walk-In Guest') {
        syncedCust.totalSpend = computeEffectiveTotalSpend(syncedCust);
        syncedCust.visitCount = computeEffectiveVisitCount(syncedCust);
        if (syncedCust.internalNotes) {
          syncedCust.internalNotes = stripSessionMarker(syncedCust.internalNotes);
        }
        setStorage(KEYS.CUSTOMERS, customers);
        if (typeof this.pushGuestCardToCloud === 'function') {
          try { this.pushGuestCardToCloud(syncedCust); } catch (e) {}
        }
      }
    },

    getTransactions: function (limit) {
      const list = getStorage(KEYS.TRANSACTIONS, []);
      return limit ? list.slice(0, limit) : list;
    },

    // Inventory and stock management (Apothecary Products)
    getInventory: function () {
      let inv = getStorage(KEYS.INVENTORY, null);
      if (!inv || !Array.isArray(inv) || inv.length === 0) {
        setStorage(KEYS.INVENTORY, SEED_INVENTORY);
        return SEED_INVENTORY.slice();
      }
      return inv;
    },

    getProductStock: function (productId) {
      const inv = this.getInventory();
      const item = inv.find(p => p.id === productId);
      return item ? Number(item.stock || 0) : 0;
    },

    updateProductStock: function (productId, newStock, notes) {
      let inv = this.getInventory();
      const item = inv.find(p => p.id === productId);
      if (item) {
        const oldStock = item.stock;
        item.stock = Math.max(0, Number(newStock) || 0);
        setStorage(KEYS.INVENTORY, inv);
        this.logActivity("Perbarui Stok Fisik", `${item.name}: ${oldStock} -> ${item.stock} ${item.unit}. ${notes || ''}`.trim());
        return item;
      }
      return null;
    },

    deductStock: function (productId, qty) {
      let inv = this.getInventory();
      const item = inv.find(p => p.id === productId);
      if (item) {
        const deductQty = Math.max(1, Number(qty) || 1);
        item.stock = Math.max(0, (item.stock || 0) - deductQty);
        setStorage(KEYS.INVENTORY, inv);
        this.logActivity("Pengurangan Stok Kasir", `Penjualan ${item.name} (-${deductQty} ${item.unit}, sisa ${item.stock})`);
        return item.stock;
      }
      return 0;
    },

    restockProduct: function (productId, qtyToAdd, notes) {
      let inv = this.getInventory();
      const item = inv.find(p => p.id === productId);
      if (item) {
        const added = Math.max(1, Number(qtyToAdd) || 1);
        item.stock = (item.stock || 0) + added;
        setStorage(KEYS.INVENTORY, inv);
        this.logActivity("Restock Produk Masuk", `Restock ${item.name} (+${added} ${item.unit}, total ${item.stock}). ${notes || ''}`.trim());
        return item;
      }
      return null;
    },

    getLowStockAlerts: function () {
      const inv = this.getInventory();
      return inv.filter(p => Number(p.stock) <= Number(p.minStockAlert));
    },

    // Cash Drawer & Shift Management
    getActiveShift: function () {
      return getStorage(KEYS.ACTIVE_SHIFT, null);
    },

    openShift: function (params) {
      params = params || {};
      const now = new Date();
      const activeAcc = this.getActiveAccount();
      const cashierUsername = params.cashierUsername || (activeAcc ? activeAcc.username : 'kasir1');
      const cashierLabel = params.cashierName || (activeAcc ? `${activeAcc.displayName} (@${activeAcc.username})` : 'Front Desk Kasir');
      const shift = {
        id: "SHIFT-" + now.toISOString().slice(0, 10).replace(/-/g, "") + "-" + Date.now().toString().slice(-4),
        cashierId: cashierUsername,
        cashierUsername: cashierUsername,
        cashierRole: activeAcc ? activeAcc.role : this.getActiveRole(),
        cashierShiftSlot: activeAcc ? (activeAcc.shiftLabel || '') : '',
        cashierName: cashierLabel,
        openedAt: Date.now(),
        openedAtFormatted: UtilitiesFormatDate(now) + " " + UtilitiesFormatTime(now),
        openingCashFloat: Number(params.openingCashFloat) || 0,
        expenses: [],
        totalExpenses: 0,
        status: "OPEN",
        notes: params.notes || "Buka Kasir Operasional Harian",
        branch_id: DEFAULT_BRANCH_ID
      };

      setStorage(KEYS.ACTIVE_SHIFT, shift);
      this.logActivity("Buka Shift Kasir", `${shift.cashierName} membuka kasir dengan modal awal Rp ${Number(shift.openingCashFloat).toLocaleString('id-ID')}`, "shift");
      if (this.saveShiftEventToCloud) {
        const openEvt = {
          id: shift.id + "-OPEN",
          shiftId: shift.id,
          timestamp: shift.openedAt,
          date: now.toISOString().slice(0, 10),
          timeFormatted: UtilitiesFormatTime(now),
          eventType: 'OPEN_SHIFT',
          outgoingCashier: shift.cashierName,
          incomingCashier: shift.cashierUsername,
          physicalCash: shift.openingCashFloat,
          expectedCash: shift.openingCashFloat,
          notes: shift.notes,
          payload: shift
        };
        const evts = getStorage(KEYS.SHIFT_EVENTS, []);
        evts.unshift(openEvt);
        setStorage(KEYS.SHIFT_EVENTS, evts.slice(0, 120));
        this.saveShiftEventToCloud(openEvt);
      }
      return shift;
    },

    canCloseActiveShift: function () {
      const shift = this.getActiveShift();
      if (!shift || shift.status !== 'OPEN') return { allowed: true, reason: '' };
      const role = this.getActiveRole();
      if (role === 'Owner' || role === 'Manager') return { allowed: true, isOverride: true, reason: '' };
      const acc = this.getActiveAccount();
      if (!acc) return { allowed: false, reason: 'Akun aktif tidak terdeteksi.' };
      if (!shift.cashierUsername || shift.cashierUsername === acc.username) {
        return { allowed: true, isOverride: false, reason: '' };
      }
      return {
        allowed: false,
        reason: `Laci kas saat ini sedang dibuka oleh ${shift.cashierName}. Hanya pemilik shift tersebut, Manager, atau Owner yang berwenang menutup shift ini.`
      };
    },

    recordShiftExpense: function (amount, note) {
      const shift = this.getActiveShift();
      if (!shift) throw new Error("Tidak ada shift kasir yang sedang aktif.");
      shift.expenses = shift.expenses || [];
      const expAmt = Math.max(0, Number(amount) || 0);
      const expenseItem = {
        id: "EXP-" + Date.now(),
        amount: expAmt,
        note: note || "Pengeluaran kas kecil operasional",
        timeFormatted: UtilitiesFormatTime(new Date()),
        timestamp: Date.now()
      };
      shift.expenses.push(expenseItem);
      shift.totalExpenses = (shift.totalExpenses || 0) + expAmt;
      setStorage(KEYS.ACTIVE_SHIFT, shift);
      this.logActivity("Kas Keluar Laci", `Pengeluaran Rp ${expAmt.toLocaleString('id-ID')} (${expenseItem.note})`);
      if (this.saveShiftEventToCloud) {
        const expEvt = {
          id: expenseItem.id,
          shiftId: shift.id,
          timestamp: expenseItem.timestamp,
          date: new Date().toISOString().slice(0, 10),
          timeFormatted: expenseItem.timeFormatted,
          eventType: 'EXPENSE',
          outgoingCashier: shift.cashierName,
          physicalCash: expAmt,
          notes: expenseItem.note,
          payload: { shiftId: shift.id, expense: expenseItem }
        };
        const evts = getStorage(KEYS.SHIFT_EVENTS, []);
        evts.unshift(expEvt);
        setStorage(KEYS.SHIFT_EVENTS, evts.slice(0, 120));
        this.saveShiftEventToCloud(expEvt);
      }
      return expenseItem;
    },

    getShiftCurrentSummary: function () {
      const shift = this.getActiveShift();
      if (!shift) {
        return { active: false };
      }

      const allTx = this.getTransactions();
      const shiftTxs = allTx.filter(t => t.timestamp >= shift.openedAt);

      let cashSales = 0;
      let nonCashSales = 0;
      const breakdown = {
        Cash: { count: 0, total: 0 },
        Transfer: { count: 0, total: 0 },
        "QRIS Statis": { count: 0, total: 0 },
        Card: { count: 0, total: 0 }
      };

      shiftTxs.forEach(t => {
        const method = t.paymentMethod || "Cash";
        const amt = Number(t.total) || 0;
        if (!breakdown[method]) {
          breakdown[method] = { count: 0, total: 0 };
        }
        breakdown[method].count++;
        breakdown[method].total += amt;

        if (method === "Cash") {
          cashSales += amt;
        } else {
          nonCashSales += amt;
        }
      });

      const totalExpenses = shift.totalExpenses || (shift.expenses || []).reduce((sum, e) => sum + (e.amount || 0), 0);
      const expectedCashInDrawer = shift.openingCashFloat + cashSales - totalExpenses;
      const totalSales = cashSales + nonCashSales;

      return {
        active: true,
        shift: shift,
        openingCashFloat: shift.openingCashFloat,
        cashSales: cashSales,
        nonCashSales: nonCashSales,
        totalExpenses: totalExpenses,
        expenses: shift.expenses || [],
        totalSales: totalSales,
        expectedCashInDrawer: expectedCashInDrawer,
        txCount: shiftTxs.length,
        breakdown: breakdown,
        transactions: shiftTxs
      };
    },

    closeShift: function (params) {
      params = params || {};
      const summary = this.getShiftCurrentSummary();
      if (!summary.active) {
        throw new Error("Tidak ada shift kasir yang sedang aktif.");
      }

      const now = new Date();
      const actualCash = Number(params.actualCash) || 0;
      const expectedCash = summary.expectedCashInDrawer;
      const variance = actualCash - expectedCash;
      let varianceStatus = "BALANCED";
      if (variance > 0) varianceStatus = "SURPLUS";
      if (variance < 0) varianceStatus = "DEFICIT";

      const closedRecord = {
        id: summary.shift.id,
        cashierId: summary.shift.cashierId,
        cashierName: summary.shift.cashierName,
        openedAt: summary.shift.openedAt,
        openedAtFormatted: summary.shift.openedAtFormatted,
        closedAt: Date.now(),
        closedAtFormatted: UtilitiesFormatDate(now) + " " + UtilitiesFormatTime(now),
        openingCashFloat: summary.openingCashFloat,
        totalCashSales: summary.cashSales,
        totalNonCashSales: summary.nonCashSales,
        totalExpenses: summary.totalExpenses,
        expenses: summary.expenses,
        totalSales: summary.totalSales,
        expectedCashInDrawer: expectedCash,
        actualCashInDrawer: actualCash,
        variance: variance,
        varianceStatus: varianceStatus,
        witnessName: String(params.witnessName || "").trim(),
        closingNotes: params.closingNotes || "",
        status: "CLOSED",
        txCount: summary.txCount,
        breakdown: summary.breakdown,
        branch_id: DEFAULT_BRANCH_ID
      };

      let history = getStorage(KEYS.SHIFTS, []);
      history.unshift(closedRecord);
      setStorage(KEYS.SHIFTS, history);
      setStorage(KEYS.ACTIVE_SHIFT, null);

      const varianceText = variance === 0 ? "Cocok (Rp 0)" : (variance > 0 ? `Surplus +Rp ${variance.toLocaleString('id-ID')}` : `Defisit -Rp ${Math.abs(variance).toLocaleString('id-ID')}`);
      const witnessNote = closedRecord.witnessName ? ` • Disaksikan oleh: ${closedRecord.witnessName}` : '';
      this.logActivity("Tutup Shift Kasir", `${closedRecord.cashierName} menutup kasir. Fisik: Rp ${actualCash.toLocaleString('id-ID')}, Harapan: Rp ${expectedCash.toLocaleString('id-ID')} (${varianceText})${witnessNote}`);

      if (this.saveShiftEventToCloud) {
        this.saveShiftEventToCloud({
          id: closedRecord.id,
          eventType: 'CLOSE_SHIFT',
          outgoingCashier: closedRecord.cashierName,
          witnessName: closedRecord.witnessName,
          physicalCash: actualCash,
          expectedCash: expectedCash,
          openBillsCount: Object.keys(this.getOpenBills ? this.getOpenBills() : {}).length,
          notes: closedRecord.closingNotes,
          payload: closedRecord
        });
      }

      return closedRecord;
    },

    // SOP #13: Serah Terima Shift Kasir (14:00 - 16:00) ditandatangani kedua kasir
    recordShiftHandover: function (params) {
      params = params || {};
      const summary = this.getShiftCurrentSummary();
      const now = new Date();
      const activeAcc = this.getActiveAccount();
      const outgoing = String(params.outgoingCashier || (summary.active ? summary.shift.cashierName : '') || (activeAcc ? `${activeAcc.displayName} (@${activeAcc.username})` : 'Kasir Pagi')).trim();
      const incoming = String(params.incomingCashier || '').trim();
      if (!incoming) throw new Error("Nama / akun kasir penerima shift wajib diisi.");
      const physicalCash = Number(params.physicalCash) || 0;
      const expectedCash = summary.active ? Number(summary.expectedCashInDrawer) || 0 : 0;
      const openBillsCount = Object.values(this.getOpenBills ? this.getOpenBills() : {}).filter(b => b && b.items && b.items.length > 0).length;
      const dateStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;

      const handoverRec = {
        id: "HO-" + dateStr.replace(/-/g, '') + "-" + String(Date.now()).slice(-4),
        timestamp: Date.now(),
        date: dateStr,
        timeFormatted: UtilitiesFormatTime(now),
        eventType: 'HANDOVER',
        outgoingCashier: outgoing,
        incomingCashier: incoming,
        secondPerson: incoming,
        outgoingSigned: Boolean(params.outgoingSigned !== false),
        incomingSigned: Boolean(params.incomingSigned !== false),
        physicalCash: physicalCash,
        expectedCash: expectedCash,
        variance: physicalCash - expectedCash,
        openBillsCount: openBillsCount,
        pendingMessages: String(params.pendingMessages || '').trim(),
        notes: String(params.notes || '').trim()
      };

      const events = getStorage(KEYS.SHIFT_EVENTS, []);
      events.unshift(handoverRec);
      setStorage(KEYS.SHIFT_EVENTS, events.slice(0, 120));

      // Update active shift owner to incoming cashier so shift continues seamlessly
      const shift = this.getActiveShift();
      if (shift && shift.status === 'OPEN') {
        shift.handovers = shift.handovers || [];
        shift.handovers.push(handoverRec);
        shift.lastHandoverTo = incoming;
        if (params.incomingUsername) {
          shift.cashierUsername = params.incomingUsername;
          shift.cashierId = params.incomingUsername;
          shift.cashierName = incoming;
        }
        setStorage(KEYS.ACTIVE_SHIFT, shift);
      }

      this.logActivity("Serah Terima Shift", `${outgoing} → ${incoming} • Fisik Kas: Rp ${physicalCash.toLocaleString('id-ID')} • Open Bill: ${openBillsCount}`, "shift");
      this.saveShiftEventToCloud(handoverRec);
      return handoverRec;
    },

    getShiftEvents: function () {
      const list = getStorage(KEYS.SHIFT_EVENTS, []);
      return Array.isArray(list) ? list : [];
    },

    saveShiftEventToCloud: async function (evt) {
      try {
        if (!evt || !this.adminProxyPost) return { ok: false, skipped: true };
        const res = await this.adminProxyPost('save_shift_event', evt);
        return { ok: Boolean(res && res.status === 'success'), res };
      } catch (e) {
        return { ok: false, error: e.message };
      }
    },

    syncShiftEventsFromCloud: async function () {
      try {
        if (!this.adminProxyGet) return { ok: false, skipped: true };
        const data = await this.adminProxyGet('get_shift_events');
        if (!data || data.status !== 'success' || !Array.isArray(data.events)) return { ok: false };
        const local = this.getShiftEvents();
        const byId = new Map();
        local.forEach(e => { if (e && e.id) byId.set(e.id, e); });
        data.events.forEach(e => { if (e && e.id) byId.set(e.id, Object.assign({}, byId.get(e.id) || {}, e)); });
        const merged = Array.from(byId.values()).sort((a, b) => (Number(b.timestamp) || 0) - (Number(a.timestamp) || 0)).slice(0, 120);
        setStorage(KEYS.SHIFT_EVENTS, merged);
        // Reconcile active shift state across kasir1 / kasir2 / owner devices
        this._reconcileShiftFromEvents(merged);
        return { ok: true, events: merged };
      } catch (e) {
        return { ok: false, error: e.message };
      }
    },

    _reconcileShiftFromEvents: function (events) {
      if (!Array.isArray(events) || events.length === 0) return;
      const asc = events.slice().sort((a, b) => (Number(a.timestamp) || 0) - (Number(b.timestamp) || 0));
      let active = this.getActiveShift();
      const history = getStorage(KEYS.SHIFTS, []);
      const closedIds = new Set(history.map(h => h && h.id).filter(Boolean));
      let activeChanged = false;
      let historyChanged = false;

      asc.forEach(ev => {
        if (!ev || !ev.eventType) return;
        const t = String(ev.eventType).toUpperCase();
        const ts = Number(ev.timestamp) || 0;
        const p = (ev.payload && typeof ev.payload === 'object') ? ev.payload : null;

        const secondP = String(ev.incomingCashier || ev.secondPerson || '').trim();
        const witnessP = String(ev.witnessName || ev.secondPerson || '').trim();
        const fmtTsWib = (epoch) => {
          const n = Number(epoch) || 0;
          if (!n) return String(ev.date || '').replace(/\s*GMT.*$/i, '').trim();
          const dObj = new Date(n);
          return `${UtilitiesFormatDate(dObj)} ${UtilitiesFormatTime(dObj)}`;
        };

        if (t === 'OPEN_SHIFT') {
          const sid = (p && p.id) || ev.shiftId || String(ev.id || '').replace(/-OPEN$/, '');
          if (!sid || closedIds.has(sid)) return;
          if (!active || (active.id !== sid && ts > (Number(active.openedAt) || 0))) {
            const openUserMatch = String(secondP || ev.outgoingCashier || '').match(/@([a-z0-9_]+)/i);
            const openUser = (secondP && !secondP.includes(' ')) ? secondP.toLowerCase() : (openUserMatch ? openUserMatch[1].toLowerCase() : 'kasir1');
            active = p ? Object.assign({}, p, { status: 'OPEN' }) : {
              id: sid,
              cashierId: openUser,
              cashierUsername: openUser,
              cashierName: ev.outgoingCashier || 'Kasir Greenwood',
              openedAt: ts || Date.now(),
              openedAtFormatted: fmtTsWib(ts),
              openingCashFloat: Number(ev.physicalCash) || 0,
              expenses: [],
              totalExpenses: 0,
              status: 'OPEN',
              notes: ev.notes || 'Sinkronisasi Cloud Shift',
              branch_id: DEFAULT_BRANCH_ID
            };
            activeChanged = true;
          }
        } else if (t === 'EXPENSE' && active && active.status === 'OPEN') {
          const expShiftId = (p && p.shiftId) || ev.shiftId || '';
          if (expShiftId && expShiftId !== active.id) return;
          const expObj = (p && p.expense) || { id: ev.id, amount: Number(ev.physicalCash) || 0, note: ev.notes || 'Kas Keluar', timeFormatted: ev.timeFormatted || (ts ? UtilitiesFormatTime(new Date(ts)) : ''), timestamp: ts };
          active.expenses = active.expenses || [];
          if (expObj.id && !active.expenses.some(x => x && x.id === expObj.id)) {
            active.expenses.push(expObj);
            active.totalExpenses = active.expenses.reduce((s, x) => s + (Number(x.amount) || 0), 0);
            activeChanged = true;
          }
        } else if (t === 'HANDOVER' && active && active.status === 'OPEN') {
          if (ts >= (Number(active.openedAt) || 0)) {
            active.handovers = active.handovers || [];
            if (!active.handovers.some(h => h && h.id === ev.id)) {
              active.handovers.push(Object.assign({}, ev, { incomingCashier: secondP }));
              active.lastHandoverTo = secondP || active.lastHandoverTo;
              const mUser = secondP.match(/@([a-z0-9_]+)/i);
              if (mUser) {
                active.cashierUsername = mUser[1].toLowerCase();
                active.cashierId = mUser[1].toLowerCase();
                active.cashierName = secondP;
              }
              activeChanged = true;
            }
          }
        } else if (t === 'CLOSE_SHIFT') {
          const sid = (p && p.id) || ev.shiftId || ev.id;
          if (sid && !closedIds.has(sid)) {
            closedIds.add(sid);
            history.unshift((p && p.id) ? p : {
              id: sid,
              cashierName: ev.outgoingCashier || (active ? active.cashierName : 'Kasir'),
              closedAt: ts || Date.now(),
              closedAtFormatted: fmtTsWib(ts),
              expectedCashInDrawer: Number(ev.expectedCash) || 0,
              actualCashInDrawer: Number(ev.physicalCash) || 0,
              variance: Number(ev.variance) || ((Number(ev.physicalCash) || 0) - (Number(ev.expectedCash) || 0)),
              witnessName: witnessP,
              closingNotes: ev.notes || '',
              status: 'CLOSED'
            });
            historyChanged = true;
          }
          if (active && (active.id === sid || ts >= (Number(active.openedAt) || 0))) {
            active = null;
            activeChanged = true;
          }
        }
      });

      if (historyChanged) setStorage(KEYS.SHIFTS, history.slice(0, 120));
      if (activeChanged) setStorage(KEYS.ACTIVE_SHIFT, active);
    },

    formatPaymentDisplay: function (method) {
      const raw = String(method || 'Cash').trim();
      const low = raw.toLowerCase();
      if (low === 'cash' || low.includes('tunai')) return 'Tunai';
      if (low.includes('qris')) return 'QRIS';
      if (low.includes('credit') || low.includes('card') || low.includes('kartu')) return 'Credit';
      if (low.includes('voucher') || low.includes('gift')) return 'Voucher / Gift Card';
      return raw.replace(/\s*\(iPay88\)/gi, '').trim() || 'Tunai';
    },

    syncCloudTransactionsFromRows: function (bookings) {
      if (!Array.isArray(bookings) || bookings.length === 0) return false;
      const localTxs = this.getTransactions();
      const existingIds = new Set(localTxs.map(t => t.receiptNumber || t.id));
      const staffList = this.getStaff();
      const catalog = (typeof this.getCatalogItems === 'function') ? this.getCatalogItems() : [];
      const catalogLongestFirst = catalog.slice().sort((a, b) => String((b && b.name) || '').length - String((a && a.name) || '').length);
      const catalogByName = new Map();
      catalog.forEach(c => {
        if (c && c.name) catalogByName.set(String(c.name).trim().toLowerCase(), c);
      });
      const defaultSvcRate = (typeof this.getServiceCommissionRate === 'function') ? this.getServiceCommissionRate() : 10;
      let hasNewTx = false;

      bookings.forEach(b => {
        if (!b) return;
        const code = String(b.bookingCode || '').trim();
        const calSt = String(b.calendarStatus || '');
        const gNotes = String(b.guestNotes || '');
        const isPos = b.isPosReceipt === true || code.startsWith('RCP-') || calSt.includes('POS') || gNotes.includes('[POS');
        if (!isPos || !code || existingIds.has(code)) return;

        let method = 'Cash';
        const mSrc = (calSt + ' ' + gNotes).toLowerCase();
        if (mSrc.includes('qris')) method = 'QRIS';
        else if (mSrc.includes('credit') || mSrc.includes('card')) method = 'Credit';
        else if (mSrc.includes('voucher') || mSrc.includes('gift')) method = 'Voucher / Gift Card';

        const rawBarber = String(b.barberName || b.assignedBarberName || '').trim();
        const barberLow = rawBarber.toLowerCase();
        const barber = staffList.find(s => {
          const sn = String(s.name || '').toLowerCase();
          return sn && (barberLow === sn || barberLow.includes(sn) || sn.includes(barberLow));
        }) || staffList[0];

        const totalNum = Number(b.totalPrice) || 0;
        const rawSvcStr = String(b.serviceName || b.packageName || 'The Cut').trim();
        const parts = rawSvcStr.split(/\s*,\s*|\s+\+\s+/).map(s => s.trim()).filter(Boolean);
        let parsedItems = [];
        let serviceSub = 0;
        let productSub = 0;

        parts.forEach(part => {
          const qm = part.match(/^(.*?)\s*\(x(\d+)\)$/i);
          const itemName = (qm ? qm[1] : part).trim();
          const qty = qm ? Math.max(1, parseInt(qm[2], 10) || 1) : 1;
          const catMatch = catalogByName.get(itemName.toLowerCase()) ||
            catalogLongestFirst.find(c => c && c.name && itemName.toLowerCase().includes(c.name.toLowerCase()));
          const itemType = catMatch ? catMatch.type : 'service';
          const unitPrice = catMatch ? (Number(catMatch.price) || 0) : 0;
          parsedItems.push({
            id: catMatch ? catMatch.id : ('cloud-' + itemName.toLowerCase().replace(/[^a-z0-9]+/g, '-')),
            type: itemType,
            name: itemName,
            price: unitPrice,
            qty: qty
          });
          if (itemType === 'product') productSub += unitPrice * qty;
          else serviceSub += unitPrice * qty;
        });

        // Reconcile parsed subtotals with actual paid total (handles discounts or custom items)
        const parsedSum = serviceSub + productSub;
        if (parsedItems.length === 0) {
          parsedItems = [{ type: 'service', name: rawSvcStr || 'The Cut', price: totalNum, qty: 1 }];
          serviceSub = totalNum;
        } else if (parsedSum === 0 && totalNum > 0) {
          parsedItems[0].price = totalNum;
          serviceSub = parsedItems[0].type === 'product' ? 0 : totalNum;
        } else if (parsedSum > 0 && totalNum < parsedSum) {
          // Pro-rate discount across service vs product fairly
          const ratio = totalNum / parsedSum;
          serviceSub = Math.round(serviceSub * ratio);
        } else if (parsedSum > 0 && totalNum > parsedSum && productSub === 0) {
          serviceSub = totalNum;
        }

        const svcRate = (barber && Number(barber.serviceCommissionRate) >= 0) ? Number(barber.serviceCommissionRate) : defaultSvcRate;
        const svcComm = Math.round(serviceSub * (svcRate / 100));

        const record = {
          id: 'TX-CLOUD-' + code.replace(/[^a-zA-Z0-9]/g, ''),
          receiptNumber: code,
          timestamp: Number(b.timestamp) || Date.now(),
          dateFormatted: b.dateKey || new Date().toISOString().slice(0, 10),
          timeFormatted: b.timeSlot || '11:00 WIB',
          customerId: null,
          customerName: b.guestName || 'Walk-In Guest',
          customerPhone: b.guestPhone || '-',
          barberId: barber ? barber.id : 'barber-aden',
          barberName: barber ? barber.name : (rawBarber || 'Aden'),
          items: parsedItems,
          subtotal: totalNum,
          discount: 0,
          tip: 0,
          total: totalNum,
          paymentMethod: method,
          cashTendered: method === 'Cash' ? totalNum : 0,
          changeDue: 0,
          barberServiceCommission: svcComm,
          barberProductCommission: 0,
          totalBarberCommission: svcComm,
          status: 'Paid',
          notes: gNotes || 'Sinkronisasi Cloud POS Multi-Perangkat',
          branch_id: DEFAULT_BRANCH_ID
        };

        localTxs.unshift(record);
        existingIds.add(code);
        hasNewTx = true;
      });

      if (hasNewTx) {
        setStorage(KEYS.TRANSACTIONS, localTxs);
      }
      return hasNewTx;
    },

    getShiftHistory: function () {
      return getStorage(KEYS.SHIFTS, []);
    },
    // Staff attendance and commission accounting
    getStaff: function () {
      let list = getStorage(KEYS.STAFF, SEED_STAFF);
      let changed = false;
      list.forEach(s => {
        if (s.role && (s.role.includes("Master") || s.role.includes("Senior"))) {
          s.role = "Barber";
          changed = true;
        }
      });
      if (changed) setStorage(KEYS.STAFF, list);
      return list;
    },

    // SOP #12: Clock-in untuk semua peran (Barber 09:30, Bellboy 10:30, Cashier 09:00/14:00 rotasi mingguan) + Late flag
    getIsoWeekNumber: function (dateObj) {
      const d = dateObj ? new Date(dateObj.getTime()) : new Date();
      d.setHours(0, 0, 0, 0);
      d.setDate(d.getDate() + 3 - ((d.getDay() + 6) % 7));
      const week1 = new Date(d.getFullYear(), 0, 4);
      return 1 + Math.round(((d.getTime() - week1.getTime()) / 86400000 - 3 + ((week1.getDay() + 6) % 7)) / 7);
    },

    getShiftRotationOverrides: function () {
      const raw = getStorage(KEYS.SHIFT_ROTATION, {});
      return (raw && typeof raw === 'object' && !Array.isArray(raw)) ? raw : {};
    },

    setShiftScheduleOverride: function (usernameOrId, startHHMM) {
      const key = String(usernameOrId || '').trim().toLowerCase();
      if (!key) return;
      const map = this.getShiftRotationOverrides();
      if (!startHHMM) delete map[key];
      else map[key] = String(startHHMM).trim();
      setStorage(KEYS.SHIFT_ROTATION, map);
      this.logActivity("Ubah Jadwal Masuk", `Jadwal masuk ${key} diatur ke ${startHHMM || 'otomatis'}`);
      return map;
    },

    getScheduledStartForAccount: function (accOrId, dateObj) {
      const d = dateObj || new Date();
      const overrides = this.getShiftRotationOverrides();
      const acc = (typeof accOrId === 'object' && accOrId) ? accOrId : (() => {
        const key = String(accOrId || '').toLowerCase();
        return (this.getAccounts() || []).find(a =>
          String(a.username || '').toLowerCase() === key ||
          String(a.barberId || '').toLowerCase() === key
        ) || { username: key, role: key.startsWith('barber') ? 'Barber' : (key.includes('bellboy') ? 'Bellboy' : 'Cashier') };
      })();
      const u = String(acc.username || '').toLowerCase();
      if (overrides[u]) return overrides[u];
      const role = String(acc.role || '');
      if (role === 'Barber') return '09:30';
      if (role === 'Bellboy') return '10:30';
      if (role === 'Cashier') {
        const weekNum = this.getIsoWeekNumber(d);
        const isOddWeek = (weekNum % 2) === 1;
        if (u === 'kasir1') return isOddWeek ? '09:00' : '14:00';
        if (u === 'kasir2') return isOddWeek ? '14:00' : '09:00';
        return '09:00';
      }
      return '09:00';
    },

    getAllClockableMembers: function () {
      const accounts = (this.getAccounts() || []).filter(a => a && a.active !== false && ['Barber', 'Cashier', 'Bellboy'].includes(a.role));
      const staff = this.getStaff() || [];
      const logs = this.getAttendanceLogs() || [];
      const todayDate = (() => {
        const n = new Date();
        return `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, '0')}-${String(n.getDate()).padStart(2, '0')}`;
      })();

      return accounts.map(acc => {
        const id = acc.barberId || acc.username;
        const staffRec = staff.find(s => s.id === id || s.username === acc.username || (s.name && acc.displayName && s.name.toLowerCase() === acc.displayName.toLowerCase()));
        const latest = logs.find(r =>
          String(r.staffId || '').toLowerCase() === String(id).toLowerCase() ||
          String(r.staffId || '').toLowerCase() === String(acc.username).toLowerCase() ||
          (r.staffName && acc.displayName && r.staffName.toLowerCase() === acc.displayName.toLowerCase())
        );
        const isClockedIn = latest
          ? (String(latest.action || '').toLowerCase() === 'clock-in')
          : Boolean(staffRec && staffRec.isClockedIn);
        const clockInTime = isClockedIn ? ((latest && latest.time) || (staffRec && staffRec.clockInTime) || '') : '';
        const clockInTimestamp = isClockedIn ? ((latest && (Number(latest.clockInTimestamp) || Number(latest.timestamp))) || (staffRec && Number(staffRec.clockInTimestamp)) || 0) : 0;
        const lastClockOutTime = !isClockedIn ? ((latest && latest.time) || (staffRec && staffRec.lastClockOutTime) || '') : '';
        const lastDurationMinutes = !isClockedIn ? ((latest && Number(latest.durationMinutes)) || (staffRec && Number(staffRec.lastDurationMinutes)) || 0) : 0;
        const scheduledStart = this.getScheduledStartForAccount(acc);
        const todayClockIn = logs.find(r =>
          normalizeAttendanceDate(r.date) === todayDate &&
          String(r.action || '').toLowerCase() === 'clock-in' &&
          (String(r.staffId || '').toLowerCase() === String(id).toLowerCase() || String(r.staffId || '').toLowerCase() === String(acc.username).toLowerCase())
        );
        return {
          id: id,
          username: acc.username,
          name: acc.displayName || acc.username,
          role: acc.role,
          chair: acc.chair || '-',
          scheduledStart: scheduledStart,
          shift: acc.role === 'Cashier'
            ? (scheduledStart === '09:00' ? 'Pagi (09:00 - 15:00)' : 'Sore (14:00 - 20:00)')
            : (acc.role === 'Bellboy' ? '10:30 - 20:00' : '09:30 - 20:00'),
          isClockedIn: isClockedIn,
          clockInTime: clockInTime,
          clockInTimestamp: clockInTimestamp,
          lastClockOutTime: lastClockOutTime,
          lastDurationMinutes: lastDurationMinutes,
          isLateToday: Boolean(todayClockIn && todayClockIn.isLate),
          lateMinutesToday: todayClockIn ? (Number(todayClockIn.lateMinutes) || 0) : 0,
          serviceCommissionRate: staffRec ? (staffRec.serviceCommissionRate ?? 10) : 10
        };
      });
    },

    getAttendanceLogs: function () {
      const list = getStorage(KEYS.ATTENDANCE, []);
      return Array.isArray(list) ? list : [];
    },

    pushAttendanceToCloud: async function (record) {
      try {
        if (!record || !this.adminProxyPost) return { ok: false, skipped: true };
        const res = await this.adminProxyPost('log_attendance', {
          timestamp: record.timestamp,
          date: record.date,
          staffId: record.staffId,
          staffName: record.staffName,
          role: record.role || 'Barber',
          attendanceAction: record.action,
          time: record.time,
          clockInTimestamp: record.clockInTimestamp || 0,
          durationMinutes: record.durationMinutes || 0,
          scheduledStart: record.scheduledStart || '',
          isLate: Boolean(record.isLate),
          lateMinutes: Number(record.lateMinutes) || 0,
          branch_id: record.branch_id || DEFAULT_BRANCH_ID
        });
        return { ok: Boolean(res && res.status === 'success'), res };
      } catch (e) {
        return { ok: false, error: e.message };
      }
    },

    syncAttendanceFromCloud: async function () {
      try {
        if (!this.adminProxyGet) return { ok: false, skipped: true };
        const data = await this.adminProxyGet('get_attendance');
        if (!data || data.status !== 'success' || !Array.isArray(data.records)) {
          return { ok: false, error: (data && data.message) || 'Tidak ada data absensi cloud' };
        }
        const cloudRecs = data.records.map(r => r ? Object.assign({}, r, {
          date: normalizeAttendanceDate(r.date),
          scheduledStart: normalizeAttendanceTime(r.scheduledStart),
          time: normalizeAttendanceTime(r.time) ? (normalizeAttendanceTime(r.time) + (/\bWIB\b/i.test(String(r.time || '')) ? ' WIB' : '')) : (r.time || '')
        }) : r);
        const localRecs = this.getAttendanceLogs().map(r => r ? Object.assign({}, r, {
          date: normalizeAttendanceDate(r.date),
          scheduledStart: normalizeAttendanceTime(r.scheduledStart),
          time: normalizeAttendanceTime(r.time) ? (normalizeAttendanceTime(r.time) + (/\bWIB\b/i.test(String(r.time || '')) ? ' WIB' : '')) : (r.time || '')
        }) : r);
        const mergedMap = new Map();
        const keyOf = (r) => `${r.staffId || ''}|${r.action || ''}|${Math.floor((Number(r.timestamp) || 0) / 1000)}`;
        localRecs.forEach(r => { if (r && r.staffId) mergedMap.set(keyOf(r), r); });
        cloudRecs.forEach(r => { if (r && r.staffId) mergedMap.set(keyOf(r), r); });
        const merged = Array.from(mergedMap.values()).sort((a, b) => (Number(b.timestamp) || 0) - (Number(a.timestamp) || 0)).slice(0, 250);
        setStorage(KEYS.ATTENDANCE, merged);

        // Reconcile live staff Clock-In / Clock-Out status from latest event per staff
        const staff = getStorage(KEYS.STAFF, []);
        let changed = false;
        staff.forEach(m => {
          const latest = merged.find(r => r.staffId === m.id || (r.staffName && m.name && r.staffName.toLowerCase() === m.name.toLowerCase()));
          if (!latest) return;
          const isIn = String(latest.action || '').toLowerCase() === 'clock-in';
          if (m.isClockedIn !== isIn || (isIn && m.clockInTimestamp !== latest.clockInTimestamp)) {
            m.isClockedIn = isIn;
            if (isIn) {
              m.clockInTime = latest.time || m.clockInTime;
              m.clockInTimestamp = Number(latest.clockInTimestamp) || Number(latest.timestamp) || Date.now();
            } else {
              m.lastClockOutTime = latest.time || m.lastClockOutTime;
              m.lastDurationMinutes = Number(latest.durationMinutes) || 0;
            }
            changed = true;
          }
        });
        if (changed) setStorage(KEYS.STAFF, staff);
        return { ok: true, count: merged.length, records: merged };
      } catch (e) {
        return { ok: false, error: e.message };
      }
    },

    toggleClockIn: function (staffIdOrUsername) {
      const key = String(staffIdOrUsername || '').trim();
      if (!key) return null;
      let staff = getStorage(KEYS.STAFF, []);
      let member = staff.find(s => s.id === key || s.username === key);
      const acc = (this.getAccounts() || []).find(a =>
        a && (a.username === key || a.barberId === key || String(a.displayName || '').toLowerCase() === key.toLowerCase())
      );

      const now = new Date();
      const nowTs = now.getTime();
      const nowStr = UtilitiesFormatTime(now);
      const dateLocal = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
      const idResolved = (member && member.id) || (acc && (acc.barberId || acc.username)) || key;
      const nameResolved = (member && member.name) || (acc && acc.displayName) || key;
      const roleResolved = (member && member.role) || (acc && acc.role) || 'Cashier';

      // Determine current clocked-in status from member or latest attendance log
      let att = getStorage(KEYS.ATTENDANCE, []);
      const prevLog = att.find(r => r && (r.staffId === idResolved || r.staffId === key));
      const wasClockedIn = member
        ? Boolean(member.isClockedIn)
        : Boolean(prevLog && String(prevLog.action || '').toLowerCase() === 'clock-in');
      const nextClockedIn = !wasClockedIn;

      const prevClockInTs = (member && Number(member.clockInTimestamp)) || (prevLog && (Number(prevLog.clockInTimestamp) || Number(prevLog.timestamp))) || 0;
      let durationMinutes = 0;
      let clockInTs = nextClockedIn ? nowTs : prevClockInTs;
      if (!nextClockedIn && prevClockInTs > 0 && nowTs >= prevClockInTs) {
        durationMinutes = Math.max(1, Math.round((nowTs - prevClockInTs) / 60000));
      }

      // Compute scheduled start & late flag on Clock-In
      const scheduledStart = this.getScheduledStartForAccount(acc || { username: key, role: roleResolved }, now);
      let isLate = false;
      let lateMinutes = 0;
      if (nextClockedIn && /^\d{2}:\d{2}$/.test(scheduledStart)) {
        const [sh, sm] = scheduledStart.split(':').map(Number);
        const schedMins = sh * 60 + sm;
        const actualMins = now.getHours() * 60 + now.getMinutes();
        if (actualMins > schedMins) {
          isLate = true;
          lateMinutes = actualMins - schedMins;
        }
      }

      if (member) {
        member.isClockedIn = nextClockedIn;
        if (nextClockedIn) {
          member.clockInTime = nowStr;
          member.clockInTimestamp = nowTs;
        } else {
          member.lastClockOutTime = nowStr;
          member.lastDurationMinutes = durationMinutes;
        }
        setStorage(KEYS.STAFF, staff);
      }

      const record = {
        timestamp: nowTs,
        date: dateLocal,
        staffId: idResolved,
        staffName: nameResolved,
        role: roleResolved,
        action: nextClockedIn ? "Clock-In" : "Clock-Out",
        time: nowStr,
        clockInTimestamp: clockInTs,
        durationMinutes: durationMinutes,
        scheduledStart: scheduledStart,
        isLate: isLate,
        lateMinutes: lateMinutes,
        branch_id: DEFAULT_BRANCH_ID
      };
      att.unshift(record);
      if (att.length > 250) att = att.slice(0, 250);
      setStorage(KEYS.ATTENDANCE, att);

      const lateTxt = isLate ? ` [TERLAMBAT +${lateMinutes} mnt vs jadwal ${scheduledStart}]` : '';
      this.logActivity("Absensi Staf", `${nameResolved} (${roleResolved}) melakukan ${nextClockedIn ? 'Clock-In (' + nowStr + ')' + lateTxt : 'Clock-Out (' + nowStr + (durationMinutes ? ', durasi ' + durationMinutes + ' mnt' : '') + ')'}`);
      this.pushAttendanceToCloud(record);
      return Object.assign({}, member || { id: idResolved, name: nameResolved, role: roleResolved }, {
        isClockedIn: nextClockedIn,
        clockInTime: nextClockedIn ? nowStr : '',
        clockInTimestamp: clockInTs,
        lastClockOutTime: !nextClockedIn ? nowStr : '',
        lastDurationMinutes: durationMinutes,
        scheduledStart: scheduledStart,
        isLate: isLate,
        lateMinutes: lateMinutes
      });
    },

    getCommissionReport: function (period) {
      // Periode: 'today', 'week', 'month', 'all'
      const transactions = getStorage(KEYS.TRANSACTIONS, []);
      const staffList = this.getStaff();
      const now = new Date();

      const cfg = this.getConfig ? this.getConfig() : {};
      const effSvcRate = (typeof cfg.defaultServiceCommission === 'number' && !isNaN(cfg.defaultServiceCommission))
        ? cfg.defaultServiceCommission : 10;
      const summary = {};
      staffList.forEach(s => {
        summary[s.id] = {
          staffId: s.id,
          staffName: s.name,
          role: s.role,
          serviceCommissionRate: effSvcRate,
          productCommissionRate: 0,
          totalServicesDone: 0,
          totalProductsSold: 0,
          serviceGrossRevenue: 0,
          serviceNetRevenue: 0,
          productGrossRevenue: 0,
          totalGrossRevenue: 0,
          totalTipsReceived: 0,
          earnedServiceCommission: 0,
          earnedProductCommission: 0,
          totalPayoutCommission: 0
        };
      });

      transactions.forEach(tx => {
        if (!tx || tx.voided || String(tx.status || '').toUpperCase() === 'VOID') return;
        const txDate = new Date(tx.timestamp);
        let match = true;

        if (period === 'today') {
          match = txDate.toDateString() === now.toDateString();
        } else if (period === 'week') {
          const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 3600 * 1000);
          match = txDate >= sevenDaysAgo;
        } else if (period === 'month') {
          match = (txDate.getMonth() === now.getMonth() && txDate.getFullYear() === now.getFullYear());
        }

        const rawBid = String(tx.barberId || '').trim().toLowerCase();
        const normBid = rawBid ? (rawBid.startsWith('barber-') ? rawBid : ('barber-' + rawBid)) : '';
        const rawBname = String(tx.barberName || '').trim().toLowerCase();
        const targetStaff = summary[tx.barberId]
          || (normBid ? summary[normBid] : null)
          || (rawBname ? Object.values(summary).find(x => String(x.staffName || '').toLowerCase() === rawBname || rawBname.includes(String(x.staffName || '').toLowerCase())) : null);

        if (match && targetStaff) {
          const s = targetStaff;
          let txSvcGross = 0;
          let txProdGross = 0;
          (tx.items || []).forEach(it => {
            const itTotal = (it.price || 0) * (it.qty || 1);
            if (it.type === 'product') {
              s.totalProductsSold += (it.qty || 1);
              s.productGrossRevenue += itTotal;
              txProdGross += itTotal;
            } else {
              s.totalServicesDone += (it.qty || 1);
              s.serviceGrossRevenue += itTotal;
              txSvcGross += itTotal;
            }
          });
          const txDisc = Math.max(0, Number(tx.discount || 0) + Number(tx.voucherDiscount || 0));
          const txAll = txSvcGross + txProdGross;
          const svcDiscShare = txAll > 0 ? Math.min(txSvcGross, Math.round(txDisc * (txSvcGross / txAll))) : 0;
          const txSvcNet = Math.max(0, txSvcGross - svcDiscShare);
          const computedSvcComm = Math.round(txSvcNet * (effSvcRate / 100));
          s.serviceNetRevenue += txSvcNet;
          s.totalGrossRevenue += txSvcNet;
          s.earnedServiceCommission += computedSvcComm;
          s.earnedProductCommission = 0;
          s.totalTipsReceived = 0;
          s.totalPayoutCommission += computedSvcComm;
        }
      });

      return Object.values(summary);
    },
    // Analytics and business reporting
    getAnalyticsOverview: function () {
      const txs = getStorage(KEYS.TRANSACTIONS, []);
      const customers = getStorage(KEYS.CUSTOMERS, []);
      const now = new Date();

      let revenueToday = 0;
      let revenueThisWeek = 0;
      let revenueThisMonth = 0;
      let totalRevenue = 0;

      const hourlyBusy = {};
      for (let h = 10; h <= 20; h++) {
        hourlyBusy[h] = 0;
      }

      const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 3600 * 1000);

      txs.forEach(t => {
        const d = new Date(t.timestamp);
        const amount = t.total || 0;
        totalRevenue += amount;

        if (d.toDateString() === now.toDateString()) {
          revenueToday += amount;
        }
        if (d >= sevenDaysAgo) {
          revenueThisWeek += amount;
        }
        if (d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear()) {
          revenueThisMonth += amount;
        }

        const hour = d.getHours();
        if (hourlyBusy[hour] !== undefined) {
          hourlyBusy[hour]++;
        }
      });

      // Retensi: Pelanggan Baru vs Pelanggan Kembali (Repeat)
      const repeatCustomersCount = customers.filter(c => (c.visitCount || 0) > 1).length;
      const singleVisitCustomersCount = customers.filter(c => (c.visitCount || 0) <= 1).length;
      const totalCust = customers.length || 1;
      const repeatRatePercent = Math.round((repeatCustomersCount / totalCust) * 100);

      return {
        revenueToday: revenueToday,
        revenueThisWeek: revenueThisWeek,
        revenueThisMonth: revenueThisMonth,
        totalRevenue: totalRevenue,
        totalTransactions: txs.length,
        totalCustomers: customers.length,
        repeatRatePercent: repeatRatePercent,
        repeatCustomersCount: repeatCustomersCount,
        newCustomersCount: singleVisitCustomersCount,
        hourlyBusy: hourlyBusy
      };
    },
    getConfig: function () {
      const cfg = getStorage(KEYS.CONFIG, {
        branchName: "Greenwood Barbers (Kota Baru Parahyangan)",
        branchId: DEFAULT_BRANCH_ID,
        activeRole: "Owner",
        passiveThresholdDays: 35,
        defaultServiceCommission: 10,
        defaultProductCommission: 0,
        enableBarberTips: false,
        breakEvenTarget: 0,
        targetAvgTicket: 0
      });
      if (cfg.defaultServiceCommission === undefined) cfg.defaultServiceCommission = 10;
      cfg.defaultProductCommission = 0;
      cfg.enableBarberTips = false;
      return cfg;
    },

    saveConfig: function (updates) {
      let cfg = this.getConfig();
      cfg = Object.assign(cfg, updates);
      setStorage(KEYS.CONFIG, cfg);
      this.logActivity("Update Konfigurasi", `Pengaturan cabang/CRM diperbarui.`);
      return cfg;
    },

    setActiveRole: function (newRole) {
      let cfg = this.getConfig();
      cfg.activeRole = newRole;
      setStorage(KEYS.CONFIG, cfg);
      this.logActivity("Ganti Peran Akses", `Peran aktif diubah menjadi: ${newRole}`);
      return cfg;
    },
    // Role-based access control
    getRolePermissions: function () {
      const stored = getStorage(KEYS.ROLES, null);
      if (!stored) {
        setStorage(KEYS.ROLES, DEFAULT_ROLE_PERMISSIONS);
        return JSON.parse(JSON.stringify(DEFAULT_ROLE_PERMISSIONS));
      }
      // Ensure Cashier & Barber CRM & analytics_view adhere to strict business isolation
      if (stored.Cashier && stored.Cashier.permissions) {
        let updated = false;
        if (stored.Cashier.permissions.analytics_view === true) {
          stored.Cashier.permissions.analytics_view = false;
          updated = true;
        }
        if (stored.Cashier.permissions.crm_view === true) {
          stored.Cashier.permissions.crm_view = false;
          stored.Cashier.permissions.crm_notes = false;
          stored.Cashier.permissions.crm_phone = false;
          stored.Cashier.permissions.crm_create = false;
          updated = true;
        }
        if (updated) setStorage(KEYS.ROLES, stored);
      }
      if (stored.Barber && stored.Barber.permissions) {
        let updated = false;
        if (stored.Barber.permissions.crm_view === true) {
          stored.Barber.permissions.crm_view = false;
          stored.Barber.permissions.crm_notes = false;
          stored.Barber.permissions.crm_phone = false;
          stored.Barber.permissions.crm_create = false;
          stored.Barber.permissions.crm_export = false;
          updated = true;
        }
        if (updated) setStorage(KEYS.ROLES, stored);
      }
      return stored;
    },

    getRoleDetails: function (roleId) {
      const all = this.getRolePermissions();
      return all[roleId] || DEFAULT_ROLE_PERMISSIONS[roleId] || null;
    },

    saveRolePermissions: function (roleId, newPermissions) {
      const all = this.getRolePermissions();
      if (all[roleId]) {
        all[roleId].permissions = Object.assign({}, all[roleId].permissions, newPermissions);
        setStorage(KEYS.ROLES, all);
        this.logActivity("Update Hak Akses", `Matriks izin peran '${roleId}' berhasil diperbarui.`);
      }
      return all[roleId];
    },

    resetRolePermissionsToDefault: function (roleId) {
      const all = this.getRolePermissions();
      if (DEFAULT_ROLE_PERMISSIONS[roleId]) {
        all[roleId] = JSON.parse(JSON.stringify(DEFAULT_ROLE_PERMISSIONS[roleId]));
        setStorage(KEYS.ROLES, all);
        this.logActivity("Reset Hak Akses", `Matriks izin peran '${roleId}' dikembalikan ke setelan default.`);
      }
      return all[roleId];
    },

    getActiveRole: function () {
      if (typeof sessionStorage !== 'undefined') {
        const sRole = sessionStorage.getItem('greenwood_authenticated_role');
        if (sRole) return sRole;
      }
      return this.getConfig().activeRole || "Owner";
    },

    isSuperAdmin: function () {
      return this.getActiveRole() === 'Owner';
    },

    getActiveBarberId: function () {
      if (typeof sessionStorage !== 'undefined') {
        const s = sessionStorage.getItem('greenwood_active_barber_id');
        if (s) return s;
      }
      return 'barber-aden';
    },

    getActiveBarberName: function () {
      if (typeof sessionStorage !== 'undefined') {
        const s = sessionStorage.getItem('greenwood_active_barber_name');
        if (s) return s;
      }
      const staff = this.getStaff().find(x => x.id === this.getActiveBarberId());
      return staff ? staff.name : 'Aden';
    },

    setActiveBarber: function (barberId, barberName) {
      if (typeof sessionStorage !== 'undefined') {
        sessionStorage.setItem('greenwood_active_barber_id', barberId);
        if (barberName) {
          sessionStorage.setItem('greenwood_active_barber_name', barberName);
        }
      }
    },

    getBarberPins: function () {
      return getStorage(KEYS.BARBER_PINS, DEFAULT_BARBER_PINS);
    },

    saveBarberPins: function (pins) {
      const cur = this.getBarberPins();
      const updated = Object.assign({}, cur, pins);
      setStorage(KEYS.BARBER_PINS, updated);
      return updated;
    },

    getRolePins: function () {
      let pins = getStorage(KEYS.ROLE_PINS, null);
      if (!pins) {
        const legacyPin = localStorage.getItem('greenwood_ledger_passkey_v1');
        pins = Object.assign({}, DEFAULT_ROLE_PINS);
        if (legacyPin && legacyPin.trim()) {
          pins.Owner = legacyPin.trim();
        }
        setStorage(KEYS.ROLE_PINS, pins);
      }
      return pins;
    },

    saveRolePins: function (pins) {
      const current = this.getRolePins();
      const updated = Object.assign({}, current, pins);
      setStorage(KEYS.ROLE_PINS, updated);
      if (updated.Owner) {
        localStorage.setItem('greenwood_ledger_passkey_v1', updated.Owner);
      }
      this.logActivity("Update PIN Peran", "PIN otentikasi peran staf diperbarui.");
      return updated;
    },

    // =========================================================================
    // 9 INDIVIDUAL PRIVATE ACCOUNTS (USERNAME + SHA-256 HASHED PIN)
    // =========================================================================
    hashPinForUsername: function (username, pin) {
      return hashAccountPin(username, pin);
    },

    getAccounts: function () {
      let list = getStorage(KEYS.ACCOUNTS, null);
      if (!Array.isArray(list) || list.length === 0) {
        list = buildDefaultAccounts();
        setStorage(KEYS.ACCOUNTS, list);
      }
      const filtered = list.filter(a => a && a.username !== 'barber5');
      if (filtered.length !== list.length) {
        setStorage(KEYS.ACCOUNTS, filtered);
        return filtered;
      }
      return list;
    },

    saveAccounts: function (accounts, skipCloudPush) {
      if (!Array.isArray(accounts)) return [];
      setStorage(KEYS.ACCOUNTS, accounts);
      if (!skipCloudPush) {
        this.pushAccountsToCloud(accounts);
      }
      return accounts;
    },

    getActiveAccount: function () {
      try {
        if (typeof sessionStorage !== 'undefined') {
          const raw = sessionStorage.getItem(KEYS.ACTIVE_ACCOUNT_SESSION);
          if (raw) {
            const acc = JSON.parse(raw);
            if (acc && acc.username) {
              const canon = { kasir1: 'Nifsi', kasir2: 'Asha', bellboy: 'Pirman', barber1: 'Aden', barber2: 'Ardi', barber3: 'Dio', barber4: 'Ridwan' };
              if (canon[acc.username]) acc.displayName = canon[acc.username];
            }
            return acc;
          }
        }
      } catch (e) { }
      return null;
    },

    setActiveAccount: function (acc) {
      if (!acc) return;
      const safeAcc = {
        username: acc.username,
        displayName: acc.displayName,
        jobTitle: acc.jobTitle || acc.displayName,
        role: acc.role,
        shiftLabel: acc.shiftLabel || '',
        barberId: acc.barberId || '',
        chair: acc.chair || ''
      };
      try {
        if (typeof sessionStorage !== 'undefined') {
          sessionStorage.setItem(KEYS.ACTIVE_ACCOUNT_SESSION, JSON.stringify(safeAcc));
          sessionStorage.setItem('greenwood_authenticated_role', safeAcc.role);
        }
      } catch (e) { }
      this.setActiveRole(safeAcc.role);
      if (safeAcc.role === 'Barber' && safeAcc.barberId) {
        this.setActiveBarber(safeAcc.barberId, safeAcc.displayName);
      }
    },

    clearActiveAccount: function () {
      try {
        if (typeof sessionStorage !== 'undefined') {
          sessionStorage.removeItem(KEYS.ACTIVE_ACCOUNT_SESSION);
          sessionStorage.removeItem('greenwood_authenticated_role');
          sessionStorage.removeItem(AUTH_TOKEN_KEY);
        }
      } catch (e) { }
    },

    getActiveActorLabel: function () {
      const acc = this.getActiveAccount();
      if (acc && acc.username) {
        return `${acc.displayName || acc.role} (@${acc.username})`;
      }
      return this.getActiveRole() || 'Owner';
    },

    getSecurityApiBase: function () {
      return getSecurityApiBaseUrl();
    },

    getAuthToken: function () {
      return getSessionAuthToken();
    },

    setAuthToken: function (token) {
      try {
        if (typeof sessionStorage !== 'undefined') {
          if (token) sessionStorage.setItem(AUTH_TOKEN_KEY, String(token));
          else sessionStorage.removeItem(AUTH_TOKEN_KEY);
        }
      } catch (e) { }
    },

    // SERVER-SIDE AUTHENTICATION (Vercel /api/auth-login -> HMAC-SHA256 Signed 12h Session Token)
    authenticateAccountServer: async function (username, enteredPin) {
      const cleanUser = String(username || '').trim().toLowerCase();
      const cleanPin = String(enteredPin || '').trim();
      if (!cleanUser || !cleanPin) {
        return { ok: false, error: 'Masukkan Username dan PIN / Password Anda.' };
      }
      if (typeof fetch === 'undefined') {
        return { ok: false, error: 'Koneksi jaringan diperlukan untuk login server.' };
      }
      try {
        const res = await fetch(`${getSecurityApiBaseUrl()}/api/auth-login`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ username: cleanUser, pin: cleanPin })
        });
        const data = await res.json().catch(() => null);
        if (!res.ok || !data || !data.ok || !data.token || !data.account) {
          return {
            ok: false,
            statusCode: res.status,
            error: (data && data.error) || 'Username atau PIN tidak sesuai.',
            retryAfterSec: (data && data.retryAfterSec) || 0
          };
        }
        this.setAuthToken(data.token);
        this.setActiveAccount(data.account);
        this.logActivity('Login Terminal (Server Verified)', `${data.account.displayName} (@${data.account.username} • ${data.account.role}) berhasil masuk via server.`, 'auth');
        return { ok: true, account: this.getActiveAccount(), token: data.token, expiresAt: data.expiresAt };
      } catch (err) {
        return { ok: false, error: 'Gagal menghubungi server autentikasi. Periksa koneksi internet Anda.' };
      }
    },

    // SERVER-SIDE SESSION VERIFICATION (Anti DevTools sessionStorage spoofing!)
    verifyServerSession: async function () {
      const token = getSessionAuthToken();
      if (!token || typeof fetch === 'undefined') {
        this.clearActiveAccount();
        return { ok: false, error: 'Belum login.' };
      }
      try {
        const res = await fetch(`${getSecurityApiBaseUrl()}/api/auth-session`, {
          headers: { 'Authorization': `Bearer ${token}` }
        });
        const data = await res.json().catch(() => null);
        if (!res.ok || !data || !data.ok || !data.account) {
          this.clearActiveAccount();
          return { ok: false, error: (data && data.error) || 'Sesi berakhir. Silakan login ulang.' };
        }
        this.setActiveAccount(data.account);
        return { ok: true, account: this.getActiveAccount(), expiresAt: data.expiresAt };
      } catch (err) {
        // Temporary network hiccup while already holding a signed token: preserve UX until next API call validates
        const cached = this.getActiveAccount();
        return cached ? { ok: true, account: cached, offline: true } : { ok: false, error: 'Koneksi terputus.' };
      }
    },

    adminProxyGet: async function (action, queryParams) {
      const token = getSessionAuthToken();
      if (!token || typeof fetch === 'undefined') return null;
      const qs = new URLSearchParams(Object.assign({ action, t: String(Date.now()) }, queryParams || {}));
      const res = await fetch(`${getSecurityApiBaseUrl()}/api/admin-proxy?${qs.toString()}`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (res.status === 401 && typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('greenwood:sessionExpired'));
        return null;
      }
      return res.json().catch(() => null);
    },

    adminProxyPost: async function (action, payload) {
      const token = getSessionAuthToken();
      if (!token || typeof fetch === 'undefined') return null;
      const res = await fetch(`${getSecurityApiBaseUrl()}/api/admin-proxy`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify(Object.assign({ action }, payload || {}))
      });
      if (res.status === 401 && typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('greenwood:sessionExpired'));
        return null;
      }
      return res.json().catch(() => null);
    },

    // Deprecated client-only helper: kept strictly returning error so no caller can bypass server auth
    authenticateAccount: function () {
      return { ok: false, error: 'Gunakan autentikasi server (authenticateAccountServer).' };
    },

    updateAccount: function (username, patch) {
      if (!this.isSuperAdmin()) {
        return { ok: false, error: 'Hanya Owner (Super Admin) yang dapat mengubah akun staf.' };
      }
      const cleanUser = String(username || '').trim().toLowerCase();
      const accounts = this.getAccounts();
      const idx = accounts.findIndex(a => String(a.username || '').toLowerCase() === cleanUser);
      if (idx === -1) return { ok: false, error: 'Akun tidak ditemukan.' };

      const acc = Object.assign({}, accounts[idx]);
      const changes = [];

      if (typeof patch.displayName === 'string' && patch.displayName.trim() && patch.displayName.trim() !== acc.displayName) {
        changes.push(`nama: "${acc.displayName}" -> "${patch.displayName.trim()}"`);
        acc.displayName = patch.displayName.trim();
      }
      if (typeof patch.shiftLabel === 'string' && patch.shiftLabel.trim() !== acc.shiftLabel) {
        acc.shiftLabel = patch.shiftLabel.trim();
        changes.push(`shift: "${acc.shiftLabel}"`);
      }
      if (typeof patch.active === 'boolean' && patch.active !== acc.active) {
        if (acc.username === 'owner' && !patch.active) {
          return { ok: false, error: 'Akun Owner utama tidak boleh dinonaktifkan.' };
        }
        acc.active = patch.active;
        changes.push(patch.active ? 'status: Diaktifkan' : 'status: Dinonaktifkan');
      }
      if (typeof patch.newPin === 'string' && patch.newPin.trim().length > 0) {
        const cleanPin = patch.newPin.trim();
        if (cleanPin.length < 4 || cleanPin.length > 16) {
          return { ok: false, error: 'PIN / Password harus 4 sampai 16 karakter.' };
        }
        acc.pinHash = hashAccountPin(acc.username, cleanPin);
        changes.push('PIN/Password diperbarui');
      }

      if (changes.length === 0) return { ok: true, account: acc, unchanged: true };

      acc.updatedAt = new Date().toISOString();
      acc.updatedBy = this.getActiveActorLabel();
      accounts[idx] = acc;
      this.saveAccounts(accounts, false);

      // Sync linked Barber display name & shift into STAFF roster
      if (acc.role === 'Barber' && acc.barberId) {
        const staffList = this.getStaff();
        const st = staffList.find(s => s.id === acc.barberId);
        if (st) {
          st.name = acc.displayName;
          if (acc.shiftLabel) st.shift = acc.shiftLabel;
          setStorage(KEYS.STAFF, staffList);
        }
      }

      // Refresh active session display if Owner edited their own display name
      const curSession = this.getActiveAccount();
      if (curSession && curSession.username === acc.username) {
        this.setActiveAccount(acc);
      }

      this.logActivity('Kelola Akun Staf', `Akun @${acc.username} diperbarui (${changes.join(', ')}).`, 'auth');
      return { ok: true, account: acc };
    },

    mergeCloudAccounts: function (cloudAccounts) {
      if (!Array.isArray(cloudAccounts) || cloudAccounts.length === 0) return this.getAccounts();
      const local = this.getAccounts();
      const byUser = new Map();
      local.forEach(a => byUser.set(String(a.username).toLowerCase(), a));
      cloudAccounts.forEach(ca => {
        if (!ca || !ca.username) return;
        const key = String(ca.username).trim().toLowerCase();
        if (key === 'barber5') return; // Retired standby slot (4 active chairs: Aden, Ardi, Dio, Ridwan)
        const ex = byUser.get(key);
        const caTime = Date.parse(ca.updatedAt || '') || 0;
        const exTime = ex ? (Date.parse(ex.updatedAt || '') || 0) : 0;
        if (!ex || caTime >= exTime) {
          const canonicalNames = { kasir1: 'Nifsi', kasir2: 'Asha', bellboy: 'Pirman' };
          byUser.set(key, Object.assign({}, ex || {}, {
            username: key,
            displayName: canonicalNames[key] || String(ca.displayName || (ex ? ex.displayName : key)).trim(),
            jobTitle: String(ca.jobTitle || (ex ? ex.jobTitle : ca.role || '')).trim(),
            role: String(ca.role || (ex ? ex.role : 'Barber')).trim(),
            shiftLabel: String(ca.shiftLabel || (ex ? ex.shiftLabel : '')).trim(),
            barberId: String(ca.barberId || (ex ? ex.barberId : '')).trim(),
            chair: String(ca.chair || (ex ? ex.chair : '')).trim(),
            pinHash: ca.pinHash ? String(ca.pinHash).trim() : (ex ? ex.pinHash : ''),
            active: ca.active !== false && String(ca.active).toLowerCase() !== 'false',
            updatedAt: ca.updatedAt || (ex && ex.updatedAt) || '',
            updatedBy: ca.updatedBy || 'cloud'
          }));
        }
      });
      const merged = Array.from(byUser.values());
      setStorage(KEYS.ACCOUNTS, merged);
      return merged;
    },

    // Kept for backward compatibility; strictly blocks generic 0000/1010 shared PINs
    verifyPinAndGetRole: function (enteredPin, username) {
      if (username) {
        const res = this.authenticateAccount(username, enteredPin);
        return res.ok ? res.account.role : null;
      }
      return null;
    },

    verifyRolePin: function (role, enteredPin) {
      if (!enteredPin || !role) return false;
      const clean = String(enteredPin).trim();
      const accounts = this.getAccounts().filter(a => a.role === role && a.active !== false);
      return accounts.some(a => hashAccountPin(a.username, clean) === a.pinHash);
    },

    hasPermission: function (permKey, roleOverride) {
      const role = roleOverride || this.getActiveRole();
      if (role === 'Owner') return true;
      const all = this.getRolePermissions();
      const roleObj = all[role];
      if (!roleObj) return false;
      if (roleObj.isSuperAdmin) return true;
      return !!(roleObj.permissions && roleObj.permissions[permKey]);
    },
    logActivity: function (action, details, category) {
      let logs = getStorage(KEYS.LOGS, []);
      const acc = this.getActiveAccount();
      const actorLabel = this.getActiveActorLabel();
      logs.unshift({
        timestamp: Date.now(),
        dateFormatted: UtilitiesFormatDate(new Date()) + " " + UtilitiesFormatTime(new Date()),
        actor: actorLabel,
        actorUsername: acc ? acc.username : (this.getActiveRole() || 'owner').toLowerCase(),
        actorRole: acc ? acc.role : (this.getActiveRole() || 'Owner'),
        action: action,
        details: details,
        category: category || 'system',
        branch_id: DEFAULT_BRANCH_ID
      });
      // Simpan maksimal 200 log terakhir
      if (logs.length > 200) logs = logs.slice(0, 200);
      setStorage(KEYS.LOGS, logs);
    },

    getActivityLogs: function (limit) {
      const logs = getStorage(KEYS.LOGS, []);
      return limit ? logs.slice(0, limit) : logs;
    },
    // Google Calendar API sandbox simulation
    getSandboxState: function () {
      return getStorage(KEYS.SANDBOX, {
        enabled: false,
        mockDelayMs: 600,
        mockCalendarSuccess: true,
        mockWaSuccess: true,
        lastSimulationPayload: null,
        lastSimulationResponse: null
      });
    },

    setSandboxState: function (state) {
      setStorage(KEYS.SANDBOX, state);
      this.logActivity("Konfigurasi Sandbox", `Mode simulasi API diatur: ${state.enabled ? 'AKTIF (Sandbox)' : 'NON-AKTIF (Live Webhook)'}`);
      return state;
    },

    // ==========================================
    // CLIENT SPEC: GUEST CARD (KARTU TAMU) & UU PDP
    // ==========================================

    /**
     * Buka Kartu Tamu 4-Zona terstruktur dengan isolasi peran & UU PDP
     */
    getGuestCard: function (customerId, requesterRole, requesterBarberId) {
      const cust = this.getCustomerById(customerId);
      if (!cust) return null;

      const role = requesterRole || this.getActiveRole() || 'Owner';
      const barberId = requesterBarberId || this.getActiveBarberId() || '';
      const now = new Date();

      // Sanitasi Catatan Obrolan 3-Layer & Kadaluarsa 60 Hari
      const rawNotes = cust.conversationNotes || [];
      const validNotes = [];
      let pendingFollowUp = null;

      rawNotes.forEach(n => {
        // Cek kadaluarsa 60 hari untuk catatan layer personal
        if (n.layer === 'personal' && n.expiresAt) {
          const exp = new Date(n.expiresAt);
          if (exp < now && !n.isDone) {
            return; // Kadaluarsa otomatis terhapus (purged)
          }
        }

        // Layer 1 (Shared) -> Terbuka untuk semua barber & kasir meja depan
        if (n.layer === 'shared') {
          validNotes.push(n);
        }
        // Layer 2 (Rapport Topics) -> Hanya topik obrolan umum (tanpa detail privat)
        else if (n.layer === 'rapport') {
          validNotes.push(n);
        }
        // Layer 3 (Personal) -> Hanya boleh dilihat oleh barber pembuat catatan (atau audit Owner & Manager)
        else if (n.layer === 'personal') {
          if (role === 'Barber') {
            const activeAcc = this.getActiveAccount();
            const isOwnNote = (activeAcc && n.authorAccount && n.authorAccount === activeAcc.username) || (n.authorBarberId && n.authorBarberId === barberId);
            if (isOwnNote) {
              validNotes.push(n);
              if (n.followUp && !n.isDone) {
                pendingFollowUp = n;
              }
            }
          } else if (role === 'Owner' || role === 'Manager') {
            validNotes.push(Object.assign({}, n, { isAuditView: true, risk: n.risk || this.scanNoteRisk(n.text) }));
          }
          // Kasir (Front of House) TIDAK PERNAH melihat catatan personal layer 3
        }
      });

      // Isolasi nomor telepon untuk Barber (UU PDP)
      const sanitizedPhone = (role === 'Barber')
        ? (cust.phone ? cust.phone.substring(0, 4) + '••••' + cust.phone.slice(-3) : '-')
        : (cust.phone || '-');

      // Sanitasi catatan internal manajer
      const managerNotes = (role === 'Owner' || role === 'Manager') ? (cust.managerNotes || '') : null;

      // Ambil resep pangkas terakhir dan sebelumnya untuk komparasi 2 kunjungan
      // + Gabungkan 6 sudut foto valid terbaru lintas seluruh riwayat kunjungan (agar foto dari cabang/barber sebelumnya tidak pernah hilang saat kunjungan baru belum di-upload ulang!)
      const history = cust.visitHistory || [];
      let lastCut = null;
      let previousCut = null;
      const mergedLatestPhotos = { front: '', left: '', right: '', back: '', top: '', before: '' };

      for (let i = 0; i < history.length; i++) {
        const h = history[i];
        if (!h || !h.cutRecord) continue;
        const hp = h.cutRecord.photos || {};
        ['front', 'left', 'right', 'back', 'top', 'before'].forEach(ang => {
          if (!mergedLatestPhotos[ang] && this.isValidPhotoUrl(hp[ang])) {
            mergedLatestPhotos[ang] = hp[ang];
          }
        });
        if (!lastCut) {
          lastCut = Object.assign({ visitId: h.visitId || ('VST-' + h.date), date: h.date, barberName: h.barberName, serviceName: h.serviceName }, h.cutRecord);
        } else if (!previousCut) {
          previousCut = Object.assign({ visitId: h.visitId || ('VST-' + h.date), date: h.date, barberName: h.barberName, serviceName: h.serviceName }, h.cutRecord);
        }
      }
      const hasAnyMergedPhoto = Object.values(mergedLatestPhotos).some(Boolean);
      if (lastCut) {
        lastCut.photos = Object.assign({}, lastCut.photos || {}, mergedLatestPhotos);
      } else if (hasAnyMergedPhoto) {
        lastCut = {
          visitId: (history[0] && history[0].visitId) || '',
          date: (history[0] && history[0].date) || cust.lastVisit || '-',
          barberName: (history[0] && history[0].barberName) || cust.lastBarber || 'Barber',
          serviceName: (history[0] && history[0].serviceName) || 'The Cut',
          photos: mergedLatestPhotos
        };
      }

      return {
        customer: {
          id: cust.id,
          name: cust.name,
          howToAddress: cust.howToAddress || cust.name.split(' ')[0],
          phone: sanitizedPhone,
          rawPhone: (role !== 'Barber') ? cust.phone : null,
          email: cust.email || '-',
          birthday: cust.birthday || '-',
          tags: cust.tags || [],
          visitCount: computeEffectiveVisitCount(cust),
          lastVisit: cust.lastVisit || (history[0] ? history[0].date : '-'),
          lastBarber: cust.lastBarber || (history[0] ? history[0].barberName : 'Barber'),
          totalSpend: cust.totalSpend || 0,
          internalNotes: cust.internalNotes || '',
          handoverNote: cust.handoverNote || null,
          managerNotes: managerNotes
        },
        hospitality: cust.hospitality || {
          drinkPreference: "Air Mineral / Kopi Hitam",
          chatPreference: "quiet",
          preferredBarber: cust.lastBarber || "Aden",
          sensitivities: "Tidak ada keluhan alergi",
          specialNotes: ""
        },
        consent: cust.consent || {
          referencePhotos: false,
          portfolioUse: false,
          agreedAt: null,
          wordingVersion: "UU-PDP-2026.1",
          agreedWithStaffId: null,
          withdrawnDate: null
        },
        rapportTopics: cust.rapportTopics || [],
        conversationNotes: validNotes,
        pendingFollowUp: pendingFollowUp,
        lastCut: lastCut,
        previousCut: previousCut,
        allVisits: history,
        permissions: {
          canUploadPhotos: (role !== 'Cashier'),
          canDeletePhotos: (role === 'Owner' || role === 'Manager'),
          canEditHospitality: (role !== 'Barber'),
          canAddRapport: true,
          canEditRecipe: (role !== 'Cashier'),
          canViewPhone: (role !== 'Barber')
        }
      };
    },

    /**
     * Fitur 1-Tap 'Repeat Last Cut': Mengkopi resep kunjungan sebelumnya ke sesi hari ini
     */
    repeatLastCut: function (customerId) {
      const card = this.getGuestCard(customerId);
      if (!card || !card.lastCut) return null;

      // Salin struktur resep tetap tanpa ID kunjungan lama
      const recipeCopy = Object.assign({}, card.lastCut);
      delete recipeCopy.visitId;
      delete recipeCopy.date;
      return recipeCopy;
    },

    /**
     * Ambil ringkasan Detail Potongan (Cut Record) terakhir pelanggan secara konsisten
     */
    getLatestCutSummary: function (customerOrId) {
      const cust = (typeof customerOrId === 'string') ? this.getCustomerById(customerOrId) : customerOrId;
      if (!cust || !Array.isArray(cust.visitHistory)) return null;
      for (let i = 0; i < cust.visitHistory.length; i++) {
        const v = cust.visitHistory[i];
        if (v && v.cutRecord && (v.cutRecord.styleName || v.cutRecord.sidesBackGuard || v.cutRecord.topLengthTechnique || v.cutRecord.neckline)) {
          const cr = v.cutRecord;
          const parts = [cr.styleName, cr.sidesBackGuard, cr.topLengthTechnique, cr.neckline].filter(Boolean);
          return Object.assign({}, cr, {
            visitId: v.visitId || ('VST-' + v.date),
            date: v.date || '-',
            barberName: v.barberName || cust.lastBarber || 'Barber',
            serviceName: v.serviceName || 'The Cut',
            summaryLine: parts.join(' • ')
          });
        }
      }
      return null;
    },

    /**
     * Simpan Resep Pangkas (Cut Record) ke Kunjungan Tertentu
     */
    saveCutRecord: function (customerId, visitId, cutRecordData) {
      const list = getStorage(KEYS.CUSTOMERS, []);
      const idx = list.findIndex(c => c.id === customerId);
      if (idx === -1) return null;

      const cust = list[idx];
      cust.visitHistory = cust.visitHistory || [];
      const nowStr = new Date().toISOString().split('T')[0];
      let visit = visitId
        ? cust.visitHistory.find(v => (v.visitId === visitId || v.date === visitId))
        : cust.visitHistory.find(v => v.date === nowStr);

      if (!visit) {
        // Buat catatan resep tanpa membuat struk kasir palsu
        visit = {
          visitId: visitId || ('VST-' + nowStr + '-' + Date.now().toString().slice(-4)),
          date: nowStr,
          receiptId: '',
          barberName: this.getActiveBarberName() || 'Barber',
          barberId: this.getActiveBarberId() || 'barber-aden',
          chair: 'Kursi 1',
          serviceName: 'The Cut',
          total: 0,
          tip: 0,
          status: 'recipe_record',
          rebookedAtCheckout: false
        };
        cust.visitHistory.unshift(visit);
        cust.visitCount = computeEffectiveVisitCount(cust);
        cust.lastVisit = visit.date;
        cust.lastBarber = visit.barberName;
      }

      // Evaluasi apakah kartu memenuhi syarat lengkap & cegah duplikasi base64 foto antar kunjungan
      // (Foto yang sudah tersimpan di kunjungan sebelumnya tetap tampil di Zona 4 lewat pewarisan getGuestCard()
      //  tanpa menggandakan ukuran JSON melewati batas 50.000 karakter sel Google Sheets!)
      const prevPhotos = (visit.cutRecord && visit.cutRecord.photos) ? visit.cutRecord.photos : {};
      const incomingPhotos = cutRecordData.photos || {};
      const hasSamePhotoInOtherVisit = (angleKey, candidateUrl) => {
        if (!this.isValidPhotoUrl(candidateUrl)) return false;
        return cust.visitHistory.some(otherV =>
          otherV && otherV !== visit && otherV.cutRecord && otherV.cutRecord.photos &&
          otherV.cutRecord.photos[angleKey] === candidateUrl
        );
      };
      const cleanPhotos = {};
      ['front', 'left', 'right', 'back', 'top', 'before'].forEach(ang => {
        const inc = incomingPhotos[ang];
        const prv = prevPhotos[ang];
        if (this.isValidPhotoUrl(inc)) {
          cleanPhotos[ang] = hasSamePhotoInOtherVisit(ang, inc) ? '' : inc;
        } else if (this.isValidPhotoUrl(prv)) {
          cleanPhotos[ang] = hasSamePhotoInOtherVisit(ang, prv) ? '' : prv;
        } else {
          cleanPhotos[ang] = '';
        }
      });
      const hasValidAngleAnyVisit = (angleKey) => {
        if (this.isValidPhotoUrl(cleanPhotos[angleKey])) return true;
        return cust.visitHistory.some(otherV =>
          otherV && otherV !== visit && otherV.cutRecord && otherV.cutRecord.photos &&
          this.isValidPhotoUrl(otherV.cutRecord.photos[angleKey])
        );
      };
      const isComplete = Boolean(
        cutRecordData.styleName &&
        cutRecordData.sidesBackGuard &&
        cutRecordData.topLengthTechnique &&
        cutRecordData.neckline &&
        cutRecordData.verdict &&
        hasValidAngleAnyVisit('front') &&
        hasValidAngleAnyVisit('back')
      );

      visit.cutRecord = Object.assign({}, cutRecordData, { photos: cleanPhotos, isComplete: isComplete });
      const summaryParts = [
        cutRecordData.styleName,
        cutRecordData.sidesBackGuard,
        cutRecordData.topLengthTechnique,
        cutRecordData.neckline
      ].filter(Boolean);
      if (summaryParts.length > 0 && (!cust.internalNotes || String(cust.internalNotes).startsWith('✂️'))) {
        cust.internalNotes = '✂️ ' + summaryParts.join(' • ');
      }
      cust.updatedAt = new Date().toISOString();
      setStorage(KEYS.CUSTOMERS, list);
      this.pushGuestCardToCloud(cust);

      this.logActivity(
        "Simpan Resep Pangkas",
        `Resep pangkas '${cutRecordData.styleName || 'Gaya'}' tamu ID: ${customerId} disimpan oleh ${this.getActiveBarberName() || 'Barber'}. Status: ${isComplete ? 'LENGKAP' : 'BELUM LENGKAP'}`
      );
      return cust;
    },

    /**
     * Auto-Save Foto Pangkas per Sudut (Front, Left, Right, Back, Top, Before)
     * Langsung tersimpan ke arsip resep tamu tanpa harus klik tombol simpan manual
     */
    isValidPhotoUrl: function(val) {
      if (typeof val !== 'string') return false;
      const s = val.trim();
      if (!s || s === '[LOCAL_PHOTO]') return false;
      if (s.startsWith('data:image/')) return s.length > 60;
      if (/^https?:\/\//i.test(s) && !/\/assets\/cuts\/cust001_/i.test(s)) return true;
      return false;
    },

    compressPhotoForCloud: function(imgEl, targetMaxChars) {
      const maxChars = Number(targetMaxChars) || 6400;
      const steps = [
        { maxDim: 320, q: 0.72 },
        { maxDim: 320, q: 0.58 },
        { maxDim: 280, q: 0.52 },
        { maxDim: 240, q: 0.48 },
        { maxDim: 200, q: 0.42 },
        { maxDim: 160, q: 0.38 }
      ];
      let best = '';
      for (let i = 0; i < steps.length; i++) {
        const st = steps[i];
        let w = imgEl.naturalWidth || imgEl.width || st.maxDim;
        let h = imgEl.naturalHeight || imgEl.height || st.maxDim;
        if (w > st.maxDim || h > st.maxDim) {
          if (w > h) { h = Math.max(1, Math.round((h * st.maxDim) / w)); w = st.maxDim; }
          else { w = Math.max(1, Math.round((w * st.maxDim) / h)); h = st.maxDim; }
        }
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(imgEl, 0, 0, w, h);
        best = canvas.toDataURL('image/jpeg', st.q);
        if (best.length <= maxChars) return best;
      }
      return best;
    },

    savePhotoAngle: function (customerId, angle, photoDataUrl) {
      const list = getStorage(KEYS.CUSTOMERS, []);
      const idx = list.findIndex(c => c.id === customerId);
      if (idx === -1) return false;

      const cust = list[idx];
      cust.visitHistory = cust.visitHistory || [];
      let visit = cust.visitHistory[0];

      if (!visit) {
        const nowStr = new Date().toISOString().split('T')[0];
        visit = {
          visitId: 'VST-PHOTO-' + nowStr + '-' + Date.now().toString().slice(-4),
          date: nowStr,
          receiptId: '',
          barberName: this.getActiveBarberName() || 'Barber',
          barberId: this.getActiveBarberId() || 'barber-aden',
          chair: 'Kursi 1',
          serviceName: 'The Cut',
          total: 0,
          tip: 0,
          status: 'photo_record',
          rebookedAtCheckout: false
        };
        cust.visitHistory.unshift(visit);
        cust.visitCount = computeEffectiveVisitCount(cust);
        cust.lastVisit = visit.date;
        cust.lastBarber = visit.barberName;
      }

      if (!visit.cutRecord) {
        // Warisi resep asli dari kunjungan sebelumnya (jika tamu lama) — JANGAN PERNAH mengarang resep palsu!
        let prevRec = null;
        for (let pi = 1; pi < cust.visitHistory.length; pi++) {
          if (cust.visitHistory[pi] && cust.visitHistory[pi].cutRecord) {
            prevRec = cust.visitHistory[pi].cutRecord;
            break;
          }
        }
        visit.cutRecord = {
          styleName: (prevRec && prevRec.styleName) || '',
          sidesBackGuard: (prevRec && prevRec.sidesBackGuard) || '',
          fadeHeightType: (prevRec && prevRec.fadeHeightType) || '',
          topLengthTechnique: (prevRec && prevRec.topLengthTechnique) || '',
          fringePart: (prevRec && prevRec.fringePart) || '',
          neckline: (prevRec && prevRec.neckline) || '',
          beard: (prevRec && prevRec.beard) || '',
          productsUsed: (prevRec && prevRec.productsUsed) || '',
          styling: (prevRec && prevRec.styling) || '',
          hairNotes: (prevRec && prevRec.hairNotes) || '',
          verdict: (prevRec && prevRec.verdict) || 'loved',
          nextTimeNotes: (prevRec && prevRec.nextTimeNotes) || '',
          photos: {}
        };
      }

      visit.cutRecord.photos = visit.cutRecord.photos || {};
      visit.cutRecord.photos[angle] = photoDataUrl;

      // Update avatar jika foto sudut depan
      if (angle === 'front') {
        cust.avatarUrl = photoDataUrl;
      }

      // Evaluasi apakah kartu memenuhi syarat lengkap
      const p = visit.cutRecord.photos;
      visit.cutRecord.isComplete = Boolean(
        visit.cutRecord.styleName &&
        visit.cutRecord.sidesBackGuard &&
        visit.cutRecord.topLengthTechnique &&
        visit.cutRecord.neckline &&
        visit.cutRecord.verdict &&
        this.isValidPhotoUrl(p.front) &&
        this.isValidPhotoUrl(p.back)
      );

      cust.updatedAt = new Date().toISOString();
      setStorage(KEYS.CUSTOMERS, list);
      this.pushGuestCardToCloud(cust);
      this.logActivity(
        "Upload Foto Pangkas",
        `Foto sudut '${angle}' berhasil disimpan permanen ke database untuk tamu ${cust.name} (${customerId}). Status resep: ${visit.cutRecord.isComplete ? 'LENGKAP' : 'BELUM LENGKAP'}`
      );
      return true;
    },

    /**
     * Catat Persetujuan Foto UU PDP (Undang-Undang No 27 Tahun 2022)
     */
    recordPhotoConsent: function (customerId, consentData) {
      const list = getStorage(KEYS.CUSTOMERS, []);
      const idx = list.findIndex(c => c.id === customerId);
      if (idx === -1) return null;

      const cust = list[idx];
      cust.consent = {
        referencePhotos: Boolean(consentData.referencePhotos),
        portfolioUse: Boolean(consentData.portfolioUse),
        agreedAt: new Date().toISOString(),
        wordingVersion: "UU-PDP-2026.1",
        agreedWithStaffId: this.getActiveBarberId() || 'barber-aden',
        withdrawnDate: null
      };

      cust.updatedAt = new Date().toISOString();
      setStorage(KEYS.CUSTOMERS, list);
      this.pushGuestCardToCloud(cust);
      this.logActivity(
        "Persetujuan UU PDP Dicatat",
        `Persetujuan foto tamu ID: ${customerId} diperbarui (Foto Referensi: ${cust.consent.referencePhotos ? 'YA' : 'TIDAK'}, Portofolio Medsos: ${cust.consent.portfolioUse ? 'YA' : 'TIDAK'})`
      );
      return cust;
    },

    /**
     * Cabut Persetujuan UU PDP & Hapus Semua Foto Permanen (Deleted, not hidden)
     */
    withdrawPhotoConsent: function (customerId) {
      const list = getStorage(KEYS.CUSTOMERS, []);
      const idx = list.findIndex(c => c.id === customerId);
      if (idx === -1) return null;

      const cust = list[idx];
      cust.consent = {
        referencePhotos: false,
        portfolioUse: false,
        agreedAt: cust.consent ? cust.consent.agreedAt : null,
        wordingVersion: "UU-PDP-2026.1",
        agreedWithStaffId: this.getActiveBarberId() || 'STAFF',
        withdrawnDate: new Date().toISOString()
      };

      // UU PDP: Hapus seluruh foto dari riwayat kunjungan (tidak hanya disembunyikan) + sinkron hapus ke Cloud
      if (cust.visitHistory) {
        cust.visitHistory.forEach(v => {
          if (v.cutRecord && v.cutRecord.photos) {
            v.cutRecord.photos = { front: "", left: "", right: "", back: "", top: "", before: "" };
            v.cutRecord.isComplete = false;
          }
        });
      }
      cust.avatarUrl = '';
      cust.updatedAt = new Date().toISOString();

      setStorage(KEYS.CUSTOMERS, list);
      this.pushGuestCardToCloud(cust);
      this.logActivity(
        "Pencabutan Izin Foto UU PDP",
        `Tamu ID: ${customerId} mencabut izin foto. Seluruh file foto pangkas telah dihapus permanen dari basis data.`
      );
      return cust;
    },

    /**
     * Hapus Foto Pangkas Spesifik (Manager / Owner dengan audit log wajib)
     */

    /**
     * Kebijakan Retensi Permanen Greenwood: Foto di Kartu Tamu TIDAK pernah dihapus otomatis.
     */
    purgeInactivePhotos: function() {
      return 0;
    },

    /**
     * Catatan Handover (Pilihan Sadar Barber Langganan saat Digantikan Rekan)
     */
    saveHandoverNote: function (customerId, handoverText) {
      const list = getStorage(KEYS.CUSTOMERS, []);
      const cust = list.find(c => c.id === customerId);
      if (!cust) return false;
      const role = this.getActiveRole();
      const acc = this.getActiveAccount();
      const cleanText = String(handoverText || '');
      if (role === 'Barber' && cleanText.trim() === '' && cust.handoverNote && cust.handoverNote.text) {
        return false; // Append-only: hanya Owner & Manager yang boleh menghapus handover
      }
      const risk = this.scanNoteRisk(cleanText);
      const authorName = acc ? `${acc.displayName} (@${acc.username})` : (this.getActiveBarberName() || role);

      cust.handoverNote = {
        text: cleanText,
        authorAccount: acc ? acc.username : '',
        authorBarberId: (acc && acc.barberId) || this.getActiveBarberId() || '',
        authorBarberName: authorName,
        risk: risk,
        updatedAt: new Date().toISOString()
      };
      cust.updatedAt = new Date().toISOString();
      setStorage(KEYS.CUSTOMERS, list);
      this.logActivity(
        risk.isRisky ? "Peringatan Catatan Berisiko" : "Catatan Handover Disimpan",
        `Pesan handover tamu ${cust.name} (${customerId}) diperbarui oleh ${authorName}${risk.isRisky ? ` [RISIKO: ${risk.matchedKeywords.join(', ')}]` : ''}`,
        risk.isRisky ? "risk" : "system"
      );
      if (risk.isRisky) {
        this.pushModerationEventToCloud({
          eventType: 'RISKY_NOTE_FLAGGED',
          customerId: customerId,
          customerName: cust.name,
          originalAuthor: authorName,
          severity: risk.severity,
          matchedKeywords: `${risk.categories.join(' / ')}: ${risk.matchedKeywords.join(', ')}`,
          beforeText: '',
          afterText: cleanText,
          reason: 'Terdeteksi otomatis pada catatan handover'
        });
      }
      this.pushGuestCardToCloud(cust);
      return true;
    },

    deleteHandoverNote: function (customerId, reason) {
      const role = this.getActiveRole();
      if (role !== 'Owner' && role !== 'Manager') return false;
      const list = getStorage(KEYS.CUSTOMERS, []);
      const cust = list.find(c => c.id === customerId);
      if (!cust || !cust.handoverNote || !cust.handoverNote.text) return false;
      const oldText = cust.handoverNote.text;
      const oldAuthor = cust.handoverNote.authorBarberName || '-';
      cust.handoverNote = { text: '', authorBarberName: '', updatedAt: new Date().toISOString() };
      cust.updatedAt = new Date().toISOString();
      setStorage(KEYS.CUSTOMERS, list);
      this.logActivity(
        "Moderasi Hapus Handover",
        `Handover tamu ${cust.name} oleh ${oldAuthor} dihapus: "${oldText}". Alasan: ${reason || 'Moderasi kebijakan toko'}`,
        "moderation"
      );
      this.pushModerationEventToCloud({
        eventType: 'HANDOVER_NOTE_DELETED',
        customerId: customerId,
        customerName: cust.name,
        originalAuthor: oldAuthor,
        severity: 'high',
        matchedKeywords: '',
        beforeText: oldText,
        afterText: '',
        reason: reason || 'Moderasi kebijakan toko'
      });
      this.pushGuestCardToCloud(cust);
      return true;
    },

    /**
     * KPI No-Show dan Pembatalan Terlambat (100% real data, 0 saat kosong)
     */
    getNoShowAndLostMinutesStats: function () {
      const bookings = (window.GreenwoodBookingStore && window.GreenwoodBookingStore.getBookings)
        ? (window.GreenwoodBookingStore.getBookings() || [])
        : [];
      const noShows = bookings.filter(b => String(b.status || '').toLowerCase() === 'no-show');
      const cancelled = bookings.filter(b => String(b.status || '').toLowerCase() === 'cancelled');
      const lostMins = noShows.reduce((s, b) => s + (Number(b.totalDuration) || 45), 0);
      return {
        weeklyNoShows: noShows.length,
        weeklyLateCancels: cancelled.length,
        lostMinutesWeekly: lostMins,
        trend: noShows.length === 0 ? "Belum ada no-show tercatat" : `${noShows.length} sesi no-show`
      };
    },

    /**
     * KPI Tamu Baru Berdasarkan Sumber (100% real data dari CRM)
     */
    getNewGuestsBySourceStats: function () {
      const customers = getStorage(KEYS.CUSTOMERS, []);
      if (customers.length === 0) {
        return [
          { source: "Instagram / TikTok / Medsos", pct: 0, count: 0 },
          { source: "Rekomendasi Teman / Komunitas KBP", pct: 0, count: 0 },
          { source: "Website greenwood.id", pct: 0, count: 0 }
        ];
      }
      const counts = { ig: 0, kbp: 0, web: 0 };
      customers.forEach(c => {
        const s = String(c.acquisitionSource || c.source || '').toLowerCase();
        if (s.includes('insta') || s.includes('tiktok')) counts.ig++;
        else if (s.includes('kbp') || s.includes('teman')) counts.kbp++;
        else counts.web++;
      });
      const t = customers.length;
      return [
        { source: "Instagram / TikTok / Medsos", pct: Math.round(counts.ig / t * 100), count: counts.ig },
        { source: "Rekomendasi Teman / Komunitas KBP", pct: Math.round(counts.kbp / t * 100), count: counts.kbp },
        { source: "Website greenwood.id", pct: Math.round(counts.web / t * 100), count: counts.web }
      ];
    },

    deleteCutPhotos: function (customerId, visitId, reason) {
      const role = this.getActiveRole();
      if (role !== 'Owner' && role !== 'Manager') {
        alert("Akses Ditolak: Hanya Store Manager dan Owner yang berwenang menghapus foto pangkas.");
        return false;
      }

      const list = getStorage(KEYS.CUSTOMERS, []);
      const cust = list.find(c => c.id === customerId);
      if (!cust || !cust.visitHistory) return false;

      const visit = cust.visitHistory.find(v => (v.visitId === visitId || v.date === visitId));
      if (visit && visit.cutRecord && visit.cutRecord.photos) {
        visit.cutRecord.photos = { front: "", left: "", right: "", back: "", top: "" };
        visit.cutRecord.isComplete = false;
        setStorage(KEYS.CUSTOMERS, list);

        this.logActivity(
          "Audit Penghapusan Foto",
          `Foto kunjungan '${visitId}' tamu ID: ${customerId} dihapus oleh ${role}. Alasan: ${reason || 'Permintaan penghapusan UU PDP'}`
        );
        return true;
      }
      return false;
    },

    // =========================================================================
    // ANTI-RISK SCANNER & OWNER/MANAGER MODERATION FOR GUEST CARD NOTES
    // =========================================================================
    scanNoteRisk: function (text) {
      const raw = String(text || '');
      const lower = raw.toLowerCase();
      if (!lower.trim()) {
        return { isRisky: false, severity: 'none', categories: [], matchedKeywords: [] };
      }

      const rules = [
        {
          category: 'Anti-Poaching / Transaksi Luar',
          severity: 'high',
          keywords: [
            'no wa pribadi', 'nomor pribadi', 'wa pribadi', 'chat pribadi', 'hubungi saya',
            'potong di luar', 'cukur di luar', 'pindah tempat', 'pindah barber', 'buka sendiri',
            'transfer pribadi', 'rekening pribadi', 'bca saya', 'mandiri saya', 'bri saya',
            'dana saya', 'gopay saya', 'ovo saya', 'home service pribadi', 'bayar langsung',
            'jangan lewat kasir', 'tanpa nota', 'diskon pribadi'
          ]
        },
        {
          category: 'Etika / Kata Kasar / Konflik',
          severity: 'high',
          keywords: [
            'bodoh', 'tolol', 'goblok', 'anjing', 'bangsat', 'bego', 'brengsek',
            'pelit', 'nyebelin', 'sombong', 'penipu', 'bohong', 'selingkuh', 'bajingan'
          ]
        },
        {
          category: 'Sensitif UU PDP (SARA / Politik / Medis)',
          severity: 'medium',
          keywords: [
            'politik', 'partai', 'pemilu', 'pilpres', 'agama', 'rasis', 'sara',
            'hutang', 'utang', 'pinjol', 'cerai', 'penyakit', 'kanker', 'hiv',
            'depresi', 'narkoba', 'judi', 'slot online'
          ]
        }
      ];

      const categories = [];
      const matchedKeywords = [];
      let severity = 'none';

      rules.forEach(r => {
        const hits = r.keywords.filter(kw => lower.includes(kw));
        if (hits.length > 0) {
          categories.push(r.category);
          hits.forEach(h => { if (!matchedKeywords.includes(h)) matchedKeywords.push(h); });
          if (r.severity === 'high' || severity === 'none') severity = r.severity;
        }
      });

      // Detect bare phone numbers (e.g. 081234567890 or +62812...) typed inside barber notes
      const phoneMatch = raw.match(/(?:\+62|62|0)8[1-9][0-9\-\s]{7,12}/);
      if (phoneMatch) {
        if (!categories.includes('Anti-Poaching / Nomor Kontak Pribadi')) {
          categories.push('Anti-Poaching / Nomor Kontak Pribadi');
        }
        matchedKeywords.push(phoneMatch[0].trim());
        severity = 'high';
      }

      return {
        isRisky: matchedKeywords.length > 0,
        severity: severity,
        categories: categories,
        matchedKeywords: matchedKeywords
      };
    },

    /**
     * Tambah Catatan Obrolan 3-Layer (Append-Only untuk Barber; risiko otomatis terdeteksi & dilaporkan)
     */
    addConversationNote: function (customerId, noteData) {
      const list = getStorage(KEYS.CUSTOMERS, []);
      const idx = list.findIndex(c => c.id === customerId);
      if (idx === -1) return null;

      const cust = list[idx];
      cust.conversationNotes = cust.conversationNotes || [];

      const text = String(noteData.text || '').trim();
      if (!text) return null;
      const risk = this.scanNoteRisk(text);
      const activeAcc = this.getActiveAccount();
      const activeRole = this.getActiveRole() || 'Owner';
      const authorName = activeAcc
        ? activeAcc.displayName
        : (activeRole === 'Barber' ? (this.getActiveBarberName() || 'Barber') : activeRole);
      const authorAccount = activeAcc ? activeAcc.username : activeRole.toLowerCase();
      const authorBarberId = (activeAcc && activeAcc.barberId) || (activeRole === 'Barber' ? this.getActiveBarberId() : '');

      const newNote = {
        id: 'CN-' + Date.now() + '-' + Math.floor(Math.random() * 1000),
        authorAccount: authorAccount,
        authorRole: activeRole,
        authorBarberId: authorBarberId,
        authorBarberName: authorName,
        layer: noteData.layer || 'shared',
        text: text,
        originalText: text,
        followUp: Boolean(noteData.followUp),
        followUpText: noteData.followUpText || '',
        isDone: false,
        risk: risk,
        moderatedBy: null,
        moderatedAt: null,
        moderationReason: '',
        createdAt: new Date().toISOString(),
        expiresAt: (noteData.layer === 'personal') ? new Date(Date.now() + 60 * 24 * 60 * 60 * 1000).toISOString() : null
      };

      cust.conversationNotes.push(newNote);
      cust.updatedAt = new Date().toISOString();
      setStorage(KEYS.CUSTOMERS, list);

      this.logActivity(
        risk.isRisky ? "Peringatan Catatan Berisiko" : "Catatan Obrolan Ditambahkan",
        `Tamu ${cust.name} (${customerId}) • Layer '${newNote.layer}' oleh ${authorName} (@${authorAccount})${risk.isRisky ? ` — [TERDETEKSI ${risk.categories.join(', ')}: ${risk.matchedKeywords.join(', ')}] "${text}"` : ''}`,
        risk.isRisky ? "risk" : "system"
      );

      if (risk.isRisky) {
        this.pushModerationEventToCloud({
          eventType: 'RISKY_NOTE_FLAGGED',
          customerId: customerId,
          customerName: cust.name,
          originalAuthor: `${authorName} (@${authorAccount})`,
          severity: risk.severity,
          matchedKeywords: `${risk.categories.join(' / ')}: ${risk.matchedKeywords.join(', ')}`,
          beforeText: '',
          afterText: text,
          reason: 'Deteksi otomatis kata/topik berisiko'
        });
      }

      this.pushGuestCardToCloud(cust);
      return newNote;
    },

    /**
     * Edit Catatan Obrolan Barber — KHUSUS OWNER & MANAGER (tercatat sebelum & sesudah di Audit Trail)
     */
    editConversationNote: function (customerId, noteId, newText, reason) {
      const role = this.getActiveRole();
      if (role !== 'Owner' && role !== 'Manager') {
        return { ok: false, error: 'Akses Ditolak: Hanya Owner dan Store Manager yang berwenang mengedit catatan tamu.' };
      }
      const cleanNew = String(newText || '').trim();
      if (!cleanNew) return { ok: false, error: 'Isi catatan tidak boleh kosong. Gunakan tombol Hapus untuk menghapus.' };

      const list = getStorage(KEYS.CUSTOMERS, []);
      const cust = list.find(c => c.id === customerId);
      if (!cust || !Array.isArray(cust.conversationNotes)) return { ok: false, error: 'Catatan tidak ditemukan.' };
      const note = cust.conversationNotes.find(n => n.id === noteId);
      if (!note) return { ok: false, error: 'Catatan tidak ditemukan.' };

      const beforeText = note.text;
      if (!note.originalText) note.originalText = beforeText;
      note.text = cleanNew;
      if (note.followUp) note.followUpText = cleanNew;
      note.risk = this.scanNoteRisk(cleanNew);
      note.moderatedBy = this.getActiveActorLabel();
      note.moderatedAt = new Date().toISOString();
      note.moderationReason = String(reason || 'Koreksi redaksi / kebijakan bisnis').trim();
      cust.updatedAt = new Date().toISOString();
      setStorage(KEYS.CUSTOMERS, list);

      const origAuthor = `${note.authorBarberName || 'Barber'}${note.authorAccount ? ` (@${note.authorAccount})` : ''}`;
      this.logActivity(
        "Moderasi Edit Catatan",
        `Tamu ${cust.name} • Penulis asli: ${origAuthor} • "${beforeText}" -> "${cleanNew}" • Alasan: ${note.moderationReason}`,
        "moderation"
      );
      this.pushModerationEventToCloud({
        eventType: 'NOTE_EDITED',
        customerId: customerId,
        customerName: cust.name,
        originalAuthor: origAuthor,
        severity: note.risk.isRisky ? note.risk.severity : 'moderated',
        matchedKeywords: note.risk.matchedKeywords.join(', '),
        beforeText: beforeText,
        afterText: cleanNew,
        reason: note.moderationReason
      });
      this.pushGuestCardToCloud(cust);
      return { ok: true, note: note };
    },

    /**
     * Hapus Catatan Obrolan Barber — KHUSUS OWNER & MANAGER (simpan tombstone agar tidak muncul ulang dari cloud)
     */
    deleteConversationNote: function (customerId, noteId, reason) {
      const role = this.getActiveRole();
      if (role !== 'Owner' && role !== 'Manager') {
        return { ok: false, error: 'Akses Ditolak: Hanya Owner dan Store Manager yang berwenang menghapus catatan tamu.' };
      }
      const list = getStorage(KEYS.CUSTOMERS, []);
      const cust = list.find(c => c.id === customerId);
      if (!cust || !Array.isArray(cust.conversationNotes)) return { ok: false, error: 'Catatan tidak ditemukan.' };
      const idx = cust.conversationNotes.findIndex(n => n.id === noteId);
      if (idx === -1) return { ok: false, error: 'Catatan tidak ditemukan.' };

      const removed = cust.conversationNotes.splice(idx, 1)[0];
      cust.deletedNoteIds = Array.isArray(cust.deletedNoteIds) ? cust.deletedNoteIds : [];
      if (!cust.deletedNoteIds.includes(noteId)) cust.deletedNoteIds.push(noteId);
      cust.updatedAt = new Date().toISOString();
      setStorage(KEYS.CUSTOMERS, list);

      const cleanReason = String(reason || 'Konten melanggar etika / berisiko bagi bisnis').trim();
      const origAuthor = `${removed.authorBarberName || 'Barber'}${removed.authorAccount ? ` (@${removed.authorAccount})` : ''}`;
      this.logActivity(
        "Moderasi Hapus Catatan",
        `Tamu ${cust.name} • Penulis asli: ${origAuthor} • Dihapus: "${removed.text}" • Alasan: ${cleanReason}`,
        "moderation"
      );
      this.pushModerationEventToCloud({
        eventType: 'NOTE_DELETED',
        customerId: customerId,
        customerName: cust.name,
        originalAuthor: origAuthor,
        severity: 'high',
        matchedKeywords: (removed.risk && removed.risk.matchedKeywords) ? removed.risk.matchedKeywords.join(', ') : '',
        beforeText: removed.text,
        afterText: '[DIHAPUS]',
        reason: cleanReason
      });
      this.pushGuestCardToCloud(cust);
      return { ok: true, removed: removed };
    },

    /**
     * Daftar seluruh catatan berisiko aktif lintas semua pelanggan (untuk dashboard monitoring Owner & Manager)
     */
    getFlaggedNotesSummary: function () {
      const role = this.getActiveRole();
      if (role !== 'Owner' && role !== 'Manager') return [];
      const customers = getStorage(KEYS.CUSTOMERS, []);
      const flagged = [];
      customers.forEach(c => {
        const notes = c.conversationNotes || [];
        notes.forEach(n => {
          const r = n.risk || this.scanNoteRisk(n.text);
          if (r && r.isRisky) {
            flagged.push({
              type: 'conversation',
              noteId: n.id,
              customerId: c.id,
              customerName: c.name || 'Tamu',
              author: `${n.authorBarberName || 'Barber'}${n.authorAccount ? ` (@${n.authorAccount})` : ''}`,
              text: n.text,
              createdAt: n.createdAt,
              risk: r
            });
          }
        });
        if (c.internalNotes) {
          const ir = this.scanNoteRisk(c.internalNotes);
          if (ir.isRisky) {
            flagged.push({
              type: 'internal',
              noteId: 'internal',
              customerId: c.id,
              customerName: c.name || 'Tamu',
              author: c.lastBarber || '-',
              text: c.internalNotes,
              createdAt: c.updatedAt || c.lastVisit || '',
              risk: ir
            });
          }
        }
        if (c.handoverNote && c.handoverNote.text) {
          const hr = this.scanNoteRisk(c.handoverNote.text);
          if (hr.isRisky) {
            flagged.push({
              type: 'handover',
              noteId: 'handover',
              customerId: c.id,
              customerName: c.name || 'Tamu',
              author: c.handoverNote.authorBarberName || '-',
              text: c.handoverNote.text,
              createdAt: c.handoverNote.updatedAt || '',
              risk: hr
            });
          }
        }
      });
      return flagged.sort((a, b) => (b.risk.severity === 'high' ? 1 : 0) - (a.risk.severity === 'high' ? 1 : 0));
    },

    /**
     * Tandai Selesai Pengingat 'Ask About' Follow-Up
     */
    markFollowUpDone: function (customerId, noteId) {
      const list = getStorage(KEYS.CUSTOMERS, []);
      const cust = list.find(c => c.id === customerId);
      if (!cust || !cust.conversationNotes) return false;

      const note = cust.conversationNotes.find(n => n.id === noteId);
      if (note) {
        note.isDone = true;
        cust.updatedAt = new Date().toISOString();
        setStorage(KEYS.CUSTOMERS, list);
        this.logActivity("Follow-Up Obrolan Selesai", `Pengingat '${note.followUpText || note.text}' tamu ${cust.name} ditandai selesai.`, "system");
        this.pushGuestCardToCloud(cust);
        return true;
      }
      return false;
    },

    /**
     * Simpan Topik Rapport (Barber hanya boleh menambah; hapus hanya Owner & Manager)
     */
    saveRapportTopics: function (customerId, topicsArray, reason) {
      const role = this.getActiveRole();
      const list = getStorage(KEYS.CUSTOMERS, []);
      const cust = list.find(c => c.id === customerId);
      if (!cust) return false;

      const prev = Array.isArray(cust.rapportTopics) ? cust.rapportTopics : [];
      const next = Array.isArray(topicsArray) ? topicsArray : [];
      const removedTopics = prev.filter(t => !next.includes(t));
      const addedTopics = next.filter(t => !prev.includes(t));

      if (removedTopics.length > 0 && role !== 'Owner' && role !== 'Manager') {
        return false; // Append-only policy: Barber tidak bisa menghapus topik rapport
      }

      cust.rapportTopics = next;
      cust.updatedAt = new Date().toISOString();
      setStorage(KEYS.CUSTOMERS, list);

      if (removedTopics.length > 0) {
        this.logActivity("Moderasi Hapus Topik Minat", `Topik [${removedTopics.join(', ')}] pada tamu ${cust.name} dihapus. Alasan: ${reason || 'Moderasi'}`, "moderation");
        this.pushModerationEventToCloud({
          eventType: 'RAPPORT_TOPIC_DELETED',
          customerId: customerId,
          customerName: cust.name,
          originalAuthor: '-',
          severity: 'medium',
          matchedKeywords: '',
          beforeText: removedTopics.join(', '),
          afterText: '[DIHAPUS]',
          reason: reason || 'Moderasi topik minat'
        });
      }
      if (addedTopics.length > 0) {
        const risk = this.scanNoteRisk(addedTopics.join(' '));
        if (risk.isRisky) {
          this.logActivity("Peringatan Catatan Berisiko", `Topik minat berisiko [${addedTopics.join(', ')}] pada tamu ${cust.name} ditambahkan oleh ${this.getActiveActorLabel()}.`, "risk");
        }
      }
      this.pushGuestCardToCloud(cust);
      return true;
    },

    // =========================================================================
    // HYBRID CLOUD SYNC (GOOGLE SHEETS: Staff_Accounts, Guest_Cards, Moderation_Audit)
    // =========================================================================
    pushAccountsToCloud: function (accounts) {
      if (typeof fetch === 'undefined') return;
      const list = (accounts || this.getAccounts()).map(a => ({
        username: a.username,
        displayName: a.displayName,
        jobTitle: a.jobTitle || '',
        role: a.role,
        shiftLabel: a.shiftLabel || '',
        barberId: a.barberId || '',
        chair: a.chair || '',
        pinHash: a.pinHash, // SHA-256 salted hash only — NEVER plaintext PIN!
        active: a.active !== false,
        updatedAt: a.updatedAt || new Date().toISOString(),
        updatedBy: a.updatedBy || this.getActiveActorLabel()
      }));
      try {
        this.adminProxyPost('sync_accounts', { accounts: list }).catch(() => { });
      } catch (e) { }
    },

    pushGuestCardToCloud: function (customer) {
      if (typeof fetch === 'undefined' || !customer || !customer.id) return Promise.resolve({ ok: false, skipped: true });
      const clone = JSON.parse(JSON.stringify(customer));
      // Hindari duplikasi base64 pada avatarUrl (Zona 1 otomatis memakai photos.front kunjungan terbaru)
      if (typeof clone.avatarUrl === 'string' && clone.avatarUrl.startsWith('data:')) {
        clone.avatarUrl = '';
      }
      // Bersihkan URL placeholder SVG & legacy "[LOCAL_PHOTO]" agar tidak memakan kuota sel
      if (Array.isArray(clone.visitHistory)) {
        clone.visitHistory.forEach(v => {
          if (v && v.cutRecord && v.cutRecord.photos) {
            Object.keys(v.cutRecord.photos).forEach(angle => {
              const p = v.cutRecord.photos[angle];
              if (!this.isValidPhotoUrl(p)) {
                v.cutRecord.photos[angle] = '';
              }
            });
          }
        });
      }
      // Jaga agar total JSON selalu muat di bawah batas 50.000 karakter sel Google Sheets,
      // sambil mempertahankan 100% seluruh 6 sudut foto pada kunjungan terbaru!
      if (JSON.stringify(clone).length > 47000 && Array.isArray(clone.visitHistory)) {
        for (let vi = clone.visitHistory.length - 1; vi >= 1; vi--) {
          const ph = clone.visitHistory[vi] && clone.visitHistory[vi].cutRecord && clone.visitHistory[vi].cutRecord.photos;
          if (!ph) continue;
          ['before', 'top', 'left', 'right', 'back', 'front'].forEach(ang => {
            if (JSON.stringify(clone).length > 47000 && ph[ang]) ph[ang] = '';
          });
          if (JSON.stringify(clone).length <= 47000) break;
        }
      }
      const riskyCount = (clone.conversationNotes || []).filter(n => (n.risk && n.risk.isRisky) || this.scanNoteRisk(n.text).isRisky).length
        + (clone.internalNotes && this.scanNoteRisk(clone.internalNotes).isRisky ? 1 : 0)
        + (clone.handoverNote && clone.handoverNote.text && this.scanNoteRisk(clone.handoverNote.text).isRisky ? 1 : 0);

      try {
        return this.adminProxyPost('save_guest_card', {
          customerId: clone.id,
          name: clone.name || 'Tamu',
          phone: clone.phone || '',
          updatedAt: clone.updatedAt || new Date().toISOString(),
          hasRiskyNote: riskyCount > 0,
          riskyCount: riskyCount,
          customer: clone
        }).catch(() => ({ ok: false }));
      } catch (e) {
        return Promise.resolve({ ok: false });
      }
    },

    pushModerationEventToCloud: function (evt) {
      if (typeof fetch === 'undefined' || !evt) return;
      try {
        this.adminProxyPost('log_moderation_event', {
          event: Object.assign({
            actorLabel: this.getActiveActorLabel(),
            timestampIso: new Date().toISOString()
          }, evt)
        }).catch(() => { });
      } catch (e) { }
    },

    mergeCloudGuestCards: function (cloudCards) {
      if (!Array.isArray(cloudCards) || cloudCards.length === 0) return getStorage(KEYS.CUSTOMERS, []);
      const self = this;
      const normPhoneKey = (p) => {
        const d = self.normalizePhoneDigits(p);
        return d && d.length >= 8 ? d : '';
      };
      const sanitizeVisitPhotos = (card) => {
        if (!card || !Array.isArray(card.visitHistory)) return;
        card.visitHistory.forEach(v => {
          if (v && v.cutRecord && v.cutRecord.photos) {
            Object.keys(v.cutRecord.photos).forEach(ang => {
              if (!self.isValidPhotoUrl(v.cutRecord.photos[ang])) v.cutRecord.photos[ang] = '';
            });
          }
        });
      };
      const mergeTwoCards = (ex, cc) => {
        const deletedSet = new Set([...(ex.deletedNoteIds || []), ...(cc.deletedNoteIds || [])]);
        const exTime = Date.parse(ex.updatedAt || '') || 0;
        const ccTime = Date.parse(cc.updatedAt || '') || 0;
        const base = ccTime >= exTime ? Object.assign({}, ex, cc) : Object.assign({}, cc, ex);
        // Gunakan ID kanonik dari Cloud agar semua tablet/cabang merujuk ke 1 ID pelanggan yang sama
        base.id = cc.id || ex.id;

        // Union-merge visitHistory lintas perangkat/cabang agar tidak saling menimpa foto maupun kunjungan!
        const isCancelledSt = (st) => {
          const low = String(st || '').toLowerCase();
          return low === 'cancelled' || low === 'no-show' || low === 'dibatalkan';
        };
        const visitMap = new Map();
        const addVisits = (arr, isPreferred) => {
          (arr || []).forEach((v, idx) => {
            if (!v) return;
            const linked = extractLinkedBookingCode(v);
            const vk = String(linked || v.visitId || v.bookingCode || v.receiptId || (v.date ? `${v.date}_${v.barberName || ''}_${idx}` : `v_${idx}`));
            const prev = visitMap.get(vk);
            if (!prev) {
              visitMap.set(vk, JSON.parse(JSON.stringify(v)));
              return;
            }
            const mergedV = isPreferred ? Object.assign({}, prev, v) : Object.assign({}, v, prev);
            // Cancelled/No-Show always beats stale In-Progress/Completed copy unless explicitly restored more recently
            const pVoidT = Date.parse(prev.voidedAt || '') || 0;
            const vVoidT = Date.parse(v.voidedAt || '') || 0;
            const pRestT = Date.parse(prev.restoredAt || '') || 0;
            const vRestT = Date.parse(v.restoredAt || '') || 0;
            const maxRest = Math.max(pRestT, vRestT);
            const maxVoid = Math.max(pVoidT, vVoidT);
            if ((isCancelledSt(prev.status) || isCancelledSt(v.status)) && !(maxRest > 0 && maxRest > maxVoid)) {
              mergedV.status = isCancelledSt(v.status) ? v.status : prev.status;
              mergedV.paymentCountedInSpend = false;
              if (maxVoid > 0) mergedV.voidedAt = vVoidT >= pVoidT ? v.voidedAt : prev.voidedAt;
              if (v.voidReason || prev.voidReason) mergedV.voidReason = vVoidT >= pVoidT ? (v.voidReason || prev.voidReason) : (prev.voidReason || v.voidReason);
            } else if (maxRest > 0 && maxRest > maxVoid) {
              mergedV.status = !isCancelledSt(v.status) ? v.status : (!isCancelledSt(prev.status) ? prev.status : 'Completed');
              mergedV.paymentCountedInSpend = mergedV.status === 'Completed' || String(mergedV.receiptId || '').startsWith('RCP-');
              mergedV.restoredAt = vRestT >= pRestT ? v.restoredAt : prev.restoredAt;
            }
            if (prev.cutRecord || v.cutRecord) {
              const pCr = prev.cutRecord || {};
              const nCr = v.cutRecord || {};
              const mergedCr = isPreferred ? Object.assign({}, pCr, nCr) : Object.assign({}, nCr, pCr);
              const mergedPh = {};
              const pPh = pCr.photos || {};
              const nPh = nCr.photos || {};
              ['front', 'left', 'right', 'back', 'top', 'before'].forEach(ang => {
                const prefVal = isPreferred ? nPh[ang] : pPh[ang];
                const altVal = isPreferred ? pPh[ang] : nPh[ang];
                if (self.isValidPhotoUrl(prefVal)) mergedPh[ang] = prefVal;
                else if (self.isValidPhotoUrl(altVal)) mergedPh[ang] = altVal;
                else mergedPh[ang] = '';
              });
              mergedCr.photos = mergedPh;
              mergedV.cutRecord = mergedCr;
            }
            visitMap.set(vk, mergedV);
          });
        };
        addVisits(ex.visitHistory, ccTime < exTime);
        addVisits(cc.visitHistory, ccTime >= exTime);

        base.visitHistory = Array.from(visitMap.values()).sort((a, b) => {
          const da = Date.parse(a.date || '') || 0;
          const db = Date.parse(b.date || '') || 0;
          return db - da;
        });
        // Jika izin foto dicabut (UU PDP), jangan bangkitkan foto dari salinan lama
        if (base.consent && base.consent.withdrawnDate) {
          base.visitHistory.forEach(v => {
            if (v && v.cutRecord && v.cutRecord.photos) {
              v.cutRecord.photos = { front: '', left: '', right: '', back: '', top: '', before: '' };
              v.cutRecord.isComplete = false;
            }
          });
          base.avatarUrl = '';
        } else if (!self.isValidPhotoUrl(base.avatarUrl) && self.isValidPhotoUrl(ex.avatarUrl)) {
          base.avatarUrl = ex.avatarUrl;
        }

        // Union-merge rapportTopics & tags
        base.rapportTopics = Array.from(new Set([...(ex.rapportTopics || []), ...(cc.rapportTopics || [])].filter(Boolean)));
        base.tags = Array.from(new Set([...(ex.tags || []), ...(cc.tags || [])].filter(Boolean)));
        // Always recompute visitCount & totalSpend from merged visitHistory so Cancelled receipts never inflate KPIs/LTV!
        base.visitCount = computeEffectiveVisitCount(base);
        base.totalSpend = computeEffectiveTotalSpend(base);

        // Merge conversationNotes by id, preferring moderated/newer versions & excluding tombstones
        const noteMap = new Map();
        (ex.conversationNotes || []).forEach(n => { if (n && n.id && !deletedSet.has(n.id)) noteMap.set(n.id, n); });
        (cc.conversationNotes || []).forEach(n => {
          if (!n || !n.id || deletedSet.has(n.id)) return;
          const prev = noteMap.get(n.id);
          if (!prev) {
            noteMap.set(n.id, n);
          } else {
            const pMod = Date.parse(prev.moderatedAt || prev.createdAt || '') || 0;
            const cMod = Date.parse(n.moderatedAt || n.createdAt || '') || 0;
            if (cMod > pMod || (n.isDone && !prev.isDone)) {
              noteMap.set(n.id, n);
            }
          }
        });
        base.conversationNotes = Array.from(noteMap.values());
        base.deletedNoteIds = Array.from(deletedSet);
        return base;
      };

      const local = getStorage(KEYS.CUSTOMERS, []);
      const byId = new Map();
      const idByPhone = new Map();
      local.forEach(c => {
        if (!c || !c.id) return;
        sanitizeVisitPhotos(c);
        const pk = normPhoneKey(c.phone);
        if (pk && idByPhone.has(pk)) {
          // Gabungkan duplikat nomor HP yang sudah terlanjur ada di lokal
          const prevId = idByPhone.get(pk);
          const mergedDup = mergeTwoCards(byId.get(prevId), c);
          byId.delete(prevId);
          byId.set(mergedDup.id, mergedDup);
          idByPhone.set(pk, mergedDup.id);
        } else {
          byId.set(c.id, c);
          if (pk) idByPhone.set(pk, c.id);
        }
      });

      cloudCards.forEach(cc => {
        if (!cc || !cc.id) return;
        sanitizeVisitPhotos(cc);
        const pk = normPhoneKey(cc.phone);
        let matchId = byId.has(cc.id) ? cc.id : (pk && idByPhone.has(pk) ? idByPhone.get(pk) : null);
        if (!matchId) {
          byId.set(cc.id, cc);
          if (pk) idByPhone.set(pk, cc.id);
          return;
        }
        const ex = byId.get(matchId);
        const mergedCard = mergeTwoCards(ex, cc);
        if (matchId !== mergedCard.id) byId.delete(matchId);
        byId.set(mergedCard.id, mergedCard);
        if (pk) idByPhone.set(pk, mergedCard.id);
      });

      const merged = Array.from(byId.values());
      setStorage(KEYS.CUSTOMERS, merged);
      return merged;
    },

    syncAccountsAndCardsFromCloud: function () {
      if (typeof fetch === 'undefined' || !getSessionAuthToken()) return Promise.resolve({ accounts: false, cards: false });
      const prevAccRaw = localStorage.getItem(KEYS.ACCOUNTS) || '';
      const prevCardsRaw = localStorage.getItem(KEYS.CUSTOMERS) || '';
      const pAcc = this.adminProxyGet('get_accounts')
        .then(res => {
          if (res && res.status === 'success' && Array.isArray(res.accounts) && res.accounts.length > 0) {
            this.mergeCloudAccounts(res.accounts);
            return (localStorage.getItem(KEYS.ACCOUNTS) || '') !== prevAccRaw;
          }
          return false;
        }).catch(() => false);

      const pCards = this.adminProxyGet('get_guest_cards')
        .then(res => {
          if (res && res.status === 'success' && Array.isArray(res.cards)) {
            if (res.cards.length > 0) {
              this.mergeCloudGuestCards(res.cards);
            } else {
              const cutoff = (window.GreenwoodBookingStore && typeof window.GreenwoodBookingStore.getCloudCutoffMs === 'function')
                ? Number(window.GreenwoodBookingStore.getCloudCutoffMs() || 0)
                : 0;
              const existingLocal = getStorage(KEYS.CUSTOMERS, []);
              if (cutoff > 0 && Array.isArray(existingLocal) && existingLocal.length > 0) {
                const kept = existingLocal.filter(c => {
                  const t = Date.parse(c.updatedAt || c.createdAt || '') || 0;
                  return t > cutoff;
                });
                if (kept.length !== existingLocal.length) setStorage(KEYS.CUSTOMERS, kept);
              }
            }
            return (localStorage.getItem(KEYS.CUSTOMERS) || '') !== prevCardsRaw;
          }
          return false;
        }).catch(() => false);

      return Promise.all([pAcc, pCards]).then(([accounts, cards]) => ({ accounts, cards }));
    },

    // =========================================================================
    // PAYMENT GATEWAY (PG) — iPay88 / AsteriPay v2.0 + MULTI-PG & CRM SYNC
    // =========================================================================
    IPAY88_CHANNELS: {
      credit: {
        key: 'credit',
        apiTitle: 'Payment Request - Credit Card (Seamless)',
        paymentId: '35',
        requestType: 'SEAMLESS',
        refPrefix: 'GWDCC',
        label: 'Credit Card (iPay88)'
      },
      va: {
        key: 'va',
        apiTitle: 'Payment Request - Virtual Account (Seamless)',
        paymentId: '140',
        requestType: 'SEAMLESS',
        refPrefix: 'GWDVA',
        label: 'Virtual Account (iPay88)'
      },
      qris: {
        key: 'qris',
        apiTitle: 'Payment Request - QRIS (Seamless)',
        paymentId: '120',
        requestType: 'SEAMLESS',
        refPrefix: 'GWDQRIS',
        label: 'QRIS (iPay88)'
      }
    },

    getPgConfig: function () {
      const cfg = this.getConfig() || {};
      const env = cfg.pgEnvironment || 'sandbox';
      const defaultApiBase = 'https://website-booking-barber.vercel.app';
      const apiBase = String(cfg.pgApiBaseUrl || defaultApiBase).trim().replace(/\/+$/, '');
      const domainBase = apiBase || defaultApiBase;
      const isNetlify = domainBase.includes('netlify.app');
      return {
        provider: cfg.pgProvider || 'ipay88',         // 'ipay88' | 'sandbox' | 'midtrans' | 'xendit'
        environment: env,                             // 'sandbox' (sandbox.ipay88.co.id) | 'production' (www.ipay88.co.id)
        merchantCode: String(cfg.pgMerchantCode || 'ID02395').trim(),
        ipay88BaseUrl: env === 'production' ? 'https://www.ipay88.co.id' : 'https://sandbox.ipay88.co.id',
        apiBaseUrl: apiBase,
        responseUrl: isNetlify ? `${domainBase}/.netlify/functions/ipay88-response` : `${domainBase}/api/ipay88-response`,
        backendUrl: isNetlify ? `${domainBase}/.netlify/functions/ipay88-backend` : `${domainBase}/api/ipay88-backend`
      };
    },

    savePgConfig: function (patch) {
      if (!this.isSuperAdmin()) {
        return { ok: false, error: 'Hanya Owner yang berwenang mengubah konfigurasi Payment Gateway.' };
      }
      const cleanUrl = String((patch && patch.apiBaseUrl) || '').trim().replace(/\/+$/, '');
      const cleanMerchant = String((patch && patch.merchantCode) || 'ID02395').trim() || 'ID02395';
      this.saveConfig({
        pgProvider: (patch && patch.provider) || 'ipay88',
        pgEnvironment: (patch && patch.environment) || 'sandbox',
        pgMerchantCode: cleanMerchant,
        pgApiBaseUrl: cleanUrl
      });
      this.logActivity('Konfigurasi Payment Gateway', `Provider: ${(patch && patch.provider) || 'ipay88'} • Env: ${(patch && patch.environment) || 'sandbox'} • Merchant: ${cleanMerchant} • Domain: ${cleanUrl || 'https://greenwood.id'}`, 'system');
      return { ok: true, config: this.getPgConfig() };
    },

    getPgTransactions: function () {
      return getStorage(KEYS.PG_TRANSACTIONS, []);
    },

    _normalizePgStatusVal: function (rawStatus) {
      const s = String(rawStatus === null || rawStatus === undefined ? 'PENDING' : rawStatus).trim().toUpperCase();
      if (s === '1' || s === '00' || s === 'SUCCESS' || s === 'SETTLEMENT' || s === 'CAPTURE' || s === 'PAID') return 'PAID';
      if (s === '6' || s === 'PENDING' || s === 'WAITING' || s === 'PAYMENT PENDING' || s === 'PAYMENT IN PROGRESS') return 'PENDING';
      if (s === '0' || s === 'FAILED' || s === 'FAIL' || s === 'CANCEL' || s === 'DENY' || s === 'PAYMENT FAIL') return 'FAILED';
      if (s === 'EXPIRED' || s === 'EXPIRE') return 'EXPIRED';
      if (s === 'REFUNDED' || s === 'REFUND') return 'REFUNDED';
      return s || 'PENDING';
    },

    /**
     * Panggil API iPay88 Seamless sesuai judul Postman:
     *  - credit -> "Payment Request - Credit Card (Seamless)"    (PaymentId: 52, RequestType: SEAMLESS)
     *  - va     -> "Payment Request - Virtual Account (Seamless)" (PaymentId: 140/61/119/9/112, RequestType: SEAMLESS)
     *  - qris   -> "Payment Request - QRIS (Seamless)"           (PaymentId: 120/141, RequestType: QRCustomerScan)
     */
    initiateIpay88Checkout: async function (opts) {
      const params = opts || {};
      const pgCfg = this.getPgConfig();
      const chKey = ['credit', 'va', 'qris'].includes(String(params.channel || '').toLowerCase())
        ? String(params.channel).toLowerCase()
        : 'qris';
      const chDef = this.IPAY88_CHANNELS[chKey];
      const paymentId = String(params.paymentId || chDef.paymentId).trim();
      const requestType = String(params.requestType || chDef.requestType).trim();
      const amountInt = Math.max(0, Math.round(Number(params.amount) || 0));

      const now = new Date();
      const pad = (n) => String(n).padStart(2, '0');
      const stamp = `${String(now.getFullYear()).slice(-2)}${pad(now.getMonth() + 1)}${pad(now.getDate())}${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
      const refNo = String(params.refNo || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 30) || `${chDef.refPrefix}${stamp}`;

      const payload = {
        channel: chKey,
        apiTitle: chDef.apiTitle,
        environment: pgCfg.environment,
        merchantCode: pgCfg.merchantCode || 'ID02395',
        paymentId: paymentId,
        requestType: requestType,
        refNo: refNo,
        amount: amountInt,
        prodDesc: params.prodDesc || `Greenwood Barbers POS ${refNo}`,
        items: Array.isArray(params.items) ? params.items : [],
        customerName: params.customerName || 'Walk-In Guest',
        customerEmail: params.customerEmail || 'salretailventures@gmail.com',
        customerPhone: (params.customerPhone && params.customerPhone !== '-') ? params.customerPhone : '085287523299',
        receiptId: params.receiptId || refNo,
        domainUrl: pgCfg.apiBaseUrl || 'https://greenwood.id',
        responseUrl: pgCfg.responseUrl,
        backendUrl: pgCfg.backendUrl
      };

      // Tentukan endpoint proxy backend (Vercel / Netlify / same-origin jika sudah di-host di serverless)
      const sameOriginApi = (typeof window !== 'undefined' && window.location && /vercel\.app|netlify\.app|localhost|127\.0\.0\.1/i.test(window.location.hostname))
        ? window.location.origin
        : '';
      const targetBase = pgCfg.apiBaseUrl || sameOriginApi;

      if (targetBase && typeof fetch !== 'undefined') {
        const endpoint = targetBase.includes('netlify.app')
          ? `${targetBase}/.netlify/functions/ipay88-checkout`
          : `${targetBase}/api/ipay88-checkout`;
        try {
          const res = await fetch(endpoint, {
            method: 'POST',
            headers: buildAuthHeaders({ 'Content-Type': 'application/json' }),
            body: JSON.stringify(payload)
          });
          const data = await res.json().catch(() => null);
          if (data && (data.ok || data.checkout)) {
            this.logActivity('iPay88 Checkout API', `${chDef.apiTitle} • RefNo: ${data.refNo || refNo} • Rp ${amountInt.toLocaleString('id-ID')} (${data.mode || 'live'})`, 'shift');
            return data;
          }
          if (data && data.error) {
            return Object.assign({ ok: false, apiTitle: chDef.apiTitle, refNo, amount: amountInt, responseUrl: pgCfg.responseUrl, backendUrl: pgCfg.backendUrl }, data);
          }
        } catch (err) {
          // Fallback ke Sandbox Preview agar kasir tetap melihat struktur payload & QRIS preview
        }
      }

      // Fallback Preview (saat domain masih statis GitHub Pages sebelum deploy Vercel/Netlify)
      const amtStr = String(amountInt);
      const previewQr = chKey === 'qris'
        ? `00020101021226580014ID.CO.IPAY88.WWW01189360000000000${pgCfg.merchantCode}0215${refNo}52047230530336054${String(amtStr.length).padStart(2, '0')}${amtStr}5802ID5917GREENWOOD BARBERS6007BANDUNG6304`
        : '';
      const previewVa = chKey === 'va'
        ? `88${paymentId.padStart(3, '0')}${refNo.replace(/[^0-9]/g, '').slice(-10).padStart(10, '0')}`
        : '';

      this.logActivity('iPay88 Checkout Preview', `${chDef.apiTitle} • RefNo: ${refNo} • Rp ${amountInt.toLocaleString('id-ID')} (Menunggu URL Serverless Vercel/Netlify)`, 'shift');
      return {
        ok: true,
        mode: 'client_sandbox_preview',
        apiTitle: chDef.apiTitle,
        endpoint: `${pgCfg.ipay88BaseUrl}/ePayment/WebService/PaymentAPI/Checkout`,
        environment: pgCfg.environment,
        merchantCode: pgCfg.merchantCode,
        paymentId: paymentId,
        requestType: requestType,
        refNo: refNo,
        amount: amountInt,
        status: 'PENDING',
        responseUrl: pgCfg.responseUrl,
        backendUrl: pgCfg.backendUrl,
        checkout: {
          channel: chKey,
          paymentId: paymentId,
          paymentLabel: chDef.label,
          refNo: refNo,
          amount: amountInt,
          checkoutId: `SBX-${refNo}`,
          qrString: previewQr,
          qrImageUrl: '',
          vaNumber: previewVa,
          checkoutUrl: `${pgCfg.ipay88BaseUrl}/ePayment/WebService/PaymentAPI/Checkout`,
          responseMessage: 'Mode Sandbox Preview aktif. Isi Base URL Serverless (Vercel/Netlify) di Pengaturan PG untuk menembak langsung https://sandbox.ipay88.co.id.'
        }
      };
    },

    upsertPgTransaction: function (rec, pushToCloud) {
      if (!rec || !(rec.orderId || rec.RefNo || rec.refNo)) return null;
      const cleanOid = String(rec.orderId || rec.RefNo || rec.refNo).trim();
      const normStatus = this._normalizePgStatusVal(rec.status !== undefined ? rec.status : (rec.TransactionStatus !== undefined ? rec.TransactionStatus : 'PENDING'));
      const nowIso = new Date().toISOString();
      const todayKey = nowIso.split('T')[0];

      const list = getStorage(KEYS.PG_TRANSACTIONS, []);
      const idx = list.findIndex(x => String(x.orderId || '').toLowerCase() === cleanOid.toLowerCase());
      const prev = idx !== -1 ? list[idx] : {};
      const prevStatus = String(prev.status || '').toUpperCase();

      const merged = Object.assign({}, prev, {
        orderId: cleanOid,
        pgReference: rec.pgReference !== undefined ? String(rec.pgReference || '') : (rec.TransId !== undefined ? String(rec.TransId || '') : (prev.pgReference || '')),
        provider: rec.provider || prev.provider || 'ipay88',
        channel: rec.channel || prev.channel || 'QRIS',
        paymentId: rec.paymentId || prev.paymentId || '',
        apiTitle: rec.apiTitle || prev.apiTitle || '',
        checkoutId: rec.checkoutId || prev.checkoutId || '',
        qrString: rec.qrString !== undefined ? String(rec.qrString || '') : (prev.qrString || ''),
        qrImageUrl: rec.qrImageUrl !== undefined ? String(rec.qrImageUrl || '') : (prev.qrImageUrl || ''),
        vaNumber: rec.vaNumber !== undefined ? String(rec.vaNumber || '') : (prev.vaNumber || ''),
        checkoutUrl: rec.checkoutUrl !== undefined ? String(rec.checkoutUrl || '') : (prev.checkoutUrl || ''),
        responseUrl: rec.responseUrl || prev.responseUrl || '',
        backendUrl: rec.backendUrl || prev.backendUrl || '',
        authCode: rec.authCode || rec.AuthCode || prev.authCode || '',
        issuerBank: rec.issuerBank || rec.IssuerBank || prev.issuerBank || '',
        rrn: rec.rrn || (rec.QRISResponse && rec.QRISResponse.RRN) || prev.rrn || '',
        tid: rec.tid || (rec.QRISResponse && rec.QRISResponse.TID) || prev.tid || '',
        amount: Number(rec.amount) || Number(prev.amount) || 0,
        status: normStatus,
        customerId: rec.customerId || prev.customerId || '',
        customerName: rec.customerName || prev.customerName || '',
        customerPhone: rec.customerPhone || prev.customerPhone || '',
        receiptId: rec.receiptId || prev.receiptId || cleanOid,
        paidAt: rec.paidAt || (normStatus === 'PAID' ? (prev.paidAt || nowIso) : (prev.paidAt || '')),
        verifiedBy: rec.verifiedBy || prev.verifiedBy || 'pg-check',
        updatedAt: nowIso
      });

      if (idx !== -1) list[idx] = merged;
      else list.unshift(merged);
      setStorage(KEYS.PG_TRANSACTIONS, list.slice(0, 300));

      // 1. Propagate updated PG status into matching POS Transactions
      const txs = getStorage(KEYS.TRANSACTIONS, []);
      let txChanged = false;
      let matchedBookingToStop = '';
      let matchedReceiptForStop = merged.receiptId || cleanOid;
      txs.forEach(t => {
        const matchOrder = (t.pgOrderId && String(t.pgOrderId).toLowerCase() === cleanOid.toLowerCase()) ||
          (t.receiptNumber && String(t.receiptNumber).toLowerCase() === cleanOid.toLowerCase()) ||
          (merged.receiptId && t.receiptNumber && String(t.receiptNumber).toLowerCase() === String(merged.receiptId).toLowerCase());
        if (matchOrder) {
          t.pgOrderId = cleanOid;
          t.pgProvider = merged.provider;
          t.pgStatus = normStatus;
          t.pgReference = merged.pgReference || t.pgReference || '';
          t.pgAuthCode = merged.authCode || t.pgAuthCode || '';
          t.pgIssuerBank = merged.issuerBank || t.pgIssuerBank || '';
          t.pgRrn = merged.rrn || t.pgRrn || '';
          t.pgPaidAt = merged.paidAt || t.pgPaidAt || '';
          t.pgCheckedAt = nowIso;
          if (normStatus === 'PAID') {
            t.status = 'Paid';
            if (t.pendingBookingCode) {
              matchedBookingToStop = t.pendingBookingCode;
              matchedReceiptForStop = t.receiptNumber || matchedReceiptForStop;
              t.pendingBookingCode = '';
            }
          } else if (normStatus === 'FAILED' || normStatus === 'EXPIRED') {
            t.status = normStatus;
          }
          txChanged = true;
        }
      });
      if (txChanged) setStorage(KEYS.TRANSACTIONS, txs);

      // 2. Propagate PENDING -> SUCCESS (PAID) into CRM Customer Profile, LTV TotalSpend, VisitCount, VIP Tier & VisitHistory!
      const customers = getStorage(KEYS.CUSTOMERS, []);
      let custChanged = false;
      const updatedCustomersForCloud = [];
      customers.forEach(c => {
        let thisCustMutated = false;
        (c.visitHistory || []).forEach(v => {
          const matchVisit = (v.pgOrderId && String(v.pgOrderId).toLowerCase() === cleanOid.toLowerCase()) ||
            (v.receiptId && String(v.receiptId).toLowerCase() === cleanOid.toLowerCase()) ||
            (merged.receiptId && v.receiptId && String(v.receiptId).toLowerCase() === String(merged.receiptId).toLowerCase());
          if (matchVisit) {
            const wasPending = String(v.pgStatus || '').toUpperCase() === 'PENDING';
            const visitAmt = Number(v.total) || Number(merged.amount) || 0;
            v.pgOrderId = cleanOid;
            v.pgProvider = merged.provider;
            v.pgChannel = merged.channel || v.pgChannel || '';
            v.pgStatus = normStatus;
            v.pgReference = merged.pgReference || v.pgReference || '';
            v.pgAuthCode = merged.authCode || v.pgAuthCode || '';
            v.pgIssuerBank = merged.issuerBank || v.pgIssuerBank || '';
            v.pgRrn = merged.rrn || v.pgRrn || '';
            v.pgPaidAt = merged.paidAt || v.pgPaidAt || '';

            if (normStatus === 'PAID' && v.paymentCountedInSpend === false) {
              c.totalSpend = (c.totalSpend || 0) + visitAmt;
              c.pendingSpend = Math.max(0, (c.pendingSpend || 0) - visitAmt);
              c.visitCount = (c.visitCount || 0) + 1;
              c.lastVisit = v.date || todayKey;
              c.passiveFlag = false;
              if ((c.totalSpend >= 1500000 || c.visitCount >= 5) && (!c.tags || !c.tags.includes('VIP'))) {
                c.tags = Array.isArray(c.tags) ? c.tags : [];
                c.tags.push('VIP');
              }
              v.paymentCountedInSpend = true;
            } else if ((normStatus === 'FAILED' || normStatus === 'EXPIRED') && wasPending && v.paymentCountedInSpend === false && !v.pendingCleared) {
              c.pendingSpend = Math.max(0, (c.pendingSpend || 0) - visitAmt);
              v.pendingCleared = true;
            }
            thisCustMutated = true;
            custChanged = true;
          }
        });
        if (thisCustMutated) {
          // Recalculate pendingSpend accurately from visitHistory to avoid drift
          const exactPending = (c.visitHistory || [])
            .filter(v => String(v.pgStatus || '').toUpperCase() === 'PENDING' && v.paymentCountedInSpend === false)
            .reduce((s, v) => s + (Number(v.total) || 0), 0);
          c.pendingSpend = exactPending;
          updatedCustomersForCloud.push(c);
        }
      });
      if (custChanged) {
        setStorage(KEYS.CUSTOMERS, customers);
        updatedCustomersForCloud.forEach(c => {
          if (typeof this.pushGuestCardToCloud === 'function') {
            this.pushGuestCardToCloud(c);
          }
        });
      }

      if (prevStatus !== normStatus && normStatus === 'PAID') {
        this.logActivity(
          'Pembayaran PG Sukses (CRM Sync)',
          `RefNo ${cleanOid} (${String(merged.provider || 'ipay88').toUpperCase()} • ${merged.channel}) berubah PENDING -> PAID (Rp ${Number(merged.amount || 0).toLocaleString('id-ID')}). Profil CRM & LTV diperbarui otomatis.`,
          'shift'
        );
      }

      // 3. CENTRALIZED AUTO-STOP: Saat PG berstatus PAID, otomatis STOP & kunci sesi kursi berjalan HANYA jika
      //    RefNo PG ini BENAR-BENAR tertaut langsung ke transaksi POS / Open Bill / bookingCode tersebut!
      //    JANGAN PERNAH mencocokkan berdasarkan No HP / Nama Tamu agar transaksi PAID lama (hari/minggu lalu)
      //    TIDAK PERNAH membunuh timer sesi potong rambut tamu baru/returning!
      if (normStatus === 'PAID') {
        const openBills = this.getOpenBills ? this.getOpenBills() : {};
        let chairIdsToClear = [];

        // Cek apakah record PG itu sendiri membawa bookingCode eksplisit (hanya jika tidak berasal dari riwayat lama yang sudah selesai)
        const explicitPgBookingCode = String(
          merged.bookingCode ||
          (merged.raw && merged.raw.bookingCode) ||
          (String(merged.receiptId || '').toUpperCase().startsWith('GWB-') ? merged.receiptId : '')
        ).trim();
        if (!matchedBookingToStop && explicitPgBookingCode) {
          matchedBookingToStop = explicitPgBookingCode;
        }

        Object.keys(openBills).forEach(cid => {
          const ob = openBills[cid];
          if (!ob) return;
          const matchByPg = ob.pgOrderId && String(ob.pgOrderId).toLowerCase() === cleanOid.toLowerCase();
          const matchByCode = matchedBookingToStop && ob.bookingCode === matchedBookingToStop;
          if (matchByPg || matchByCode) {
            if (!matchedBookingToStop && ob.bookingCode) matchedBookingToStop = ob.bookingCode;
            chairIdsToClear.push(cid);
          }
        });

        if (matchedBookingToStop && typeof window !== 'undefined' && window.GreenwoodBookingStore && typeof window.GreenwoodBookingStore.completeBookingSession === 'function') {
          const allLocalB = (typeof window.GreenwoodBookingStore.getBookings === 'function') ? (window.GreenwoodBookingStore.getBookings() || []) : [];
          const targetLiveBooking = allLocalB.find(b => b && b.bookingCode === matchedBookingToStop);
          // Hanya auto-stop bila sesi booking tersebut memang masih berjalan / belum Completed
          if (targetLiveBooking && String(targetLiveBooking.status || '').toLowerCase() !== 'completed') {
            const completed = window.GreenwoodBookingStore.completeBookingSession(matchedBookingToStop, matchedReceiptForStop);
            if (completed) {
              if (typeof this.pushBookingSessionToCloud === 'function') {
                this.pushBookingSessionToCloud(completed, 'checkout');
              }
              const resolvedChair = this.resolveChairIdForBooking ? this.resolveChairIdForBooking(completed) : '';
              if (resolvedChair && !chairIdsToClear.includes(resolvedChair)) chairIdsToClear.push(resolvedChair);
            }
          } else {
            matchedBookingToStop = '';
          }
        }
        chairIdsToClear.forEach(cid => {
          if (typeof this.clearOpenBill === 'function') this.clearOpenBill(cid);
        });
      }

      if (pushToCloud && typeof fetch !== 'undefined') {
        try {
          this.adminProxyPost('pg_callback_sync', { record: merged }).catch(() => { });
        } catch (e) { }
      }

      // Broadcast event HANYA saat status benar-benar berubah atau ada sesi/tx/CRM yang ikut diperbarui (cegah spam re-render saat cloud sync!)
      const didMeaningfulChange = (prevStatus !== normStatus) || txChanged || custChanged || Boolean(matchedBookingToStop);
      if (didMeaningfulChange && typeof window !== 'undefined' && typeof window.dispatchEvent === 'function' && typeof CustomEvent !== 'undefined') {
        try {
          window.dispatchEvent(new CustomEvent('greenwood:pgStatusChanged', {
            detail: {
              orderId: cleanOid,
              prevStatus: prevStatus || 'PENDING',
              nextStatus: normStatus,
              record: merged,
              bookingCodeToStop: matchedBookingToStop,
              receiptNumber: matchedReceiptForStop
            }
          }));
        } catch (e) { }
      }

      return merged;
    },

    // Alias aman agar panggilan lama checkPgStatus(orderId) tetap terhubung ke checkPgTransactionStatus
    checkPgStatus: async function (orderIdOrOpts) {
      const opts = (typeof orderIdOrOpts === 'string') ? { orderId: orderIdOrOpts } : (orderIdOrOpts || {});
      return this.checkPgTransactionStatus(opts);
    },

    checkPgTransactionStatus: async function (opts) {
      const params = opts || {};
      const orderId = String(params.orderId || '').trim();
      if (!orderId) return { ok: false, error: 'Masukkan RefNo / Order ID PG terlebih dahulu.' };

      const pgCfg = this.getPgConfig();
      const localExisting = this.getPgTransactions().find(t => String(t.orderId || '').toLowerCase() === orderId.toLowerCase());
      const provider = params.provider || (localExisting && localExisting.provider) || pgCfg.provider || 'ipay88';
      const resolvedAmount = Number(params.amount) || (localExisting && Number(localExisting.amount)) || 0;

      // 1. Query Serverless PG Status / iPay88 Requery API (Vercel / Netlify)
      const sameOriginApi = (typeof window !== 'undefined' && window.location && /vercel\.app|netlify\.app|localhost|127\.0\.0\.1/i.test(window.location.hostname))
        ? window.location.origin
        : '';
      const targetBase = pgCfg.apiBaseUrl || sameOriginApi;

      if (targetBase && typeof fetch !== 'undefined') {
        const endpoint = targetBase.includes('netlify.app')
          ? `${targetBase}/.netlify/functions/pg-check-status`
          : `${targetBase}/api/pg-check-status`;
        try {
          const res = await fetch(endpoint, {
            method: 'POST',
            headers: buildAuthHeaders({ 'Content-Type': 'application/json' }),
            body: JSON.stringify({
              orderId: orderId,
              provider: provider,
              environment: pgCfg.environment,
              merchantCode: pgCfg.merchantCode || 'ID02395',
              amount: resolvedAmount,
              channel: (localExisting && localExisting.channel) || params.channel || '',
              referenceId: params.referenceId || (localExisting && localExisting.pgReference) || '',
              customerName: params.customerName || (localExisting && localExisting.customerName) || '',
              customerPhone: params.customerPhone || (localExisting && localExisting.customerPhone) || '',
              receiptId: params.receiptId || (localExisting && localExisting.receiptId) || orderId
            })
          });
          const data = await res.json();
          if (data && data.ok && data.status && data.status !== 'NOT_FOUND') {
            const saved = this.upsertPgTransaction(data, false);
            this.logActivity('Cek Status PG', `RefNo ${orderId} (${saved.provider.toUpperCase()}) -> ${saved.status} via ${data.source || 'PG API'}.`, 'shift');
            return { ok: true, source: data.source || 'serverless_pg_api', record: saved };
          }
          if (data && data.error) {
            return { ok: false, source: data.source || 'serverless_pg_api', error: data.error, record: localExisting || null };
          }
        } catch (err) {
          // Fall through gracefully to Google Sheets PG Vault
        }
      }

      // 2. Query Google Sheets PG_Transactions Cloud Vault via Secure Admin Proxy
      if (typeof fetch !== 'undefined' && getSessionAuthToken()) {
        try {
          const res = await this.adminProxyGet('get_pg_transactions', { orderId });
          if (res && res.status === 'success' && Array.isArray(res.transactions) && res.transactions.length > 0) {
            const cloudRec = res.transactions[0];
            const saved = this.upsertPgTransaction(cloudRec, false);
            this.logActivity('Cek Status PG', `RefNo ${orderId} (${saved.provider.toUpperCase()}) -> ${saved.status} (Google Sheets PG Vault).`, 'shift');
            return { ok: true, source: 'google_sheets_pg_vault', record: saved };
          }
        } catch (e) { }
      }

      // 3. Offline / Local Vault Fallback
      if (localExisting) {
        this.logActivity('Cek Status PG', `RefNo ${orderId} -> ${localExisting.status} (Cache Lokal).`, 'shift');
        return { ok: true, source: 'local_cache', record: localExisting };
      }

      return {
        ok: true,
        found: false,
        source: 'local_cache',
        record: {
          orderId: orderId,
          provider: provider,
          status: 'PENDING',
          amount: resolvedAmount,
          pgReference: '',
          channel: '-',
          paidAt: ''
        },
        message: 'Belum ada callback BackendPost iPay88 yang masuk untuk RefNo ini (status masih PENDING).'
      };
    },

    simulatePgCallback: async function (opts) {
      const params = opts || {};
      const orderId = String(params.orderId || '').trim();
      if (!orderId) return { ok: false, error: 'RefNo / Order ID wajib diisi untuk simulasi callback.' };
      const pgCfg = this.getPgConfig();
      const existing = this.getPgTransactions().find(t => String(t.orderId || '').toLowerCase() === orderId.toLowerCase()) || {};
      const targetStatus = this._normalizePgStatusVal(params.status || 'PAID');
      const txStatusCode = targetStatus === 'PAID' ? '1' : (targetStatus === 'FAILED' ? '0' : '6');
      const resolvedPaymentId = String(params.paymentId || existing.paymentId || '120');
      const resolvedAmount = Number(params.amount) || Number(existing.amount) || 0;
      const transId = params.pgReference || ('T' + Date.now().toString().slice(-10));
      const authCode = String(Math.floor(100000 + Math.random() * 900000));
      const nowIso = new Date().toISOString();

      // Format persis seperti Postman "Simulate BackendPost - Standard" & "QRIS Static"
      const ipay88CallbackPayload = {
        provider: params.provider || existing.provider || pgCfg.provider || 'ipay88',
        MerchantCode: pgCfg.merchantCode || 'ID02395',
        PaymentId: resolvedPaymentId,
        RefNo: orderId,
        orderId: orderId,
        Amount: resolvedAmount.toFixed(2),
        amount: resolvedAmount,
        Currency: 'IDR',
        TransId: transId,
        pgReference: transId,
        AuthCode: authCode,
        authCode: authCode,
        TransactionStatus: txStatusCode,
        status: targetStatus,
        IssuerBank: resolvedPaymentId === '140' ? 'PT. BANK CENTRAL ASIA TBK' : (resolvedPaymentId === '120' || resolvedPaymentId === '141' ? 'QRIS ASTERIPAY SANDBOX' : 'IPAY88 SANDBOX ISSUER'),
        issuerBank: resolvedPaymentId === '140' ? 'PT. BANK CENTRAL ASIA TBK' : (resolvedPaymentId === '120' || resolvedPaymentId === '141' ? 'QRIS ASTERIPAY SANDBOX' : 'IPAY88 SANDBOX ISSUER'),
        PaymentDate: UtilitiesFormatDate(new Date()) + ' ' + UtilitiesFormatTime(new Date()),
        QRISResponse: (resolvedPaymentId === '120' || resolvedPaymentId === '141') ? { RRN: String(Date.now()).slice(-12), TID: 'GW01' } : undefined,
        channel: params.channel || existing.channel || 'QRIS',
        customerName: params.customerName || existing.customerName || '',
        customerPhone: params.customerPhone || existing.customerPhone || '',
        receiptId: params.receiptId || existing.receiptId || orderId,
        paidAt: targetStatus === 'PAID' ? nowIso : '',
        verifiedBy: `ipay88-sandbox-backendpost (${this.getActiveActorLabel()})`
      };

      const sameOriginApi = (typeof window !== 'undefined' && window.location && /vercel\.app|netlify\.app|localhost|127\.0\.0\.1/i.test(window.location.hostname))
        ? window.location.origin
        : '';
      const targetBase = pgCfg.apiBaseUrl || sameOriginApi;

      if (targetBase && typeof fetch !== 'undefined') {
        const cbEndpoint = targetBase.includes('netlify.app')
          ? `${targetBase}/.netlify/functions/ipay88-backend`
          : `${targetBase}/api/ipay88-backend`;
        try {
          await fetch(cbEndpoint, {
            method: 'POST',
            headers: buildAuthHeaders({ 'Content-Type': 'application/json' }),
            body: JSON.stringify(ipay88CallbackPayload)
          });
        } catch (e) { }
      }

      const saved = this.upsertPgTransaction(ipay88CallbackPayload, true);
      this.logActivity('Webhook BackendPost iPay88 (Sandbox)', `RefNo ${orderId} (${saved.channel}) status: ${saved.status} • TransId: ${transId} • Rp ${resolvedAmount.toLocaleString('id-ID')}.`, 'shift');
      return { ok: true, record: saved };
    },

    /**
     * Konfirmasi Pembayaran PG Diterima oleh Kasir (setelah cek bukti transfer/QRIS/VA/EDC)
     * Sekaligus otomatis STOP & kunci timer kursi + sinkron ke Cloud & CRM.
     */
    confirmManualPgPaid: function (opts) {
      const params = opts || {};
      const orderId = String(params.orderId || '').trim();
      if (!orderId) return { ok: false, error: 'RefNo / Order ID tidak ditemukan.' };
      const existing = this.getPgTransactions().find(t => String(t.orderId || '').toLowerCase() === orderId.toLowerCase()) || {};
      const nowIso = new Date().toISOString();
      const payload = {
        orderId: orderId,
        provider: params.provider || existing.provider || 'ipay88',
        channel: params.channel || existing.channel || 'iPay88',
        paymentId: params.paymentId || existing.paymentId || '',
        amount: Number(params.amount) || Number(existing.amount) || 0,
        status: 'PAID',
        pgReference: params.pgReference || existing.pgReference || ('KASIR-' + Date.now().toString().slice(-8)),
        customerId: params.customerId || existing.customerId || '',
        customerName: params.customerName || existing.customerName || '',
        customerPhone: params.customerPhone || existing.customerPhone || '',
        receiptId: params.receiptId || existing.receiptId || orderId,
        paidAt: nowIso,
        verifiedBy: `cashier-confirmed (${this.getActiveActorLabel()})`
      };
      const saved = this.upsertPgTransaction(payload, true);
      this.logActivity(
        'Konfirmasi Pembayaran PG oleh Kasir',
        `Kasir mengonfirmasi RefNo ${orderId} (${saved.channel}) LUNAS (Rp ${Number(saved.amount || 0).toLocaleString('id-ID')}). Timer kursi otomatis dihentikan.`,
        'shift'
      );
      return { ok: true, record: saved };
    },

    syncPgTransactionsFromCloud: function () {
      if (typeof fetch === 'undefined' || !getSessionAuthToken()) return Promise.resolve(false);
      return this.adminProxyGet('get_pg_transactions')
        .then(res => {
          if (res && res.status === 'success' && Array.isArray(res.transactions) && res.transactions.length > 0) {
            res.transactions.forEach(t => this.upsertPgTransaction(t, false));
            return true;
          }
          return false;
        }).catch(() => false);
    },

    /**
     * Simpan Preferensi Hospitalitas Tamu
     */
    saveHospitalityPreferences: function (customerId, hospitalityData) {
      const list = getStorage(KEYS.CUSTOMERS, []);
      const cust = list.find(c => c.id === customerId);
      if (!cust) return false;

      cust.hospitality = Object.assign({}, cust.hospitality || {}, hospitalityData);
      cust.updatedAt = new Date().toISOString();
      setStorage(KEYS.CUSTOMERS, list);
      this.pushGuestCardToCloud(cust);
      this.logActivity("Preferensi Hospitalitas Disimpan", `Preferensi minuman & kenyamanan tamu ID: ${customerId} diperbarui.`);
      return true;
    },

    // ==========================================
    // CLIENT SPEC: KPI DASHBOARD & GAINSHARE
    // ==========================================

    /**
     * Heatmap Utilisasi Kursi (Chair Utilisation: Day x Hour)
     * Mengukur porsi menit kursi yang terpakai dari total kapasitas menit yang tersedia. Target: 65%.
     */
    getChairUtilisationHeatmap: function () {
      const days = ["Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu", "Minggu"];
      const hours = [10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20];
      const chairCount = 4; // 4 Active barber chairs (Aden, Ardi, Dio, Ridwan)
      const capacityMinutesPerHour = chairCount * 60; // 240 menit kapasitas 4 kursi/jam

      // 100% real-data utilisation computed strictly from live bookings & POS transactions (0% when empty)
      const buckets = Array.from({ length: days.length }, () => Array(hours.length).fill(0));
      const allBookings = (window.GreenwoodBookingStore && typeof window.GreenwoodBookingStore.getBookings === 'function')
        ? (window.GreenwoodBookingStore.getBookings() || [])
        : [];

      const seenDayCounts = Array(days.length).fill(0).map(() => new Set());
      allBookings.forEach(b => {
        if (!b || !b.dateKey || b.isPosReceipt || String(b.bookingCode || '').startsWith('RCP-')) return;
        const st = String(b.status || '').toLowerCase();
        if (st === 'cancelled' || st === 'no-show') return;
        const parts = String(b.dateKey).split('-').map(Number);
        if (parts.length !== 3) return;
        const dt = new Date(parts[0], parts[1] - 1, parts[2]);
        if (isNaN(dt.getTime())) return;
        // JS getDay(): 0=Sun..6=Sat -> map to 0=Senin..6=Minggu
        const dayIdx = (dt.getDay() + 6) % 7;
        seenDayCounts[dayIdx].add(b.dateKey);

        const tParts = String(b.timeSlot || '10:00').split(':').map(Number);
        const startMins = (tParts[0] || 10) * 60 + (tParts[1] || 0);
        const dur = (window.GreenwoodBookingStore && window.GreenwoodBookingStore.getEffectiveBookingDuration)
          ? window.GreenwoodBookingStore.getEffectiveBookingDuration(b)
          : (Number(b.actualDuration || b.totalDuration) || 45);
        const endMins = startMins + dur;

        for (let hIdx = 0; hIdx < hours.length; hIdx++) {
          const hStart = hours[hIdx] * 60;
          const hEnd = hStart + 60;
          const overlap = Math.max(0, Math.min(endMins, hEnd) - Math.max(startMins, hStart));
          if (overlap > 0) buckets[dayIdx][hIdx] += overlap;
        }
      });

      const matrix = [];
      let totalBookedMinutes = 0;
      const totalCapacityMinutes = days.length * hours.length * capacityMinutesPerHour;

      for (let d = 0; d < days.length; d++) {
        const dayOcc = Math.max(1, seenDayCounts[d].size);
        const row = [];
        for (let h = 0; h < hours.length; h++) {
          const avgBooked = Math.round(buckets[d][h] / dayOcc);
          const pct = Math.min(100, Math.round((avgBooked / capacityMinutesPerHour) * 100));
          totalBookedMinutes += avgBooked;
          row.push({
            day: days[d],
            hour: hours[h],
            bookedMinutes: avgBooked,
            capacityMinutes: capacityMinutesPerHour,
            pct: pct
          });
        }
        matrix.push(row);
      }

      const overallUtilisation = totalBookedMinutes > 0
        ? Math.min(100, Math.round((totalBookedMinutes / totalCapacityMinutes) * 100))
        : 0;

      return {
        days: days,
        hours: hours,
        matrix: matrix,
        overallUtilisation: overallUtilisation,
        targetUtilisation: 65,
        totalBookedMinutes: totalBookedMinutes,
        totalCapacityMinutes: totalCapacityMinutes
      };
    },

    /**
     * Pendapatan vs Titik Impas (Break-even) — configurable oleh Owner (gainshare dihapus sesuai skema baru)
     */
    getRevenueVsBreakEven: function () {
      const an = this.getAnalyticsOverview();
      const cfg = this.getConfig();
      const currentRevenue = an.revenueThisMonth || 0;
      const breakEvenTarget = Math.max(0, Number(cfg.breakEvenTarget) || 0);
      const pctToBreakEven = breakEvenTarget > 0 ? Math.min(100, Math.round((currentRevenue / breakEvenTarget) * 100)) : 0;

      return {
        currentRevenue: currentRevenue,
        breakEvenTarget: breakEvenTarget,
        pctToBreakEven: pctToBreakEven,
        isConfigured: breakEvenTarget > 0,
        isOnTrack: breakEvenTarget > 0 ? (currentRevenue >= breakEvenTarget * 0.7) : true
      };
    },

    /**
     * Rasio Kelengkapan Kartu Tamu (Guest Card Completion Rate)
     * Dihitung dari kunjungan yang memiliki: nama gaya, guard samping, teknik atas, leher, verdict & foto depan+belakang
     */
    getGuestCardCompletionStats: function () {
      const customers = this.getCustomers();
      let totalVisits = 0;
      let completeVisits = 0;
      const barberMap = {
        "Aden": { total: 0, complete: 0 },
        "Ardi": { total: 0, complete: 0 },
        "Dio": { total: 0, complete: 0 },
        "Ridwan": { total: 0, complete: 0 }
      };

      customers.forEach(c => {
        (c.visitHistory || []).forEach(v => {
          totalVisits++;
          const barber = v.barberName || "Aden";
          if (!barberMap[barber]) barberMap[barber] = { total: 0, complete: 0 };
          barberMap[barber].total++;

          if (v.cutRecord && v.cutRecord.isComplete) {
            completeVisits++;
            barberMap[barber].complete++;
          }
        });
      });

      const overallPct = totalVisits > 0 ? Math.round((completeVisits / totalVisits) * 100) : 0;
      const perBarber = [];

      for (const [name, stats] of Object.entries(barberMap)) {
        const pct = stats.total > 0 ? Math.round((stats.complete / stats.total) * 100) : 0;
        perBarber.push({
          name: name,
          total: stats.total,
          complete: stats.complete,
          pct: pct
        });
      }

      return {
        totalVisits: totalVisits,
        completeVisits: completeVisits,
        overallPct: overallPct,
        targetPct: 80,
        perBarber: perBarber
      };
    },

    /**
     * Tiket Rata-Rata (Average Ticket) — target dapat diatur oleh Owner di Pengaturan
     */
    getAverageTicketStats: function () {
      const txs = this.getTransactions ? this.getTransactions() : [];
      const cfg = this.getConfig();
      const targetAvgTicket = Math.max(0, Number(cfg.targetAvgTicket) || 0);
      let sum = 0;
      let count = 0;
      txs.forEach(t => {
        if (String(t.status || '').toLowerCase() !== 'void') {
          sum += (Number(t.total) || 0);
          count++;
        }
      });
      const avg = count > 0 ? Math.round(sum / count) : 0;
      return {
        currentAvgTicket: avg,
        targetAvgTicket: targetAvgTicket,
        pct: targetAvgTicket > 0 ? Math.round((avg / targetAvgTicket) * 100) : 0
      };
    },

    /**
     * Penjualan Add-on per Tamu vs Target Rp 115,000
     */
    getAddonPerGuestStats: function () {
      return {
        currentAddonAvg: 95000,
        targetAddonAvg: 115000,
        pct: Math.round((95000 / 115000) * 100)
      };
    },

    /**
     * Tingkat Rebooking Saat Checkout (Per Week, Per Barber)
     */
    getRebookingStats: function () {
      const customers = this.getCustomers();
      let total = 0;
      let rebooked = 0;
      const barberMap = {
        "Aden": { total: 0, rebooked: 0 },
        "Ardi": { total: 0, rebooked: 0 },
        "Dio": { total: 0, rebooked: 0 },
        "Ridwan": { total: 0, rebooked: 0 }
      };

      customers.forEach(c => {
        (c.visitHistory || []).forEach(v => {
          total++;
          const barber = v.barberName || "Aden";
          if (!barberMap[barber]) barberMap[barber] = { total: 0, rebooked: 0 };
          barberMap[barber].total++;

          if (v.rebookedAtCheckout) {
            rebooked++;
            barberMap[barber].rebooked++;
          }
        });
      });

      const overallPct = total > 0 ? Math.round((rebooked / total) * 100) : 0;
      const perBarber = [];
      for (const [name, stats] of Object.entries(barberMap)) {
        const pct = stats.total > 0 ? Math.round((stats.rebooked / stats.total) * 100) : 0;
        perBarber.push({
          name: name,
          total: stats.total,
          rebooked: stats.rebooked,
          pct: pct
        });
      }

      return {
        total: total,
        rebooked: rebooked,
        overallPct: overallPct,
        targetPct: 50,
        perBarber: perBarber
      };
    },

    simulateGoogleApiDispatch: function (payload) {
      const state = this.getSandboxState();
      return new Promise((resolve) => {
        setTimeout(() => {
          const mockResponse = {
            status: state.mockCalendarSuccess ? "success" : "error",
            sandboxMode: true,
            executionTimestamp: new Date().toISOString(),
            eventId: state.mockCalendarSuccess ? "sandbox_gcal_evt_" + Date.now() : null,
            calendarMessage: state.mockCalendarSuccess ? "Google Calendar event created successfully (SIMULATED)" : "Calendar quota limit exceeded (SIMULATED ERROR)",
            whatsappStatus: state.mockWaSuccess ? "WhatsApp Sent (200 - SIMULATED)" : "WhatsApp Gateway Offline (SIMULATED WARNING)",
            notes: "Eksekusi berhasil disimulasikan di Sandbox tanpa memotong kuota gateway atau mengubah kalender produksi."
          };

          state.lastSimulationPayload = payload;
          state.lastSimulationResponse = mockResponse;
          this.setSandboxState(state);

          this.logActivity("Sandbox Simulation Dispatch", `Menguji simulasi webhook untuk kode: ${payload.bookingCode || 'TEST-RUN'}`);
          resolve(mockResponse);
        }, state.mockDelayMs || 500);
      });
    },

    // =========================================================================
    // MULTI-CHAIR OPEN BILLS ENGINE (4 KURSI BARBER PARALEL + WALK-IN/RETAIL)
    // =========================================================================
    getCatalogItems: function () {
      return [
        { id: "srv-cut", type: "service", name: "The Cut", price: 240000, duration: 50, desc: "Pangkas rambut utama, konsultasi cermin, keramas, handuk hangat & pijat leher-bahu." },
        { id: "srv-shave-trim", type: "service", name: "The Shave / Trim", price: 180000, duration: 30, desc: "Cukur bersih pisau lurus atau perapian janggut dengan handuk hangat & balsem." },
        { id: "srv-cut-shave", type: "service", name: "The Cut & Shave / Trim", price: 420000, duration: 80, desc: "Pangkas rambut utama + cukur handuk hangat/perapian janggut + pijat bahu 15 mnt." },
        { id: "srv-ritual", type: "service", name: "The Ritual", price: 590000, duration: 100, desc: "Paket paripurna: The Cut, Shave/Trim, Hair Spa, Black Mask & pijat bahu." },
        { id: "add-massage", type: "addon", name: "Back & Shoulder Massage", price: 60000, duration: 15, desc: "Pijat relaksasi bahu & punggung atas ditutup handuk hangat di leher." },
        { id: "add-mask", type: "addon", name: "Black Mask", price: 90000, duration: 20, desc: "Masker wajah kelupas pembersih pori dengan pijat leher-bahu & handuk dingin." },
        { id: "add-spa", type: "addon", name: "Hair Spa", price: 90000, duration: 20, desc: "Masker rambut, pijat kulit kepala, uap hangat & pembilasan bersih." },
        { id: "prd-shave-cream", type: "product", name: "Mayfair Sandalwood Shaving Cream", price: 220000, duration: 0, desc: "190g Tub • Krim cukur premium Mysore Sandalwood lather kaya busa." },
        { id: "prd-pre-shave", type: "product", name: "Botanical Pre-Shave Glaze Oil", price: 175000, duration: 0, desc: "60ml Dropper • Minyak pelindung sebelum mencukur." },
        { id: "prd-brush", type: "product", name: "Silvertip Badger Shaving Brush", price: 350000, duration: 0, desc: "Hand-turned walnut wood • Kuas cukur bulu lembut." },
        { id: "prd-balm", type: "product", name: "Post-Shave Soothing Relief Balm", price: 185000, duration: 0, desc: "100ml Jar • Balm penyejuk & relaksasi kulit sesudah cukur." },
        { id: "prd-tonic", type: "product", name: "Botanical Scalp Tonic", price: 195000, duration: 0, desc: "100ml Dropper • Tonic kulit kepala menyegarkan ekstrak herbal." },
        { id: "prd-pomade", type: "product", name: "Classic Matte Dressing Pomade", price: 160000, duration: 0, desc: "100g Jar • Pomade hasil matte natural water-based wangi elegan." }
      ];
    },

    getChairSlots: function () {
      const accounts = this.getAccounts() || [];
      const activeBarbers = accounts.filter(a => a && a.role === 'Barber' && a.active !== false);
      const slots = [];
      activeBarbers.slice(0, 4).forEach((a, idx) => {
        const shortName = a.displayName && !a.displayName.startsWith('Slot Barber')
          ? a.displayName
          : (`Barber ${idx + 1}`);
        slots.push({
          chairId: a.barberId || (`barber-slot${idx + 1}`),
          username: a.username,
          chairNumber: idx + 1,
          chairLabel: a.chair || (`Kursi #${idx + 1}`),
          barberName: shortName,
          fullDisplayName: a.displayName || shortName,
          shiftLabel: a.shiftLabel || '09:30 - 20:00',
          active: true,
          isStandby: false
        });
      });
      if (slots.length === 0) {
        return [
          { chairId: 'barber-aden', username: 'barber1', chairNumber: 1, chairLabel: 'Kursi #1', barberName: 'Aden', fullDisplayName: 'Aden', shiftLabel: '09:30 - 20:00', active: true, isStandby: false },
          { chairId: 'barber-ardi', username: 'barber2', chairNumber: 2, chairLabel: 'Kursi #2', barberName: 'Ardi', fullDisplayName: 'Ardi', shiftLabel: '09:30 - 20:00', active: true, isStandby: false },
          { chairId: 'barber-dio', username: 'barber3', chairNumber: 3, chairLabel: 'Kursi #3', barberName: 'Dio', fullDisplayName: 'Dio', shiftLabel: '09:30 - 20:00', active: true, isStandby: false },
          { chairId: 'barber-ridwan', username: 'barber4', chairNumber: 4, chairLabel: 'Kursi #4', barberName: 'Ridwan', fullDisplayName: 'Ridwan', shiftLabel: '09:30 - 20:00', active: true, isStandby: false }
        ];
      }
      return slots;
    },

    matchesBarberBooking: function (booking, targetBarberId, targetBarberName) {
      if (!booking) return false;
      const normTargetId = String(targetBarberId || '').toLowerCase().trim().replace(/^barber-/, '');
      const normTargetName = String(targetBarberName || '').toLowerCase().trim().split(' ')[0];
      const bId = String(booking.assignedBarberId || booking.barberId || '').toLowerCase().trim().replace(/^barber-/, '');
      const bName = String(booking.assignedBarberName || booking.barberName || '').toLowerCase().trim();
      const bNameFirst = bName.split(' ')[0];
      if (normTargetId && bId && (bId === normTargetId || bId.includes(normTargetId))) return true;
      if (normTargetId && bName && bName.includes(normTargetId)) return true;
      if (normTargetName && bName && (bNameFirst === normTargetName || bName.includes(normTargetName))) return true;
      if (normTargetName && bId && bId === normTargetName) return true;
      return false;
    },

    resolveChairIdForBooking: function (booking) {
      const slots = this.getChairSlots();
      if (!booking) return slots[0] ? slots[0].chairId : 'barber-aden';
      const matched = slots.find(s => this.matchesBarberBooking(booking, s.chairId, s.barberName));
      return matched ? matched.chairId : (slots[0] ? slots[0].chairId : 'barber-aden');
    },

    matchBookingItemsFromCatalog: function (booking) {
      const catalog = this.getCatalogItems();
      const items = [];
      if (!booking) return items;
      const rawPkg = String(booking.packageName || (booking.serviceName ? String(booking.serviceName).split(' + ')[0] : 'The Cut')).trim().toLowerCase();
      const services = catalog.filter(it => it.type === 'service').sort((a, b) => b.name.length - a.name.length);
      const matchedSvc = services.find(it => it.name.toLowerCase() === rawPkg)
        || services.find(it => rawPkg.includes(it.name.toLowerCase()))
        || (rawPkg.includes('ritual') ? catalog.find(it => it.id === 'srv-ritual') : null)
        || (rawPkg.includes('cut') && (rawPkg.includes('shave') || rawPkg.includes('trim')) ? catalog.find(it => it.id === 'srv-cut-shave') : null)
        || ((rawPkg.includes('shave') || rawPkg.includes('trim') || rawPkg.includes('beard')) ? catalog.find(it => it.id === 'srv-shave-trim') : null)
        || catalog.find(it => it.id === 'srv-cut');
      if (matchedSvc) {
        items.push({ id: matchedSvc.id, type: matchedSvc.type, name: matchedSvc.name, price: matchedSvc.price, qty: 1 });
      }
      const addonCandidates = [];
      if (Array.isArray(booking.addons)) {
        booking.addons.forEach(a => { if (a && a.name) addonCandidates.push(String(a.name).toLowerCase()); });
      } else if (booking.serviceName && String(booking.serviceName).includes(' + ')) {
        String(booking.serviceName).split(' + ').slice(1).join(',').split(',').forEach(s => {
          const clean = s.trim().toLowerCase();
          if (clean) addonCandidates.push(clean);
        });
      }
      addonCandidates.forEach(aName => {
        const matchedAddon = catalog.find(it =>
          it.type === 'addon' && (
            it.name.toLowerCase().includes(aName) ||
            aName.includes(it.name.toLowerCase()) ||
            (aName.includes('pijat') && it.id === 'add-massage') ||
            (aName.includes('massage') && it.id === 'add-massage') ||
            (aName.includes('mask') && it.id === 'add-mask') ||
            (aName.includes('spa') && it.id === 'add-spa')
          )
        );
        if (matchedAddon && !items.some(x => x.id === matchedAddon.id)) {
          items.push({ id: matchedAddon.id, type: matchedAddon.type, name: matchedAddon.name, price: matchedAddon.price, qty: 1 });
        }
      });
      return items;
    },

    getOpenBills: function () {
      const raw = getStorage(KEYS.OPEN_BILLS, {});
      return (raw && typeof raw === 'object' && !Array.isArray(raw)) ? raw : {};
    },

    getOpenBill: function (chairId) {
      const cid = String(chairId || 'walkin');
      const all = this.getOpenBills();
      if (all[cid]) return all[cid];
      const slot = this.getChairSlots().find(s => s.chairId === cid);
      return {
        chairId: cid,
        chairLabel: slot ? `${slot.chairLabel} · ${slot.barberName}` : 'Walk-In / Retail',
        barberId: slot ? slot.chairId : 'barber-aden',
        barberName: slot ? slot.barberName : 'Aden',
        bookingCode: '',
        status: 'READY',
        startedAt: null,
        standardDuration: 45,
        customerId: '',
        customerName: '',
        customerPhone: '',
        customerEmail: '',
        customerNotes: '',
        items: [],
        discount: 0,
        tip: 0,
        paymentMethod: 'Cash',
        pgOrderId: '',
        rebooked: false,
        updatedAt: ''
      };
    },

    saveOpenBill: function (chairId, billData) {
      const cid = String(chairId || 'walkin');
      const all = this.getOpenBills();
      const base = this.getOpenBill(cid);
      const merged = Object.assign({}, base, billData, {
        chairId: cid,
        updatedAt: new Date().toISOString()
      });
      all[cid] = merged;
      setStorage(KEYS.OPEN_BILLS, all);
      return merged;
    },

    clearOpenBill: function (chairId) {
      const cid = String(chairId || 'walkin');
      const all = this.getOpenBills();
      delete all[cid];
      setStorage(KEYS.OPEN_BILLS, all);
      return this.getOpenBill(cid);
    },

    openChairBillFromBooking: function (booking) {
      if (!booking) return null;
      const chairId = this.resolveChairIdForBooking(booking);
      const slot = this.getChairSlots().find(s => s.chairId === chairId);
      const up = this.upsertCustomerFromBooking(booking);
      const cust = (up && up.customer) ? up.customer : null;
      const existingBill = this.getOpenBills()[chairId];
      // Pertahankan item tambahan bila Open Bill kursi ini sudah dibuka untuk bookingCode yang sama
      const items = (existingBill && existingBill.bookingCode === booking.bookingCode && Array.isArray(existingBill.items) && existingBill.items.length > 0)
        ? existingBill.items
        : this.matchBookingItemsFromCatalog(booking);
      const rawNote = (booking.guestNotes && booking.guestNotes !== '-' && String(booking.guestNotes).toLowerCase() !== 'none')
        ? String(booking.guestNotes)
        : (cust && cust.internalNotes ? cust.internalNotes : '');
      const parsedVoucher = (typeof window !== 'undefined' && window.GreenwoodVouchers && typeof window.GreenwoodVouchers.parseVoucherFromBooking === 'function')
        ? window.GreenwoodVouchers.parseVoucherFromBooking(booking)
        : null;
      const cleanNote = (typeof window !== 'undefined' && window.GreenwoodVouchers && typeof window.GreenwoodVouchers.stripVoucherTag === 'function')
        ? window.GreenwoodVouchers.stripVoucherTag(rawNote)
        : rawNote;
      const keepExisting = existingBill && existingBill.bookingCode === booking.bookingCode;

      return this.saveOpenBill(chairId, {
        chairId: chairId,
        chairLabel: slot ? `${slot.chairLabel} · ${slot.barberName}` : (booking.assignedBarberName || booking.barberName || 'Barber'),
        barberId: chairId,
        barberName: slot ? slot.barberName : (booking.assignedBarberName || booking.barberName || 'Aden'),
        bookingCode: booking.bookingCode || '',
        status: 'IN_PROGRESS',
        startedAt: Number(booking.startedAt) || (keepExisting ? existingBill.startedAt : null) || Date.now(),
        standardDuration: Number(booking.totalDuration) || 50,
        customerId: cust ? cust.id : '',
        customerName: booking.guestName || (cust ? cust.name : 'Tamu'),
        customerPhone: booking.guestPhone || (cust ? cust.phone : ''),
        customerEmail: booking.guestEmail || (cust ? cust.email : ''),
        customerNotes: cleanNote,
        items: items,
        voucherCode: (keepExisting && existingBill.voucherCode) ? existingBill.voucherCode : (parsedVoucher ? parsedVoucher.code : ''),
        voucherDiscount: (keepExisting && existingBill.voucherCode) ? (Number(existingBill.voucherDiscount) || 0) : (parsedVoucher ? parsedVoucher.discount : 0),
        voucherLabel: (keepExisting && existingBill.voucherCode) ? (existingBill.voucherLabel || '') : (parsedVoucher ? parsedVoucher.label : ''),
        discount: keepExisting ? (Number(existingBill.discount) || 0) : 0,
        tip: keepExisting ? (Number(existingBill.tip) || 0) : 0,
        paymentMethod: keepExisting ? (existingBill.paymentMethod || 'Cash') : 'Cash',
        pgOrderId: keepExisting ? (existingBill.pgOrderId || '') : ''
      });
    },

    syncOpenBillsFromBookings: function (bookings) {
      if (!Array.isArray(bookings)) return this.getOpenBills();
      const all = this.getOpenBills();
      let dirty = false;
      const byCode = {};
      bookings.forEach(b => { if (b && b.bookingCode) byCode[b.bookingCode] = b; });

      // 1. Tutup Open Bill yang booking-nya sudah Completed / Cancelled di cloud/tab lain
      Object.keys(all).forEach(cid => {
        const bill = all[cid];
        if (bill && bill.bookingCode && byCode[bill.bookingCode]) {
          const st = String(byCode[bill.bookingCode].status || '').toLowerCase();
          if (st === 'completed' || st === 'cancelled' || st === 'no-show') {
            delete all[cid];
            dirty = true;
          }
        }
      });
      if (dirty) setStorage(KEYS.OPEN_BILLS, all);

      // 2. Pastikan setiap booking In-Progress punya Open Bill aktif di kursinya masing-masing
      bookings.forEach(b => {
        if (!b || !b.bookingCode) return;
        if (b.isPosReceipt || String(b.bookingCode).startsWith('RCP-')) return;
        if (String(b.status || '').toLowerCase() !== 'in-progress') return;
        const cid = this.resolveChairIdForBooking(b);
        const cur = this.getOpenBills()[cid];
        if (!cur || !cur.bookingCode || cur.bookingCode === b.bookingCode) {
          this.openChairBillFromBooking(b);
        }
      });
      return this.getOpenBills();
    },

    pushBookingSessionToCloud: function (booking, eventType) {
      if (!booking || !booking.bookingCode || typeof fetch === 'undefined') return;
      const action = (eventType === 'walkin') ? 'save_walkin_booking' : 'update_booking_session';
      const now = new Date();
      const todayKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
      const isWalkin = eventType === 'walkin' || String(booking.source || '').toLowerCase() === 'walkin' || String(booking.guestNotes || '').toLowerCase().includes('walk-in');
      const payload = {
        eventType: eventType || 'update',
        bookingSource: isWalkin ? 'WALK-IN' : 'BOOKING',
        bookingCode: booking.bookingCode,
        guestName: booking.guestName || 'Tamu',
        guestPhone: booking.guestPhone || '-',
        guestEmail: booking.guestEmail || '',
        barberName: booking.assignedBarberName || booking.barberName || 'Aden',
        dateKey: booking.dateKey || todayKey,
        timeSlot: booking.timeSlot || '10:00',
        serviceName: booking.packageName || booking.serviceName || 'The Cut',
        totalPrice: Number(booking.totalPrice || booking.total) || 0,
        totalDuration: Number(booking.totalDuration) || 50,
        status: booking.status || 'Confirmed',
        startedAt: booking.startedAt || '',
        completedAt: booking.completedAt || '',
        actualDuration: booking.actualDuration || '',
        paymentLocked: Boolean(booking.paymentLocked),
        receiptNumber: booking.receiptNumber || '',
        guestNotes: booking.guestNotes || ''
      };
      try {
        return this.adminProxyPost(action, payload).then(res => {
          return { ok: Boolean(res && res.status === 'success'), res: res };
        }).catch(err => ({ ok: false, error: err && err.message || 'network_error' }));
      } catch (e) {
        return Promise.resolve({ ok: false, error: e && e.message || 'error' });
      }
    },

    confirmCheckinToCloud: async function (booking, prepOrder) {
      const wait = (ms) => new Promise(r => setTimeout(r, ms));
      const sendBooking = () => {
        if (!booking || !booking.bookingCode) return Promise.resolve({ ok: false, skipped: true });
        return this.pushBookingSessionToCloud(booking, 'checkin');
      };
      const sendPrep = () => {
        if (!prepOrder || !prepOrder.bookingCode || !this.adminProxyPost) return Promise.resolve({ ok: false, skipped: true });
        return this.adminProxyPost('save_prep_order', prepOrder).then(res => {
          return { ok: Boolean(res && res.status === 'success'), res: res };
        }).catch(err => ({ ok: false, error: err && err.message || 'network_error' }));
      };

      let [bRes, pRes] = await Promise.all([sendBooking(), sendPrep()]);
      if (!bRes.ok || !pRes.ok) {
        await wait(1500);
        const retries = await Promise.all([
          bRes.ok ? Promise.resolve(bRes) : sendBooking(),
          pRes.ok ? Promise.resolve(pRes) : sendPrep()
        ]);
        bRes = retries[0];
        pRes = retries[1];
      }
      const tgInfo = (bRes && bRes.res && bRes.res.telegramAlert) || null;
      return {
        ok: Boolean(bRes.ok && pRes.ok),
        bookingOk: Boolean(bRes.ok),
        prepOk: Boolean(pRes.ok),
        telegramSent: Boolean(tgInfo && tgInfo.sent),
        telegramReason: (tgInfo && tgInfo.reason) || ''
      };
    },

    repingPrepOrderToCloud: async function (prepOrder, opts) {
      if (!prepOrder || !prepOrder.bookingCode || !this.adminProxyPost) {
        return { ok: false, error: 'prep_order_missing' };
      }
      const extra = opts || {};
      const fresh = Object.assign({}, prepOrder, {
        pickupAt: 0,
        status: prepOrder.consultationDoneAt ? prepOrder.status : 'CHECKED_IN',
        updatedAt: Date.now()
      });
      const list = this.getPrepOrders();
      const idx = list.findIndex(o => o && o.bookingCode === fresh.bookingCode);
      if (idx >= 0) list[idx] = fresh;
      else list.unshift(fresh);
      setStorage(KEYS.PREP_BOARD, list.slice(0, 80));
      const postPayload = Object.assign({}, fresh, {
        telegramReping: true,
        bookingSource: extra.bookingSource || 'BOOKING',
        timeSlot: extra.timeSlot || ''
      });
      try {
        const res = await this.adminProxyPost('save_prep_order', postPayload);
        const tgInfo = (res && res.telegramAlert) || null;
        return {
          ok: Boolean(res && res.status === 'success'),
          order: fresh,
          res: res,
          telegramSent: Boolean(tgInfo && tgInfo.sent),
          telegramReason: (tgInfo && tgInfo.reason) || ''
        };
      } catch (e) {
        return { ok: false, order: fresh, error: e && e.message || 'network_error' };
      }
    },

    pushPosTransactionToCloud: function (txRecord) {
      if (!txRecord || typeof fetch === 'undefined') return;
      const now = new Date();
      const todayKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
      let notesWithSession = txRecord.notes || 'Kasir POS';
      if (txRecord.linkedBookingCode && txRecord.actualDuration) {
        const stdDur = txRecord.standardDuration || 50;
        notesWithSession = `${notesWithSession} [SESSION:${txRecord.linkedBookingCode}|ACT:${txRecord.actualDuration}|STD:${stdDur}]`.trim();
      }
      const payload = {
        isPosTransaction: true,
        bookingCode: txRecord.receiptNumber,
        receiptNumber: txRecord.receiptNumber,
        linkedBookingCode: txRecord.linkedBookingCode || '',
        actualDuration: txRecord.actualDuration || '',
        standardDuration: txRecord.standardDuration || '',
        guestName: txRecord.customerName,
        guestPhone: txRecord.customerPhone,
        guestEmail: txRecord.customerEmail || '',
        barberName: txRecord.barberName,
        dateKey: todayKey,
        timeSlot: txRecord.timeFormatted,
        serviceName: (txRecord.items || []).map(i => `${i.name} (x${i.qty})`).join(', '),
        totalPrice: txRecord.total,
        total: txRecord.total,
        paymentMethod: txRecord.paymentMethod,
        subtotal: txRecord.subtotal,
        discount: txRecord.discount,
        tip: txRecord.tip,
        notes: notesWithSession,
        items: txRecord.items || []
      };
      try {
        this.adminProxyPost('save_pos_transaction', payload).catch(() => { });
      } catch (e) { }
    },

    /**
     * Hitung tanggal default Rebooking (+21 hari ke depan, hindari hari Selasa libur operasional).
     */
    getDefaultRebookDateKey: function (daysAhead) {
      const d = new Date();
      d.setDate(d.getDate() + (Number(daysAhead) || 21));
      if (d.getDay() === 2) d.setDate(d.getDate() + 1); // Skip Tuesday (tutup)
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    },

    /**
     * Buat reservasi kunjungan berikutnya secara nyata saat kasir mencentang Rebooking at Checkout.
     * Menyimpan ke GreenwoodBookingStore lokal + sinkron ke Google Calendar & Cloud Master Vault.
     */
    createRebookingFromCheckout: function (opts) {
      const p = opts || {};
      let dateKey = String(p.dateKey || '').trim();
      if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) {
        dateKey = this.getDefaultRebookDateKey(21);
      }
      const timeSlot = String(p.timeSlot || '11:00').trim() || '11:00';
      const guestName = String(p.guestName || 'Walk-In Guest').trim() || 'Walk-In Guest';
      const guestPhone = String(p.guestPhone || '').trim();
      const guestEmail = String(p.guestEmail || '').trim();
      const barberId = String(p.barberId || 'barber-aden').trim();
      const barberName = String(p.barberName || 'Aden').trim();

      const pkgCatalog = [
        { id: 'pkg-cut', name: 'The Cut', price: 240000, duration: 50 },
        { id: 'pkg-shave-trim', name: 'The Shave / Trim', price: 180000, duration: 30 },
        { id: 'pkg-cut-shave-trim', name: 'The Cut & Shave / Trim', price: 420000, duration: 80 },
        { id: 'pkg-ritual', name: 'The Ritual', price: 590000, duration: 100 }
      ];
      const rawSvc = String(p.packageId || p.serviceName || 'pkg-cut').toLowerCase();
      const pkg = pkgCatalog.find(s => s.id === rawSvc || s.name.toLowerCase() === rawSvc) || pkgCatalog[0];

      const dParts = dateKey.split('-').map(Number);
      const dObj = new Date(dParts[0], (dParts[1] || 1) - 1, dParts[2] || 1);
      const dayNames = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
      const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
      const dayFull = `${dayNames[dObj.getDay()]}, ${dObj.getDate()} ${monthNames[dObj.getMonth()]} ${dObj.getFullYear()}`;
      const bookingCode = `GWB-RB-${dateKey.replace(/-/g, '').slice(2)}-${String(Math.floor(100 + Math.random() * 900))}`;
      const scheduleLabel = `${dayFull} @ ${timeSlot} WIB (${barberName} • ${pkg.name})`;

      const record = {
        bookingCode: bookingCode,
        guestName: guestName,
        guestPhone: guestPhone || '-',
        guestEmail: guestEmail,
        guestNotes: `Rebooking at Checkout (dari nota ${p.sourceReceipt || 'POS'})`,
        dateKey: dateKey,
        dayFull: dayFull,
        timeSlot: timeSlot,
        totalDuration: pkg.duration,
        totalPrice: pkg.price,
        packageId: pkg.id,
        packageName: pkg.name,
        serviceName: pkg.name,
        addons: [],
        barberId: barberId,
        assignedBarberId: barberId,
        assignedBarberName: barberName,
        status: 'Confirmed',
        source: 'rebooking_pos',
        timestamp: Date.now()
      };

      if (typeof window !== 'undefined' && window.GreenwoodBookingStore && typeof window.GreenwoodBookingStore.addBooking === 'function') {
        window.GreenwoodBookingStore.addBooking(record);
      }

      // Sinkron ke Google Calendar + Master Vault via anti-spam /api/public-booking
      if (typeof fetch !== 'undefined') {
        const gcalPayload = {
          action: 'create_booking',
          lang: 'id',
          bookingCode: bookingCode,
          pass_code: bookingCode,
          name: guestName,
          guestName: guestName,
          guestPhone: guestPhone && guestPhone !== '-' ? guestPhone : '',
          guestEmail: guestEmail,
          barber: barberName,
          barberName: barberName,
          service: pkg.name,
          packageName: pkg.name,
          serviceName: pkg.name,
          dateKey: dateKey,
          timeSlot: timeSlot,
          totalDuration: pkg.duration,
          totalPrice: pkg.price,
          total: pkg.price,
          guestNotes: record.guestNotes,
          maps_link: 'https://maps.app.goo.gl/f5RJ2b5TmvKjowZGA',
          mapsLink: 'https://maps.app.goo.gl/f5RJ2b5TmvKjowZGA'
        };
        try {
          const headers = { 'Content-Type': 'application/json' };
          const staffTok = getSessionAuthToken();
          if (staffTok) headers['Authorization'] = `Bearer ${staffTok}`;
          fetch(`${getSecurityApiBaseUrl()}/api/public-booking`, {
            method: 'POST',
            headers: headers,
            body: JSON.stringify(gcalPayload)
          }).catch(() => { });
        } catch (e) { }
      }

      this.logActivity(
        'Rebooking di Kasir',
        `${guestName} dijadwalkan kunjungan berikutnya: ${scheduleLabel} [Kode: ${bookingCode}]`,
        'booking'
      );

      return {
        ok: true,
        bookingCode: bookingCode,
        dateKey: dateKey,
        timeSlot: timeSlot,
        barberName: barberName,
        serviceName: pkg.name,
        scheduleLabel: scheduleLabel,
        record: record
      };
    },

    // =========================================================================
    // SOP PHASE 2 (#3, #4, #5): PREP BOARD (BARBER -> BELLBOY -> KASIR)
    // =========================================================================
    getPrepOrders: function () {
      const list = getStorage(KEYS.PREP_BOARD, []);
      return Array.isArray(list) ? list : [];
    },

    getPrepOrderByBooking: function (bookingCode) {
      if (!bookingCode) return null;
      return this.getPrepOrders().find(o => o && o.bookingCode === bookingCode) || null;
    },

    createPrepOrderOnCheckIn: function (booking) {
      if (!booking || !booking.bookingCode) return null;
      const rawBarber = String(booking.assignedBarberName || booking.barberName || booking.assignedBarberId || booking.barberId || 'Aden').trim();
      const low = rawBarber.toLowerCase();
      let chairId = 'barber-aden';
      let barberName = 'Aden';
      if (low.includes('ardi')) { chairId = 'barber-ardi'; barberName = 'Ardi'; }
      else if (low.includes('dio')) { chairId = 'barber-dio'; barberName = 'Dio'; }
      else if (low.includes('ridwan')) { chairId = 'barber-ridwan'; barberName = 'Ridwan'; }
      else if (low.includes('aden')) { chairId = 'barber-aden'; barberName = 'Aden'; }
      return this.savePrepOrder({
        bookingCode: booking.bookingCode,
        chairId: chairId,
        barberName: barberName,
        guestFirstName: String(booking.guestName || 'Tamu').split(/\s+/)[0],
        serviceName: booking.packageName || booking.serviceName || 'The Cut',
        startedAt: booking.startedAt || Date.now(),
        status: 'CHECKED_IN'
      }, true);
    },

    savePrepOrder: function (orderPatch, pushToCloud) {
      if (!orderPatch || !orderPatch.bookingCode) return null;
      const list = this.getPrepOrders();
      const idx = list.findIndex(o => o && o.bookingCode === orderPatch.bookingCode);
      const prev = idx >= 0 ? list[idx] : {};
      const skipBillSync = Boolean(orderPatch._skipBillSync);
      const cleanPatch = Object.assign({}, orderPatch);
      delete cleanPatch._skipBillSync;

      const rawSvc = cleanPatch.serviceName !== undefined ? String(cleanPatch.serviceName || '') : String(prev.serviceName || '');
      const svcParts = rawSvc.split(/\s*\+\s*/).map(s => s.trim()).filter(Boolean);
      const baseService = svcParts.length > 0 ? svcParts[0] : (prev.serviceName || 'The Cut');
      const parsedFromService = svcParts.length > 1 ? svcParts.slice(1) : [];

      const baseAddons = Array.isArray(cleanPatch.addons)
        ? cleanPatch.addons.slice()
        : (Array.isArray(prev.addons) ? prev.addons.slice() : []);
      const addonSet = [];
      baseAddons.concat(parsedFromService).forEach(a => {
        const t = String(a || '').trim();
        if (t && !addonSet.some(x => x.toLowerCase() === t.toLowerCase())) addonSet.push(t);
      });

      const guestFirst = String(cleanPatch.guestFirstName || cleanPatch.guestName || prev.guestFirstName || 'Tamu').trim().split(/\s+/)[0];
      const merged = Object.assign({}, prev, cleanPatch, {
        bookingCode: String(cleanPatch.bookingCode).trim(),
        guestFirstName: guestFirst,
        serviceName: baseService,
        addons: addonSet,
        shaveOrTrim: cleanPatch.shaveOrTrim !== undefined ? String(cleanPatch.shaveOrTrim || '') : (prev.shaveOrTrim || ''),
        updatedAt: Date.now()
      });
      if (idx >= 0) list[idx] = merged;
      else list.unshift(merged);
      setStorage(KEYS.PREP_BOARD, list.slice(0, 80));

      // Sinkron add-on pilihan barber ke Open Bill kursi yang bersangkutan agar kasir tidak perlu ketik ulang (SOP #3)
      if (!skipBillSync && merged.chairId && merged.consultationDoneAt) {
        this.applyPrepAddonsToChairBill(merged);
      }

      if (pushToCloud !== false && this.adminProxyPost) {
        this.adminProxyPost('save_prep_order', merged).catch(() => { });
      }
      return merged;
    },

    syncPrepOrderAddonsFromBill: function (chairId) {
      if (!chairId || chairId === 'walkin') return null;
      const bill = this.getOpenBill(chairId);
      if (!bill || bill.status !== 'IN_PROGRESS' || !bill.bookingCode) return null;
      const catalog = this.getCatalogItems();
      const billAddonNames = [];
      (Array.isArray(bill.items) ? bill.items : []).forEach(it => {
        if (!it || !it.name) return;
        const cat = catalog.find(c => c.id === it.id);
        const isAddon = it.type === 'addon' || (cat && cat.type === 'addon');
        if (isAddon) {
          const clean = String(it.name).trim();
          if (clean && !billAddonNames.some(x => x.toLowerCase() === clean.toLowerCase())) {
            billAddonNames.push(clean);
          }
        }
      });

      const existing = this.getPrepOrderByBooking(bill.bookingCode);
      const prevAddons = (existing && Array.isArray(existing.addons)) ? existing.addons : [];
      const prevKey = prevAddons.map(x => String(x).trim().toLowerCase()).sort().join('|');
      const nextKey = billAddonNames.map(x => x.toLowerCase()).sort().join('|');
      if (existing && prevKey === nextKey) return existing;

      const addedNew = billAddonNames.some(a => !prevAddons.some(p => String(p).trim().toLowerCase() === a.toLowerCase()));
      const nextPatch = {
        bookingCode: bill.bookingCode,
        chairId: chairId,
        barberName: (existing && existing.barberName) || bill.barberName || 'Aden',
        guestFirstName: (existing && existing.guestFirstName) || String(bill.customerName || 'Tamu').split(/\s+/)[0],
        addons: billAddonNames,
        startedAt: (existing && existing.startedAt) || bill.startedAt || Date.now(),
        _skipBillSync: true
      };
      if (addedNew && existing && existing.status === 'READY') {
        nextPatch.status = 'CONSULTATION_DONE';
        nextPatch.bellboyReadyAt = 0;
      }
      return this.savePrepOrder(nextPatch, true);
    },

    _dedupeLocalCustomersByPhone: function (list) {
      if (!Array.isArray(list) || list.length <= 1) return { list: list || [], changed: false };
      const self = this;
      const byKey = new Map();
      let changed = false;
      list.forEach(c => {
        if (!c) return;
        const p = self.normalizePhoneDigits(c.phone);
        const nameKey = String(c.name || '').trim().toLowerCase().replace(/\s+/g, ' ');
        // Merge cards only when BOTH phone matches AND name matches (preserves distinct family names sharing one phone)
        const mk = (p && p.length >= 8) ? `${p}::${nameKey}` : `id:${c.id}`;
        const prev = byKey.get(mk);
        if (!prev) {
          const cleaned = Object.assign({}, c, {
            internalNotes: stripSessionMarker(c.internalNotes || '')
          });
          cleaned.visitCount = computeEffectiveVisitCount(cleaned);
          cleaned.totalSpend = computeEffectiveTotalSpend(cleaned);
          byKey.set(mk, cleaned);
          if (cleaned.internalNotes !== (c.internalNotes || '') || cleaned.visitCount !== Number(c.visitCount || 0) || cleaned.totalSpend !== Number(c.totalSpend || 0)) changed = true;
          return;
        }
        changed = true;
        const merged = Object.assign({}, prev, c);
        merged.id = (String(prev.phone || '').startsWith('0') || String(prev.phone || '').startsWith('62')) ? prev.id : c.id;
        merged.phone = String(c.phone || '').startsWith('0') ? c.phone : (prev.phone || c.phone);
        const isCancelledSt = (st) => {
          const low = String(st || '').toLowerCase();
          return low === 'cancelled' || low === 'no-show' || low === 'dibatalkan';
        };
        const vMap = new Map();
        const addV = (arr) => (arr || []).forEach((v, i) => {
          if (!v) return;
          const vk = String(extractLinkedBookingCode(v) || v.bookingCode || v.receiptId || `${v.date || ''}_${i}`);
          const old = vMap.get(vk);
          if (!old) {
            vMap.set(vk, Object.assign({}, v, { notes: stripSessionMarker(v.notes || '') }));
            return;
          }
          const baseV = (v.status === 'Completed' || (Number(v.total) || 0) > (Number(old.total) || 0))
            ? Object.assign({}, old, v)
            : Object.assign({}, v, old);
          if (isCancelledSt(old.status) || isCancelledSt(v.status)) {
            baseV.status = isCancelledSt(v.status) ? v.status : old.status;
            baseV.paymentCountedInSpend = false;
          }
          if (old.cutRecord || v.cutRecord) {
            const pCr = old.cutRecord || {};
            const nCr = v.cutRecord || {};
            const mergedCr = Object.assign({}, pCr, nCr);
            const mergedPh = {};
            ['front', 'left', 'right', 'back', 'top', 'before'].forEach(ang => {
              const nv = nCr.photos && nCr.photos[ang];
              const pv = pCr.photos && pCr.photos[ang];
              mergedPh[ang] = (self.isValidPhotoUrl(nv) ? nv : (self.isValidPhotoUrl(pv) ? pv : ''));
            });
            mergedCr.photos = mergedPh;
            baseV.cutRecord = mergedCr;
          }
          baseV.notes = stripSessionMarker(v.notes || old.notes || '');
          vMap.set(vk, baseV);
        });
        addV(prev.visitHistory);
        addV(c.visitHistory);
        merged.visitHistory = Array.from(vMap.values());
        merged.internalNotes = stripSessionMarker(c.internalNotes || prev.internalNotes || '');
        merged.visitCount = computeEffectiveVisitCount(merged);
        merged.totalSpend = computeEffectiveTotalSpend(merged);
        byKey.set(mk, merged);
      });
      return { list: Array.from(byKey.values()), changed: changed };
    },

    applyPrepAddonsToChairBill: function (prepOrder) {
      if (!prepOrder) return;
      const cid = prepOrder.chairId || this.resolveChairIdForBooking({
        assignedBarberName: prepOrder.barberName,
        assignedBarberId: prepOrder.chairId
      });
      if (!cid) return;
      const bill = this.getOpenBill(cid);
      if (!bill) return;
      if (bill.bookingCode && prepOrder.bookingCode && bill.bookingCode !== prepOrder.bookingCode) return;
      const catalog = this.getCatalogItems();
      const addonMap = {
        'Back & Shoulder Massage': catalog.find(x => x.id === 'add-massage'),
        'Black Mask': catalog.find(x => x.id === 'add-mask'),
        'Hair Spa': catalog.find(x => x.id === 'add-spa')
      };
      const items = Array.isArray(bill.items) ? bill.items.slice() : [];
      const rawAddons = Array.isArray(prepOrder.addons)
        ? prepOrder.addons
        : (typeof prepOrder.addons === 'string' ? prepOrder.addons.split(',').map(s => s.trim()).filter(Boolean) : []);
      const chosenNames = rawAddons;
      // Remove previously auto-added consultation addons that were unchecked
      const filtered = items.filter(it => !it._fromConsultation || chosenNames.includes(it.name));
      chosenNames.forEach(aName => {
        const cat = addonMap[aName] || catalog.find(x => x.type === 'addon' && x.name.toLowerCase() === String(aName).toLowerCase());
        if (cat && !filtered.some(x => x.id === cat.id)) {
          filtered.push({ id: cat.id, type: 'addon', name: cat.name, price: cat.price, qty: 1, _fromConsultation: true });
        }
      });
      this.saveOpenBill(cid, {
        items: filtered,
        shaveOrTrim: prepOrder.shaveOrTrim || '',
        consultationDoneAt: prepOrder.consultationDoneAt || 0,
        pickupAt: prepOrder.pickupAt || bill.pickupAt || 0,
        bellboyReadyAt: prepOrder.bellboyReadyAt || bill.bellboyReadyAt || 0
      });
    },

    syncPrepBoardFromCloud: async function () {
      try {
        if (!this.adminProxyGet) return { ok: false, skipped: true };
        const data = await this.adminProxyGet('get_prep_board');
        if (!data || data.status !== 'success' || !Array.isArray(data.orders)) {
          return { ok: false, orders: this.getPrepOrders() };
        }
        const local = this.getPrepOrders();
        const byCode = new Map();
        local.forEach(o => { if (o && o.bookingCode) byCode.set(o.bookingCode, o); });
        data.orders.forEach(co => {
          if (!co || !co.bookingCode) return;
          const prev = byCode.get(co.bookingCode);
          const coAddons = Array.isArray(co.addons) ? co.addons : [];
          const prevAddons = (prev && Array.isArray(prev.addons)) ? prev.addons : [];
          const isNewer = !prev ||
            (Number(co.updatedAt) || 0) >= (Number(prev.updatedAt) || 0) ||
            (Number(co.consultationDoneAt) || 0) > (Number(prev.consultationDoneAt) || 0) ||
            (Number(co.bellboyReadyAt) || 0) > (Number(prev.bellboyReadyAt) || 0) ||
            coAddons.join(',') !== prevAddons.join(',');
          if (isNewer) {
            byCode.set(co.bookingCode, Object.assign({}, prev || {}, co, { addons: coAddons }));
          }
        });
        const merged = Array.from(byCode.values()).sort((a, b) => (Number(b.updatedAt) || 0) - (Number(a.updatedAt) || 0)).slice(0, 80);
        setStorage(KEYS.PREP_BOARD, merged);
        // Apply any newly completed consultations to open bills automatically
        merged.forEach(o => {
          if (o && o.status !== 'COMPLETED' && o.consultationDoneAt) {
            this.applyPrepAddonsToChairBill(o);
          }
        });
        return { ok: true, orders: merged };
      } catch (e) {
        return { ok: false, orders: this.getPrepOrders(), error: e.message };
      }
    },

    // =========================================================================
    // SOP #15: LOG KELUHAN TAMU & KEJADIAN / INSIDEN
    // =========================================================================
    getIncidents: function () {
      const list = getStorage(KEYS.INCIDENTS, []);
      return Array.isArray(list) ? list : [];
    },

    getTodayIncidentCount: function () {
      const now = new Date();
      const todayKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
      return this.getIncidents().filter(i => i && i.date === todayKey).length;
    },

    addIncident: function (incData) {
      const d = incData || {};
      const desc = String(d.description || '').trim();
      if (!desc) throw new Error("Uraian keluhan/kejadian wajib diisi.");
      const now = new Date();
      const dateStr = String(d.date || `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`).trim();
      const activeAcc = this.getActiveAccount();
      const rec = {
        id: 'INC-' + dateStr.replace(/-/g, '') + '-' + String(Date.now()).slice(-4),
        timestamp: Date.now(),
        date: dateStr,
        type: String(d.type || 'Keluhan Tamu').trim(),
        guestName: String(d.guestName || '-').trim() || '-',
        staffName: String(d.staffName || (activeAcc ? activeAcc.displayName : '-')).trim() || '-',
        reportedBy: activeAcc ? `${activeAcc.displayName} (@${activeAcc.username})` : this.getActiveRole(),
        description: desc,
        actionTaken: String(d.actionTaken || '').trim(),
        status: 'Tercatat'
      };
      const list = this.getIncidents();
      list.unshift(rec);
      setStorage(KEYS.INCIDENTS, list.slice(0, 200));
      this.logActivity("Log Insiden / Keluhan", `[${rec.type}] Tamu: ${rec.guestName} • Staf: ${rec.staffName} — ${desc.slice(0, 80)}`, "incident");
      if (this.adminProxyPost) {
        this.adminProxyPost('save_incident', rec).catch(() => { });
      }
      return rec;
    },

    syncIncidentsFromCloud: async function () {
      try {
        if (!this.adminProxyGet) return { ok: false, skipped: true };
        const data = await this.adminProxyGet('get_incidents');
        if (!data || data.status !== 'success' || !Array.isArray(data.incidents)) {
          return { ok: false, incidents: this.getIncidents() };
        }
        const local = this.getIncidents();
        const byId = new Map();
        local.forEach(i => { if (i && i.id) byId.set(i.id, i); });
        data.incidents.forEach(i => { if (i && i.id) byId.set(i.id, Object.assign({}, byId.get(i.id) || {}, i)); });
        const merged = Array.from(byId.values()).sort((a, b) => (Number(b.timestamp) || 0) - (Number(a.timestamp) || 0)).slice(0, 200);
        setStorage(KEYS.INCIDENTS, merged);
        return { ok: true, incidents: merged };
      } catch (e) {
        return { ok: false, incidents: this.getIncidents(), error: e.message };
      }
    },

    // =========================================================================
    // SOP #14: REKOMENDASI PRODUK PENATAAN DARI KARTU TAMU (FIELD 8)
    // =========================================================================
    getGuestStylingProductMatches: function (customerOrId) {
      const cust = (typeof customerOrId === 'object' && customerOrId)
        ? customerOrId
        : (customerOrId ? this.getCustomerById(customerOrId) : null);
      if (!cust) return { stylingText: '', products: [] };
      const visits = Array.isArray(cust.visitHistory) ? cust.visitHistory : [];
      let stylingText = '';
      for (let i = 0; i < visits.length; i++) {
        const s = visits[i] && visits[i].cutRecord && visits[i].cutRecord.styling;
        if (s && String(s).trim()) { stylingText = String(s).trim(); break; }
      }
      if (!stylingText) return { stylingText: '', products: [] };
      const low = stylingText.toLowerCase();
      const inv = this.getInventory() || [];
      const catalog = this.getCatalogItems().filter(x => x.type === 'product');
      const keywordMap = [
        { id: 'prd-pomade', keys: ['pomade', 'matte', 'clay', 'wax', 'dressing'] },
        { id: 'prd-tonic', keys: ['tonic', 'scalp', 'kulit kepala', 'botanical'] },
        { id: 'prd-balm', keys: ['balm', 'aftershave', 'after-shave', 'post-shave', 'soothing'] },
        { id: 'prd-pre-shave', keys: ['pre-shave', 'glaze', 'oil', 'minyak'] },
        { id: 'prd-shave-cream', keys: ['cream', 'sandalwood', 'mayfair', 'shaving cream'] },
        { id: 'prd-brush', keys: ['brush', 'badger', 'kuas'] }
      ];
      const matched = [];
      catalog.forEach(p => {
        const km = keywordMap.find(k => k.id === p.id);
        const nameHit = low.includes(p.name.toLowerCase());
        const keyHit = km ? km.keys.some(k => low.includes(k)) : false;
        if (nameHit || keyHit) {
          const invItem = inv.find(x => x.id === p.id);
          matched.push({
            id: p.id,
            name: p.name,
            price: p.price,
            stock: invItem ? Number(invItem.stock) : 0
          });
        }
      });
      return { stylingText, products: matched };
    }
  };

  // Helper Format Tanggal & Waktu Lokal WIB
  function UtilitiesFormatDate(d) {
    const months = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agt", "Sep", "Okt", "Nov", "Des"];
    return `${d.getDate()} ${months[d.getMonth()]} ${d.getFullYear()}`;
  }

  function UtilitiesFormatTime(d) {
    const hh = String(d.getHours()).padStart(2, '0');
    const mm = String(d.getMinutes()).padStart(2, '0');
    return `${hh}:${mm} WIB`;
  }
  window.GreenwoodAdminDB = GreenwoodAdminDB;
  GreenwoodAdminDB.init();

})(window);
