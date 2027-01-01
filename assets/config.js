/**
 * GREENWOOD BARBERS — MASTER CONFIGURATION & DATA STORE
 * Kota Baru Parahyangan, Padalarang, West Bandung
 * Centralized business hours, contacts, grooming packages, master barbers, and booking engine.
 * Rev 7 Menu & Copywriting (28 October 2026)
 */

const GREENWOOD_CONFIG = {
  // 1. BRAND INFORMATION & OFFICIAL CONTACTS
  brand: {
    name: "Greenwood Barbers",
    tagline: "Bandung’s First Gentlemen’s Retreat",
    location: "Ruko PancaTengah, Kota Baru Parahyangan",
    city: "Padalarang, West Bandung Regency 40553",
    fullAddress: "Ruko PancaTengah, Jl. Parahyangan No.87, Kota Baru Parahyangan, Padalarang 40553",
    whatsappNumber: "6285287523299", // International format without +
    whatsappDisplay: "+62 852-8752-3299",
    phoneDisplay: "+62 852-8752-3299",
    email: "salretailventures@gmail.com",
    adminEmail: "salretailventures@gmail.com",
    mapsUrl: "https://maps.app.goo.gl/f5RJ2b5TmvKjowZGA",
    mapsEmbedUrl: "https://www.google.com/maps/embed?origin=mfe&pb=!1m3!2m1!1s-6.871083,107.466639!6i17!3m1!1sen!5m1!1sen",
    coordinates: {
      lat: -6.871083,
      lng: 107.466639,
      dms: "6°52'15.9\"S 107°27'59.9\"E"
    },
    parkingInfo: "7 minutes from Whoosh Padalarang and 5 minutes from the Padalarang toll exit. Free parking right in front of the door.",
    paymentNotice: "",
    cancellationNotice: "Kindly advise our concierge at least 3 hours prior if you need to reschedule.",
    // All cloud sync & booking traffic routes via authenticated Vercel API proxy (/api/*) — never expose raw GAS URL in frontend
    googleCalendarWebhookUrl: ""
  },

  // 2. OPERATING HOURS (10 Hours Daily • TUESDAY CLOSED)
  hours: {
    openTime: "10:00",
    closeTime: "20:00",
    openHour: 10,
    closeHour: 20,
    closedDays: [2], // 0: Sun, 1: Mon, 2: Tue (CLOSED), 3: Wed, 4: Thu, 5: Fri, 6: Sat
    closedDayName: "Tuesday",
    dailySlots: [
      "10:00", "10:15", "10:30", "10:45",
      "11:00", "11:15", "11:30", "11:45",
      "12:00", "12:15", "12:30", "12:45",
      "13:00", "13:15", "13:30", "13:45",
      "14:00", "14:15", "14:30", "14:45",
      "15:00", "15:15", "15:30", "15:45",
      "16:00", "16:15", "16:30", "16:45",
      "17:00", "17:15", "17:30", "17:45",
      "18:00", "18:15", "18:30", "18:45",
      "19:00", "19:15"
    ],
    scheduleText: "Wednesday &ndash; Monday: 10:00 &ndash; 20:00 WIB &bull; Closed Tuesdays."
  },

  // 3. GROOMING SERVICES (SINGLE SELECTION)
  // Components: 'haircut', 'wash', 'styling', 'massage', 'shave', 'scalp', 'mask'
  packages: [
    {
      id: "pkg-cut",
      name: "The Cut",
      name_id: "The Cut",
      tagline_id: "Pangkas rambut utama & konsultasi cermin",
      tagline_en: "Signature haircut & mirror consultation",
      duration: 50,
      price: 240000,
      components: ["haircut", "wash", "styling"],
      badge: "",
      summary: "Our flagship. We listen first, then take 50 minutes to make you look as good as you deserve.",
      summary_id: "Layanan pangkas rambut utama kami. Kami mendengarkan keinginan Anda terlebih dahulu di depan cermin, lalu meluangkan 50 menit penuh untuk hasil terbaik.",
      steps: [
        "A conversation at the mirror; nothing is cut until we agree",
        "Cold towel",
        "Shampoo, conditioner and scalp massage",
        "Your haircut, scissor and clipper",
        "Hairline outlined, neck shaved with a straight razor",
        "Ears, nose and brows",
        "Hot towel",
        "Neck and shoulder massage",
        "Styled, with a quick lesson for home"
      ],
      steps_id: [
        "Konsultasi di depan cermin; tidak ada rambut yang dipotong sebelum kita sepakat",
        "Handuk dingin penyegar",
        "Keramas, kondisioner, dan pijat kulit kepala",
        "Pangkas rambut presisi dengan gunting dan alat cukur",
        "Perapian garis rambut serta cukur tengkuk dengan pisau cukur lurus",
        "Perapian area telinga, hidung, dan alis",
        "Handuk hangat",
        "Pijat relaksasi leher dan bahu",
        "Penataan rambut beserta panduan singkat perawatan di rumah"
      ]
    },
    {
      id: "pkg-shave-trim",
      name: "The Shave / Trim",
      name_id: "The Shave / Trim",
      tagline_id: "Cukur bersih atau rapikan janggut",
      tagline_en: "Straight-razor shave or beard trim",
      duration: 30,
      price: 180000,
      components: ["shave"],
      badge: "",
      summary: "A straight-razor shave or a beard trim. Tell your barber at the mirror. Same time, same price.",
      summary_id: "Cukur bersih dengan pisau lurus atau perapian janggut. Cukup sampaikan pilihan Anda kepada barber di depan cermin. Durasi dan harga sama.",
      steps: [
        "Shave: hot towel · pre-shave oil · brushed lather · first pass with the grain · second pass against it · cold towel · balm · ears, nose and brows · face massage.",
        "Trim: hot towel · trim and shape · lather · clean lines on the cheeks and neck · ears, nose and brows · oil and balm"
      ],
      steps_id: [
        "Cukur Bersih: handuk hangat · minyak pra-cukur · busa cukur dengan kuas · sapuan pertama searah tumbuh rambut · sapuan kedua berlawanan arah · handuk dingin · balsem penenang · perapian telinga, hidung, dan alis · pijat wajah.",
        "Rapikan Janggut: handuk hangat · pemangkasan dan pembentukan janggut · busa cukur · garis tepi rapi di pipi dan leher · perapian telinga, hidung, dan alis · minyak dan balsem janggut."
      ]
    },
    {
      id: "pkg-cut-shave-trim",
      name: "The Cut & Shave / Trim",
      name_id: "The Cut & Shave / Trim",
      tagline_id: "Pangkas rambut, cukur/janggut & pijat 15 menit",
      tagline_en: "Haircut, shave or trim & 15-min massage",
      duration: 80,
      price: 420000,
      components: ["haircut", "wash", "styling", "shave", "massage"],
      badge: "",
      summary: "Our go-to package. The Cut, then a hot towel shave or beard trim in the same chair, finished with a 15-minute back and shoulder massage.",
      summary_id: "Paket terfavorit kami. Layanan The Cut dilanjutkan cukur handuk hangat atau perapian janggut di kursi yang sama, ditutup pijat punggung dan bahu selama 15 menit.",
      steps: [
        "Everything in The Cut",
        "A hot towel shave or beard trim, your choice at the mirror",
        "A 15-minute back and shoulder massage",
        "Styled last, so you walk out fresh"
      ],
      steps_id: [
        "Seluruh tahapan layanan The Cut",
        "Cukur handuk hangat atau perapian janggut sesuai pilihan Anda di depan cermin",
        "Pijat relaksasi punggung dan bahu selama 15 menit",
        "Penataan rambut di akhir sesi agar Anda pulang dalam kondisi segar"
      ]
    },
    {
      id: "pkg-ritual",
      name: "The Ritual",
      name_id: "The Ritual",
      tagline_id: "Paket lengkap: pangkas, cukur, spa rambut & masker",
      tagline_en: "Complete cut, shave, hair spa & black mask",
      duration: 100,
      price: 590000,
      components: ["haircut", "wash", "styling", "shave", "massage", "scalp", "mask"],
      badge: "",
      summary: "For the days that matter. Everything included: the cut, a hot towel shave or beard trim, a hair spa and a black mask, finished with a back and shoulder massage.",
      summary_id: "Untuk hari-hari istimewa Anda. Seluruh perawatan tercakup lengkap: pangkas rambut, cukur handuk hangat atau perapian janggut, spa rambut, dan masker wajah hitam, ditutup pijat punggung dan bahu.",
      steps: [
        "Everything in The Cut",
        "A hot towel shave or beard trim",
        "Hair spa",
        "Black mask",
        "Back and shoulder massage",
        "Styled last, so you walk out fresh"
      ],
      steps_id: [
        "Seluruh tahapan layanan The Cut",
        "Cukur handuk hangat atau perapian janggut",
        "Spa rambut dan kulit kepala",
        "Masker wajah hitam pembersih pori",
        "Pijat relaksasi punggung dan bahu",
        "Penataan rambut di akhir sesi agar Anda pulang dalam kondisi segar"
      ]
    }
  ],

  // 4. A LA CARTE GROOMING ADD-ONS
  // Can only be selected if the component is NOT already included in the selected package
  addons: [
    {
      id: "addon-massage",
      name: "Back & Shoulder Massage",
      name_id: "Pijat Punggung & Bahu",
      duration: 15,
      price: 60000,
      component: "massage",
      summary: "Shoulders, then upper back, then a hot towel across the neck.",
      summary_id: "Pijat relaksasi pada area bahu, dilanjutkan punggung atas, lalu ditutup handuk hangat di bagian leher."
    },
    {
      id: "addon-mask",
      name: "Black Mask",
      name_id: "Masker Wajah Hitam",
      duration: 20,
      price: 90000,
      component: "mask",
      summary: "A cleansing peel-off mask that dries while we massage your neck and shoulders, finished with a cold towel.",
      summary_id: "Masker wajah kelupas pembersih pori yang mengering sembari leher dan bahu Anda dipijat, lalu ditutup handuk dingin."
    },
    {
      id: "addon-spa",
      name: "Hair Spa",
      name_id: "Spa Rambut & Kulit Kepala",
      duration: 20,
      price: 90000,
      component: "scalp",
      summary: "A hair mask worked in, a scalp massage, then warm steam and a rinse.",
      summary_id: "Aplikasi masker rambut menyeluruh, pijat kulit kepala, penguapan hangat, lalu pembilasan hingga bersih."
    }
  ],

  // 5. BARBERS ROSTER (4 Active Barbers: Aden, Ardi, Dio, Ridwan)
  barbers: [
    {
      id: "any",
      name: "First available barber",
      name_id: "Barber Pertama yang Tersedia",
      role: "First Available Senior Barber",
      role_id: "Barber Senior Pertama Tersedia",
      badge: "We’ll match you with the best barber free at your time.",
      badge_id: "Kami pilihkan barber terbaik yang siap melayani pada jadwal Anda.",
      avatarUrl: "assets/greenwood_monogram_cropped.png"
    },
    {
      id: "aden",
      name: "Aden",
      role: "Senior Barber",
      role_id: "Barber Senior",
      badge: "Fades and tapers",
      badge_id: "Fade dan taper presisi",
      avatarUrl: "assets/barber_rian.jpg"
    },
    {
      id: "ardi",
      name: "Ardi",
      role: "Senior Barber",
      role_id: "Barber Senior",
      badge: "Classic scissor cuts",
      badge_id: "Pangkas gunting klasik",
      avatarUrl: "assets/barber_bramantyo.jpg"
    },
    {
      id: "dio",
      name: "Dio",
      role: "Senior Barber",
      role_id: "Barber Senior",
      badge: "Hot-towel shaves & styling",
      badge_id: "Cukur handuk hangat & penataan",
      avatarUrl: "assets/barber_dimas.jpg"
    },
    {
      id: "ridwan",
      name: "Ridwan",
      role: "Senior Barber",
      role_id: "Barber Senior",
      badge: "Modern textures & beard craft",
      badge_id: "Tekstur modern & perapian janggut",
      avatarUrl: "assets/barber_farhan.jpg"
    }
  ]
};

// =============================================================================
// STORAGE & DOUBLE-BOOKING PREVENTION ENGINE
// =============================================================================
const GreenwoodBookingStore = {
  STORAGE_KEY: "greenwood_confirmed_bookings_v2",
  CLEAN_RESET_KEY: "greenwood_prod_clean_reset_20261229_v2",
  CLOUD_CUTOFF_KEY: "greenwood_cloud_reset_cutoff_ms",
  // Production Clean-Slate baseline (2026-12-29 11:00:00 WIB): excludes pre-reset test rows from Dec 5–28 (e.g. Jay, sem, udin, Uji Coba)
  DEFAULT_CLOUD_CUTOFF_MS: Date.parse("2026-12-29T04:00:00Z"),

  _memoryBookings: null,
  _didCleanReset: false,

  // One-time browser migration: drop ONLY stale pre-reset rows (< 2026-12-29 11:00 WIB) on returning laptops/phones
  // while preserving all real post-reset Dec 30+ bookings & customer cards!
  ensureCleanProductionReset: function() {
    if (this._didCleanReset) return;
    this._didCleanReset = true;
    try {
      if (typeof localStorage === 'undefined') return;
      if (localStorage.getItem(this.CLEAN_RESET_KEY) === 'done') return;
      const cutoffMs = this.DEFAULT_CLOUD_CUTOFF_MS;
      const cutoffDate = '2026-12-29';

      // 1. Prune stale bookings (< 2026-12-29 11:00 WIB)
      try {
        const rawB = JSON.parse(localStorage.getItem(this.STORAGE_KEY) || '[]');
        if (Array.isArray(rawB)) {
          const keptB = rawB.filter(b => {
            if (!b || !b.bookingCode) return false;
            const dKey = String(b.dateKey || '').slice(0, 10);
            if (dKey && dKey >= cutoffDate) return true;
            const rowMs = this.parseCloudRowTimestampMs(b);
            return rowMs >= cutoffMs;
          });
          localStorage.setItem(this.STORAGE_KEY, JSON.stringify(keptB));
        }
      } catch (e) { localStorage.setItem(this.STORAGE_KEY, '[]'); }

      // 2. Prune stale CRM customers whose lastVisit/updatedAt is strictly before 2026-12-29 (drops Jay/sem/udin/Uji Coba ghosts)
      try {
        const rawC = JSON.parse(localStorage.getItem('greenwood_pos_crm_customers_v2') || '[]');
        if (Array.isArray(rawC)) {
          const keptC = rawC.filter(c => {
            if (!c) return false;
            const lv = String(c.lastVisit || '').slice(0, 10);
            if (lv && lv >= cutoffDate) return true;
            const ut = Date.parse(c.updatedAt || c.createdAt || '') || 0;
            if (ut >= cutoffMs) return true;
            if (Array.isArray(c.visitHistory) && c.visitHistory.some(v => v && String(v.date || '').slice(0, 10) >= cutoffDate)) return true;
            return false;
          });
          localStorage.setItem('greenwood_pos_crm_customers_v2', JSON.stringify(keptC));
        }
      } catch (e) {}

      // 3. Clear legacy/stale operational caches (re-hydrated automatically from live Cloud)
      [
        'greenwood_pos_crm_customers_v1',
        'greenwood_pos_crm_transactions_v1',
        'greenwood_pos_crm_staff_v1',
        'greenwood_pos_crm_attendance_v1',
        'greenwood_pos_crm_activity_logs_v1',
        'greenwood_pos_crm_shifts_v1',
        'greenwood_pos_crm_active_shift_v1',
        'greenwood_pos_crm_open_bills_v1',
        'greenwood_pos_crm_prep_board_v1',
        'greenwood_pos_crm_incidents_v1',
        'greenwood_pos_crm_shift_events_v1',
        'greenwood_pos_crm_pg_transactions_v1',
        'greenwood_guest_feedbacks_v1',
        'greenwood_cancelled_bookings_tombstone_v1'
      ].forEach(k => localStorage.removeItem(k));

      localStorage.setItem(this.CLOUD_CUTOFF_KEY, String(cutoffMs));
      localStorage.setItem(this.CLEAN_RESET_KEY, 'done');
      this._memoryBookings = null;
    } catch (e) {
      console.warn("Clean production reset notice:", e);
    }
  },

  getCloudCutoffMs: function() {
    try {
      if (typeof localStorage !== 'undefined') {
        const stored = Number(localStorage.getItem(this.CLOUD_CUTOFF_KEY));
        if (stored && !isNaN(stored)) return Math.max(stored, this.DEFAULT_CLOUD_CUTOFF_MS);
      }
    } catch (e) {}
    return this.DEFAULT_CLOUD_CUTOFF_MS;
  },

  setCloudCutoffMs: function(epochMs) {
    const val = Number(epochMs) || Date.now();
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(this.CLOUD_CUTOFF_KEY, String(val));
      }
    } catch (e) {}
    return val;
  },

  parseCloudRowTimestampMs: function(raw) {
    if (!raw) return 0;
    if (typeof raw.createdAt === 'string' && raw.createdAt.trim()) {
      const s = raw.createdAt.trim();
      const isoMatch = s.match(/^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}:\d{2})/);
      if (isoMatch) {
        const parsed = Date.parse(`${isoMatch[1]}T${isoMatch[2]}+07:00`);
        if (!isNaN(parsed)) return parsed;
      }
      const fallback = Date.parse(s);
      if (!isNaN(fallback)) return fallback;
    }
    const ts = Number(raw.timestamp);
    return (ts && !isNaN(ts)) ? ts : 0;
  },

  // Exclude archived pre-launch test rows from Google Sheets prior to the active clean-slate cutoff
  filterActiveCloudRows: function(cloudBookings) {
    if (!Array.isArray(cloudBookings)) return [];
    const cutoff = this.getCloudCutoffMs();
    return cloudBookings.filter(raw => {
      if (!raw || !raw.bookingCode) return false;
      const rowMs = this.parseCloudRowTimestampMs(raw);
      return rowMs >= cutoff;
    });
  },

  // Retrieve all stored bookings (clean empty array in production when no real bookings exist)
  getBookings: function() {
    this.ensureCleanProductionReset();
    try {
      if (typeof localStorage !== 'undefined') {
        const data = localStorage.getItem(this.STORAGE_KEY);
        if (data) {
          return JSON.parse(data);
        }
      } else if (this._memoryBookings) {
        return this._memoryBookings;
      }
    } catch (e) {
      console.warn("Error reading bookings from localStorage:", e);
    }
    const emptyList = this.getSeedBookings();
    this.saveBookings(emptyList);
    return emptyList;
  },

  // Save bookings array
  saveBookings: function(bookings) {
    this._memoryBookings = bookings;
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(this.STORAGE_KEY, JSON.stringify(bookings));
      }
    } catch (e) {
      console.warn("Error saving bookings to localStorage:", e);
    }
  },

  // Add new confirmed booking
  addBooking: function(bookingData) {
    const list = this.getBookings();
    list.push(bookingData);
    this.saveBookings(list);
    return true;
  },

  // Update booking status
  updateBookingStatus: function(bookingCode, status) {
    const list = this.getBookings();
    const item = list.find(b => b.bookingCode === bookingCode);
    if (item) {
      item.status = status;
      this.saveBookings(list);
      return true;
    }
    return false;
  },

  // Alias for backward compatibility with estate-records
  updateStatus: function(bookingCode, status) {
    return this.updateBookingStatus(bookingCode, status);
  },

  // Delete / cancel booking by code (with persistent local tombstone so cloud sync never resurrects it before sheet updates)
  CANCELLED_TOMBSTONE_KEY: 'greenwood_cancelled_bookings_v1',

  getCancelledTombstones: function() {
    try {
      const arr = JSON.parse((typeof localStorage !== 'undefined' ? localStorage.getItem(this.CANCELLED_TOMBSTONE_KEY) : '[]') || '[]');
      return new Set(Array.isArray(arr) ? arr : []);
    } catch (e) { return new Set(); }
  },

  markBookingCancelledTombstone: function(bookingCode) {
    if (!bookingCode || typeof localStorage === 'undefined') return;
    try {
      const s = this.getCancelledTombstones();
      s.add(String(bookingCode));
      localStorage.setItem(this.CANCELLED_TOMBSTONE_KEY, JSON.stringify(Array.from(s).slice(-200)));
    } catch (e) {}
  },

  deleteBooking: function(bookingCode) {
    this.markBookingCancelledTombstone(bookingCode);
    let list = this.getBookings();
    const initialLen = list.length;
    list = list.filter(b => b.bookingCode !== bookingCode);
    this.saveBookings(list);
    return list.length < initialLen;
  },

  // Clear all bookings
  clearAllBookings: function() {
    this.saveBookings([]);
  },

  // Generate realistic official booking code: GWB-YYMMDD-XXXX
  generateBookingCode: function(dateStr) {
    const now = new Date();
    const yy = String(now.getFullYear()).slice(-2);
    const mm = String(now.getMonth() + 1).padStart(2, '0');
    const dd = String(now.getDate()).padStart(2, '0');
    const randomHex = Math.floor(1000 + Math.random() * 9000);
    return `GWB-${yy}${mm}${dd}-${randomHex}`;
  },

  // Get dynamic slot list for duration (following client feedback: interval 15 menit dari buka sampai tutup)
  // Ensures last slot allows completion by 20:00 (e.g. 50 min cut -> last slot 19:10, 100 min ritual -> last slot 18:20)
  getSlotsForDuration: function(totalDurationMinutes) {
    const openH = GREENWOOD_CONFIG.hours.openHour; // 10
    const closeH = GREENWOOD_CONFIG.hours.closeHour; // 20
    const startMins = openH * 60; // 600
    const endMins = closeH * 60; // 1200
    const maxStartMins = endMins - totalDurationMinutes;

    const pad = (n) => String(n).padStart(2, '0');
    const toTimeStr = (m) => `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;

    let slots = [];
    const step = 15; // Feedback Client: setiap 15 menit dari jam buka sampai jam tutup

    let cur = startMins;
    while (cur <= maxStartMins) {
      slots.push(toTimeStr(cur));
      cur += step;
    }

    // Also include the exact latest start time if it aligns on a 5-min mark and ends <= 20:00
    const latestSlotStr = toTimeStr(maxStartMins);
    if (!slots.includes(latestSlotStr) && maxStartMins >= startMins && (maxStartMins % 5 === 0)) {
      slots.push(latestSlotStr);
      // Sort chronologically
      slots.sort((a, b) => {
        const [ah, am] = a.split(':').map(Number);
        const [bh, bm] = b.split(':').map(Number);
        return (ah * 60 + am) - (bh * 60 + bm);
      });
    }

    return slots;
  },

  // Convert epoch ms to Asia/Jakarta (WIB, UTC+7) dateKey & minutes from midnight
  _epochToWibParts: function(epochMs) {
    const ms = Number(epochMs);
    if (!ms || isNaN(ms)) return null;
    const wib = new Date(ms + 7 * 60 * 60 * 1000);
    const pad = (n) => String(n).padStart(2, '0');
    return {
      dateKey: `${wib.getUTCFullYear()}-${pad(wib.getUTCMonth() + 1)}-${pad(wib.getUTCDate())}`,
      minutes: wib.getUTCHours() * 60 + wib.getUTCMinutes()
    };
  },

  // Compute effective slot duration in minutes (supports Early-Release & Overrun Auto-Extend)
  getEffectiveBookingDuration: function(b) {
    if (!b) return 50;
    const st = (b.status || '').toLowerCase();
    if (st === 'cancelled' || st === 'no-show') return 0;
    const standardDur = Number(b.totalDuration) || 50;

    if (st === 'completed' && typeof b.actualDuration === 'number' && b.actualDuration > 0) {
      return b.actualDuration;
    }

    if (st === 'in-progress' && b.startedAt) {
      const liveElapsed = Math.max(1, Math.ceil((Date.now() - Number(b.startedAt)) / 60000));
      return Math.max(standardDur, liveElapsed);
    }

    return standardDur;
  },

  // Compute occupied [start, end] minute interval on booking's dateKey:
  // - Confirmed/Pending: [scheduledStart, scheduledStart + standardDur]
  // - In-Progress (after receptionist ACC "Mulai"): shifts end by actual startedAt if guest arrived late,
  //   and auto-extends live past standardDur until cashier finishes payment ("Bayar & Stop").
  // - Completed (locked by POS payment): releases remaining slots immediately at actual completedAt.
  getEffectiveBookingInterval: function(b, nowMs) {
    if (!b) return null;
    const st = (b.status || '').toLowerCase();
    if (st === 'cancelled' || st === 'no-show') return null;

    const parts = String(b.timeSlot || '10:00').split(':').map(Number);
    const schedStart = (parts[0] || 0) * 60 + (parts[1] || 0);
    const standardDur = Number(b.totalDuration) || 50;
    const refNow = typeof nowMs === 'number' ? nowMs : Date.now();
    const startParts = b.startedAt ? this._epochToWibParts(b.startedAt) : null;
    const hasSameDayStart = Boolean(startParts && startParts.dateKey === b.dateKey);
    const actualStart = hasSameDayStart ? startParts.minutes : schedStart;

    if (st === 'in-progress') {
      const nowParts = this._epochToWibParts(refNow);
      const isToday = Boolean(nowParts && nowParts.dateKey === b.dateKey);
      const liveElapsedEnd = hasSameDayStart
        ? (actualStart + Math.max(standardDur, Math.ceil(Math.max(1, refNow - Number(b.startedAt)) / 60000)))
        : (schedStart + standardDur);
      const minExpectedEnd = Math.max(actualStart + standardDur, isToday ? nowParts.minutes : 0);
      return {
        start: Math.min(schedStart, actualStart),
        end: Math.max(liveElapsedEnd, minExpectedEnd)
      };
    }

    if (st === 'completed') {
      const endParts = b.completedAt ? this._epochToWibParts(b.completedAt) : null;
      if (endParts && endParts.dateKey === b.dateKey) {
        const baseStart = hasSameDayStart ? Math.min(schedStart, actualStart) : schedStart;
        return {
          start: baseStart,
          end: Math.max(baseStart + 1, endParts.minutes)
        };
      }
      const effDur = (typeof b.actualDuration === 'number' && b.actualDuration > 0) ? b.actualDuration : standardDur;
      return {
        start: Math.min(schedStart, actualStart),
        end: actualStart + effDur
      };
    }

    return {
      start: schedStart,
      end: schedStart + standardDur
    };
  },

  // Resolve canonical barber ID from barber ID or display name
  resolveBarberId: function(barberIdOrName) {
    const raw = String(barberIdOrName || '').toLowerCase().trim();
    if (!raw || raw === 'any' || raw.includes('first available') || raw.includes('pertama')) return 'any';
    const match = GREENWOOD_CONFIG.barbers.find(b =>
      b.id !== 'any' && (
        raw === b.id ||
        raw.includes(b.id) ||
        raw.includes(b.name.toLowerCase().split(' ')[0])
      )
    );
    return match ? match.id : raw;
  },

  // Estimate standard SOP duration (minutes) from package/service title when not explicitly provided
  inferStandardDuration: function(serviceName) {
    const s = String(serviceName || '').toLowerCase();
    let base = 50;
    if (s.includes('ritual')) return 100;
    if (s.includes('cut') && (s.includes('shave') || s.includes('trim'))) base = 80;
    else if (s.includes('shave') || s.includes('trim') || s.includes('beard')) base = 30;
    else base = 50;

    if (s.includes('black mask') || s.includes('mask')) base += 20;
    if (s.includes('hair spa') || s.includes('spa')) base += 20;
    if ((s.includes('massage') || s.includes('pijat')) && base < 80) base += 15;
    return base;
  },

  // Normalize a booking row received from Google Sheets Cloud Vault
  normalizeCloudBooking: function(raw) {
    if (!raw || !raw.bookingCode) return null;
    const code = String(raw.bookingCode).trim();
    const calStatus = String(raw.calendarStatus || '');
    const notesStr = String(raw.guestNotes || raw.notes || '');
    const isPosReceipt = code.startsWith('RCP-') || calStatus.toLowerCase().includes('pos walk-in') || raw.isPosTransaction === true;

    const bName = String(raw.assignedBarberName || raw.barberName || raw.barber || 'Aden').trim();
    const resolvedId = this.resolveBarberId(raw.assignedBarberId || raw.barberId || bName);
    const stdDur = Number(raw.totalDuration) || this.inferStandardDuration(raw.serviceName || raw.packageName);

    // Parse fallback session close tag embedded in POS receipt notes: [SESSION:GWB-...|ACT:18|STD:45]
    let linkedBookingCode = raw.linkedBookingCode || '';
    let linkedActualDur = null;
    let linkedStdDur = null;
    const sessMatch = notesStr.match(/\[SESSION:([^|\]]+)\|ACT:(\d+)\|STD:(\d+)\]/);
    if (sessMatch) {
      linkedBookingCode = sessMatch[1].trim();
      linkedActualDur = parseInt(sessMatch[2], 10);
      linkedStdDur = parseInt(sessMatch[3], 10);
    }

    let status = raw.status || 'Confirmed';
    if (isPosReceipt) status = 'Completed';

    const actualDur = Number(raw.actualDuration) > 0 ? Number(raw.actualDuration) : null;
    const startedAt = Number(raw.startedAt) > 0 ? Number(raw.startedAt) : null;
    const completedAt = Number(raw.completedAt) > 0 ? Number(raw.completedAt) : null;
    const paymentLocked = Boolean(raw.paymentLocked) || (status === 'Completed' && (Boolean(raw.receiptNumber) || isPosReceipt));

    // Normalize HH:mm time slot
    let timeSlot = String(raw.timeSlot || raw.time || '10:00').trim();
    const tMatch = timeSlot.match(/(\d{1,2}):(\d{2})/);
    if (tMatch) {
      timeSlot = `${String(parseInt(tMatch[1], 10)).padStart(2, '0')}:${tMatch[2]}`;
    }

    return {
      bookingCode: code,
      guestName: String(raw.guestName || raw.name || 'Tamu').trim(),
      guestPhone: String(raw.guestPhone || raw.phone || '').trim(),
      guestEmail: String(raw.guestEmail || raw.email || '').trim(),
      guestNotes: notesStr,
      dateKey: String(raw.dateKey || '').trim(),
      timeSlot: timeSlot,
      totalDuration: stdDur,
      actualDuration: actualDur,
      startedAt: startedAt,
      completedAt: completedAt,
      paymentLocked: paymentLocked,
      receiptNumber: raw.receiptNumber || (isPosReceipt ? code : ''),
      totalPrice: Number(raw.totalPrice || raw.total) || 0,
      packageName: String(raw.packageName || raw.serviceName || 'The Cut').trim(),
      serviceName: String(raw.serviceName || raw.packageName || 'The Cut').trim(),
      barberId: resolvedId === 'any' ? 'aden' : resolvedId,
      assignedBarberId: resolvedId === 'any' ? 'aden' : resolvedId,
      assignedBarberName: bName,
      barberName: bName,
      status: status,
      isPosReceipt: isPosReceipt,
      linkedBookingCode: linkedBookingCode,
      linkedActualDuration: linkedActualDur,
      linkedStandardDuration: linkedStdDur,
      calendarStatus: calStatus,
      waStatus: raw.waStatus || '',
      auditFlag: raw.auditFlag || 'HEALTHY',
      timestamp: Number(raw.timestamp) || Date.now(),
      source: 'cloud'
    };
  },

  // Merge cloud bookings from Google Sheets with local store without losing active/locked session progress
  mergeCloudBookings: function(cloudBookings) {
    if (!Array.isArray(cloudBookings)) return this.getBookings();
    const localList = this.getBookings();
    const byCode = new Map();

    // Index existing local bookings first (auto-drop any pre-cutoff stale ghost rows)
    const cutoffMs = this.getCloudCutoffMs();
    localList.forEach(b => {
      if (!b || !b.bookingCode) return;
      const rowMs = this.parseCloudRowTimestampMs(b);
      if (cutoffMs > 0 && rowMs > 0 && rowMs < cutoffMs) return;
      byCode.set(b.bookingCode, Object.assign({}, b));
    });

    // Filter out historical pre-launch test rows before merging
    const activeCloud = this.filterActiveCloudRows(cloudBookings);
    if (activeCloud.length === 0) {
      const prunedLocal = Array.from(byCode.values());
      if (prunedLocal.length !== localList.length) this.saveBookings(prunedLocal);
      return prunedLocal;
    }

    // Collect POS receipt close-links (works immediately even before Apps Script redeployment!)
    const posClosureMap = new Map();
    const normalizedCloud = [];
    activeCloud.forEach(raw => {
      const nb = this.normalizeCloudBooking(raw);
      if (!nb) return;
      normalizedCloud.push(nb);
      if (nb.linkedBookingCode) {
        posClosureMap.set(nb.linkedBookingCode, {
          receiptNumber: nb.bookingCode,
          actualDuration: nb.linkedActualDuration || nb.actualDuration || nb.totalDuration || 50,
          totalDuration: nb.linkedStandardDuration || nb.totalDuration || 50,
          completedAt: nb.timestamp || Date.now()
        });
      }
    });

    const statusRank = { 'pending': 1, 'confirmed': 2, 'in-progress': 3, 'completed': 4, 'cancelled': 5, 'no-show': 4 };
    const cancelledTombstones = this.getCancelledTombstones();

    normalizedCloud.forEach(cb => {
      if (cancelledTombstones.has(cb.bookingCode)) {
        // Keep cancelled/deleted booking tombstoned locally so it never resurrects while Cloud finishes updating
        byCode.delete(cb.bookingCode);
        return;
      }
      const existing = byCode.get(cb.bookingCode);
      if (!existing) {
        byCode.set(cb.bookingCode, cb);
      } else {
        // Keep whichever state is further along in the Opsi 1 lifecycle (Confirmed -> In-Progress -> Completed Lock)
        const exRank = statusRank[(existing.status || 'confirmed').toLowerCase()] || 2;
        const cbRank = statusRank[(cb.status || 'confirmed').toLowerCase()] || 2;

        if (cbRank > exRank || (cb.paymentLocked && !existing.paymentLocked)) {
          byCode.set(cb.bookingCode, Object.assign({}, existing, cb));
        } else {
          // Keep local live stopwatch / locked POS completion, while refreshing metadata from cloud
          byCode.set(cb.bookingCode, Object.assign({}, cb, {
            status: existing.status,
            startedAt: existing.startedAt || cb.startedAt,
            completedAt: existing.completedAt || cb.completedAt,
            actualDuration: existing.actualDuration || cb.actualDuration,
            paymentLocked: existing.paymentLocked || cb.paymentLocked,
            receiptNumber: existing.receiptNumber || cb.receiptNumber,
            totalDuration: existing.totalDuration || cb.totalDuration
          }));
        }
      }
    });

    // Reconcile any GWB-... booking closed via a synced RCP-... POS receipt row
    posClosureMap.forEach((closure, targetBookingCode) => {
      const target = byCode.get(targetBookingCode);
      if (target && !target.paymentLocked) {
        target.status = 'Completed';
        target.paymentLocked = true;
        target.actualDuration = closure.actualDuration;
        if (closure.totalDuration) target.totalDuration = closure.totalDuration;
        target.completedAt = target.completedAt || closure.completedAt;
        target.receiptNumber = closure.receiptNumber;
      }
    });

    const merged = Array.from(byCode.values()).sort((a, b) => (Number(b.timestamp) || 0) - (Number(a.timestamp) || 0));
    this.saveBookings(merged);
    return merged;
  },

  // Pull live schedule from Vercel Secure API:
  // - Authenticated staff (Kasir/Barber/Owner): full bookings via /api/admin-proxy (HMAC Bearer token)
  // - Public guest (booking.html): PII-FREE anonymized busy slots via /api/public-slots (zero names/phones/emails!)
  _publicBusySlots: [],

  getSecurityApiBase: function() {
    if (typeof GREENWOOD_CONFIG !== 'undefined' && GREENWOOD_CONFIG.brand && GREENWOOD_CONFIG.brand.apiBaseUrl) {
      return String(GREENWOOD_CONFIG.brand.apiBaseUrl).replace(/\/+$/, '');
    }
    return 'https://website-booking-barber.vercel.app';
  },

  syncFromCloud: function() {
    if (typeof fetch === 'undefined') {
      return Promise.resolve({ status: 'offline', bookings: this.getBookings(), cloudCount: 0 });
    }
    const apiBase = this.getSecurityApiBase();
    const token = (typeof sessionStorage !== 'undefined') ? (sessionStorage.getItem('greenwood_auth_token') || '') : '';
    const activeRole = (typeof sessionStorage !== 'undefined') ? String(sessionStorage.getItem('greenwood_authenticated_role') || '').toLowerCase() : '';
    const isPublicBookingPage = (typeof window !== 'undefined' && window.location && /booking\.html/i.test(window.location.pathname || ''));

    const fetchPublicSlots = () => fetch(`${apiBase}/api/public-slots?t=${Date.now()}`)
      .then(r => r.json())
      .then(res => {
        if (res && res.status === 'success' && Array.isArray(res.slots)) {
          this._publicBusySlots = res.slots;
          return {
            status: 'success',
            piiProtected: true,
            bookings: this.getBookings(),
            cloudCount: res.slots.length
          };
        }
        return { status: 'offline', bookings: this.getBookings(), cloudCount: 0 };
      })
      .catch(err => {
        console.warn('GreenwoodBookingStore.syncFromCloud (public slots) fallback to local:', err);
        return { status: 'offline', bookings: this.getBookings(), cloudCount: 0 };
      });

    // 1. Authenticated Staff Portal (Owner / Manager / Cashier / Barber — never public booking.html or Bellboy) -> Secure RBAC Proxy
    if (token && !isPublicBookingPage && activeRole !== 'bellboy') {
      return fetch(`${apiBase}/api/admin-proxy?action=get_bookings&t=${Date.now()}`, {
        headers: { 'Authorization': `Bearer ${token}` }
      })
        .then(r => {
          if (r.status === 401 && typeof window !== 'undefined') {
            window.dispatchEvent(new CustomEvent('greenwood:sessionExpired'));
            return null;
          }
          if (r.status === 403) {
            return { __fallbackPublic: true };
          }
          return r.json();
        })
        .then(res => {
          if (res && res.__fallbackPublic) return fetchPublicSlots();
          if (res && res.status === 'success' && Array.isArray(res.bookings)) {
            const activeCloud = this.filterActiveCloudRows(res.bookings);
            const merged = this.mergeCloudBookings(activeCloud);
            return {
              status: 'success',
              bookings: merged,
              cloudBookings: activeCloud,
              cloudCount: activeCloud.length,
              totalSheetCount: res.count || res.bookings.length,
              sheetUrl: res.sheetUrl || ''
            };
          }
          return { status: 'offline', bookings: this.getBookings(), cloudCount: 0 };
        })
        .catch(err => {
          console.warn('GreenwoodBookingStore.syncFromCloud (staff) fallback to local:', err);
          return { status: 'offline', bookings: this.getBookings(), cloudCount: 0 };
        });
    }

    // 2. Public Guest (booking.html) -> PII-FREE Busy Slots ONLY (zero names/phones/emails!)
    return fetchPublicSlots();
  },

  // Start live stopwatch when guest checks in at Cashier (START) — accepts optional cloud fallback record
  startBookingSession: function(bookingCode, fallbackBooking) {
    const list = this.getBookings();
    let item = list.find(b => b.bookingCode === bookingCode);
    if (!item && fallbackBooking) {
      item = this.normalizeCloudBooking(fallbackBooking) || Object.assign({}, fallbackBooking);
      list.unshift(item);
    }
    if (!item) return null;
    item.status = 'In-Progress';
    if (!item.startedAt) item.startedAt = Date.now();
    item.paymentLocked = false;
    this.saveBookings(list);
    return item;
  },

  // Lock & stop stopwatch automatically when Payment POS completes (OPSI 1 AUTO-STOP)
  completeBookingSession: function(bookingCode, receiptNumber, overrideActualMinutes, fallbackBooking) {
    const list = this.getBookings();
    let item = list.find(b => b.bookingCode === bookingCode);
    if (!item && fallbackBooking) {
      item = this.normalizeCloudBooking(fallbackBooking) || Object.assign({}, fallbackBooking);
      list.unshift(item);
    }
    if (!item) return null;
    const now = Date.now();
    let actualMins = Number(overrideActualMinutes);
    if (!actualMins || isNaN(actualMins)) {
      if (item.startedAt) {
        actualMins = Math.max(1, Math.round((now - Number(item.startedAt)) / 60000));
      } else {
        actualMins = Number(item.totalDuration) || 50;
      }
    }
    item.status = 'Completed';
    item.completedAt = now;
    item.actualDuration = actualMins;
    item.paymentLocked = true;
    if (receiptNumber) item.receiptNumber = receiptNumber;
    this.saveBookings(list);
    return item;
  },

  // Aggregate Actual vs Standard duration efficiency for Owner & Manager evaluation
  getDurationEfficiencyStats: function() {
    const list = this.getBookings();
    const completed = list.filter(b => (b.status || '').toLowerCase() === 'completed' && typeof b.actualDuration === 'number' && b.actualDuration > 0);
    const byService = {};
    const byBarber = {};
    let sumActual = 0, sumStandard = 0, fasterCount = 0, onTimeCount = 0, overrunCount = 0;

    completed.forEach(b => {
      const std = Number(b.totalDuration) || 50;
      const act = Number(b.actualDuration);
      const diff = act - std;
      sumActual += act;
      sumStandard += std;
      if (diff <= -5) fasterCount++;
      else if (diff >= 5) overrunCount++;
      else onTimeCount++;

      const svcName = b.packageName || b.serviceName || 'The Cut';
      if (!byService[svcName]) byService[svcName] = { name: svcName, count: 0, sumStd: 0, sumAct: 0, faster: 0, overrun: 0 };
      byService[svcName].count++;
      byService[svcName].sumStd += std;
      byService[svcName].sumAct += act;
      if (diff <= -5) byService[svcName].faster++;
      if (diff >= 5) byService[svcName].overrun++;

      const barberName = b.assignedBarberName || b.barberName || (GREENWOOD_CONFIG.barbers.find(x => x.id === (b.assignedBarberId || b.barberId))?.name) || 'Aden';
      if (!byBarber[barberName]) byBarber[barberName] = { name: barberName, count: 0, sumStd: 0, sumAct: 0, faster: 0, overrun: 0 };
      byBarber[barberName].count++;
      byBarber[barberName].sumStd += std;
      byBarber[barberName].sumAct += act;
      if (diff <= -5) byBarber[barberName].faster++;
      if (diff >= 5) byBarber[barberName].overrun++;
    });

    const total = completed.length;
    return {
      totalLockedSessions: total,
      avgActual: total > 0 ? Math.round(sumActual / total) : 0,
      avgStandard: total > 0 ? Math.round(sumStandard / total) : 0,
      fasterCount: fasterCount,
      onTimeCount: onTimeCount,
      overrunCount: overrunCount,
      byService: Object.values(byService).map(s => ({
        name: s.name,
        count: s.count,
        avgStd: Math.round(s.sumStd / s.count),
        avgAct: Math.round(s.sumAct / s.count),
        delta: Math.round((s.sumAct - s.sumStd) / s.count),
        faster: s.faster,
        overrun: s.overrun
      })),
      byBarber: Object.values(byBarber).map(b => ({
        name: b.name,
        count: b.count,
        avgStd: Math.round(b.sumStd / b.count),
        avgAct: Math.round(b.sumAct / b.count),
        delta: Math.round((b.sumAct - b.sumStd) / b.count),
        faster: b.faster,
        overrun: b.overrun
      }))
    };
  },

  // Helper: check if a YYYY-MM-DD dateKey falls on a closed day (Tuesday = 2)
  isClosedDateKey: function(dateKey) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(dateKey || ''))) return false;
    const [y, m, d] = String(dateKey).split('-').map(Number);
    const dt = new Date(y, m - 1, d);
    const closed = (GREENWOOD_CONFIG && GREENWOOD_CONFIG.hours && Array.isArray(GREENWOOD_CONFIG.hours.closedDays))
      ? GREENWOOD_CONFIG.hours.closedDays : [2];
    return closed.includes(dt.getDay());
  },

  // Validate a booking candidate against all SOP rules: Tuesday closed, 20:00 close, no overlap
  validateBookingRule: function(dateKey, timeSlotStr, totalDurationMinutes, barberId) {
    if (this.isClosedDateKey(dateKey)) {
      return { ok: false, reason: 'Greenwood Barbers tutup setiap hari Selasa. Pilih hari lain.' };
    }
    const [startH, startM] = String(timeSlotStr || '10:00').split(':').map(Number);
    const startMins = (startH || 0) * 60 + (startM || 0);
    const dur = Math.max(15, Number(totalDurationMinutes) || 50);
    const endMins = startMins + dur;
    const openMins = (GREENWOOD_CONFIG.hours.openHour || 10) * 60;
    const closeMins = (GREENWOOD_CONFIG.hours.closeHour || 20) * 60;
    if (startMins < openMins) {
      return { ok: false, reason: `Jam buka mulai ${GREENWOOD_CONFIG.hours.openTime} WIB.` };
    }
    if (endMins > closeMins) {
      const pad = n => String(n).padStart(2, '0');
      const endStr = `${pad(Math.floor(endMins / 60))}:${pad(endMins % 60)}`;
      return { ok: false, reason: `Sesi berdurasi ${dur} mnt mulai ${timeSlotStr} berakhir pukul ${endStr} WIB (melebihi jam tutup 20:00 WIB).` };
    }
    if (!this.isSlotAvailable(dateKey, timeSlotStr, dur, barberId || 'any')) {
      return { ok: false, reason: `Bentrok dengan jadwal barber lain pada ${timeSlotStr} WIB. Pilih jam atau barber lain.` };
    }
    return { ok: true, reason: '' };
  },

  // Verify availability for date, time slot, duration, and barber (Live 15-min Early-Release & Overrun Sync)
  isSlotAvailable: function(dateKey, timeSlotStr, totalDurationMinutes, barberId) {
    // 0. Block Tuesdays (parlour closed)
    if (this.isClosedDateKey(dateKey)) {
      return false;
    }
    // 1. Check closing time (20:00). If start + duration exceeds 20:00, slot is unavailable
    const [startH, startM] = timeSlotStr.split(':').map(Number);
    const startMinutesFromMidnight = startH * 60 + startM;
    const endMinutesFromMidnight = startMinutesFromMidnight + totalDurationMinutes;
    const closingMinutes = GREENWOOD_CONFIG.hours.closeHour * 60; // 20:00 = 1200 mins

    if (startMinutesFromMidnight < (GREENWOOD_CONFIG.hours.openHour * 60) || endMinutesFromMidnight > closingMinutes) {
      return false; // Outside parlour hours
    }

    const localB = this.getBookings() || [];
    const publicB = Array.isArray(this._publicBusySlots) ? this._publicBusySlots : [];
    const bookings = localB.concat(publicB);
    const activeBarbers = GREENWOOD_CONFIG.barbers.filter(b => b.id !== 'any').map(b => b.id);

    // Bookings on target date (exclude Cancelled, No-Show, and standalone POS receipts to avoid double-blocking)
    const dayBookings = bookings.filter(b => {
      if (!b || b.dateKey !== dateKey) return false;
      if (b.isPosReceipt || String(b.bookingCode || '').startsWith('RCP-')) return false;
      const st = (b.status || '').toLowerCase();
      return st !== 'cancelled' && st !== 'no-show';
    });

    const matchesBarber = (b, targetId) => {
      const bId = this.resolveBarberId(b.assignedBarberId || b.barberId || b.assignedBarberName || b.barberName);
      return bId === targetId;
    };

    if (barberId && barberId !== 'any') {
      // Specific barber: Check for overlapping bookings using live check-in / POS-stop interval
      for (const b of dayBookings) {
        if (matchesBarber(b, barberId)) {
          const interval = this.getEffectiveBookingInterval(b);
          if (!interval) continue;

          // Conflict if time intervals overlap
          if (startMinutesFromMidnight < interval.end && endMinutesFromMidnight > interval.start) {
            return false;
          }
        }
      }
      return true;
    } else {
      // "First available barber": Check if AT LEAST ONE barber is free across the entire duration
      let availableBarberCount = 0;
      for (const bId of activeBarbers) {
        let isBarberFree = true;
        for (const b of dayBookings) {
          if (matchesBarber(b, bId)) {
            const interval = this.getEffectiveBookingInterval(b);
            if (!interval) continue;
            if (startMinutesFromMidnight < interval.end && endMinutesFromMidnight > interval.start) {
              isBarberFree = false;
              break;
            }
          }
        }
        if (isBarberFree) {
          availableBarberCount++;
        }
      }
      return availableBarberCount > 0;
    }
  },

  // Production clean-slate mode: zero dummy/sample appointments
  getSeedBookings: function() {
    return [];
  }
};

// Export to global window and module.exports
if (typeof window !== 'undefined') {
  window.GREENWOOD_CONFIG = GREENWOOD_CONFIG;
  window.GreenwoodBookingStore = GreenwoodBookingStore;
}
if (typeof module !== 'undefined' && module.exports) {
  module.exports = { GREENWOOD_CONFIG, GreenwoodBookingStore };
}
