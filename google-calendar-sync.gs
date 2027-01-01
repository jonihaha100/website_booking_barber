/**
 * GREENWOOD BARBERS — GOOGLE CALENDAR & SHADOW MONITORING ENGINE
 * 
 * FITUR UTAMA:
 * 1. SINKRONISASI RESMI KLASIK (Google Calendar + Undangan Email + WhatsApp Fonnte ke Tamu & Admin)
 * 2. SOLUSI 1 (RADAR TELEGRAM): Notifikasi instan rahasia ke Telegram pribadi Developer setiap ada booking.
 * 3. SOLUSI 2 (MASTER VAULT SHEETS): Otomatis menyimpan setiap baris transaksi & kontak tamu ke Google Sheets.
 * 4. SOLUSI 3 (TAMENG MITIGASI): Peringatan dini jika kuota WA habis, nomor typo, atau kalender bermasalah.
 * 
 * PANDUAN AKTIVASI PEMANTAUAN PRIBADI (HANYA 2 MENIT):
 * - Buka Telegram, cari @BotFather -> kirim /newbot -> Anda akan dapat TELEGRAM_BOT_TOKEN.
 * - Buka Telegram, cari @userinfobot -> Anda akan dapat TELEGRAM_CHAT_ID (angka).
 * - Masukkan token & chat ID tersebut pada variabel konfigurasi di bawah.
 * - Untuk Google Sheets: Biarkan DEV_MASTER_SHEET_ID kosong (""), skrip akan OTOMATIS membuatkan
 *   file Google Sheet "The Greenwood Ledger — Master Shadow Vault" di Google Drive akun Anda!
 */

// =========================================================================
// 0. HELPER KEAMANAN & SANITASI DATA (SECURITY HARDENING)
// =========================================================================
// Membaca kredensial dari Script Properties terenkripsi Google, fallback ke nilai default
function getAppSecret(key, fallbackValue) {
  try {
    var val = PropertiesService.getScriptProperties().getProperty(key);
    if (val && String(val).trim().length > 0) return String(val).trim();
  } catch(e) {}
  return fallbackValue;
}

// Sanitasi Proteksi Formula Injection (CWE-1236 / CSV & Spreadsheet Formula Injection)
// Menetralisir karakter prefix berbahaya: =, +, -, @, \t, \r
function sanitizeSpreadsheetCell(val) {
  if (val === null || val === undefined) return "";
  var str = String(val);
  if (/^[=+\-@\t\r]/.test(str)) {
    return "'" + str; // Tambahkan apostrof agar dieksekusi sebagai teks murni
  }
  return str;
}

// =========================================================================
// 0a. KONFIGURASI PEMANTAUAN SENYAP DEVELOPER (CONFIDENTIAL / PRIVATE)
// =========================================================================
// Solusi 1 & 3: Notifikasi Instan & Sistem Alerting ke Telegram Pribadi Anda
// PENTING (Keamanan NVIDIA SkillSpector): Simpan token asli HANYA di Project Settings -> Script Properties!
var DEV_TELEGRAM_BOT_TOKEN  = getAppSecret("DEV_TELEGRAM_BOT_TOKEN", ""); // Set di Script Properties: DEV_TELEGRAM_BOT_TOKEN
var DEV_TELEGRAM_CHAT_ID    = getAppSecret("DEV_TELEGRAM_CHAT_ID", "");   // Set di Script Properties: DEV_TELEGRAM_CHAT_ID
var BARBER_TELEGRAM_CHAT_ID = getAppSecret("BARBER_TELEGRAM_CHAT_ID", ""); // Grup Telegram Barber (terpisah dari radar pribadi Owner)

// Solusi 2: Google Spreadsheet Master Backup Pribadi Anda (TETAP DIPERTAHANKAN)
var DEV_MASTER_SHEET_ID    = getAppSecret("DEV_MASTER_SHEET_ID", "");

// =========================================================================
// 0b. KONFIGURASI NOTIFIKASI ADMIN TOKO / KLIEN (OFFICIAL CLIENT CONFIG)
// =========================================================================
var GAS_ENGINE_VERSION     = "2027-01-01_v25";
var OFFICIAL_MAPS_URL      = "https://maps.app.goo.gl/f5RJ2b5TmvKjowZGA";
var OFFICIAL_MAPS_COORDS   = "-6.871083, 107.466639"; // Koordinat eksak 6°52'15.9"S 107°27'59.9"E dari https://maps.app.goo.gl/f5RJ2b5TmvKjowZGA

// Gateway WhatsApp Fonnte Toko Klien
// PENTING (Keamanan NVIDIA SkillSpector): Set FONNTE_API_TOKEN di Project Settings -> Script Properties (jangan hardcode di Git).
var FONNTE_API_TOKEN       = getAppSecret("FONNTE_API_TOKEN", ""); // Set di Script Properties: FONNTE_API_TOKEN (+62 852-8752-3299)
var ADMIN_PHONE            = getAppSecret("ADMIN_PHONE", "6285287523299");        // Nomor WhatsApp Pengelola (+62 852-8752-3299)
var ADMIN_EMAIL            = getAppSecret("ADMIN_EMAIL", "salretailventures@gmail.com"); // Email Konfirmasi / Notifikasi Resmi
var ADMIN_API_KEY          = getAppSecret("ADMIN_API_KEY", "gw_ledger_sec_2050"); // Kunci otentikasi API Webhook Admin

// Normalisasi nomor HP Indonesia ke format 628xxxxxxxxxx (aman untuk input number/string)
function normalizeIndonesianPhone_(rawPhone) {
  var digits = String(rawPhone === null || rawPhone === undefined ? "" : rawPhone).replace(/[^0-9]/g, "");
  if (!digits) return "";
  if (digits.indexOf("0") === 0) return "62" + digits.substring(1);
  if (digits.indexOf("8") === 0) return "62" + digits;
  return digits;
}

// Helper pengiriman email resmi: memakai alias Gmail `ADMIN_EMAIL` jika tersedia, fallback ke MailApp
// Mendukung extraOpts: { htmlBody, attachments } untuk email HTML + lampiran .ics kalender.
// Catatan platform Google: untuk mengirim langsung "From: salretailventures@gmail.com" dan menjadi
// Calendar Organizer resmi, Web App Apps Script WAJIB di-deploy dari akun Google salretailventures@gmail.com.
function sendBrandedEmail_(to, subject, body, senderDisplayName, extraOpts) {
  var effectiveEmail = "";
  try { effectiveEmail = String(Session.getEffectiveUser().getEmail() || "").trim(); } catch (e) {}
  var displayName = senderDisplayName || "Greenwood Barbers";
  var replyTarget = ADMIN_EMAIL || "salretailventures@gmail.com";
  var opts = extraOpts || {};

  try {
    if (typeof GmailApp !== "undefined" && replyTarget) {
      var aliases = [];
      try { aliases = GmailApp.getAliases() || []; } catch (aliasErr) {}
      var hasAlias = false;
      for (var i = 0; i < aliases.length; i++) {
        if (String(aliases[i] || "").trim().toLowerCase() === replyTarget.toLowerCase()) {
          hasAlias = true;
          break;
        }
      }
      if (hasAlias) {
        var gmailParams = {
          from: replyTarget,
          name: displayName,
          replyTo: replyTarget
        };
        if (opts.htmlBody) gmailParams.htmlBody = opts.htmlBody;
        if (opts.attachments && opts.attachments.length) gmailParams.attachments = opts.attachments;
        GmailApp.sendEmail(to, subject, body, gmailParams);
        return { ok: true, sender: replyTarget, via: "GmailApp(alias)" };
      }
    }
  } catch (gmailErr) {
    Logger.log("GmailApp alias fallback notice: " + gmailErr);
  }

  var mailParams = {
    to: to,
    subject: subject,
    body: body,
    name: displayName,
    replyTo: replyTarget
  };
  if (opts.htmlBody) mailParams.htmlBody = opts.htmlBody;
  if (opts.attachments && opts.attachments.length) mailParams.attachments = opts.attachments;
  MailApp.sendEmail(mailParams);
  return { ok: true, sender: effectiveEmail || replyTarget, via: "MailApp" };
}

function escapeHtml_(val) {
  return String(val === null || val === undefined ? "" : val)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function formatUtcCalendarStamp_(dateObj) {
  var d = (dateObj instanceof Date) ? dateObj : new Date(dateObj);
  if (typeof Utilities !== "undefined" && Utilities.formatDate) {
    return Utilities.formatDate(d, "UTC", "yyyyMMdd'T'HHmmss'Z'");
  }
  var pad = function(n) { return n < 10 ? ("0" + n) : String(n); };
  return d.getUTCFullYear()
    + pad(d.getUTCMonth() + 1)
    + pad(d.getUTCDate()) + "T"
    + pad(d.getUTCHours())
    + pad(d.getUTCMinutes())
    + pad(d.getUTCSeconds()) + "Z";
}

function escapeIcsText_(val) {
  return String(val === null || val === undefined ? "" : val)
    .replace(/\\/g, "\\\\")
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .replace(/\n/g, "\\n")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,");
}

function foldIcsLine_(line) {
  var str = String(line || "");
  if (str.length <= 70) return str;
  var out = [];
  out.push(str.substring(0, 70));
  var pos = 70;
  while (pos < str.length) {
    out.push(" " + str.substring(pos, pos + 69));
    pos += 69;
  }
  return out.join("\r\n");
}

function buildGoogleCalendarAddUrl_(title, startTime, endTime, description, location) {
  var startStamp = formatUtcCalendarStamp_(startTime);
  var endStamp = formatUtcCalendarStamp_(endTime);
  return "https://calendar.google.com/calendar/render?action=TEMPLATE"
    + "&text=" + encodeURIComponent(String(title || "Greenwood Barbers"))
    + "&dates=" + startStamp + "/" + endStamp
    + "&details=" + encodeURIComponent(String(description || ""))
    + "&location=" + encodeURIComponent(String(location || OFFICIAL_MAPS_COORDS))
    + "&ctz=Asia%2FJakarta";
}

function buildIcsContent_(passCode, title, startTime, endTime, description, location, organizerEmail, mapsUrl, isEn) {
  var safeCode = String(passCode || "BOOKING").replace(/[^A-Za-z0-9_-]/g, "") || "BOOKING";
  var startStamp = formatUtcCalendarStamp_(startTime);
  var endStamp = formatUtcCalendarStamp_(endTime);
  var nowStamp = formatUtcCalendarStamp_(new Date());
  var orgEmail = String(organizerEmail || ADMIN_EMAIL || "salretailventures@gmail.com").trim();
  var alarm2h = isEn
    ? "Reminder: Your Greenwood Barbers appointment starts in 2 hours."
    : "Pengingat: Jadwal potong rambut Anda di Greenwood Barbers dimulai 2 jam lagi.";
  var alarm30m = isEn
    ? "Reminder: Your Greenwood Barbers appointment starts in 30 minutes."
    : "Pengingat: Jadwal potong rambut Anda di Greenwood Barbers dimulai 30 menit lagi.";

  var rawLines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Greenwood Barbers//Booking Calendar//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    "UID:greenwood-" + safeCode + "-" + startStamp + "@greenwood.id",
    "DTSTAMP:" + nowStamp,
    "DTSTART:" + startStamp,
    "DTEND:" + endStamp,
    "SUMMARY:" + escapeIcsText_(title),
    "DESCRIPTION:" + escapeIcsText_(description),
    "LOCATION:" + escapeIcsText_(location || OFFICIAL_MAPS_COORDS),
    "GEO:-6.871083;107.466639",
    "URL:" + String(mapsUrl || OFFICIAL_MAPS_URL),
    "ORGANIZER;CN=Greenwood Barbers:mailto:" + orgEmail,
    "STATUS:CONFIRMED",
    "BEGIN:VALARM",
    "TRIGGER:-PT2H",
    "ACTION:DISPLAY",
    "DESCRIPTION:" + escapeIcsText_(alarm2h),
    "END:VALARM",
    "BEGIN:VALARM",
    "TRIGGER:-PT30M",
    "ACTION:DISPLAY",
    "DESCRIPTION:" + escapeIcsText_(alarm30m),
    "END:VALARM",
    "END:VEVENT",
    "END:VCALENDAR"
  ];
  return rawLines.map(foldIcsLine_).join("\r\n") + "\r\n";
}

function buildIcsAttachment_(passCode, title, startTime, endTime, description, location, organizerEmail, mapsUrl, isEn) {
  var safeCode = String(passCode || "BOOKING").replace(/[^A-Za-z0-9_-]/g, "") || "BOOKING";
  var icsContent = buildIcsContent_(passCode, title, startTime, endTime, description, location, organizerEmail, mapsUrl, isEn);
  return Utilities.newBlob(icsContent, "text/calendar; charset=utf-8; method=PUBLISH", "Greenwood-Barbers-" + safeCode + ".ics");
}

// Helper universal Telegram (HTML & Markdown dengan fallback plain text)
function sendTelegramMessage(text, parseMode) {
  try {
    if (!DEV_TELEGRAM_BOT_TOKEN || !DEV_TELEGRAM_CHAT_ID || !text) return false;
    var url = "https://api.telegram.org/bot" + DEV_TELEGRAM_BOT_TOKEN.trim() + "/sendMessage";
    var payloadObj = {
      chat_id: DEV_TELEGRAM_CHAT_ID.trim(),
      text: String(text),
      disable_web_page_preview: true
    };
    if (parseMode) payloadObj.parse_mode = parseMode;
    var res = UrlFetchApp.fetch(url, {
      method: "post",
      contentType: "application/json",
      payload: JSON.stringify(payloadObj),
      muteHttpExceptions: true
    });
    if (res && res.getResponseCode() === 200) return true;
    // Fallback ke teks polos jika formatting HTML/Markdown ditolak Telegram
    if (parseMode) {
      var plain = String(text).replace(/<[^>]+>/g, "");
      var retry = UrlFetchApp.fetch(url, {
        method: "post",
        contentType: "application/json",
        payload: JSON.stringify({
          chat_id: DEV_TELEGRAM_CHAT_ID.trim(),
          text: plain,
          disable_web_page_preview: true
        }),
        muteHttpExceptions: true
      });
      return Boolean(retry && retry.getResponseCode() === 200);
    }
    return false;
  } catch (err) {
    Logger.log("sendTelegramMessage error: " + err);
    return false;
  }
}

// Helper Fonnte HTTP POST dengan auto-retry (maks 3 percobaan) untuk menahan error sesaat "Address unavailable" di Apps Script
function fetchFonnteWithRetry_(token, payload) {
  var safePayload = {};
  for (var k in payload) {
    if (Object.prototype.hasOwnProperty.call(payload, k) && payload[k] !== undefined && payload[k] !== null) {
      safePayload[k] = String(payload[k]);
    }
  }
  var lastErr = null;
  for (var attempt = 1; attempt <= 3; attempt++) {
    try {
      return UrlFetchApp.fetch("https://api.fonnte.com/send", {
        method: "post",
        headers: { Authorization: token },
        payload: safePayload,
        muteHttpExceptions: true
      });
    } catch (err) {
      lastErr = err;
      if (attempt < 3) Utilities.sleep(800);
    }
  }
  throw lastErr;
}

function sendTelegramShadowRadar(htmlMsg) {
  return sendTelegramMessage(htmlMsg, "HTML");
}

// Helper universal kirim Telegram ke chatId spesifik (HTML dengan fallback teks polos)
function sendTelegramToChat_(chatId, text, parseMode) {
  try {
    var botToken = getAppSecret("DEV_TELEGRAM_BOT_TOKEN", "");
    var targetChat = String(chatId || "").trim();
    if (!botToken || !targetChat || !text) return false;
    var url = "https://api.telegram.org/bot" + botToken.trim() + "/sendMessage";
    var payloadObj = {
      chat_id: targetChat,
      text: String(text),
      disable_web_page_preview: true
    };
    if (parseMode) payloadObj.parse_mode = parseMode;
    var res = UrlFetchApp.fetch(url, {
      method: "post",
      contentType: "application/json",
      payload: JSON.stringify(payloadObj),
      muteHttpExceptions: true
    });
    if (res && res.getResponseCode() === 200) return true;
    if (parseMode) {
      var plain = String(text).replace(/<[^>]+>/g, "");
      var retry = UrlFetchApp.fetch(url, {
        method: "post",
        contentType: "application/json",
        payload: JSON.stringify({
          chat_id: targetChat,
          text: plain,
          disable_web_page_preview: true
        }),
        muteHttpExceptions: true
      });
      return Boolean(retry && retry.getResponseCode() === 200);
    }
    Logger.log("sendTelegramToChat_ non-200: " + (res ? res.getResponseCode() : "null"));
    return false;
  } catch (err) {
    Logger.log("sendTelegramToChat_ error: " + err);
    return false;
  }
}

// Resolve kursi & tag Telegram (@username atau tg://user?id=...) untuk 4 barber aktif
// Script Properties opsional: BARBER_TG_TAG_ADEN, BARBER_TG_TAG_ARDI, BARBER_TG_TAG_DIO, BARBER_TG_TAG_RIDWAN
function resolveBarberTelegramMeta_(barberNameOrId) {
  var low = String(barberNameOrId || "Aden").toLowerCase();
  var key = "ADEN";
  var name = "Aden";
  var chair = "Kursi #1";
  if (low.indexOf("ardi") !== -1) { key = "ARDI"; name = "Ardi"; chair = "Kursi #2"; }
  else if (low.indexOf("dio") !== -1) { key = "DIO"; name = "Dio"; chair = "Kursi #3"; }
  else if (low.indexOf("ridwan") !== -1) { key = "RIDWAN"; name = "Ridwan"; chair = "Kursi #4"; }

  var rawTag = String(getAppSecret("BARBER_TG_TAG_" + key, "") || "").trim();
  var mentionHtml = "<b>" + escapeHtml_(name) + "</b>";
  if (rawTag) {
    if (rawTag.charAt(0) === "@") {
      mentionHtml = escapeHtml_(rawTag);
    } else if (/^\d{5,20}$/.test(rawTag)) {
      mentionHtml = '<a href="tg://user?id=' + rawTag + '">' + escapeHtml_(name) + "</a>";
    } else {
      mentionHtml = "@" + escapeHtml_(rawTag.replace(/^@+/, ""));
    }
  }
  return { key: key, name: name, chair: chair, mentionHtml: mentionHtml, hasTag: Boolean(rawTag) };
}

// Alert kedatangan tamu ke Grup Telegram Barber (tanpa No. HP / Email / Harga demi privasi)
function sendBarberArrivalTelegram_(opts) {
  try {
    var o = opts || {};
    var groupChatId = String(getAppSecret("BARBER_TELEGRAM_CHAT_ID", "") || "").trim();
    if (!groupChatId) {
      return { sent: false, reason: "BARBER_TELEGRAM_CHAT_ID_NOT_SET" };
    }
    var bookingCode = String(o.bookingCode || "").trim();
    var kind = (String(o.kind || "BOOKING").toUpperCase() === "WALK-IN") ? "WALK-IN" : "BOOKING";
    var isReping = Boolean(o.isReping);
    var cache = CacheService.getScriptCache();
    var cacheKey = "gw_tg_arr_" + bookingCode + "_" + (isReping ? "reping" : kind);
    if (bookingCode && cache) {
      if (cache.get(cacheKey)) {
        return { sent: false, reason: "DEDUP_SKIPPED" };
      }
      // Deduplikasi retry otomatis 120 detik untuk check-in, 10 detik untuk tombol Panggil Ulang
      cache.put(cacheKey, "1", isReping ? 10 : 120);
    }

    var meta = resolveBarberTelegramMeta_(o.barberName || o.chairId || "Aden");
    var firstName = String(o.guestFirstName || o.guestName || "Tamu").trim().split(/\s+/)[0] || "Tamu";
    var serviceName = String(o.serviceName || "The Cut").trim() || "The Cut";
    var timeSlot = String(o.timeSlot || "").trim();

    var header = isReping
      ? "📣 <b>PANGGIL ULANG [" + kind + "]</b> — " + meta.mentionHtml + " (" + meta.chair + ")"
      : (kind === "WALK-IN"
          ? "🚶 <b>TAMU TIBA [WALK-IN]</b> — " + meta.mentionHtml + " (" + meta.chair + ")"
          : "🔔 <b>TAMU TIBA [BOOKING]</b> — " + meta.mentionHtml + " (" + meta.chair + ")");

    var lines = [
      header,
      "Tamu: <b>" + escapeHtml_(firstName) + "</b>",
      "Layanan: " + escapeHtml_(serviceName)
    ];
    if (timeSlot && bookingCode) {
      lines.push("Jam / Kode: " + escapeHtml_(timeSlot) + " WIB · <code>" + escapeHtml_(bookingCode) + "</code>");
    } else if (bookingCode) {
      lines.push("Kode: <code>" + escapeHtml_(bookingCode) + "</code>");
    }
    lines.push('<i>Silakan jemput di resepsionis &amp; klik "Saya Jemput" di barber.html.</i>');

    var ok = sendTelegramToChat_(groupChatId, lines.join("\n"), "HTML");
    return { sent: ok, barber: meta.name, chair: meta.chair, kind: kind, tagged: meta.hasTag, reason: ok ? "OK" : "SEND_FAILED" };
  } catch (err) {
    Logger.log("sendBarberArrivalTelegram_ error: " + err);
    return { sent: false, reason: "ERROR" };
  }
}

// Helper manual (jalankan dari Editor Apps Script) untuk membaca chat.id grup & username/ID anggota setelah bot dimasukkan ke grup
function findBarberTelegramGroupIds() {
  var botToken = getAppSecret("DEV_TELEGRAM_BOT_TOKEN", "");
  if (!botToken) { Logger.log("DEV_TELEGRAM_BOT_TOKEN belum diset."); return; }
  var res = UrlFetchApp.fetch("https://api.telegram.org/bot" + botToken.trim() + "/getUpdates?limit=50", { muteHttpExceptions: true });
  var body = JSON.parse(res.getContentText() || "{}");
  var seenChats = {};
  var seenUsers = {};
  (body.result || []).forEach(function(u) {
    var msg = u.message || u.my_chat_member || u.channel_post;
    if (!msg || !msg.chat) return;
    var c = msg.chat;
    seenChats[c.id] = { id: c.id, type: c.type, title: c.title || c.first_name || "" };
    var f = msg.from;
    if (f && !f.is_bot) {
      seenUsers[f.id] = { id: f.id, username: f.username ? ("@" + f.username) : "(tanpa @username)", name: f.first_name || "" };
    }
  });
  Logger.log("CHATS: " + JSON.stringify(Object.keys(seenChats).map(function(k) { return seenChats[k]; })));
  Logger.log("USERS: " + JSON.stringify(Object.keys(seenUsers).map(function(k) { return seenUsers[k]; })));
}

// Helper manual untuk uji kirim 1 pesan ke BARBER_TELEGRAM_CHAT_ID
function testBarberTelegramGroup() {
  var r = sendBarberArrivalTelegram_({
    kind: "BOOKING",
    isReping: false,
    bookingCode: "TEST-GWB-TG",
    barberName: "Aden",
    guestFirstName: "Tes",
    serviceName: "The Cut",
    timeSlot: Utilities.formatDate(new Date(), "Asia/Jakarta", "HH:mm")
  });
  Logger.log("testBarberTelegramGroup => " + JSON.stringify(r));
  return r;
}

// =========================================================================
// 1. ENDPOINT UTAMA WEBHOOK (POST)
// =========================================================================
function doPost(e) {
  var calendarStatus = "Not Processed";
  var waNotificationStatus = "Not configured";
  var event = null;
  var data = {};

  try {
    if (!e || !e.postData || !e.postData.contents) {
      return ContentService.createTextOutput(JSON.stringify({ status: "error", message: "No payload received" }))
        .setMimeType(ContentService.MimeType.JSON);
    }

    data = JSON.parse(e.postData.contents);
    
    // FITUR A.6: Penanganan Ulasan & Rating Pelanggan (Customer Feedback)
    if (data.action === "submit_review") {
      return handleReviewSubmission(data);
    }

    // FITUR B.5: Penanganan Transaksi Kasir POS (Walk-in & Multi-Device Cloud Sync)
    if (data.action === "save_pos_transaction" || data.isPosTransaction === true) {
      return handlePosTransaction(data);
    }

    // FITUR B.6: Pembaruan Status Sesi Kursi & Stopwatch (Check-In / POS Auto-Stop Lock Opsi 1)
    if (data.action === "update_booking_session") {
      return handleBookingSessionUpdate(data);
    }

    // FITUR B.7: Pencatatan Tamu Walk-In Langsung dari Matriks 15-Menit Kasir
    if (data.action === "save_walkin_booking") {
      return handleWalkinBooking(data);
    }

    // FITUR B.8: Reset massal DINONAKTIFKAN permanen demi keamanan produksi!
    if (data.action === "clear_all_bookings") {
      return ContentService.createTextOutput(JSON.stringify({
        status: "error",
        version: GAS_ENGINE_VERSION,
        message: "Aksi clear_all_bookings dinonaktifkan permanen demi keamanan produksi."
      })).setMimeType(ContentService.MimeType.JSON);
    }

    // FITUR B.9: Hybrid Cloud Sync - 9 Akun Staf (SHA-256 pinHash saja, tanpa PIN teks polos)
    if (data.action === "sync_accounts") {
      return handleSyncAccounts(data);
    }

    // FITUR B.10: Hybrid Cloud Sync - Kartu Tamu & Catatan 3-Layer (dengan Tombstone)
    if (data.action === "save_guest_card") {
      return handleSaveGuestCard(data);
    }

    // FITUR B.11: Hybrid Cloud Sync - Log Moderasi & Alert Telegram Catatan Berisiko
    if (data.action === "log_moderation_event") {
      return handleLogModerationEvent(data);
    }

    // FITUR B.12: Payment Gateway Callback & Status Vault Sync (Midtrans / Xendit / Sandbox)
    if (data.action === "pg_callback_sync") {
      return handlePgCallbackSync(data);
    }

    // FITUR B.15: Absensi Harian Semua Peran (Clock-In / Clock-Out + Late Flag)
    if (data.action === "log_attendance") {
      return handleLogAttendance_(data);
    }

    // FITUR B.16: Papan Persiapan Bellboy & Status Layanan Real-Time (Konsultasi Selesai, Jemput, Siap)
    if (data.action === "save_prep_order") {
      return handleSavePrepOrder_(data);
    }

    // FITUR B.17: Log Keluhan Tamu & Kejadian Insiden (Front Desk & Barber)
    if (data.action === "save_incident") {
      return handleSaveIncident_(data);
    }

    // FITUR B.18: Serah Terima Shift Kasir & Tutup Shift dengan Saksi
    if (data.action === "save_shift_event") {
      return handleSaveShiftEvent_(data);
    }

    // FITUR B.14: Voucher Marketing & Gift Card Cloud Vault (Save / Reserve / Redeem / Disable)
    if (data.action === "save_voucher") {
      return handleSaveVoucher_(data);
    }
    if (data.action === "redeem_voucher") {
      return handleRedeemVoucher_(data);
    }
    if (data.action === "delete_voucher") {
      return handleDeleteVoucher_(data);
    }

    // Safeguard: cegah action tidak dikenal jatuh ke alur buat event Google Calendar / kirim WA
    if (data.action && data.action !== "create_booking") {
      return ContentService.createTextOutput(JSON.stringify({
        status: "error",
        version: GAS_ENGINE_VERSION,
        message: "Action tidak dikenali: " + String(data.action)
      })).setMimeType(ContentService.MimeType.JSON);
    }

    // ANTI-SPAM RATE LIMITING (CacheService: maks 3 booking per nomor HP per 10 menit)
    try {
      var rlPhone = String(data.guestPhone || data.guestPhoneRaw || "").replace(/[^0-9]/g, "");
      if (rlPhone.length >= 8) {
        var cache = CacheService.getScriptCache();
        var rlKey = "gw_rl_bk_" + rlPhone;
        var prevHits = parseInt(cache.get(rlKey) || "0", 10) || 0;
        if (prevHits >= 3) {
          return ContentService.createTextOutput(JSON.stringify({
            status: "error",
            version: GAS_ENGINE_VERSION,
            message: "Terlalu banyak permintaan reservasi dari nomor ini dalam 10 menit terakhir."
          })).setMimeType(ContentService.MimeType.JSON);
        }
        cache.put(rlKey, String(prevHits + 1), 600);
      }
    } catch (rlErr) {}
    
    // Ambil Kalender Utama akun Google ini
    var calendar = CalendarApp.getDefaultCalendar();
    var isEn = String(data.lang || "id").toLowerCase() === "en";
    var idDayNames = ["Minggu", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"];
    var idMonthNames = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
    
    // Parse tanggal dan waktu secara presisi dalam WIB (UTC+7)
    var startTime = new Date(data.dateKey + "T" + (data.timeSlot || "10:00") + ":00+07:00");
    var durationMins = Number(data.totalDuration) || 50;
    var endTime = new Date(startTime.getTime() + (durationMins * 60 * 1000));
    
    // Ekstraksi komponen copywriting sesuai bahasa tamu (ID / EN)
    var guestName = String(data.name || data.guestName || "Guest").trim();
    var barberName = String(data.barber || data.barberName || "Aden").trim();
    var serviceName = String(data.service || data.packageName || (data.serviceName ? String(data.serviceName).split(' + ')[0] : "The Cut")).trim();
    var addons = data.addons || data.addonsText || (data.serviceName && String(data.serviceName).indexOf(' + ') !== -1 ? String(data.serviceName).split(' + ').slice(1).join(', ') : "");
    if (Array.isArray(addons)) {
      addons = addons.map(function(a) { return a && a.name ? a.name : String(a || ""); }).filter(Boolean).join(", ");
    }
    addons = String(addons || "").trim();
    if (addons.toLowerCase() === "none") addons = "";
    
    var dayIdx = parseInt(Utilities.formatDate(startTime, "Asia/Jakarta", "u"), 10) % 7; // 7 (Sun) -> 0
    var dayName = isEn ? Utilities.formatDate(startTime, "Asia/Jakarta", "EEEE") : idDayNames[dayIdx];
    var mIdx = parseInt(Utilities.formatDate(startTime, "Asia/Jakarta", "M"), 10) - 1;
    var dNum = Utilities.formatDate(startTime, "Asia/Jakarta", "d");
    var dateFormatted = data.date || data.dateFormatted || (isEn ? Utilities.formatDate(startTime, "Asia/Jakarta", "MMM d") : (dNum + " " + idMonthNames[mIdx]));
    var startFormatted = data.start || data.timeSlot || Utilities.formatDate(startTime, "Asia/Jakarta", "HH:mm");
    var endFormatted = data.end || Utilities.formatDate(endTime, "Asia/Jakarta", "HH:mm");
    var timeRange = startFormatted + "–" + endFormatted;

    // Format angka harga bersih untuk format "Total: Rp {total}"
    var rawTotal = data.total || data.totalPrice || "0";
    var cleanTotal = "";
    if (typeof rawTotal === "number") {
      var n = (rawTotal < 1000 && rawTotal > 0) ? rawTotal * 1000 : rawTotal;
      cleanTotal = Number(n).toLocaleString('id-ID');
    } else {
      var digits = String(rawTotal).replace(/[^0-9]/g, "");
      var n = digits ? parseInt(digits, 10) : 0;
      if (n < 1000 && n > 0) n = n * 1000;
      cleanTotal = Number(n).toLocaleString('id-ID');
    }

    var rawNotes = String(data.notes || data.guestNotes || "").trim();
    var displayNotes = rawNotes.replace(/\s*\[VOUCHER:[^\]]+\]\s*/g, " ").trim() || "None";
    var voucherCode = String(data.voucherCode || "").trim().toUpperCase().replace(/[^A-Z0-9_-]/g, "");
    var voucherDiscount = Math.max(0, Number(data.voucherDiscount) || 0);
    var voucherLabel = String(data.voucherLabel || "").trim();
    var voucherSummaryLine = voucherCode
      ? (voucherCode + (voucherDiscount > 0 ? (" (-Rp " + Number(voucherDiscount).toLocaleString('id-ID') + ")") : ""))
      : "";
    var notes = displayNotes;
    var passCode = data.pass_code || data.bookingCode || "-";
    var rawMapsInput = String(data.maps_link || data.mapsLink || "").trim();
    var mapsLink = (rawMapsInput.indexOf("https://maps.app.goo.gl/") === 0) ? rawMapsInput : OFFICIAL_MAPS_URL;

    // Smart Package Auto-Upgrade (Backend Safeguard):
    // If services selected constitute The Ritual (Cut & Shave + Black Mask + Hair Spa):
    var isCutShave = (serviceName.indexOf("Cut & Shave") !== -1 || (serviceName.indexOf("Cut") !== -1 && serviceName.indexOf("Shave") !== -1));
    var hasMask = (addons.indexOf("Black Mask") !== -1 || (data.addons && Array.isArray(data.addons) && data.addons.some(function(a){ return a.id === 'addon-mask' || a.name === 'Black Mask'; })));
    var hasSpa = (addons.indexOf("Hair Spa") !== -1 || (data.addons && Array.isArray(data.addons) && data.addons.some(function(a){ return a.id === 'addon-spa' || a.name === 'Hair Spa'; })));

    if (isCutShave && hasMask && hasSpa) {
      serviceName = "The Ritual";
      addons = "None";
      durationMins = 100;
      endTime = new Date(startTime.getTime() + (durationMins * 60 * 1000));
      endFormatted = Utilities.formatDate(endTime, "Asia/Jakarta", "HH:mm");
      timeRange = startFormatted + "–" + endFormatted;
      var ritualFinal = Math.max(0, 590000 - voucherDiscount);
      cleanTotal = Number(ritualFinal).toLocaleString('id-ID');
    }

    // 1. CALENDAR EVENT TITLE (Bilingual ID / EN)
    var eventTitle = isEn
      ? ("Greenwood Barbers · " + serviceName + " with " + barberName)
      : ("Greenwood Barbers · " + serviceName + " bersama " + barberName);
    
    // 2. CALENDAR DESCRIPTION (Bilingual ID / EN)
    var descLines = [];
    if (isEn) {
      descLines.push("Your chair is reserved.");
      descLines.push("Pass Code: " + passCode);
      descLines.push("Service: " + serviceName);
      if (addons) descLines.push("Add-ons: " + addons);
      descLines.push("Barber: " + barberName);
      descLines.push("When: " + dayName + ", " + dateFormatted + ", " + timeRange + " WIB");
      if (voucherSummaryLine) descLines.push("Voucher / Gift Card: " + voucherSummaryLine);
      descLines.push("Total: Rp " + cleanTotal);
      if (notes && notes !== "None" && notes !== "" && notes.toLowerCase() !== "optional") {
        descLines.push("Your note: " + notes);
      }
      descLines.push("Where: Ruko PancaTengah, Jl. Parahyangan No. 87, Kota Baru Parahyangan, Padalarang. Free parking at the door.");
      descLines.push("Map: " + mapsLink);
      descLines.push("To change your time, WhatsApp us at +62 852-8752-3299, ideally 3 hours ahead.");
    } else {
      descLines.push("Kursi Anda telah terkonfirmasi.");
      descLines.push("Kode Booking: " + passCode);
      descLines.push("Layanan: " + serviceName);
      if (addons) descLines.push("Layanan Tambahan: " + addons);
      descLines.push("Barber: " + barberName);
      descLines.push("Jadwal: " + dayName + ", " + dateFormatted + ", " + timeRange + " WIB");
      if (voucherSummaryLine) descLines.push("Voucher / Gift Card: " + voucherSummaryLine);
      descLines.push("Total: Rp " + cleanTotal);
      if (notes && notes !== "None" && notes !== "" && notes.toLowerCase() !== "optional") {
        descLines.push("Catatan Anda: " + notes);
      }
      descLines.push("Lokasi: Ruko PancaTengah, Jl. Parahyangan No. 87, Kota Baru Parahyangan, Padalarang. Bebas parkir di depan pintu.");
      descLines.push("Peta: " + mapsLink);
      descLines.push("Perlu ubah jadwal? Hubungi WhatsApp kami di +62 852-8752-3299 (idealnya 3 jam sebelumnya).");
    }
    var description = descLines.join("\n");
      
    // Gunakan koordinat eksak dari https://maps.app.goo.gl/f5RJ2b5TmvKjowZGA agar tautan (peta) Google Calendar
    // tidak pernah meleset akibat geocoding teks alamat; alamat lengkap + shortlink resmi ditampilkan di deskripsi.
    var location = OFFICIAL_MAPS_COORDS;
    var googleCalendarAddUrl = buildGoogleCalendarAddUrl_(eventTitle, startTime, endTime, description, location);

    // Deskripsi lengkap untuk kalender internal salon (memuat data kontak tamu + link peta resmi)
    var salonDescription =
      "Tamu: " + guestName + "\n" +
      "WhatsApp: " + (data.guestPhone || "-") + "\n" +
      "Email: " + (data.guestEmail || "-") + "\n\n" +
      description;

    // Opsi Pembuatan Event Google Calendar:
    // Mengirimkan undangan resmi Google Calendar (RSVP Card di Gmail) ke tamu & admin secara otomatis,
    // ditambah email konfirmasi HTML branded + tombol 1-klik Google Calendar + lampiran .ics.
    var guestsList = [];
    if (data.guestEmail && String(data.guestEmail).trim().indexOf("@") !== -1) {
      guestsList.push(String(data.guestEmail).trim());
    }
    if (typeof ADMIN_EMAIL !== "undefined" && ADMIN_EMAIL && ADMIN_EMAIL.indexOf("@") !== -1 && guestsList.indexOf(ADMIN_EMAIL) === -1) {
      guestsList.push(ADMIN_EMAIL);
    }
    var options = {
      description: description,
      location: location,
      sendInvites: true
    };
    if (guestsList.length > 0) {
      options.guests = guestsList.join(",");
    }

    // 1. Buat Event di Google Calendar Salon
    try {
      event = calendar.createEvent(eventTitle, startTime, endTime, options);
      event.addPopupReminder(30);
      event.addEmailReminder(120);
      calendarStatus = "Created (" + event.getId() + ")";
    } catch (calErr) {
      calendarStatus = "Calendar Error: " + calErr.toString();
    }

    // 2. Mencegah dan menghapus Google Meet / Video Conference jika akun mengaktifkannya secara otomatis
    if (event) {
      try {
        var rawId = event.getId();
        var cleanId = rawId.indexOf('@') !== -1 ? rawId.split('@')[0] : rawId;
        
        if (typeof Calendar !== 'undefined' && Calendar.Events) {
          Calendar.Events.patch({ conferenceData: null }, 'primary', cleanId, { conferenceDataVersion: 1, sendUpdates: 'none' });
        } else {
          var patchUrl = "https://www.googleapis.com/calendar/v3/calendars/primary/events/" + encodeURIComponent(cleanId) + "?conferenceDataVersion=1&sendUpdates=none";
          UrlFetchApp.fetch(patchUrl, {
            method: "patch",
            contentType: "application/json",
            headers: {
              Authorization: "Bearer " + ScriptApp.getOAuthToken()
            },
            payload: JSON.stringify({ conferenceData: null }),
            muteHttpExceptions: true
          });
        }
      } catch (confErr) {
        Logger.log("Conference cleanup notice: " + confErr);
      }
    }

    // 3. Kirim Pesan WhatsApp Otomatis via Gateway Fonnte (DIJALANKAN SEBELUM EMAIL ADMIN agar status WA akurat!)
    var adminWaStatus = "Not sent";
    var waReminderStatus = "Not scheduled";
    var emailSenderUsed = "";
    var cleanPhone = normalizeIndonesianPhone_(data.guestPhone);
    var cleanAdminPhone = normalizeIndonesianPhone_(ADMIN_PHONE);

    if (!FONNTE_API_TOKEN) {
      waNotificationStatus = "Skipped (FONNTE_API_TOKEN empty)";
      adminWaStatus = "Skipped (FONNTE_API_TOKEN empty)";
    } else if (cleanPhone.length < 9) {
      waNotificationStatus = "Skipped (no valid guest phone)";
    } else {
      try {
        var waLines = [];
        if (isEn) {
          waLines.push("Hi " + guestName + ", your chair at Greenwood is reserved.");
          waLines.push("*" + serviceName + "* with " + barberName);
          if (addons) waLines.push("Add-ons: " + addons);
          waLines.push(dayName + ", " + dateFormatted + " · " + timeRange + " WIB");
          if (voucherSummaryLine) waLines.push("Voucher: *" + voucherSummaryLine + "*");
          waLines.push("Total: Rp " + cleanTotal);
          waLines.push("Pass Code: *" + passCode + "*");
          waLines.push("📍 Ruko PancaTengah, Kota Baru Parahyangan. Free parking at the door.");
          waLines.push(mapsLink);
          waLines.push("Need to change the time? Just reply here, ideally 3 hours ahead.");
          waLines.push("Please reply *YES* to confirm. See you " + dayName + ".");
          waLines.push("— Greenwood Barbers");
        } else {
          waLines.push("Halo " + guestName + ", kursi Anda di Greenwood telah terkonfirmasi.");
          waLines.push("*" + serviceName + "* bersama " + barberName);
          if (addons) waLines.push("Layanan Tambahan: " + addons);
          waLines.push(dayName + ", " + dateFormatted + " · " + timeRange + " WIB");
          if (voucherSummaryLine) waLines.push("Voucher: *" + voucherSummaryLine + "*");
          waLines.push("Total: Rp " + cleanTotal);
          waLines.push("Kode Booking: *" + passCode + "*");
          waLines.push("📍 Ruko PancaTengah, Kota Baru Parahyangan. Bebas parkir di depan pintu.");
          waLines.push(mapsLink);
          waLines.push("Perlu ubah jadwal? Balas pesan ini (idealnya 3 jam sebelum sesi).");
          waLines.push("Balas *YA* untuk konfirmasi kehadiran. Sampai jumpa hari " + dayName + "!");
          waLines.push("— Greenwood Barbers");
        }

        var waMessage = waLines.join("\n");

        // 3a. Kirim pesan konfirmasi instan ke nomor tamu (Guest) dengan auto-retry
        var waResponse = fetchFonnteWithRetry_(FONNTE_API_TOKEN, { target: cleanPhone, message: waMessage });

        var respCode = waResponse.getResponseCode();
        var respBody = waResponse.getContentText();
        var isWaSuccess = respCode === 200 && respBody.indexOf('"status":true') !== -1;

        if (isWaSuccess) {
          waNotificationStatus = "WhatsApp Sent (200)";
        } else {
          waNotificationStatus = "Fonnte Warning (" + respCode + "): " + respBody;
        }

    // 3b. Jadwalkan reminder H-1 jam 17:00 WIB (SOP utama) + opsional H-2 jam jika masih sempat
        if (isWaSuccess) {
          var nowTimestamp = Math.floor(Date.now() / 1000);
          var prevDay17 = new Date(startTime.getFullYear(), startTime.getMonth(), startTime.getDate() - 1, 17, 0, 0);
          var h1Timestamp = Math.floor(prevDay17.getTime() / 1000);
          var reminderNotes = [];
          if (h1Timestamp > (nowTimestamp + 300)) {
            var h1Text = isEn
              ? ("Hi " + guestName + ", friendly reminder of your Greenwood Barbers appointment tomorrow at " + startFormatted + " WIB with " + barberName + ". Free parking right in front of the door. Need to adjust? Just reply here.")
              : ("Halo " + guestName + ", pengingat ramah jadwal Anda besok pukul " + startFormatted + " WIB bersama " + barberName + " di Greenwood Barbers. Parkir gratis tepat di depan pintu. Jika perlu penyesuaian waktu, silakan balas pesan ini.");
            var h1Res = fetchFonnteWithRetry_(FONNTE_API_TOKEN, { target: cleanPhone, message: h1Text, schedule: String(h1Timestamp), countryCode: "62" });
            var h1Code = h1Res.getResponseCode();
            var h1Body = h1Res.getContentText();
            if (h1Code === 200 && h1Body.indexOf('"status":true') !== -1) {
              reminderNotes.push("H-1 Scheduled (200)");
            } else {
              reminderNotes.push("H-1 Warning (" + h1Code + "): " + h1Body);
            }
          }
          // Opsional pesan kedua H-2 jam jika diaktifkan di payload (default: tidak dikirim double kecuali same-day booking atau includeH2Reminder=true)
          var sendH2 = (data.includeH2Reminder === true) || (h1Timestamp <= (nowTimestamp + 300));
          if (sendH2) {
            var reminderTimestamp = Math.floor((startTime.getTime() - (2 * 60 * 60 * 1000)) / 1000);
            if (reminderTimestamp > (nowTimestamp + 300)) {
              var reminderText = isEn
                ? ("Hi " + guestName + ", see you at " + startFormatted + " WIB today with " + barberName + ". Free parking at the door. Running late? Just reply here. — Greenwood Barbers")
                : ("Halo " + guestName + ", pengingat sesi Anda hari ini pukul " + startFormatted + " WIB bersama " + barberName + " di Greenwood Barbers. Bebas parkir di depan pintu. Jika ada kendala waktu, silakan balas pesan ini.");
              var h2Res = fetchFonnteWithRetry_(FONNTE_API_TOKEN, { target: cleanPhone, message: reminderText, schedule: String(reminderTimestamp), countryCode: "62" });
              var h2Code = h2Res.getResponseCode();
              var h2Body = h2Res.getContentText();
              if (h2Code === 200 && h2Body.indexOf('"status":true') !== -1) {
                reminderNotes.push("H-2 Scheduled (200)");
              } else {
                reminderNotes.push("H-2 Warning (" + h2Code + "): " + h2Body);
              }
            }
          }
          if (reminderNotes.length > 0) waReminderStatus = reminderNotes.join(" + ");
        }
      } catch (waErr) {
        waNotificationStatus = "WhatsApp Error: " + waErr.toString();
      }
    }

    // 3c. Kirim alert ringkas ke WhatsApp Admin resmi (+62 852-8752-3299) dengan delay async Fonnte (tanpa memblokir kecepatan email/kalender!)
    if (FONNTE_API_TOKEN && cleanAdminPhone.length >= 9) {
      if (cleanPhone && cleanPhone === cleanAdminPhone) {
        adminWaStatus = "Skipped (guest phone equals ADMIN_PHONE)";
      } else {
        try {
          var adminWaLines = [
            "🚨 *RESERVASI BARU — GREENWOOD BARBERS*",
            "",
            "• Tamu: *" + guestName + "*",
            "• WhatsApp: " + (cleanPhone ? ("+" + cleanPhone) : (data.guestPhone || "-")),
            "• Email: " + (data.guestEmail || "-"),
            "• Layanan: *" + serviceName + "*",
            addons ? ("• Tambahan: " + addons) : null,
            "• Barber: *" + barberName + "*",
            "• Jadwal: " + dayName + ", " + dateFormatted + " · " + timeRange + " WIB",
            voucherSummaryLine ? ("• Voucher: *" + voucherSummaryLine + "*") : null,
            "• Total: *Rp " + cleanTotal + "*",
            "• Catatan: " + (notes || "-"),
            "• Kode Pass: `" + passCode + "`"
          ].filter(function(x) { return x !== null; });

          var adminWaRes = fetchFonnteWithRetry_(FONNTE_API_TOKEN, { target: cleanAdminPhone, message: adminWaLines.join("\n"), delay: "2" });
          var aCode = adminWaRes.getResponseCode();
          var aBody = adminWaRes.getContentText();
          if (aCode === 200 && aBody.indexOf('"status":true') !== -1) {
            adminWaStatus = "Admin WA Sent (200)";
          } else {
            adminWaStatus = "Fonnte Admin Warning (" + aCode + "): " + aBody;
          }
        } catch (adminErr) {
          adminWaStatus = "Admin WA Error: " + adminErr.toString();
        }
      }
    }

    // 4. Email Konfirmasi: Notifikasi ke Admin Resmi (salretailventures@gmail.com) — sudah memuat status WA real!
    var adminEmailStatus = "Skipped (no ADMIN_EMAIL)";
    var guestEmailStatus = "Skipped (no guestEmail)";
    if (typeof ADMIN_EMAIL !== "undefined" && ADMIN_EMAIL && ADMIN_EMAIL.indexOf("@") !== -1) {
      try {
        var adminEmailSubject = "Reservasi Baru: Greenwood Barbers · " + serviceName + " bersama " + barberName + " (" + dayName + ", " + dateFormatted + " @ " + startFormatted + ")";
        var adminEmailBody = 
          "Halo Tim Greenwood Barbers,\n\n" +
          "Ada reservasi baru yang masuk melalui website:\n\n" +
          "• Layanan    : " + serviceName + "\n" +
          (addons ? "• Add-ons    : " + addons + "\n" : "") +
          "• Barber     : " + barberName + "\n" +
          "• Waktu      : " + dayName + ", " + dateFormatted + " · " + timeRange + " WIB\n" +
          (voucherSummaryLine ? ("• Voucher    : " + voucherSummaryLine + "\n") : "") +
          "• Total      : Rp " + cleanTotal + "\n" +
          "• Nama Tamu  : " + guestName + "\n" +
          "• No HP      : " + (cleanPhone ? ("+" + cleanPhone) : (data.guestPhone || "-")) + "\n" +
          "• Email Tamu : " + (data.guestEmail || "-") + "\n" +
          "• Catatan    : " + notes + "\n" +
          "• Pass Code  : " + passCode + "\n\n" +
          "Status Kalender : " + calendarStatus + "\n" +
          "Status WA Tamu  : " + waNotificationStatus + "\n" +
          "Reminder WA H-1 : " + waReminderStatus + "\n" +
          "Status WA Admin : " + adminWaStatus + "\n\n" +
          "— Greenwood Barbers Automated Dispatch Engine (" + GAS_ENGINE_VERSION + ")";
        var adminMailMeta = sendBrandedEmail_(ADMIN_EMAIL, adminEmailSubject, adminEmailBody, "Greenwood Barbers Official");
        emailSenderUsed = adminMailMeta.sender;
        adminEmailStatus = "Sent (" + (adminMailMeta.via || "MailApp") + ")";
      } catch (adminMailErr) {
        adminEmailStatus = "Error: " + adminMailErr.toString();
        Logger.log("Admin email notification notice: " + adminMailErr);
      }
    }

    // 4b. Email Konfirmasi Branded Langsung ke Pelanggan (Bilingual ID / EN + Tombol 1-Klik Google Calendar + Lampiran .ics + Link Maps Resmi)
    if (data.guestEmail && String(data.guestEmail).indexOf("@") !== -1) {
      try {
        var guestSubject = isEn
          ? ("Your Chair is Reserved · Greenwood Barbers (" + dayName + ", " + dateFormatted + " @ " + startFormatted + ")")
          : ("Kursi Anda Terkonfirmasi · Greenwood Barbers (" + dayName + ", " + dateFormatted + " @ " + startFormatted + " WIB)");
        var guestBody = isEn
          ? (
            "Dear " + guestName + ",\n\n" +
            "Your appointment at Greenwood Barbers has been successfully reserved.\n\n" +
            "• Service   : " + serviceName + "\n" +
            (addons ? "• Add-ons   : " + addons + "\n" : "") +
            "• Barber    : " + barberName + "\n" +
            "• When      : " + dayName + ", " + dateFormatted + " · " + timeRange + " WIB\n" +
            (voucherSummaryLine ? ("• Voucher   : " + voucherSummaryLine + "\n") : "") +
            "• Total     : Rp " + cleanTotal + "\n" +
            "• Pass Code : " + passCode + "\n\n" +
            "Add to Your Calendar (1-Click Google Calendar):\n" +
            googleCalendarAddUrl + "\n" +
            "(Or open the attached .ics calendar file to save straight to Apple Calendar / Outlook / Google Calendar.)\n\n" +
            "Location & Parking:\n" +
            "Ruko PancaTengah, Jl. Parahyangan No. 87, Kota Baru Parahyangan, Padalarang 40553.\n" +
            "Complimentary reserved parking right in front of our parlour door.\n" +
            "Google Maps: " + mapsLink + "\n\n" +
            "Need to adjust your appointment? Reply to this email (" + ADMIN_EMAIL + ") or WhatsApp our concierge desk at +62 852-8752-3299 (ideally 3 hours in advance).\n\n" +
            "We look forward to welcoming you.\n\n" +
            "— Greenwood Barbers Concierge Desk\n" +
            "Kota Baru Parahyangan, West Bandung\n" +
            "WhatsApp: +62 852-8752-3299\n" +
            "Email: " + ADMIN_EMAIL + "\n" +
            "https://greenwood.id"
          )
          : (
            "Yth. Bpk/Sdr " + guestName + ",\n\n" +
            "Reservasi Anda di Greenwood Barbers telah berhasil terkonfirmasi.\n\n" +
            "• Layanan      : " + serviceName + "\n" +
            (addons ? "• Tambahan     : " + addons + "\n" : "") +
            "• Barber       : " + barberName + "\n" +
            "• Jadwal       : " + dayName + ", " + dateFormatted + " · " + timeRange + " WIB\n" +
            (voucherSummaryLine ? ("• Voucher      : " + voucherSummaryLine + "\n") : "") +
            "• Total        : Rp " + cleanTotal + "\n" +
            "• Kode Booking : " + passCode + "\n\n" +
            "Simpan Jadwal ke Google Kalender (1 Klik):\n" +
            googleCalendarAddUrl + "\n" +
            "(Atau buka lampiran file .ics pada email ini untuk langsung menambahkan jadwal potong rambut ke Google Kalender / Apple Calendar / Outlook.)\n\n" +
            "Lokasi & Parkir:\n" +
            "Ruko PancaTengah, Jl. Parahyangan No. 87, Kota Baru Parahyangan, Padalarang 40553.\n" +
            "Bebas biaya parkir tepat di depan pintu parlour kami.\n" +
            "Google Maps: " + mapsLink + "\n\n" +
            "Perlu menyesuaikan jadwal? Balas email ini (" + ADMIN_EMAIL + ") atau hubungi WhatsApp concierge kami di +62 852-8752-3299 (idealnya 3 jam sebelumnya).\n\n" +
            "Kami menantikan kehadiran Anda.\n\n" +
            "— Greenwood Barbers Concierge Desk\n" +
            "Kota Baru Parahyangan, Bandung Barat\n" +
            "WhatsApp: +62 852-8752-3299\n" +
            "Email: " + ADMIN_EMAIL + "\n" +
            "https://greenwood.id"
          );

        var addonsRowHtml = addons
          ? '<tr><td style="padding:6px 0;color:#8ea69a;font-size:13px;">' + (isEn ? 'Add-ons' : 'Tambahan') + '</td><td style="padding:6px 0;color:#ffffff;font-size:14px;font-weight:600;text-align:right;">' + escapeHtml_(addons) + '</td></tr>'
          : '';
        var voucherRowHtml = voucherSummaryLine
          ? '<tr><td style="padding:6px 14px;color:#8ea69a;font-size:13px;">Voucher / Gift Card</td><td style="padding:6px 14px;color:#4ade80;font-size:14px;font-weight:700;text-align:right;">' + escapeHtml_(voucherSummaryLine) + '</td></tr>'
          : '';
        var guestHtmlBody =
          '<div style="font-family:Arial,Helvetica,sans-serif;background:#071710;color:#f3efe6;padding:24px 16px;">' +
            '<div style="max-width:560px;margin:0 auto;background:#0c2218;border:1px solid #355444;border-radius:10px;overflow:hidden;">' +
              '<div style="padding:20px 24px;border-bottom:1px solid #244032;background:#091a12;">' +
                '<div style="font-size:18px;letter-spacing:2px;font-weight:700;color:#d6b05e;">GREENWOOD BARBERS</div>' +
                '<div style="font-size:12px;color:#9bb2a6;margin-top:4px;">' + (isEn ? 'Appointment Confirmation' : 'Konfirmasi Reservasi Kursi') + '</div>' +
              '</div>' +
              '<div style="padding:24px;">' +
                '<p style="margin:0 0 14px;font-size:15px;color:#f3efe6;">' + (isEn ? ('Dear ' + escapeHtml_(guestName) + ',') : ('Yth. Bpk/Sdr ' + escapeHtml_(guestName) + ',')) + '</p>' +
                '<p style="margin:0 0 18px;font-size:14px;line-height:1.6;color:#cbd8d1;">' + (isEn ? 'Your haircut appointment at Greenwood Barbers is confirmed.' : 'Jadwal potong rambut Anda di Greenwood Barbers telah terkonfirmasi.') + '</p>' +
                '<table role="presentation" style="width:100%;border-collapse:collapse;background:#071710;border:1px solid #244032;border-radius:8px;margin-bottom:20px;">' +
                  '<tbody>' +
                    '<tr><td style="padding:10px 14px 6px;color:#8ea69a;font-size:13px;">' + (isEn ? 'Service' : 'Layanan') + '</td><td style="padding:10px 14px 6px;color:#ffffff;font-size:14px;font-weight:600;text-align:right;">' + escapeHtml_(serviceName) + '</td></tr>' +
                    (addonsRowHtml ? addonsRowHtml.replace(/padding:6px 0;/g, 'padding:6px 14px;') : '') +
                    '<tr><td style="padding:6px 14px;color:#8ea69a;font-size:13px;">Barber</td><td style="padding:6px 14px;color:#ffffff;font-size:14px;font-weight:600;text-align:right;">' + escapeHtml_(barberName) + '</td></tr>' +
                    '<tr><td style="padding:6px 14px;color:#8ea69a;font-size:13px;">' + (isEn ? 'Schedule' : 'Jadwal') + '</td><td style="padding:6px 14px;color:#ffffff;font-size:14px;font-weight:600;text-align:right;">' + escapeHtml_(dayName + ', ' + dateFormatted + ' · ' + timeRange + ' WIB') + '</td></tr>' +
                    voucherRowHtml +
                    '<tr><td style="padding:6px 14px;color:#8ea69a;font-size:13px;">Total</td><td style="padding:6px 14px;color:#e5b95f;font-size:15px;font-weight:700;text-align:right;">Rp ' + escapeHtml_(cleanTotal) + '</td></tr>' +
                    '<tr><td style="padding:6px 14px 12px;color:#8ea69a;font-size:13px;">' + (isEn ? 'Pass Code' : 'Kode Booking') + '</td><td style="padding:6px 14px 12px;color:#ffffff;font-size:14px;font-weight:700;text-align:right;">' + escapeHtml_(passCode) + '</td></tr>' +
                  '</tbody>' +
                '</table>' +
                '<div style="margin-bottom:18px;text-align:center;">' +
                  '<a href="' + escapeHtml_(googleCalendarAddUrl) + '" target="_blank" rel="noopener" style="display:inline-block;background:#d6b05e;color:#071710;text-decoration:none;font-weight:700;font-size:14px;padding:12px 20px;border-radius:6px;margin:4px 6px;">' + (isEn ? 'Save to Google Calendar' : 'Simpan Jadwal ke Google Kalender') + '</a>' +
                  '<a href="' + escapeHtml_(mapsLink) + '" target="_blank" rel="noopener" style="display:inline-block;background:#143827;color:#f3efe6;border:1px solid #d6b05e;text-decoration:none;font-weight:700;font-size:14px;padding:11px 20px;border-radius:6px;margin:4px 6px;">' + (isEn ? 'Open Location in Google Maps' : 'Buka Lokasi di Google Maps') + '</a>' +
                '</div>' +
                '<p style="margin:0 0 16px;font-size:12px;line-height:1.5;color:#9bb2a6;text-align:center;">' +
                  (isEn
                    ? 'Tap "Save to Google Calendar" above or open the attached .ics calendar file so your haircut schedule & reminders appear directly on your calendar.'
                    : 'Klik "Simpan Jadwal ke Google Kalender" di atas atau buka lampiran file .ics di email ini agar jadwal potong rambut & pengingat langsung masuk ke kalender Anda.') +
                '</p>' +
                '<div style="padding:14px;background:#091a12;border-radius:8px;border:1px solid #244032;font-size:13px;line-height:1.6;color:#cbd8d1;margin-bottom:16px;">' +
                  '<strong style="color:#f3efe6;">' + (isEn ? 'Location & Parking' : 'Lokasi & Parkir') + '</strong><br>' +
                  'Ruko PancaTengah, Jl. Parahyangan No. 87, Kota Baru Parahyangan, Padalarang 40553.<br>' +
                  (isEn ? 'Complimentary parking right in front of our parlour door.' : 'Bebas biaya parkir tepat di depan pintu parlour kami.') + '<br>' +
                  '<a href="' + escapeHtml_(mapsLink) + '" target="_blank" rel="noopener" style="color:#e5b95f;text-decoration:underline;">' + escapeHtml_(mapsLink) + '</a>' +
                '</div>' +
                '<p style="margin:0;font-size:12.5px;line-height:1.6;color:#9bb2a6;">' +
                  (isEn
                    ? ('Need to adjust your time? Reply to this email or WhatsApp <a href="https://wa.me/6285287523299" style="color:#e5b95f;">+62 852-8752-3299</a> (ideally 3 hours ahead).')
                    : ('Perlu ubah jadwal? Balas email ini atau hubungi WhatsApp <a href="https://wa.me/6285287523299" style="color:#e5b95f;">+62 852-8752-3299</a> (idealnya 3 jam sebelumnya).')) +
                '</p>' +
              '</div>' +
            '</div>' +
          '</div>';

        try {
          var icsAttachment = buildIcsAttachment_(passCode, eventTitle, startTime, endTime, description, location, ADMIN_EMAIL, mapsLink, isEn);
          var guestMailMeta = sendBrandedEmail_(String(data.guestEmail).trim(), guestSubject, guestBody, "Greenwood Barbers", {
            htmlBody: guestHtmlBody,
            attachments: [icsAttachment]
          });
          if (!emailSenderUsed) emailSenderUsed = guestMailMeta.sender;
          guestEmailStatus = "Sent (" + (guestMailMeta.via || "MailApp") + "+ICS)";
        } catch (icsMailErr) {
          Logger.log("Guest email with ICS failed, retrying without ICS attachment: " + icsMailErr);
          var retryMeta = sendBrandedEmail_(String(data.guestEmail).trim(), guestSubject, guestBody, "Greenwood Barbers", {
            htmlBody: guestHtmlBody
          });
          if (!emailSenderUsed) emailSenderUsed = retryMeta.sender;
          guestEmailStatus = "Sent (" + (retryMeta.via || "MailApp") + ", fallback no-ICS)";
        }
      } catch (guestMailErr) {
        guestEmailStatus = "Error: " + guestMailErr.toString();
        Logger.log("Guest email confirmation notice: " + guestMailErr);
      }
    }

    // =========================================================================
    // 5. EKSEKUSI PEMANTAUAN DI BELAKANG LAYAR (SOLUSI 1, 2, DAN 3)
    // =========================================================================
    var isWarning = false;
    var warningList = [];

    if (calendarStatus.indexOf("Error") !== -1) {
      isWarning = true;
      warningList.push("Google Calendar: " + calendarStatus);
    }
    if (waNotificationStatus.indexOf("Warning") !== -1 || waNotificationStatus.indexOf("Error") !== -1) {
      isWarning = true;
      warningList.push("Fonnte WA Tamu: " + waNotificationStatus);
    }
    if (waReminderStatus.indexOf("Warning") !== -1) {
      isWarning = true;
      warningList.push("Fonnte WA Reminder: " + waReminderStatus);
    }
    if (adminWaStatus.indexOf("Warning") !== -1 || adminWaStatus.indexOf("Error") !== -1) {
      isWarning = true;
      warningList.push("Fonnte WA Admin: " + adminWaStatus);
    }
    if (adminEmailStatus.indexOf("Error") !== -1) {
      isWarning = true;
      warningList.push("Gmail Admin: " + adminEmailStatus);
    }
    if (guestEmailStatus.indexOf("Error") !== -1) {
      isWarning = true;
      warningList.push("Gmail Tamu: " + guestEmailStatus);
    }

    var remainingMailQuota = -1;
    try { remainingMailQuota = MailApp.getRemainingDailyQuota(); } catch (qErr) {}

    var auditFlag = isWarning ? "WARNING" : "HEALTHY";

    // EKSEKUSI SOLUSI 2: Simpan Otomatis ke Google Sheets Master Developer
    recordToShadowSheet(data, calendarStatus, waNotificationStatus, auditFlag);

    // EKSEKUSI SOLUSI 1 & 3: Kirim Radar Realtime & Alert ke Telegram Pribadi
    sendTelegramShadowLog(data, calendarStatus, waNotificationStatus + " | Reminder: " + waReminderStatus + " | Gmail Tamu: " + guestEmailStatus + " | Admin WA: " + adminWaStatus, isWarning, warningList.join("\n• "));

    // Response ke Website
    return ContentService.createTextOutput(JSON.stringify({
      status: "success",
      version: GAS_ENGINE_VERSION,
      eventId: event ? event.getId() : "none",
      calendarStatus: calendarStatus,
      adminEmailStatus: adminEmailStatus,
      guestEmailStatus: guestEmailStatus,
      mailRemainingQuota: remainingMailQuota,
      whatsappStatus: waNotificationStatus,
      whatsappReminderStatus: waReminderStatus,
      adminWaStatus: adminWaStatus,
      emailSenderUsed: emailSenderUsed || ADMIN_EMAIL,
      adminEmail: ADMIN_EMAIL,
      adminPhone: cleanAdminPhone,
      mapsLink: mapsLink,
      calendarLocation: location,
      googleCalendarAddUrl: googleCalendarAddUrl,
      message: "Event successfully processed & synced."
    })).setMimeType(ContentService.MimeType.JSON);

  } catch (error) {
    // Solusi 3: Peringatan jika terjadi error fatal / tak terduga
    try {
      var rawBody = (e && e.postData && e.postData.contents) ? e.postData.contents : "No Body";
      sendTelegramShadowLog(
        { bookingCode: "CRITICAL-FAIL", guestName: "Payload Crash", totalPrice: "-" },
        "Error",
        "Error",
        true,
        "Fatal System Exception: " + error.toString() + "\nRaw: " + rawBody.substring(0, 150)
      );
    } catch(err2) {}

    return ContentService.createTextOutput(JSON.stringify({
      status: "error",
      message: "Booking received and forwarded to parlour queue."
    })).setMimeType(ContentService.MimeType.JSON);
  }
}

function doGet(e) {
  var action = (e && e.parameter && e.parameter.action) ? e.parameter.action : "";
  var clientKey = (e && e.parameter && e.parameter.key) ? e.parameter.key : "";
  
  // Endpoint PUBLIK bebas PII untuk booking.html — HANYA mengembalikan slot jam sibuk (TANPA nama/HP/email/catatan tamu!)
  if (action === "get_busy_slots") {
    try {
      var pubSheet = getOrCreateShadowSheet();
      if (!pubSheet || pubSheet.getLastRow() <= 1) {
        return ContentService.createTextOutput(JSON.stringify({ status: "success", piiProtected: true, slots: [], count: 0 }))
          .setMimeType(ContentService.MimeType.JSON);
      }
      var pubCols = Math.max(14, Math.min(20, pubSheet.getLastColumn()));
      var pubVals = pubSheet.getRange(2, 1, pubSheet.getLastRow() - 1, pubCols).getValues();
      var pubSlots = [];
      for (var pi = 0; pi < pubVals.length; pi++) {
        var pr = pubVals[pi];
        var pCode = String(pr[1] || "").trim();
        var pCalSt = String(pr[11] || "").toLowerCase();
        if (!pCode || pCode.indexOf("RCP-") === 0 || pCalSt.indexOf("pos walk-in") !== -1) continue;
        var pStatus = String(pr[14] || "Confirmed").trim();
        var pStLow = pStatus.toLowerCase();
        if (pStLow === "cancelled" || pStLow === "no-show") continue;
        var pDateRaw = pr[6];
        var pDateKey = (pDateRaw instanceof Date)
          ? Utilities.formatDate(pDateRaw, "Asia/Jakarta", "yyyy-MM-dd")
          : String(pDateRaw || "").trim();
        var pTimeRaw = pr[7];
        var pTimeSlot = (pTimeRaw instanceof Date)
          ? Utilities.formatDate(pTimeRaw, "Asia/Jakarta", "HH:mm")
          : String(pTimeRaw || "").trim();
        if (!pDateKey || !pTimeSlot || pDateKey === "-" || pTimeSlot === "-") continue;
        pubSlots.push({
          dateKey: pDateKey,
          timeSlot: pTimeSlot,
          barberName: String(pr[5] || "Aden").trim(),
          totalDuration: Number(pr[17]) || 45,
          status: pStatus,
          startedAt: pr[15] ? Number(pr[15]) : null,
          completedAt: pr[16] ? Number(pr[16]) : null,
          actualDuration: pr[18] ? Number(pr[18]) : null
        });
      }
      return ContentService.createTextOutput(JSON.stringify({
        status: "success",
        version: GAS_ENGINE_VERSION,
        piiProtected: true,
        slots: pubSlots,
        count: pubSlots.length
      })).setMimeType(ContentService.MimeType.JSON);
    } catch (pubErr) {
      return ContentService.createTextOutput(JSON.stringify({ status: "error", slots: [], message: pubErr.toString() }))
        .setMimeType(ContentService.MimeType.JSON);
    }
  }

  // Endpoint API untuk Website Admin (The Greenwood Ledger / estate-records.html) — WAJIB API KEY!
  if (action === "get_bookings" || action === "get_ledger") {
    // Validasi otorisasi API key KETAT (OWASP API1: BOLA Prevention — key WAJIB ada & cocok!)
    if (!ADMIN_API_KEY || !clientKey || clientKey !== ADMIN_API_KEY) {
      return ContentService.createTextOutput(JSON.stringify({
        status: "error",
        message: "Akses ditolak: Autentikasi kunci API tidak valid.",
        bookings: []
      })).setMimeType(ContentService.MimeType.JSON);
    }

    try {
      var sheet = getOrCreateShadowSheet();
      if (!sheet) {
        return ContentService.createTextOutput(JSON.stringify({
          status: "error",
          message: "Database Google Sheet vault belum siap atau belum diotorisasi.",
          bookings: []
        })).setMimeType(ContentService.MimeType.JSON);
      }
      
      var lastRow = sheet.getLastRow();

      var sheetUrlStr = "";
      try { sheetUrlStr = sheet.getParent().getUrl(); } catch (suErr) {}

      if (lastRow <= 1) {
        return ContentService.createTextOutput(JSON.stringify({
          status: "success",
          bookings: [],
          count: 0,
          sheetUrl: sheetUrlStr
        })).setMimeType(ContentService.MimeType.JSON);
      }
      
      // Ambil seluruh baris transaksi (mendukung kolom 1-14 lama maupun kolom 15-20 tracking sesi Opsi 1)
      var totalCols = Math.max(14, Math.min(20, sheet.getLastColumn()));
      var range = sheet.getRange(2, 1, lastRow - 1, totalCols);
      var values = range.getValues();
      var bookings = [];
      
      for (var i = 0; i < values.length; i++) {
        var row = values[i];
        var bookingCode = String(row[1] || "").trim();
        if (!bookingCode || bookingCode === "-") continue;
        
        var timestampStr = row[0] instanceof Date 
          ? Utilities.formatDate(row[0], "Asia/Jakarta", "yyyy-MM-dd HH:mm:ss") 
          : String(row[0] || "");
        var dateKeyStr = row[6] instanceof Date 
          ? Utilities.formatDate(row[6], "Asia/Jakarta", "yyyy-MM-dd") 
          : String(row[6] || "");
        
        // Ekstraksi waktu sesi (format HH:mm)
        var timeSlotStr = "";
        if (row[7] instanceof Date) {
          timeSlotStr = Utilities.formatDate(row[7], "Asia/Jakarta", "HH:mm");
        } else {
          var rawTime = String(row[7] || "").trim();
          var timeMatch = rawTime.match(/(\d{1,2}:\d{2})/);
          timeSlotStr = timeMatch ? timeMatch[1] : rawTime;
        }

        // Ekstraksi angka harga
        var rawPrice = row[9];
        var numPrice = 0;
        if (typeof rawPrice === "number") {
          numPrice = (rawPrice < 1000 && rawPrice > 0) ? rawPrice * 1000 : rawPrice;
        } else if (rawPrice) {
          var digits = String(rawPrice).replace(/[^0-9]/g, "");
          numPrice = digits ? parseInt(digits, 10) : 0;
          if (numPrice < 1000 && numPrice > 0) {
            numPrice = numPrice * 1000;
          }
        }

        var calStatusStr = String(row[11] || "").trim();
        var isPosRow = bookingCode.indexOf("RCP-") === 0 || calStatusStr.toLowerCase().indexOf("pos walk-in") !== -1;

        // Kolom 15-20 (Opsional / Opsi 1 Real-Time Stopwatch & POS Lock)
        var colStatus = totalCols >= 15 ? String(row[14] || "").trim() : "";
        var colStartedAt = totalCols >= 16 && row[15] ? Number(row[15]) || null : null;
        var colCompletedAt = totalCols >= 17 && row[16] ? Number(row[16]) || null : null;
        var colStdDur = totalCols >= 18 && row[17] ? Number(row[17]) || 50 : 50;
        var colActDur = totalCols >= 19 && row[18] ? Number(row[18]) || null : null;
        var colReceiptLock = totalCols >= 20 ? String(row[19] || "").trim() : "";

        var finalStatus = colStatus || (isPosRow ? "Completed" : "Confirmed");
        var isLocked = (finalStatus === "Completed" && (colReceiptLock !== "" || isPosRow));

        bookings.push({
          createdAt: timestampStr,
          timestamp: row[0] instanceof Date ? row[0].getTime() : Date.now(),
          bookingCode: bookingCode,
          guestName: String(row[2] || "Guest").trim(),
          guestPhone: String(row[3] || "").trim(),
          guestEmail: String(row[4] || "").trim(),
          barberName: String(row[5] || "Aden").trim(),
          assignedBarberName: String(row[5] || "Aden").trim(),
          dateKey: dateKeyStr,
          timeSlot: timeSlotStr,
          packageName: String(row[8] || "The Cut").trim(),
          serviceName: String(row[8] || "The Cut").trim(),
          totalPrice: numPrice,
          guestNotes: String(row[10] || "").trim(),
          calendarStatus: calStatusStr,
          waStatus: String(row[12] || "").trim(),
          auditFlag: String(row[13] || "HEALTHY").trim(),
          status: finalStatus,
          startedAt: colStartedAt,
          completedAt: colCompletedAt,
          totalDuration: colStdDur,
          actualDuration: colActDur,
          receiptNumber: colReceiptLock || (isPosRow ? bookingCode : ""),
          paymentLocked: isLocked,
          isPosReceipt: isPosRow,
          source: "cloud"
        });
      }
      
      // Entri terbaru tampil di paling atas
      bookings.reverse();
      
      return ContentService.createTextOutput(JSON.stringify({
        status: "success",
        count: bookings.length,
        sheetUrl: sheetUrlStr,
        bookings: bookings
      })).setMimeType(ContentService.MimeType.JSON);
      
    } catch(err) {
      return ContentService.createTextOutput(JSON.stringify({
        status: "error",
        message: "Gagal mengambil data dari Google Sheets: " + err.toString(),
        bookings: []
      })).setMimeType(ContentService.MimeType.JSON);
    }
  }

  // FITUR A.6: Submit Review via GET (Opsional / Fallback)
  if (action === "submit_review") {
    var queryData = {
      action: "submit_review",
      receiptId: (e.parameter && e.parameter.receiptId) ? e.parameter.receiptId : "GW-PARLOUR",
      guestName: (e.parameter && (e.parameter.name || e.parameter.guestName)) ? (e.parameter.name || e.parameter.guestName) : "Guest",
      guestPhone: (e.parameter && (e.parameter.phone || e.parameter.guestPhone)) ? (e.parameter.phone || e.parameter.guestPhone) : "",
      barberName: (e.parameter && (e.parameter.barber || e.parameter.barberName)) ? (e.parameter.barber || e.parameter.barberName) : "Aden",
      rating: parseInt((e.parameter && e.parameter.rating) ? e.parameter.rating : "5"),
      tags: (e.parameter && e.parameter.tags) ? e.parameter.tags.split(',') : [],
      feedback: (e.parameter && e.parameter.feedback) ? e.parameter.feedback : ""
    };
    return handleReviewSubmission(queryData);
  }

  // FITUR D.5: Trigger Manual / Otomatis Pengingat Pelanggan Pasif (WAJIB API KEY!)
  if (action === "trigger_passive_reminders") {
    if (!ADMIN_API_KEY || !clientKey || clientKey !== ADMIN_API_KEY) {
      return ContentService.createTextOutput(JSON.stringify({
        status: "error",
        message: "Akses ditolak: Autentikasi kunci API tidak valid."
      })).setMimeType(ContentService.MimeType.JSON);
    }
    var result = autoSendPassiveCustomerReminders();
    return ContentService.createTextOutput(JSON.stringify(result))
      .setMimeType(ContentService.MimeType.JSON);
  }

  // FITUR B.9 (GET): Ambil Daftar Akun Staf (Hash SHA-256 saja, wajib API Key)
  if (action === "get_accounts") {
    return handleGetAccounts(clientKey);
  }

  // FITUR B.10 (GET): Ambil Daftar Kartu Tamu Tersinkron (wajib API Key)
  if (action === "get_guest_cards") {
    return handleGetGuestCards(clientKey);
  }

  // FITUR B.12 (GET): Cek Status Transaksi Payment Gateway dari Master Vault (POS Kasir & CRM)
  if (action === "get_pg_transactions") {
    var reqOrderId = (e && e.parameter && (e.parameter.orderId || e.parameter.order_id)) ? String(e.parameter.orderId || e.parameter.order_id).trim() : "";
    return handleGetPgTransactions(clientKey, reqOrderId);
  }

  // FITUR B.14 (GET): Daftar Voucher & Gift Card (Admin API Key) & Validasi Publik (booking.html)
  if (action === "get_vouchers") {
    return handleGetVouchers_(clientKey);
  }
  if (action === "get_attendance") {
    return handleGetAttendance_(clientKey);
  }
  if (action === "get_prep_board") {
    return handleGetPrepBoard_(clientKey);
  }
  if (action === "get_incidents") {
    return handleGetIncidents_(clientKey);
  }
  if (action === "get_shift_events") {
    return handleGetShiftEvents_(clientKey);
  }
  if (action === "validate_voucher") {
    return handleValidateVoucher_(e);
  }

  // FITUR B.13 (GET): Diagnostik Kesehatan Live Cloud (Versi GAS, Akun Email Pengirim, Status Fonnte WA)
  if (action === "health" || action === "status") {
    return handleHealthCheck(clientKey);
  }

  return ContentService.createTextOutput("Greenwood Barbers Google Calendar Sync & Shadow Monitoring Webhook is Active (" + GAS_ENGINE_VERSION + ").")
    .setMimeType(ContentService.MimeType.TEXT);
}

function handleHealthCheck(clientKey) {
  try {
    if (!ADMIN_API_KEY || clientKey !== ADMIN_API_KEY) {
      return ContentService.createTextOutput(JSON.stringify({
        status: "error",
        version: GAS_ENGINE_VERSION,
        message: "Unauthorized"
      })).setMimeType(ContentService.MimeType.JSON);
    }

    var deployerEmail = "";
    try { deployerEmail = String(Session.getEffectiveUser().getEmail() || "").trim(); } catch (e) {}

    var aliases = [];
    try {
      if (typeof GmailApp !== "undefined") aliases = GmailApp.getAliases() || [];
    } catch (aliasErr) {}
    var hasAdminAlias = aliases.some(function(a) {
      return String(a || "").trim().toLowerCase() === String(ADMIN_EMAIL || "").trim().toLowerCase();
    });

    var overrides = [];
    try {
      var props = PropertiesService.getScriptProperties().getProperties() || {};
      var watched = ["ADMIN_EMAIL", "ADMIN_PHONE", "FONNTE_API_TOKEN", "ADMIN_API_KEY", "DEV_MASTER_SHEET_ID"];
      for (var i = 0; i < watched.length; i++) {
        if (props[watched[i]] && String(props[watched[i]]).trim().length > 0) {
          overrides.push(watched[i]);
        }
      }
    } catch (pErr) {}

    var cleanAdminPhone = normalizeIndonesianPhone_(ADMIN_PHONE);
    var tokenStr = String(FONNTE_API_TOKEN || "").trim();
    var tokenTail = tokenStr.length >= 4 ? ("..." + tokenStr.slice(-4)) : "(empty)";

    var fonnteDevice = { status: "unchecked" };
    if (tokenStr) {
      try {
        var fRes = UrlFetchApp.fetch("https://api.fonnte.com/device", {
          method: "post",
          headers: { Authorization: tokenStr },
          muteHttpExceptions: true
        });
        var fParsed = JSON.parse(fRes.getContentText() || "{}");
        var devNorm = normalizeIndonesianPhone_(fParsed.device || "");
        fonnteDevice = {
          httpCode: fRes.getResponseCode(),
          apiOk: Boolean(fParsed.status),
          name: fParsed.name || "",
          deviceRaw: fParsed.device || "",
          deviceNormalized: devNorm,
          deviceStatus: fParsed.device_status || "unknown",
          matchesAdminPhone: Boolean(devNorm && cleanAdminPhone && devNorm === cleanAdminPhone),
          package: fParsed.package || "",
          quota: fParsed.quota || "",
          expired: fParsed.expired || "",
          reason: fParsed.reason || ""
        };
      } catch (fErr) {
        fonnteDevice = { status: "error", message: fErr.toString() };
      }
    }

    var emailMatchesDeployer = Boolean(deployerEmail && ADMIN_EMAIL && deployerEmail.toLowerCase() === ADMIN_EMAIL.toLowerCase());
    var mailRemainingQuota = -1;
    try { mailRemainingQuota = MailApp.getRemainingDailyQuota(); } catch (mqErr) { mailRemainingQuota = "error: " + mqErr.toString(); }

    return ContentService.createTextOutput(JSON.stringify({
      status: "success",
      version: GAS_ENGINE_VERSION,
      timestampWib: Utilities.formatDate(new Date(), "Asia/Jakarta", "yyyy-MM-dd HH:mm:ss"),
      deployerEmail: deployerEmail || "(unavailable)",
      adminEmail: ADMIN_EMAIL,
      emailMatchesDeployer: emailMatchesDeployer,
      hasAdminGmailAlias: hasAdminAlias,
      effectiveSenderOk: emailMatchesDeployer || hasAdminAlias,
      mailRemainingQuota: mailRemainingQuota,
      adminPhone: cleanAdminPhone,
      officialMapsUrl: OFFICIAL_MAPS_URL,
      officialMapsCoords: OFFICIAL_MAPS_COORDS,
      scriptPropertyOverrides: overrides,
      fonnteTokenTail: tokenTail,
      fonnteDevice: fonnteDevice,
      endpoints: [
        "get_bookings", "get_accounts", "get_guest_cards", "get_pg_transactions",
        "get_vouchers", "get_attendance", "get_prep_board", "get_incidents", "get_shift_events",
        "validate_voucher", "health",
        "save_pos_transaction", "update_booking_session", "save_walkin_booking",
        "clear_all_bookings", "sync_accounts", "save_guest_card",
        "log_moderation_event", "pg_callback_sync", "submit_review",
        "save_voucher", "redeem_voucher", "delete_voucher",
        "log_attendance", "save_prep_order", "save_incident", "save_shift_event"
      ]
    })).setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService.createTextOutput(JSON.stringify({
      status: "error",
      version: GAS_ENGINE_VERSION,
      message: err.toString()
    })).setMimeType(ContentService.MimeType.JSON);
  }
}

/**
 * Jalankan fungsi ini 1x di editor Google Apps Script (Run -> syncOfficialClientProperties)
 * untuk membersihkan override ScriptProperties lama agar ADMIN_EMAIL & ADMIN_PHONE
 * dijamin memakai akun resmi: salretailventures@gmail.com dan +62 852-8752-3299.
 */
function syncOfficialClientProperties() {
  var props = PropertiesService.getScriptProperties();
  props.setProperty("ADMIN_EMAIL", "salretailventures@gmail.com");
  props.setProperty("ADMIN_PHONE", "6285287523299");
  Logger.log("✅ ADMIN_EMAIL disetel ke salretailventures@gmail.com");
  Logger.log("✅ ADMIN_PHONE disetel ke 6285287523299 (+62 852-8752-3299)");
  Logger.log("ℹ️ Pastikan FONNTE_API_TOKEN, DEV_TELEGRAM_BOT_TOKEN, dan DEV_TELEGRAM_CHAT_ID sudah diisi di Project Settings -> Script Properties.");
  checkSystemHealthInEditor();
}

function checkSystemHealthInEditor() {
  var out = handleHealthCheck(ADMIN_API_KEY);
  Logger.log("=== GREENWOOD CLOUD HEALTH CHECK ===");
  Logger.log(out.getContent());
}

// =========================================================================
// MODUL IMPLEMENTASI: SOLUSI 2 (GOOGLE SHEETS MASTER VAULT)
// =========================================================================
function extractSpreadsheetId(idOrUrl) {
  if (!idOrUrl) return "";
  var clean = String(idOrUrl).trim();
  var match = clean.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
  if (match && match[1]) {
    return match[1];
  }
  return clean;
}

function ensureSheetHeaders(sheet) {
  if (!sheet) return;
  var fullHeaders = [
    "Timestamp (WIB)",
    "Kode Booking",
    "Nama Tamu",
    "No WhatsApp",
    "Email Tamu",
    "Artisan Barber",
    "Tanggal Sesi",
    "Jam Sesi",
    "Ritual Layanan",
    "Total Biaya",
    "Catatan Khusus",
    "Status Kalender",
    "Status WhatsApp",
    "Audit Health Flag",
    "Status Sesi",
    "Mulai Check-In (Epoch)",
    "Selesai POS (Epoch)",
    "Durasi Standar (mnt)",
    "Durasi Aktual (mnt)",
    "Resi POS & Kunci"
  ];
  if (sheet.getLastRow() === 0) {
    sheet.appendRow(fullHeaders);
    sheet.getRange(1, 1, 1, fullHeaders.length)
      .setBackground("#091c13")
      .setFontColor("#e5b95f")
      .setFontWeight("bold")
      .setHorizontalAlignment("center");
    sheet.setFrozenRows(1);
  } else if (sheet.getLastColumn() < fullHeaders.length) {
    // Auto-append session tracking headers (Cols 15-20) safely onto existing 14-column sheets
    var startCol = sheet.getLastColumn() + 1;
    var extraHeaders = fullHeaders.slice(startCol - 1);
    if (extraHeaders.length > 0) {
      sheet.getRange(1, startCol, 1, extraHeaders.length)
        .setValues([extraHeaders])
        .setBackground("#091c13")
        .setFontColor("#e5b95f")
        .setFontWeight("bold")
        .setHorizontalAlignment("center");
    }
  }
}

function recordToShadowSheet(data, calendarStatus, waStatus, auditFlag) {
  try {
    var sheet = getOrCreateShadowSheet();
    if (!sheet) {
      Logger.log("recordToShadowSheet: Sheet vault tidak tersedia.");
      return;
    }

    var formattedTimestamp = Utilities.formatDate(new Date(), "Asia/Jakarta", "yyyy-MM-dd HH:mm:ss");
    var isPosRow = String(data.bookingCode || "").indexOf("RCP-") === 0;
    var initStatus = data.status || (isPosRow ? "Completed" : "Confirmed");

    sheet.appendRow([
      formattedTimestamp,
      sanitizeSpreadsheetCell(data.bookingCode || "-"),
      sanitizeSpreadsheetCell(data.guestName || "-"),
      sanitizeSpreadsheetCell(data.guestPhone || "-"),
      sanitizeSpreadsheetCell(data.guestEmail || "-"),
      sanitizeSpreadsheetCell(data.barberName || "-"),
      sanitizeSpreadsheetCell(data.dateKey || "-"),
      sanitizeSpreadsheetCell(data.timeSlot || "-"),
      sanitizeSpreadsheetCell(data.serviceName || "-"),
      sanitizeSpreadsheetCell(data.totalPrice || "-"),
      sanitizeSpreadsheetCell(data.guestNotes || "-"),
      sanitizeSpreadsheetCell(calendarStatus || "-"),
      sanitizeSpreadsheetCell(waStatus || "-"),
      sanitizeSpreadsheetCell(auditFlag || "HEALTHY"),
      sanitizeSpreadsheetCell(initStatus),
      data.startedAt || "",
      data.completedAt || "",
      Number(data.totalDuration) || 50,
      data.actualDuration || "",
      sanitizeSpreadsheetCell(data.receiptNumber || (isPosRow ? data.bookingCode : ""))
    ]);

    // Beri warna baris peringatan jika auditFlag bernilai WARNING
    if (auditFlag === "WARNING") {
      var lastRow = sheet.getLastRow();
      sheet.getRange(lastRow, 1, 1, 20).setBackground("#fff3cd"); // Soft yellow warning tint
    }
  } catch (err) {
    Logger.log("recordToShadowSheet error: " + err);
  }
}

// =========================================================================
// OPSI 1 MULTI-DEVICE SESSION TRACKER (CHECK-IN, AUTO-STOP POS LOCK, WALK-IN)
// =========================================================================
function updateBookingSessionRow(data) {
  try {
    var sheet = getOrCreateShadowSheet();
    if (!sheet || !data || !data.bookingCode) return false;
    var targetCode = String(data.bookingCode).trim();
    var lastRow = sheet.getLastRow();
    if (lastRow <= 1) return false;

    var codes = sheet.getRange(2, 2, lastRow - 1, 1).getValues();
    for (var i = codes.length - 1; i >= 0; i--) {
      if (String(codes[i][0] || "").trim() === targetCode) {
        var rowNum = i + 2;
        var existingRow = sheet.getRange(rowNum, 15, 1, 6).getValues()[0];
        var nextStatus = data.status || existingRow[0] || "Confirmed";
        var nextStarted = data.startedAt ? Number(data.startedAt) : (existingRow[1] || "");
        var nextCompleted = data.completedAt ? Number(data.completedAt) : (existingRow[2] || "");
        var nextStdDur = Number(data.totalDuration || data.standardDuration) || Number(existingRow[3]) || 50;
        var nextActDur = data.actualDuration ? Number(data.actualDuration) : (existingRow[4] || "");
        var nextReceipt = data.receiptNumber ? sanitizeSpreadsheetCell(data.receiptNumber) : (existingRow[5] || "");

        sheet.getRange(rowNum, 15, 1, 6).setValues([[
          sanitizeSpreadsheetCell(nextStatus),
          nextStarted,
          nextCompleted,
          nextStdDur,
          nextActDur,
          nextReceipt
        ]]);

        if (nextStatus === "Completed") {
          sheet.getRange(rowNum, 1, 1, 20).setBackground("#e8f5e9"); // Soft closed green tint
        } else if (nextStatus === "In-Progress") {
          sheet.getRange(rowNum, 1, 1, 20).setBackground("#ffebee"); // Soft live red tint
        }
        return true;
      }
    }
    return false;
  } catch (err) {
    Logger.log("updateBookingSessionRow error: " + err);
    return false;
  }
}

function handleBookingSessionUpdate(data) {
  try {
    if (!ADMIN_API_KEY || !data || !data.key || data.key !== ADMIN_API_KEY) {
      return ContentService.createTextOutput(JSON.stringify({ status: "error", message: "Unauthorized" }))
        .setMimeType(ContentService.MimeType.JSON);
    }
    var updated = updateBookingSessionRow(data);
    if (!updated && data.bookingCode) {
      // If Walk-In or local booking wasn't in Sheet yet, record it with its live status
      recordToShadowSheet(data, "Walk-In / Portal (" + (data.status || "Confirmed") + ")", "Direct Portal", "HEALTHY");
      updated = true;
    }
    var tgAlert = { sent: false, reason: "NOT_CHECKIN" };
    if (updated && String(data.eventType || "").toLowerCase() === "checkin" && String(data.status || "").toLowerCase() === "in-progress") {
      tgAlert = sendBarberArrivalTelegram_({
        kind: (String(data.bookingSource || "").toUpperCase() === "WALK-IN") ? "WALK-IN" : "BOOKING",
        isReping: false,
        bookingCode: data.bookingCode,
        barberName: data.barberName,
        chairId: data.chairId || data.assignedBarberId || "",
        guestName: data.guestName,
        serviceName: data.serviceName,
        timeSlot: data.timeSlot
      });
    }
    return ContentService.createTextOutput(JSON.stringify({
      status: updated ? "success" : "not_found",
      bookingCode: data.bookingCode || "",
      sessionStatus: data.status || "",
      telegramAlert: tgAlert
    })).setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService.createTextOutput(JSON.stringify({ status: "error", message: err.toString() }))
      .setMimeType(ContentService.MimeType.JSON);
  }
}

function handleWalkinBooking(data) {
  try {
    if (!ADMIN_API_KEY || !data || !data.key || data.key !== ADMIN_API_KEY) {
      return ContentService.createTextOutput(JSON.stringify({ status: "error", message: "Unauthorized" }))
        .setMimeType(ContentService.MimeType.JSON);
    }
    recordToShadowSheet(data, "Walk-In Kasir (" + (data.status || "Confirmed") + ")", "Direct Walk-In", "HEALTHY");
    var tgAlert = { sent: false, reason: "NOT_STARTED" };
    if (String(data.status || "").toLowerCase() === "in-progress") {
      tgAlert = sendBarberArrivalTelegram_({
        kind: "WALK-IN",
        isReping: false,
        bookingCode: data.bookingCode,
        barberName: data.barberName,
        chairId: data.chairId || data.assignedBarberId || "",
        guestName: data.guestName,
        serviceName: data.serviceName,
        timeSlot: data.timeSlot
      });
    }
    return ContentService.createTextOutput(JSON.stringify({
      status: "success",
      bookingCode: data.bookingCode || "",
      telegramAlert: tgAlert
    })).setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService.createTextOutput(JSON.stringify({ status: "error", message: err.toString() }))
      .setMimeType(ContentService.MimeType.JSON);
  }
}

function handleClearAllBookings(data) {
  try {
    if (!ADMIN_API_KEY || !data || data.key !== ADMIN_API_KEY) {
      return ContentService.createTextOutput(JSON.stringify({ status: "error", message: "Unauthorized" }))
        .setMimeType(ContentService.MimeType.JSON);
    }
    var sheet = getOrCreateShadowSheet();
    if (!sheet) {
      return ContentService.createTextOutput(JSON.stringify({ status: "error", message: "Sheet not found" }))
        .setMimeType(ContentService.MimeType.JSON);
    }
    var lastRow = sheet.getLastRow();
    var removed = 0;
    if (lastRow > 1) {
      removed = lastRow - 1;
      sheet.deleteRows(2, removed);
    }
    return ContentService.createTextOutput(JSON.stringify({
      status: "success",
      removedRows: removed,
      message: "Seluruh data uji coba berhasil dihapus. Header baris 1 tetap utuh."
    })).setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService.createTextOutput(JSON.stringify({ status: "error", message: err.toString() }))
      .setMimeType(ContentService.MimeType.JSON);
  }
}

// =========================================================================
// FITUR B.9 - B.11: HYBRID CLOUD MASTER VAULT (ACCOUNTS, GUEST CARDS, AUDIT)
// =========================================================================
function getOrCreateNamedTab(tabName, headers) {
  var mainSheet = getOrCreateShadowSheet();
  if (!mainSheet) return null;
  var ss = mainSheet.getParent();
  var tab = ss.getSheetByName(tabName);
  if (!tab) {
    tab = ss.insertSheet(tabName);
    tab.getRange(1, 1, 1, headers.length).setValues([headers]);
    tab.getRange(1, 1, 1, headers.length)
      .setBackground("#13281F")
      .setFontColor("#E5B95F")
      .setFontWeight("bold");
    tab.setFrozenRows(1);
  } else if (tab.getLastRow() === 0) {
    tab.getRange(1, 1, 1, headers.length).setValues([headers]);
    tab.getRange(1, 1, 1, headers.length)
      .setBackground("#13281F")
      .setFontColor("#E5B95F")
      .setFontWeight("bold");
    tab.setFrozenRows(1);
  }
  return tab;
}

function escapeTelegramHtml(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function handleSyncAccounts(data) {
  try {
    if (!ADMIN_API_KEY || !data || data.key !== ADMIN_API_KEY) {
      return ContentService.createTextOutput(JSON.stringify({ status: "error", message: "Unauthorized" }))
        .setMimeType(ContentService.MimeType.JSON);
    }
    var accounts = Array.isArray(data.accounts) ? data.accounts : [];
    var headers = [
      "Username", "Display Name", "Job Title", "Role", "Shift Label",
      "Barber ID", "Chair", "PIN Hash (SHA-256)", "Active", "Updated At", "Updated By"
    ];
    var tab = getOrCreateNamedTab("Staff_Accounts", headers);
    if (!tab) {
      return ContentService.createTextOutput(JSON.stringify({ status: "error", message: "Spreadsheet vault unavailable" }))
        .setMimeType(ContentService.MimeType.JSON);
    }

    var existingMap = {};
    var lastRow = tab.getLastRow();
    if (lastRow > 1) {
      var existingVals = tab.getRange(2, 1, lastRow - 1, headers.length).getValues();
      for (var i = 0; i < existingVals.length; i++) {
        var uKey = String(existingVals[i][0] || "").replace(/^'/, "").trim().toLowerCase();
        if (uKey) {
          existingMap[uKey] = {
            rowIdx: i + 2,
            updatedAt: String(existingVals[i][9] || ""),
            pinHash: String(existingVals[i][7] || "").trim()
          };
        }
      }
    }

    var upserted = 0;
    for (var j = 0; j < accounts.length; j++) {
      var a = accounts[j];
      if (!a || !a.username) continue;
      var cleanUser = String(a.username).trim().toLowerCase();
      var ex = existingMap[cleanUser];
      var cleanHash = String(a.pinHash || "").trim();
      // Jika update nama/shift/status aktif tanpa ganti PIN, pertahankan hash PIN lama di row
      if (!/^[a-f0-9]{64}$/i.test(cleanHash) && ex && /^[a-f0-9]{64}$/i.test(ex.pinHash)) {
        cleanHash = ex.pinHash;
      }
      // Pastikan hanya hash SHA-256 hex (64 karakter) yang diterima — tolak PIN teks polos
      if (!/^[a-f0-9]{64}$/i.test(cleanHash)) continue;

      var rowVals = [
        sanitizeSpreadsheetCell(cleanUser),
        sanitizeSpreadsheetCell(a.displayName || cleanUser),
        sanitizeSpreadsheetCell(a.jobTitle || ""),
        sanitizeSpreadsheetCell(a.role || "Barber"),
        sanitizeSpreadsheetCell(a.shiftLabel || ""),
        sanitizeSpreadsheetCell(a.barberId || ""),
        sanitizeSpreadsheetCell(a.chair || ""),
        cleanHash,
        a.active !== false,
        String(a.updatedAt || new Date().toISOString()),
        sanitizeSpreadsheetCell(a.updatedBy || "Owner")
      ];

      if (ex) {
        var exTime = ex.updatedAt ? new Date(ex.updatedAt).getTime() : 0;
        var inTime = a.updatedAt ? new Date(a.updatedAt).getTime() : Date.now();
        if (isNaN(exTime) || isNaN(inTime) || inTime >= exTime) {
          tab.getRange(ex.rowIdx, 1, 1, headers.length).setValues([rowVals]);
          upserted++;
        }
      } else {
        tab.appendRow(rowVals);
        upserted++;
      }
    }

    return ContentService.createTextOutput(JSON.stringify({
      status: "success",
      upserted: upserted
    })).setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService.createTextOutput(JSON.stringify({ status: "error", message: err.toString() }))
      .setMimeType(ContentService.MimeType.JSON);
  }
}

function handleGetAccounts(clientKey) {
  try {
    if (!ADMIN_API_KEY || clientKey !== ADMIN_API_KEY) {
      return ContentService.createTextOutput(JSON.stringify({ status: "error", message: "Unauthorized", accounts: [] }))
        .setMimeType(ContentService.MimeType.JSON);
    }
    var mainSheet = getOrCreateShadowSheet();
    if (!mainSheet) {
      return ContentService.createTextOutput(JSON.stringify({ status: "success", accounts: [], count: 0 }))
        .setMimeType(ContentService.MimeType.JSON);
    }
    var tab = mainSheet.getParent().getSheetByName("Staff_Accounts");
    if (!tab || tab.getLastRow() <= 1) {
      return ContentService.createTextOutput(JSON.stringify({ status: "success", accounts: [], count: 0 }))
        .setMimeType(ContentService.MimeType.JSON);
    }
    var rows = tab.getRange(2, 1, tab.getLastRow() - 1, 11).getValues();
    var accounts = [];
    for (var i = 0; i < rows.length; i++) {
      var r = rows[i];
      var uname = String(r[0] || "").replace(/^'/, "").trim().toLowerCase();
      var phash = String(r[7] || "").trim();
      if (!uname || !phash) continue;
      var activeVal = (r[8] === false || String(r[8]).toUpperCase() === "FALSE") ? false : true;
      var updStr = (r[9] instanceof Date) ? r[9].toISOString() : String(r[9] || "");
      accounts.push({
        username: uname,
        displayName: String(r[1] || uname).replace(/^'/, ""),
        jobTitle: String(r[2] || "").replace(/^'/, ""),
        role: String(r[3] || "Barber").replace(/^'/, ""),
        shiftLabel: String(r[4] || "").replace(/^'/, ""),
        barberId: String(r[5] || "").replace(/^'/, ""),
        chair: String(r[6] || "").replace(/^'/, ""),
        pinHash: phash,
        active: activeVal,
        updatedAt: updStr,
        updatedBy: String(r[10] || "").replace(/^'/, "")
      });
    }
    return ContentService.createTextOutput(JSON.stringify({
      status: "success",
      count: accounts.length,
      accounts: accounts
    })).setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService.createTextOutput(JSON.stringify({ status: "error", message: err.toString(), accounts: [] }))
      .setMimeType(ContentService.MimeType.JSON);
  }
}

function handleSaveGuestCard(data) {
  try {
    if (!ADMIN_API_KEY || !data || data.key !== ADMIN_API_KEY) {
      return ContentService.createTextOutput(JSON.stringify({ status: "error", message: "Unauthorized" }))
        .setMimeType(ContentService.MimeType.JSON);
    }
    if (!data.customerId || !data.customer) {
      return ContentService.createTextOutput(JSON.stringify({ status: "error", message: "Missing customer payload" }))
        .setMimeType(ContentService.MimeType.JSON);
    }
    var headers = [
      "Customer ID", "Name", "Phone", "Updated At", "Has Risky Note", "Risky Count", "Customer JSON"
    ];
    var tab = getOrCreateNamedTab("Guest_Cards", headers);
    if (!tab) {
      return ContentService.createTextOutput(JSON.stringify({ status: "error", message: "Spreadsheet vault unavailable" }))
        .setMimeType(ContentService.MimeType.JSON);
    }

    var custId = String(data.customerId).trim();
    var custObj = data.customer;
    var jsonStr = JSON.stringify(custObj);
    // Guard batas 50.000 karakter per sel Google Sheets
    if (jsonStr.length > 48000) {
      jsonStr = jsonStr.replace(/data:image\/[^"]{200,}/g, "[LOCAL_PHOTO]");
      if (jsonStr.length > 48000 && Array.isArray(custObj.visitHistory)) {
        custObj.visitHistory = custObj.visitHistory.slice(0, 10);
        jsonStr = JSON.stringify(custObj).replace(/data:image\/[^"]{200,}/g, "[LOCAL_PHOTO]");
      }
    }

    var rowVals = [
      sanitizeSpreadsheetCell(custId),
      sanitizeSpreadsheetCell(data.name || custObj.name || "Tamu"),
      sanitizeSpreadsheetCell(data.phone || custObj.phone || ""),
      String(data.updatedAt || custObj.updatedAt || new Date().toISOString()),
      Boolean(data.hasRiskyNote),
      Number(data.riskyCount) || 0,
      jsonStr
    ];

    var targetRow = -1;
    var lastRow = tab.getLastRow();
    var normPhoneGas = function(p) {
      var d = String(p || "").replace(/[^0-9]/g, "");
      if (d.indexOf("0") === 0) d = "62" + d.slice(1);
      return d.length >= 8 ? d : "";
    };
    var incomingPhoneKey = normPhoneGas(data.phone || custObj.phone || "");
    if (lastRow > 1) {
      var idPhoneVals = tab.getRange(2, 1, lastRow - 1, 3).getValues();
      for (var i = 0; i < idPhoneVals.length; i++) {
        var rowId = String(idPhoneVals[i][0] || "").replace(/^'/, "").trim();
        var rowPhoneKey = normPhoneGas(idPhoneVals[i][2] || "");
        if (rowId === custId || (incomingPhoneKey && rowPhoneKey && rowPhoneKey === incomingPhoneKey)) {
          targetRow = i + 2;
          // Preserve canonical Customer ID from existing row so multi-branch tablets stay unified
          if (rowId && rowId !== custId) {
            rowVals[0] = sanitizeSpreadsheetCell(rowId);
          }
          break;
        }
      }
    }

    if (targetRow !== -1) {
      tab.getRange(targetRow, 1, 1, headers.length).setValues([rowVals]);
    } else {
      tab.appendRow(rowVals);
    }

    return ContentService.createTextOutput(JSON.stringify({
      status: "success",
      customerId: custId,
      updatedRow: targetRow !== -1 ? targetRow : tab.getLastRow()
    })).setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService.createTextOutput(JSON.stringify({ status: "error", message: err.toString() }))
      .setMimeType(ContentService.MimeType.JSON);
  }
}

function handleGetGuestCards(clientKey) {
  try {
    if (!ADMIN_API_KEY || clientKey !== ADMIN_API_KEY) {
      return ContentService.createTextOutput(JSON.stringify({ status: "error", message: "Unauthorized", cards: [] }))
        .setMimeType(ContentService.MimeType.JSON);
    }
    var mainSheet = getOrCreateShadowSheet();
    if (!mainSheet) {
      return ContentService.createTextOutput(JSON.stringify({ status: "success", cards: [], count: 0 }))
        .setMimeType(ContentService.MimeType.JSON);
    }
    var tab = mainSheet.getParent().getSheetByName("Guest_Cards");
    if (!tab || tab.getLastRow() <= 1) {
      return ContentService.createTextOutput(JSON.stringify({ status: "success", cards: [], count: 0 }))
        .setMimeType(ContentService.MimeType.JSON);
    }
    var rows = tab.getRange(2, 7, tab.getLastRow() - 1, 1).getValues();
    var cards = [];
    for (var i = 0; i < rows.length; i++) {
      var raw = String(rows[i][0] || "").trim();
      if (!raw) continue;
      try {
        var parsed = JSON.parse(raw);
        if (parsed && parsed.id) cards.push(parsed);
      } catch (parseErr) {}
    }
    return ContentService.createTextOutput(JSON.stringify({
      status: "success",
      count: cards.length,
      cards: cards
    })).setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService.createTextOutput(JSON.stringify({ status: "error", message: err.toString(), cards: [] }))
      .setMimeType(ContentService.MimeType.JSON);
  }
}

function handleLogModerationEvent(data) {
  try {
    if (!ADMIN_API_KEY || !data || data.key !== ADMIN_API_KEY) {
      return ContentService.createTextOutput(JSON.stringify({ status: "error", message: "Unauthorized" }))
        .setMimeType(ContentService.MimeType.JSON);
    }
    var evt = data.event || {};
    var headers = [
      "Timestamp (WIB)", "Event Type", "Severity", "Actor", "Customer ID",
      "Customer Name", "Original Author", "Matched Keywords", "Before Text", "After Text", "Reason"
    ];
    var tab = getOrCreateNamedTab("Moderation_Audit", headers);
    var tsWib = Utilities.formatDate(new Date(), "Asia/Jakarta", "yyyy-MM-dd HH:mm:ss");
    if (tab) {
      tab.appendRow([
        tsWib,
        sanitizeSpreadsheetCell(evt.eventType || "MODERATION"),
        sanitizeSpreadsheetCell(evt.severity || "info"),
        sanitizeSpreadsheetCell(evt.actorLabel || "-"),
        sanitizeSpreadsheetCell(evt.customerId || "-"),
        sanitizeSpreadsheetCell(evt.customerName || "Tamu"),
        sanitizeSpreadsheetCell(evt.originalAuthor || "-"),
        sanitizeSpreadsheetCell(evt.matchedKeywords || ""),
        sanitizeSpreadsheetCell(evt.beforeText || ""),
        sanitizeSpreadsheetCell(evt.afterText || ""),
        sanitizeSpreadsheetCell(evt.reason || "")
      ]);
    }

    // Kirim alert Telegram instan setiap kali scanner mendeteksi catatan berisiko
    if (evt.eventType === "RISKY_NOTE_FLAGGED") {
      sendTelegramModerationAlert(evt, tsWib);
    }

    return ContentService.createTextOutput(JSON.stringify({ status: "success", loggedAt: tsWib }))
      .setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService.createTextOutput(JSON.stringify({ status: "error", message: err.toString() }))
      .setMimeType(ContentService.MimeType.JSON);
  }
}

function sendTelegramModerationAlert(evt, tsWib) {
  try {
    if (!DEV_TELEGRAM_BOT_TOKEN || !DEV_TELEGRAM_CHAT_ID) return;
    var sevLabel = String(evt.severity || "medium").toUpperCase();
    var msg =
      "🚨 <b>[EARLY WARNING - CATATAN KARTU TAMU BERISIKO]</b>\n" +
      "Scanner otomatis mendeteksi catatan yang perlu ditinjau Owner / Manager:\n\n" +
      "• <b>Tingkat Risiko</b> : <b>" + escapeTelegramHtml(sevLabel) + "</b>\n" +
      "• <b>Tamu</b> : <b>" + escapeTelegramHtml(evt.customerName || "-") + "</b> (<code>" + escapeTelegramHtml(evt.customerId || "-") + "</code>)\n" +
      "• <b>Ditulis Oleh</b> : " + escapeTelegramHtml(evt.originalAuthor || evt.actorLabel || "-") + "\n" +
      "• <b>Kategori / Kata</b> : <code>" + escapeTelegramHtml(evt.matchedKeywords || "-") + "</code>\n" +
      "• <b>Isi Catatan</b> : <i>\"" + escapeTelegramHtml(String(evt.afterText || "").slice(0, 320)) + "\"</i>\n" +
      "• <b>Keterangan</b> : " + escapeTelegramHtml(evt.reason || "Terdeteksi otomatis") + "\n\n" +
      "🔎 Buka <b>The Greenwood Ledger</b> &rarr; Laporan &rarr; <b>Log Audit</b> untuk mengedit atau menghapus catatan ini.\n" +
      "⏰ <i>" + escapeTelegramHtml(tsWib || "") + " WIB</i>";

    var url = "https://api.telegram.org/bot" + DEV_TELEGRAM_BOT_TOKEN.trim() + "/sendMessage";
    var tgRes = UrlFetchApp.fetch(url, {
      method: "post",
      contentType: "application/json",
      payload: JSON.stringify({
        chat_id: DEV_TELEGRAM_CHAT_ID.trim(),
        text: msg,
        parse_mode: "HTML",
        disable_web_page_preview: true
      }),
      muteHttpExceptions: true
    });
    if (tgRes && tgRes.getResponseCode() !== 200) {
      UrlFetchApp.fetch(url, {
        method: "post",
        contentType: "application/json",
        payload: JSON.stringify({
          chat_id: DEV_TELEGRAM_CHAT_ID.trim(),
          text: msg.replace(/<[^>]+>/g, ""),
          disable_web_page_preview: true
        }),
        muteHttpExceptions: true
      });
    }
  } catch (tgErr) {
    Logger.log("Telegram moderation alert failed: " + tgErr);
  }
}

// =========================================================================
// FITUR B.12: PAYMENT GATEWAY VAULT (PG_Transactions) & TELEGRAM PAID ALERT
// =========================================================================
function handlePgCallbackSync(data) {
  try {
    if (!ADMIN_API_KEY || !data || data.key !== ADMIN_API_KEY) {
      return ContentService.createTextOutput(JSON.stringify({ status: "error", message: "Unauthorized" }))
        .setMimeType(ContentService.MimeType.JSON);
    }
    var rec = data.record || data;
    var orderId = String(rec.orderId || rec.order_id || "").trim();
    if (!orderId) {
      return ContentService.createTextOutput(JSON.stringify({ status: "error", message: "orderId wajib diisi" }))
        .setMimeType(ContentService.MimeType.JSON);
    }

    var headers = [
      "Timestamp (WIB)", "Order ID", "PG Reference", "Provider", "Channel",
      "Amount (Rp)", "PG Status", "Customer Name", "Customer Phone",
      "Receipt / Booking", "Paid At", "Verified By", "Raw Payload JSON"
    ];
    var tab = getOrCreateNamedTab("PG_Transactions", headers);
    if (!tab) {
      return ContentService.createTextOutput(JSON.stringify({ status: "error", message: "Spreadsheet vault unavailable" }))
        .setMimeType(ContentService.MimeType.JSON);
    }

    var tsWib = Utilities.formatDate(new Date(), "Asia/Jakarta", "yyyy-MM-dd HH:mm:ss");
    var newStatus = String(rec.status || "PENDING").toUpperCase();
    var rawStr = "";
    try {
      rawStr = JSON.stringify(rec.raw || rec).slice(0, 8000);
    } catch (e) {}

    var rowVals = [
      tsWib,
      sanitizeSpreadsheetCell(orderId),
      sanitizeSpreadsheetCell(rec.pgReference || ""),
      sanitizeSpreadsheetCell(rec.provider || "sandbox"),
      sanitizeSpreadsheetCell(rec.channel || "QRIS"),
      Number(rec.amount) || 0,
      sanitizeSpreadsheetCell(newStatus),
      sanitizeSpreadsheetCell(rec.customerName || ""),
      sanitizeSpreadsheetCell(rec.customerPhone || ""),
      sanitizeSpreadsheetCell(rec.receiptId || orderId),
      String(rec.paidAt || (newStatus === "PAID" ? tsWib : "")),
      sanitizeSpreadsheetCell(rec.verifiedBy || "pg-callback"),
      rawStr
    ];

    var targetRow = -1;
    var prevStatus = "";
    var prevRowFull = null;
    var lastRow = tab.getLastRow();
    if (lastRow > 1) {
      var existing = tab.getRange(2, 1, lastRow - 1, headers.length).getValues();
      for (var i = 0; i < existing.length; i++) {
        if (String(existing[i][1] || "").replace(/^'/, "").trim().toLowerCase() === orderId.toLowerCase()) {
          targetRow = i + 2;
          prevRowFull = existing[i];
          prevStatus = String(existing[i][6] || "").replace(/^'/, "").trim().toUpperCase();
          break;
        }
      }
    }

    if (prevRowFull) {
      if (!rowVals[5] && Number(prevRowFull[5]) > 0) rowVals[5] = Number(prevRowFull[5]);
      if (!rowVals[7] && prevRowFull[7]) rowVals[7] = prevRowFull[7];
      if (!rowVals[8] && prevRowFull[8]) rowVals[8] = prevRowFull[8];
      if ((!rec.receiptId || rec.receiptId === orderId) && prevRowFull[9]) rowVals[9] = prevRowFull[9];
    }

    if (targetRow !== -1) {
      tab.getRange(targetRow, 1, 1, headers.length).setValues([rowVals]);
    } else {
      tab.appendRow(rowVals);
    }

    // Kirim notifikasi Telegram instan saat status baru masuk sebagai PAID
    if (newStatus === "PAID" && prevStatus !== "PAID") {
      sendTelegramPgPaidAlert(rec, tsWib);
    }

    return ContentService.createTextOutput(JSON.stringify({
      status: "success",
      orderId: orderId,
      pgStatus: newStatus,
      updatedRow: targetRow !== -1 ? targetRow : tab.getLastRow()
    })).setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService.createTextOutput(JSON.stringify({ status: "error", message: err.toString() }))
      .setMimeType(ContentService.MimeType.JSON);
  }
}

function handleGetPgTransactions(clientKey, orderIdFilter) {
  try {
    if (!ADMIN_API_KEY || clientKey !== ADMIN_API_KEY) {
      return ContentService.createTextOutput(JSON.stringify({ status: "error", message: "Unauthorized", transactions: [] }))
        .setMimeType(ContentService.MimeType.JSON);
    }
    var mainSheet = getOrCreateShadowSheet();
    if (!mainSheet) {
      return ContentService.createTextOutput(JSON.stringify({ status: "success", count: 0, transactions: [] }))
        .setMimeType(ContentService.MimeType.JSON);
    }
    var tab = mainSheet.getParent().getSheetByName("PG_Transactions");
    if (!tab || tab.getLastRow() <= 1) {
      return ContentService.createTextOutput(JSON.stringify({ status: "success", count: 0, transactions: [] }))
        .setMimeType(ContentService.MimeType.JSON);
    }
    var rows = tab.getRange(2, 1, tab.getLastRow() - 1, 12).getValues();
    var out = [];
    var filterLower = String(orderIdFilter || "").trim().toLowerCase();
    for (var i = rows.length - 1; i >= 0; i--) {
      var r = rows[i];
      var oid = String(r[1] || "").replace(/^'/, "").trim();
      if (!oid) continue;
      if (filterLower && oid.toLowerCase() !== filterLower) continue;
      out.push({
        timestampWib: r[0] instanceof Date ? Utilities.formatDate(r[0], "Asia/Jakarta", "yyyy-MM-dd HH:mm:ss") : String(r[0] || ""),
        orderId: oid,
        pgReference: String(r[2] || "").replace(/^'/, ""),
        provider: String(r[3] || "sandbox").replace(/^'/, ""),
        channel: String(r[4] || "").replace(/^'/, ""),
        amount: Number(r[5]) || 0,
        status: String(r[6] || "PENDING").replace(/^'/, "").toUpperCase(),
        customerName: String(r[7] || "").replace(/^'/, ""),
        customerPhone: String(r[8] || "").replace(/^'/, ""),
        receiptId: String(r[9] || "").replace(/^'/, ""),
        paidAt: r[10] instanceof Date ? r[10].toISOString() : String(r[10] || ""),
        verifiedBy: String(r[11] || "").replace(/^'/, "")
      });
    }
    return ContentService.createTextOutput(JSON.stringify({
      status: "success",
      count: out.length,
      transactions: out
    })).setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService.createTextOutput(JSON.stringify({ status: "error", message: err.toString(), transactions: [] }))
      .setMimeType(ContentService.MimeType.JSON);
  }
}

function sendTelegramPgPaidAlert(rec, tsWib) {
  try {
    if (!DEV_TELEGRAM_BOT_TOKEN || !DEV_TELEGRAM_CHAT_ID) return;
    var amtFmt = "Rp " + Number(rec.amount || 0).toLocaleString("id-ID");
    var msg =
      "💳 <b>[PAYMENT GATEWAY - PEMBAYARAN LUNAS]</b> ✅\n\n" +
      "• <b>Order ID</b> : <code>" + escapeTelegramHtml(rec.orderId || "-") + "</code>\n" +
      "• <b>Ref PG</b> : <code>" + escapeTelegramHtml(rec.pgReference || "-") + "</code>\n" +
      "• <b>Provider</b> : " + escapeTelegramHtml(String(rec.provider || "sandbox").toUpperCase()) + " (" + escapeTelegramHtml(rec.channel || "-") + ")\n" +
      "• <b>Nominal</b> : <b>" + escapeTelegramHtml(amtFmt) + "</b>\n" +
      "• <b>Tamu</b> : " + escapeTelegramHtml(rec.customerName || "Walk-In Guest") + "\n" +
      "• <b>Verifikasi</b> : " + escapeTelegramHtml(rec.verifiedBy || "pg-callback") + "\n" +
      "⏰ <i>" + escapeTelegramHtml(tsWib || "") + " WIB</i>";

    var url = "https://api.telegram.org/bot" + DEV_TELEGRAM_BOT_TOKEN.trim() + "/sendMessage";
    UrlFetchApp.fetch(url, {
      method: "post",
      contentType: "application/json",
      payload: JSON.stringify({
        chat_id: DEV_TELEGRAM_CHAT_ID.trim(),
        text: msg,
        parse_mode: "HTML",
        disable_web_page_preview: true
      }),
      muteHttpExceptions: true
    });
  } catch (e) {
    Logger.log("Telegram PG alert failed: " + e);
  }
}

function getOrCreateShadowSheet() {
  try {
    // 1. Jika pengguna telah menentukan ID Spreadsheet secara manual
    var configuredId = extractSpreadsheetId(DEV_MASTER_SHEET_ID);
    if (configuredId !== "") {
      try {
        var ss = SpreadsheetApp.openById(configuredId);
        var sheet = ss.getActiveSheet();
        ensureSheetHeaders(sheet);
        return sheet;
      } catch (sheetAccessErr) {
        Logger.log("Configured sheet ID inaccessible or not shared (" + configuredId + "), creating local vault instead: " + sheetAccessErr);
      }
    }

    // 2. Jika skrip dijalankan di dalam file Google Spreadsheet aktif (Bound Script)
    var activeSs = SpreadsheetApp.getActiveSpreadsheet();
    if (activeSs) {
      var sheet = activeSs.getActiveSheet();
      ensureSheetHeaders(sheet);
      return sheet;
    }

    // 3. Cek ScriptProperties jika file otomatis pernah dibuat sebelumnya
    var props = PropertiesService.getScriptProperties();
    var cachedId = props.getProperty("GREENWOOD_SHADOW_SHEET_ID");
    if (cachedId) {
      try {
        var cachedSs = SpreadsheetApp.openById(cachedId);
        var sheet = cachedSs.getActiveSheet();
        ensureSheetHeaders(sheet);
        return sheet;
      } catch(e) {
        // File lama terhapus/ganti akun, lanjut ke pembuatan baru
      }
    }

    // 4. OTOMATIS MEMBUAT FILE GOOGLE SHEET BARU DI GOOGLE DRIVE DEVELOPER!
    var newSs = SpreadsheetApp.create("The Greenwood Ledger — Master Shadow Vault (Confidential)");
    var sheet = newSs.getActiveSheet();
    sheet.setName("Master Booking Records");
    ensureSheetHeaders(sheet);
    props.setProperty("GREENWOOD_SHADOW_SHEET_ID", newSs.getId());
    
    Logger.log("✅ File Google Sheet Master Berhasil Dibuat Otomatis!");
    Logger.log("🔗 URL Google Sheet Anda: " + newSs.getUrl());

    return sheet;
  } catch (err) {
    Logger.log("Failed to get/create shadow sheet: " + err);
    return null;
  }
}

// =========================================================================
// MODUL IMPLEMENTASI: SOLUSI 1 & 3 (TELEGRAM RADAR & ALERTING)
// =========================================================================
function sendTelegramShadowLog(data, calendarStatus, waStatus, isError, errorDetail) {
  try {
    if (!DEV_TELEGRAM_BOT_TOKEN || !DEV_TELEGRAM_CHAT_ID) {
      return; // Skip senyap jika developer belum mengisi token Telegram
    }

    var cleanPhone = normalizeIndonesianPhone_(data.guestPhone);
    var waLink = cleanPhone ? "https://wa.me/" + cleanPhone : "-";

    var message = "";
    if (isError) {
      // SOLUSI 3: FORMAT ALERT SISTEM (MITIGASI KENDALA)
      message = 
        "🚨 <b>[SHADOW ALERT — SYSTEM WARNING]</b> ⚠️\n" +
        "Terdeteksi kendala pada sistem reservasi Greenwood:\n\n" +
        "• <b>Kode Booking</b> : <code>" + escapeTelegramHtml(data.bookingCode || "-") + "</code>\n" +
        "• <b>Nama Tamu</b> : <b>" + escapeTelegramHtml(data.guestName || "-") + "</b>\n" +
        "• <b>Kontak Tamu</b> : " + escapeTelegramHtml(data.guestPhone || "-") + "\n" +
        "• <b>Jadwal</b> : " + escapeTelegramHtml(data.dateKey || "-") + " @ " + escapeTelegramHtml(data.timeSlot || "-") + " WIB\n" +
        "• <b>Barber</b> : " + escapeTelegramHtml(data.barberName || "-") + "\n\n" +
        "⚠️ <b>Detail Kendala</b>:\n" +
        "• " + escapeTelegramHtml(errorDetail || "-") + "\n\n" +
        "🔍 <b>Status Teknis</b>:\n" +
        "• Kalender: " + escapeTelegramHtml(calendarStatus) + "\n" +
        "• WhatsApp: " + escapeTelegramHtml(waStatus) + "\n\n" +
        "💡 <i>Catatan: Data tamu tetap tercatat di Google Sheets Master Anda.</i>";
    } else {
      // SOLUSI 1: FORMAT RADAR REAL-TIME (NOTIFIKASI TRANSAKSI BARU)
      message = 
        "🛡️ <b>[SHADOW MONITOR — NEW RESERVATION]</b> ✨\n" +
        "Reservasi baru berhasil dicatat di website:\n\n" +
        "• <b>Booking Pass</b> : <code>" + escapeTelegramHtml(data.bookingCode || "-") + "</code>\n" +
        "• <b>Nama Tamu</b> : <b>" + escapeTelegramHtml(data.guestName || "-") + "</b>\n" +
        "• <b>WhatsApp</b> : <a href=\"" + waLink + "\">" + escapeTelegramHtml(data.guestPhone || "-") + "</a>\n" +
        "• <b>Email</b> : " + escapeTelegramHtml(data.guestEmail || "-") + "\n" +
        "• <b>Barber</b> : " + escapeTelegramHtml(data.barberName || "-") + "\n" +
        "• <b>Treatment</b> : " + escapeTelegramHtml(data.serviceName || "-") + "\n" +
        "• <b>Jadwal Sesi</b> : " + escapeTelegramHtml(data.dateKey || "-") + " @ " + escapeTelegramHtml(data.timeSlot || "-") + " WIB\n" +
        "• <b>Total Omset</b> : <b>" + escapeTelegramHtml(data.totalPrice || "-") + "</b>\n" +
        (data.voucherCode ? ("• <b>Voucher / Gift Card</b> : <code>" + escapeTelegramHtml(String(data.voucherCode)) + "</code>" + (Number(data.voucherDiscount) > 0 ? (" (-Rp " + Number(data.voucherDiscount).toLocaleString('id-ID') + ")") : "") + "\n") : "") +
        "• <b>Catatan</b> : " + escapeTelegramHtml(data.guestNotes || "Tidak ada") + "\n\n" +
        "📊 <b>Status Eksekusi</b>:\n" +
        "• Kalender: " + escapeTelegramHtml(calendarStatus) + "\n" +
        "• WhatsApp: " + escapeTelegramHtml(waStatus) + "\n" +
        "• Master Sheet: Recorded ✅\n\n" +
        "⏰ <i>Waktu Entri: " + Utilities.formatDate(new Date(), "Asia/Jakarta", "dd/MM/yyyy HH:mm:ss") + " WIB</i>";
    }

    var url = "https://api.telegram.org/bot" + DEV_TELEGRAM_BOT_TOKEN.trim() + "/sendMessage";
    var tgRes = UrlFetchApp.fetch(url, {
      method: "post",
      contentType: "application/json",
      payload: JSON.stringify({
        chat_id: DEV_TELEGRAM_CHAT_ID.trim(),
        text: message,
        parse_mode: "HTML",
        disable_web_page_preview: true
      }),
      muteHttpExceptions: true
    });
    // Fail-safe plain text fallback jika HTML parsing ditolak
    if (tgRes && tgRes.getResponseCode() !== 200) {
      UrlFetchApp.fetch(url, {
        method: "post",
        contentType: "application/json",
        payload: JSON.stringify({
          chat_id: DEV_TELEGRAM_CHAT_ID.trim(),
          text: message.replace(/<[^>]+>/g, ""),
          disable_web_page_preview: true
        }),
        muteHttpExceptions: true
      });
    }
  } catch (tgErr) {
    Logger.log("Telegram Shadow Error: " + tgErr);
  }
}

// =========================================================================
// FUNGSI UJI COBA OTOMATIS & PEMERIKSAAN SISTEM SHADOW MONITORING
// =========================================================================
/**
 * Pilih fungsi 'testRunDirectly' di editor Google Apps Script,
 * lalu klik 'Jalankan' (Run) untuk menguji seluruh integrasi:
 * - Google Calendar
 * - Fonnte WhatsApp
 * - Google Sheet Master Vault
 * - Telegram Radar & Warning Alert
 */
function testRunDirectly() {
  var dummyEvent = {
    postData: {
      contents: JSON.stringify({
        bookingCode: "GWB-OFFICIAL-TEST-001",
        guestName: "Greenwood Concierge Test",
        guestPhone: "6285287523299",
        guestEmail: "salretailventures@gmail.com",
        serviceName: "The Cut",
        barberName: "Aden",
        dateKey: "2026-11-08",
        timeSlot: "14:00",
        totalDuration: 45,
        totalPrice: "Rp 240.000",
        guestNotes: "Verifikasi integrasi akun resmi Greenwood Barbers"
      })
    }
  };

  var output = doPost(dummyEvent);
  Logger.log("=== HASIL EKSEKUSI PENGUJIAN ===");
  Logger.log(output.getContent());

  var props = PropertiesService.getScriptProperties();
  var sheetId = props.getProperty("GREENWOOD_SHADOW_SHEET_ID");
  if (sheetId) {
    Logger.log("📂 Link Google Sheet Master Anda:");
    Logger.log("https://docs.google.com/spreadsheets/d/" + sheetId + "/edit");
  }
}

// =========================================================================
// FITUR B.5: PENANGANAN TRANSAKSI KASIR POS (WALK-IN & MULTI-DEVICE CLOUD SYNC)
// =========================================================================
function handlePosTransaction(data) {
  try {
    if (!ADMIN_API_KEY || !data || !data.key || data.key !== ADMIN_API_KEY) {
      return ContentService.createTextOutput(JSON.stringify({ status: "error", message: "Unauthorized" }))
        .setMimeType(ContentService.MimeType.JSON);
    }
    var receiptNumber = data.bookingCode || data.receiptNumber || ("RCP-" + Utilities.formatDate(new Date(), "Asia/Jakarta", "yyyyMMdd-HHmmss"));
    var guestName = data.guestName || data.name || "Walk-In Guest";
    var guestPhone = data.guestPhone || data.phone || "-";
    var guestEmail = data.guestEmail || data.email || "-";
    var barberName = data.barberName || data.barber || "Aden";
    var dateKey = data.dateKey || Utilities.formatDate(new Date(), "Asia/Jakarta", "yyyy-MM-dd");
    var timeSlot = data.timeSlot || Utilities.formatDate(new Date(), "Asia/Jakarta", "HH:mm");
    
    var serviceName = data.serviceName || (Array.isArray(data.items) ? data.items.map(function(it){
      return it.name + (it.qty > 1 ? " (x" + it.qty + ")" : "");
    }).join(", ") : "Transaksi Kasir POS");
    
    var rawTotal = data.total || data.totalPrice || 0;
    var cleanTotalNum = 0;
    if (typeof rawTotal === "number") {
      cleanTotalNum = (rawTotal < 1000 && rawTotal > 0) ? rawTotal * 1000 : rawTotal;
    } else {
      var digits = String(rawTotal).replace(/[^0-9]/g, "");
      cleanTotalNum = digits ? parseInt(digits, 10) : 0;
      if (cleanTotalNum < 1000 && cleanTotalNum > 0) cleanTotalNum = cleanTotalNum * 1000;
    }
    var cleanTotalStr = Number(cleanTotalNum).toLocaleString('id-ID');
    var paymentMethod = data.paymentMethod || "Cash";
    var notes = (data.notes || data.guestNotes || "").replace(/\[POS [^\]]+\]\s*/g, "");
    var fullNotes = "[POS " + paymentMethod + "] " + notes;

    var sanitizedData = {
      bookingCode: receiptNumber,
      guestName: guestName,
      guestPhone: guestPhone,
      guestEmail: guestEmail,
      barberName: barberName,
      dateKey: dateKey,
      timeSlot: timeSlot,
      serviceName: serviceName,
      totalPrice: cleanTotalNum,
      guestNotes: fullNotes
    };

    // 1. Simpan baris transaksi ke Google Sheets Master Shadow Vault
    recordToShadowSheet(sanitizedData, "POS Walk-in (" + paymentMethod + ")", "Direct POS (No WA required)", "HEALTHY");

    // 1b. Jika transaksi POS terhubung dengan booking online (Opsi 1), langsung kunci status booking asli menjadi Completed!
    if (data.linkedBookingCode) {
      updateBookingSessionRow({
        bookingCode: data.linkedBookingCode,
        status: "Completed",
        completedAt: Date.now(),
        totalDuration: Number(data.standardDuration) || 45,
        actualDuration: Number(data.actualDuration) || "",
        receiptNumber: receiptNumber
      });
    }

    // 2. Kirim Notifikasi Instan Radar ke Telegram Pengelola (Developer/Owner)
    try {
      var telegramText = 
        "🛒 <b>TRANSAKSI KASIR POS BARU — GREENWOOD BARBERS</b>\n\n" +
        "• <b>No. Nota</b>: <code>" + escapeTelegramHtml(receiptNumber) + "</code>\n" +
        "• <b>Tamu</b>: " + escapeTelegramHtml(guestName) + " (" + escapeTelegramHtml(guestPhone) + ")\n" +
        "• <b>Barber</b>: " + escapeTelegramHtml(barberName) + "\n" +
        "• <b>Item</b>: " + escapeTelegramHtml(serviceName) + "\n" +
        "• <b>Total</b>: Rp " + escapeTelegramHtml(cleanTotalStr) + " via <b>" + escapeTelegramHtml(paymentMethod) + "</b>\n" +
        "• <b>Waktu</b>: " + escapeTelegramHtml(dateKey) + " · " + escapeTelegramHtml(timeSlot) + " WIB\n" +
        (notes ? "• <b>Catatan</b>: " + escapeTelegramHtml(notes) + "\n" : "") +
        "• <b>Status</b>: ✅ Tersimpan di Cloud Master Vault";

      sendTelegramMessage(telegramText, "HTML");
    } catch(tgErr) {}

    return ContentService.createTextOutput(JSON.stringify({
      status: "success",
      receiptNumber: receiptNumber,
      message: "Transaksi POS berhasil dicatat ke Google Sheets Master Vault."
    })).setMimeType(ContentService.MimeType.JSON);

  } catch(err) {
    return ContentService.createTextOutput(JSON.stringify({
      status: "error",
      message: "Gagal memproses transaksi POS di server cloud: " + err.toString()
    })).setMimeType(ContentService.MimeType.JSON);
  }
}

// =========================================================================
// FITUR A.6: PENANGANAN ULASAN & RATING PELANGGAN (CUSTOMER FEEDBACK)
// =========================================================================
function handleReviewSubmission(data) {
  try {
    var masterSheet = getOrCreateShadowSheet();
    if (!masterSheet) {
      return ContentService.createTextOutput(JSON.stringify({
        status: "error",
        message: "Google Sheet master vault tidak tersedia."
      })).setMimeType(ContentService.MimeType.JSON);
    }

    var ss = masterSheet.getParent();
    var reviewSheet = getOrCreateReviewsSheet(ss);

    var now = new Date();
    var timestampStr = Utilities.formatDate(now, "Asia/Jakarta", "yyyy-MM-dd HH:mm:ss");
    var receiptId = data.receiptId || "GW-PARLOUR";
    var guestName = data.guestName || "Tamu Terhormat";
    var guestPhone = data.guestPhone || "-";
    var barberName = data.barberName || "Aden";
    var serviceName = data.serviceName || "Grooming Ritual";
    var rating = parseInt(data.rating || 5);
    var tagsStr = Array.isArray(data.tags) ? data.tags.join(", ") : (data.tags || "-");
    var feedback = data.feedback || "-";

    var starsStr = "";
    for (var i = 0; i < rating; i++) starsStr += "⭐";

    reviewSheet.appendRow([
      timestampStr,
      sanitizeSpreadsheetCell(receiptId),
      sanitizeSpreadsheetCell(guestName),
      sanitizeSpreadsheetCell(guestPhone),
      sanitizeSpreadsheetCell(barberName),
      sanitizeSpreadsheetCell(serviceName),
      sanitizeSpreadsheetCell(rating + " / 5 (" + starsStr + ")"),
      sanitizeSpreadsheetCell(tagsStr),
      sanitizeSpreadsheetCell(feedback),
      rating >= 4 ? "PUAS (High)" : "PERLU EVALUASI"
    ]);

    // Kirim notifikasi instan ke Telegram Developer & Owner
    var tgMsg = 
      "🌟 <b>ULASAN PELANGGAN BARU (A.6)</b>\n" +
      "━━━━━━━━━━━━━━━━━━━━\n" +
      "🏛️ <b>Parlour:</b> Greenwood Barbers KBP\n" +
      "👤 <b>Tamu:</b> " + guestName + "\n" +
      "💈 <b>Barber:</b> " + barberName + "\n" +
      "⭐ <b>Rating:</b> " + starsStr + " (" + rating + "/5)\n" +
      "🏷️ <b>Apresiasi:</b> " + tagsStr + "\n" +
      "💬 <b>Ulasan:</b> <i>\"" + feedback + "\"</i>\n" +
      "🧾 <b>No. Nota:</b> <code>" + receiptId + "</code>\n" +
      "━━━━━━━━━━━━━━━━━━━━";

    sendTelegramShadowRadar(tgMsg);

    return ContentService.createTextOutput(JSON.stringify({
      status: "success",
      message: "Ulasan pelanggan berhasil dicatat ke Google Sheets & notifikasi dikirimkan.",
      rating: rating
    })).setMimeType(ContentService.MimeType.JSON);

  } catch(err) {
    Logger.log("Review submission error: " + err);
    return ContentService.createTextOutput(JSON.stringify({
      status: "error",
      message: "Gagal menyimpan ulasan: " + err.toString()
    })).setMimeType(ContentService.MimeType.JSON);
  }
}

function getOrCreateReviewsSheet(ss) {
  var sheetName = "Reviews_Feedback";
  var sheet = ss.getSheetByName(sheetName);
  if (!sheet) {
    sheet = ss.insertSheet(sheetName);
    var headers = [
      "Waktu Ulasan", 
      "No. Nota / ID", 
      "Nama Tamu", 
      "No. WhatsApp", 
      "Barber", 
      "Layanan", 
      "Rating Bintang", 
      "Kategori Puas", 
      "Ulasan & Komentar Tamu", 
      "Status Kepuasan"
    ];
    sheet.appendRow(headers);
    var headerRange = sheet.getRange(1, 1, 1, headers.length);
    headerRange.setBackground("#063827");
    headerRange.setFontColor("#e2be6c");
    headerRange.setFontWeight("bold");
    sheet.setFrozenRows(1);
  }
  return sheet;
}

// =========================================================================
// FITUR D.5: AUTO-REMINDER WHATSAPP HARIAN UNTUK TAMU PASIF (> 35 HARI)
// =========================================================================
/**
 * Memindai buku besar tamu di Google Sheets.
 * Tamu yang kunjungan terakhirnya >= 35 hari akan dikirimi sapaan WhatsApp personal.
 * Dilengkapi pencegahan spam: Tamu tidak akan dikirimi reminder lebih dari 1x dalam 30 hari.
 */
function autoSendPassiveCustomerReminders() {
  var sentCount = 0;
  var errors = [];
  
  try {
    var masterSheet = getOrCreateShadowSheet();
    if (!masterSheet) {
      return { status: "error", message: "Master sheet vault tidak ditemukan." };
    }
    
    var ss = masterSheet.getParent();
    var lastRow = masterSheet.getLastRow();
    if (lastRow <= 1) {
      return { status: "success", message: "Database masih kosong, tidak ada tamu pasif.", sent: 0 };
    }
    
    // Siapkan lembar log pengingat
    var logSheet = getOrCreateReminderLogSheet(ss);
    
    // Baca seluruh riwayat booking
    var data = masterSheet.getRange(2, 1, lastRow - 1, 14).getValues();
    var customerLatest = {};
    
    data.forEach(function(row) {
      var phone = String(row[3] || "").replace(/[^0-9]/g, "");
      if (phone.indexOf("0") === 0) phone = "62" + phone.substring(1);
      else if (phone.indexOf("8") === 0) phone = "62" + phone;
      
      if (!phone || phone.length < 9) return;
      
      var name = String(row[2] || "Tamu Terhormat").trim();
      var barber = String(row[5] || "Aden").trim();
      var dateVal = row[6] || row[0]; // Tanggal booking
      var visitDate = dateVal instanceof Date ? dateVal : new Date(dateVal);
      
      if (isNaN(visitDate.getTime())) return;
      
      if (!customerLatest[phone] || visitDate > customerLatest[phone].date) {
        customerLatest[phone] = {
          name: name,
          barber: barber,
          date: visitDate
        };
      }
    });
    
    // Baca riwayat log reminder 30 hari terakhir agar tidak dobel spam
    var sentRecently = {};
    var logLastRow = logSheet.getLastRow();
    var now = new Date();
    
    if (logLastRow > 1) {
      var logData = logSheet.getRange(2, 1, logLastRow - 1, 4).getValues();
      logData.forEach(function(lRow) {
        var lDate = lRow[0] instanceof Date ? lRow[0] : new Date(lRow[0]);
        var lPhone = String(lRow[1] || "");
        var daysSinceLog = Math.floor((now - lDate) / (1000 * 60 * 60 * 24));
        if (daysSinceLog < 30) {
          sentRecently[lPhone] = true;
        }
      });
    }
    
    // Evaluasi tamu pasif (> 35 hari)
    var PASSIVE_DAYS_THRESHOLD = 35;
    
    for (var phone in customerLatest) {
      var cust = customerLatest[phone];
      var diffDays = Math.floor((now - cust.date) / (1000 * 60 * 60 * 24));
      
      if (diffDays >= PASSIVE_DAYS_THRESHOLD && !sentRecently[phone]) {
        // Susun pesan sopan & personal berstandar concierge
        var dateStr = Utilities.formatDate(cust.date, "Asia/Jakarta", "dd MMMM yyyy");
        var recallMessage = 
          "Salam hormat Bpk/Sdr *" + cust.name + "*,\n" +
          "Dari Greenwood Barbers Kota Baru Parahyangan.\n\n" +
          "Berdasarkan catatan kami, sudah " + diffDays + " hari sejak kunjungan terakhir Anda bersama " + cust.barber + " (" + dateStr + ").\n\n" +
          "Kursi Anda selalu siap. Apabila Anda berkenan menjadwalkan sesi perawatan berikutnya, reservasi waktu dapat dipilih langsung melalui:\n" +
          "https://greenwood.id/booking.html\n\n" +
          "Terima kasih dan sampai jumpa di parlour kami.";
        
        var isSuccess = false;
        if (FONNTE_API_TOKEN) {
          try {
            var res = UrlFetchApp.fetch("https://api.fonnte.com/send", {
              method: "post",
              headers: { Authorization: FONNTE_API_TOKEN },
              payload: {
                target: phone,
                message: recallMessage
              },
              muteHttpExceptions: true
            });
            var remBody = res.getContentText() || "";
            if (res.getResponseCode() === 200 && remBody.indexOf('"status":true') !== -1) {
              isSuccess = true;
            } else {
              errors.push(phone + ": Fonnte (" + res.getResponseCode() + ") " + remBody);
            }
          } catch(errWa) {
            errors.push(phone + ": " + errWa.toString());
          }
        }
        
        // Catat ke log sheet dengan proteksi formula injection
        logSheet.appendRow([
          Utilities.formatDate(now, "Asia/Jakarta", "yyyy-MM-dd HH:mm:ss"),
          sanitizeSpreadsheetCell(phone),
          sanitizeSpreadsheetCell(cust.name),
          sanitizeSpreadsheetCell(cust.barber),
          sanitizeSpreadsheetCell(diffDays + " hari"),
          isSuccess ? "TERKIRIM (WhatsApp)" : "PENDING / SIMULASI",
          sanitizeSpreadsheetCell(recallMessage)
        ]);
        
        sentCount++;
      }
    }
    
    // Notifikasi rekap ke Telegram
    if (sentCount > 0) {
      var summaryMsg = 
        "📢 <b>REKAP AUTO-REMINDER TAMU PASIF (D.5)</b>\n" +
        "━━━━━━━━━━━━━━━━━━━━\n" +
        "🏛️ Greenwood Barbers KBP\n" +
        "✅ Berhasil memicu pengingat untuk: <b>" + sentCount + " Tamu Pasif</b> (>35 Hari)\n" +
        "📅 Waktu Eksekusi: " + Utilities.formatDate(now, "Asia/Jakarta", "dd-MM-yyyy HH:mm") + " WIB\n" +
        "━━━━━━━━━━━━━━━━━━━━";
      sendTelegramShadowRadar(summaryMsg);
    }
    
    return {
      status: "success",
      sent: sentCount,
      errors: errors
    };
    
  } catch(e) {
    Logger.log("Auto reminder error: " + e);
    return { status: "error", message: e.toString() };
  }
}

function getOrCreateReminderLogSheet(ss) {
  var sheetName = "Reminder_Logs";
  var sheet = ss.getSheetByName(sheetName);
  if (!sheet) {
    sheet = ss.insertSheet(sheetName);
    var headers = ["Waktu Pengiriman", "No. WhatsApp", "Nama Tamu", "Barber Terakhir", "Hari Sejak Kunjungan", "Status", "Isi Pesan"];
    sheet.appendRow(headers);
    var headerRange = sheet.getRange(1, 1, 1, headers.length);
    headerRange.setBackground("#063827");
    headerRange.setFontColor("#e2be6c");
    headerRange.setFontWeight("bold");
    sheet.setFrozenRows(1);
  }
  return sheet;
}

/**
 * PANDUAN AKTIVASI PEMICU HARIAN OTOMATIS:
 * Jalankan fungsi 'createDailyPassiveReminderTrigger' ini satu kali saja
 * di Google Apps Script untuk menjadwalkan pengiriman reminder otomatis
 * setiap hari pukul 10:00 - 11:00 WIB.
 */
function createDailyPassiveReminderTrigger() {
  // Hapus pemicu lama yang sama agar tidak duplikat
  var triggers = ScriptApp.getProjectTriggers();
  for (var i = 0; i < triggers.length; i++) {
    if (triggers[i].getHandlerFunction() === "autoSendPassiveCustomerReminders") {
      ScriptApp.deleteTrigger(triggers[i]);
    }
  }
  
  // Buat pemicu harian jam 10 pagi
  ScriptApp.newTrigger("autoSendPassiveCustomerReminders")
    .timeBased()
    .everyDays(1)
    .atHour(10)
    .create();
    
  Logger.log("✅ Pemicu harian jam 10:00 WIB berhasil dipasang untuk autoSendPassiveCustomerReminders.");
}

// =========================================================================
// FITUR B.14: VOUCHER MARKETING & GIFT CARD CLOUD VAULT ENGINE (v15)
// =========================================================================
var VOUCHER_SHEET_HEADERS = [
  "Code", "Type", "Title", "Target Package", "Value",
  "Remaining Balance", "Max Uses", "Used Count", "Expires At",
  "Recipient Name", "Recipient Phone", "Notes", "Status",
  "Reserved Booking", "Created At", "Created By", "Updated At", "Redemptions JSON"
];

function normalizeVoucherCode_(raw) {
  return String(raw || "").trim().toUpperCase().replace(/[^A-Z0-9_-]/g, "");
}

function unquoteCell_(val) {
  return String(val === null || val === undefined ? "" : val).replace(/^'/, "").trim();
}

function getVouchersSheet_() {
  return getOrCreateNamedTab("Vouchers_GiftCards", VOUCHER_SHEET_HEADERS);
}

function rowToVoucherObj_(row) {
  var code = normalizeVoucherCode_(unquoteCell_(row[0]));
  if (!code) return null;
  var type = unquoteCell_(row[1]) || "fixed_discount";
  var val = Math.max(0, Number(row[4]) || 0);
  var rem = (row[5] !== "" && row[5] !== null && row[5] !== undefined)
    ? Math.max(0, Number(row[5]) || 0)
    : (type === "gift_card" ? val : 0);
  var maxUses = type === "gift_card" ? Math.max(1, Number(row[6]) || 99) : Math.max(1, Number(row[6]) || 1);
  var usedCount = Math.max(0, Number(row[7]) || 0);
  var expiresAt = unquoteCell_(row[8]);
  var status = (unquoteCell_(row[12]) || "ACTIVE").toUpperCase();
  var todayKey = Utilities.formatDate(new Date(), "Asia/Jakarta", "yyyy-MM-dd");
  if (status === "ACTIVE") {
    if (expiresAt && expiresAt.slice(0, 10) < todayKey) status = "EXPIRED";
    else if (type === "gift_card" && rem <= 0) status = "REDEEMED";
    else if (type !== "gift_card" && usedCount >= maxUses) status = "REDEEMED";
  }
  var redemptions = [];
  try {
    var parsed = JSON.parse(unquoteCell_(row[17]) || "[]");
    if (Array.isArray(parsed)) redemptions = parsed;
  } catch (e) {}

  return {
    code: code,
    type: type,
    title: unquoteCell_(row[2]) || code,
    targetPackageId: unquoteCell_(row[3]) || (type === "free_service" ? "pkg-cut" : "any"),
    value: val,
    remainingBalance: rem,
    maxUses: maxUses,
    usedCount: usedCount,
    expiresAt: expiresAt,
    recipientName: unquoteCell_(row[9]),
    recipientPhone: unquoteCell_(row[10]),
    notes: unquoteCell_(row[11]),
    status: status,
    reservedBookingCode: unquoteCell_(row[13]),
    createdAt: unquoteCell_(row[14]),
    createdBy: unquoteCell_(row[15]),
    updatedAt: unquoteCell_(row[16]),
    redemptions: redemptions
  };
}

function voucherObjToRow_(v) {
  var redemptionsJson = "[]";
  try { redemptionsJson = JSON.stringify(Array.isArray(v.redemptions) ? v.redemptions.slice(0, 30) : []); } catch (e) {}
  return [
    sanitizeSpreadsheetCell(normalizeVoucherCode_(v.code)),
    sanitizeSpreadsheetCell(v.type || "fixed_discount"),
    sanitizeSpreadsheetCell(v.title || ""),
    sanitizeSpreadsheetCell(v.targetPackageId || "any"),
    Math.max(0, Number(v.value) || 0),
    Math.max(0, Number(v.remainingBalance) || 0),
    Math.max(1, Number(v.maxUses) || (v.type === "gift_card" ? 99 : 1)),
    Math.max(0, Number(v.usedCount) || 0),
    sanitizeSpreadsheetCell(v.expiresAt || ""),
    sanitizeSpreadsheetCell(v.recipientName || ""),
    sanitizeSpreadsheetCell(v.recipientPhone || ""),
    sanitizeSpreadsheetCell(v.notes || ""),
    sanitizeSpreadsheetCell(String(v.status || "ACTIVE").toUpperCase()),
    sanitizeSpreadsheetCell(v.reservedBookingCode || ""),
    sanitizeSpreadsheetCell(v.createdAt || new Date().toISOString()),
    sanitizeSpreadsheetCell(v.createdBy || "Owner"),
    sanitizeSpreadsheetCell(v.updatedAt || new Date().toISOString()),
    sanitizeSpreadsheetCell(redemptionsJson)
  ];
}

function handleGetVouchers_(clientKey) {
  try {
    if (!ADMIN_API_KEY || clientKey !== ADMIN_API_KEY) {
      return ContentService.createTextOutput(JSON.stringify({
        status: "error",
        message: "Unauthorized"
      })).setMimeType(ContentService.MimeType.JSON);
    }
    var tab = getVouchersSheet_();
    var list = [];
    if (tab && tab.getLastRow() > 1) {
      var vals = tab.getRange(2, 1, tab.getLastRow() - 1, VOUCHER_SHEET_HEADERS.length).getValues();
      for (var i = 0; i < vals.length; i++) {
        var obj = rowToVoucherObj_(vals[i]);
        if (obj) list.push(obj);
      }
    }
    return ContentService.createTextOutput(JSON.stringify({
      status: "success",
      version: GAS_ENGINE_VERSION,
      count: list.length,
      vouchers: list
    })).setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService.createTextOutput(JSON.stringify({
      status: "error",
      message: err.toString()
    })).setMimeType(ContentService.MimeType.JSON);
  }
}

function handleValidateVoucher_(e) {
  try {
    var rawCode = (e && e.parameter && e.parameter.code) ? e.parameter.code : "";
    var code = normalizeVoucherCode_(rawCode);
    if (!code) {
      return ContentService.createTextOutput(JSON.stringify({
        status: "success",
        endpoint: "validate_voucher",
        found: false,
        valid: false,
        reason: "Kode voucher kosong."
      })).setMimeType(ContentService.MimeType.JSON);
    }

    var tab = getVouchersSheet_();
    var foundObj = null;
    if (tab && tab.getLastRow() > 1) {
      var vals = tab.getRange(2, 1, tab.getLastRow() - 1, VOUCHER_SHEET_HEADERS.length).getValues();
      for (var i = 0; i < vals.length; i++) {
        var c = normalizeVoucherCode_(unquoteCell_(vals[i][0]));
        if (c === code) {
          foundObj = rowToVoucherObj_(vals[i]);
          break;
        }
      }
    }

    if (!foundObj) {
      return ContentService.createTextOutput(JSON.stringify({
        status: "success",
        endpoint: "validate_voucher",
        found: false,
        valid: false,
        reason: "Kode voucher tidak ditemukan."
      })).setMimeType(ContentService.MimeType.JSON);
    }

    // Kembalikan HANYA field publik (tanpa PII recipientName/recipientPhone/notes/redemptions)
    var publicVoucher = {
      code: foundObj.code,
      type: foundObj.type,
      title: foundObj.title,
      targetPackageId: foundObj.targetPackageId,
      value: foundObj.value,
      remainingBalance: foundObj.remainingBalance,
      maxUses: foundObj.maxUses,
      usedCount: foundObj.usedCount,
      expiresAt: foundObj.expiresAt,
      status: foundObj.status,
      reservedBookingCode: foundObj.reservedBookingCode
    };

    var valid = true;
    var reason = "";
    if (foundObj.status === "DISABLED") {
      valid = false;
      reason = "Kode voucher ini sudah dinonaktifkan.";
    } else if (foundObj.status === "EXPIRED") {
      valid = false;
      reason = "Voucher sudah kedaluwarsa pada " + (foundObj.expiresAt || "-") + ".";
    } else if (foundObj.status === "RESERVED") {
      valid = false;
      reason = "Voucher sekali pakai ini sudah dipakai pada reservasi lain.";
    } else if (foundObj.status === "REDEEMED" || (foundObj.type !== "gift_card" && foundObj.usedCount >= foundObj.maxUses) || (foundObj.type === "gift_card" && foundObj.remainingBalance <= 0)) {
      valid = false;
      reason = "Voucher atau Gift Card ini sudah habis dipakai.";
    }

    return ContentService.createTextOutput(JSON.stringify({
      status: "success",
      endpoint: "validate_voucher",
      found: true,
      valid: valid,
      reason: reason,
      voucher: publicVoucher
    })).setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService.createTextOutput(JSON.stringify({
      status: "error",
      endpoint: "validate_voucher",
      message: err.toString()
    })).setMimeType(ContentService.MimeType.JSON);
  }
}

function handleSaveVoucher_(data) {
  var lock = LockService.getScriptLock();
  try {
    if (!ADMIN_API_KEY || !data || data.key !== ADMIN_API_KEY) {
      return ContentService.createTextOutput(JSON.stringify({ status: "error", message: "Unauthorized" }))
        .setMimeType(ContentService.MimeType.JSON);
    }
    var v = data.voucher || data;
    var code = normalizeVoucherCode_(v && v.code);
    if (!code) {
      return ContentService.createTextOutput(JSON.stringify({ status: "error", message: "Invalid voucher code" }))
        .setMimeType(ContentService.MimeType.JSON);
    }
    lock.tryLock(8000);
    var tab = getVouchersSheet_();
    if (!tab) {
      return ContentService.createTextOutput(JSON.stringify({ status: "error", message: "Spreadsheet vault unavailable" }))
        .setMimeType(ContentService.MimeType.JSON);
    }
    var rowIdx = -1;
    if (tab.getLastRow() > 1) {
      var codes = tab.getRange(2, 1, tab.getLastRow() - 1, 1).getValues();
      for (var i = 0; i < codes.length; i++) {
        if (normalizeVoucherCode_(unquoteCell_(codes[i][0])) === code) {
          rowIdx = i + 2;
          break;
        }
      }
    }
    v.code = code;
    v.updatedAt = new Date().toISOString();
    var rowVals = voucherObjToRow_(v);
    if (rowIdx !== -1) {
      tab.getRange(rowIdx, 1, 1, VOUCHER_SHEET_HEADERS.length).setValues([rowVals]);
    } else {
      tab.appendRow(rowVals);
    }
    return ContentService.createTextOutput(JSON.stringify({
      status: "success",
      version: GAS_ENGINE_VERSION,
      code: code
    })).setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService.createTextOutput(JSON.stringify({ status: "error", message: err.toString() }))
      .setMimeType(ContentService.MimeType.JSON);
  } finally {
    try { lock.releaseLock(); } catch (e) {}
  }
}

function handleRedeemVoucher_(data) {
  var lock = LockService.getScriptLock();
  try {
    if (!ADMIN_API_KEY || !data || data.key !== ADMIN_API_KEY) {
      return ContentService.createTextOutput(JSON.stringify({ status: "error", message: "Unauthorized" }))
        .setMimeType(ContentService.MimeType.JSON);
    }
    var code = normalizeVoucherCode_(data.code);
    if (!code) {
      return ContentService.createTextOutput(JSON.stringify({ status: "error", message: "Missing voucher code" }))
        .setMimeType(ContentService.MimeType.JSON);
    }
    lock.tryLock(8000);
    var tab = getVouchersSheet_();
    if (!tab || tab.getLastRow() <= 1) {
      return ContentService.createTextOutput(JSON.stringify({ status: "error", message: "Voucher not found" }))
        .setMimeType(ContentService.MimeType.JSON);
    }
    var vals = tab.getRange(2, 1, tab.getLastRow() - 1, VOUCHER_SHEET_HEADERS.length).getValues();
    var foundIdx = -1;
    var v = null;
    for (var i = 0; i < vals.length; i++) {
      if (normalizeVoucherCode_(unquoteCell_(vals[i][0])) === code) {
        foundIdx = i + 2;
        v = rowToVoucherObj_(vals[i]);
        break;
      }
    }
    if (foundIdx === -1 || !v) {
      return ContentService.createTextOutput(JSON.stringify({ status: "error", message: "Voucher not found" }))
        .setMimeType(ContentService.MimeType.JSON);
    }

    var mode = String(data.mode || "redeem").toLowerCase();
    var amountUsed = Math.max(0, Number(data.amountUsed) || 0);
    if (mode === "reserve") {
      if (v.type !== "gift_card" && v.maxUses === 1 && v.status === "ACTIVE") {
        v.status = "RESERVED";
        v.reservedBookingCode = String(data.bookingCode || "");
      }
    } else {
      v.usedCount = Number(v.usedCount || 0) + 1;
      if (v.type === "gift_card") {
        v.remainingBalance = Math.max(0, Number(v.remainingBalance || 0) - amountUsed);
        v.status = v.remainingBalance <= 0 ? "REDEEMED" : "ACTIVE";
      } else if (v.usedCount >= v.maxUses) {
        v.status = "REDEEMED";
      } else {
        v.status = "ACTIVE";
      }
      v.reservedBookingCode = "";
      v.redemptions = Array.isArray(v.redemptions) ? v.redemptions : [];
      v.redemptions.unshift({
        date: new Date().toISOString(),
        amountUsed: amountUsed,
        bookingCode: String(data.bookingCode || ""),
        receiptNumber: String(data.receiptNumber || ""),
        customerName: String(data.customerName || "Tamu"),
        actor: String(data.actor || "Kasir")
      });
    }
    v.updatedAt = new Date().toISOString();
    tab.getRange(foundIdx, 1, 1, VOUCHER_SHEET_HEADERS.length).setValues([voucherObjToRow_(v)]);

    return ContentService.createTextOutput(JSON.stringify({
      status: "success",
      version: GAS_ENGINE_VERSION,
      mode: mode,
      code: code,
      voucherStatus: v.status,
      remainingBalance: v.remainingBalance,
      usedCount: v.usedCount
    })).setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService.createTextOutput(JSON.stringify({ status: "error", message: err.toString() }))
      .setMimeType(ContentService.MimeType.JSON);
  } finally {
    try { lock.releaseLock(); } catch (e) {}
  }
}

function handleDeleteVoucher_(data) {
  var lock = LockService.getScriptLock();
  try {
    if (!ADMIN_API_KEY || !data || data.key !== ADMIN_API_KEY) {
      return ContentService.createTextOutput(JSON.stringify({ status: "error", message: "Unauthorized" }))
        .setMimeType(ContentService.MimeType.JSON);
    }
    var code = normalizeVoucherCode_(data.code || (data.voucher && data.voucher.code));
    if (!code) {
      return ContentService.createTextOutput(JSON.stringify({ status: "error", message: "Missing voucher code" }))
        .setMimeType(ContentService.MimeType.JSON);
    }
    lock.tryLock(8000);
    var tab = getVouchersSheet_();
    if (!tab || tab.getLastRow() <= 1) {
      return ContentService.createTextOutput(JSON.stringify({ status: "error", message: "Voucher not found" }))
        .setMimeType(ContentService.MimeType.JSON);
    }
    var vals = tab.getRange(2, 1, tab.getLastRow() - 1, VOUCHER_SHEET_HEADERS.length).getValues();
    for (var i = 0; i < vals.length; i++) {
      if (normalizeVoucherCode_(unquoteCell_(vals[i][0])) === code) {
        var v = rowToVoucherObj_(vals[i]);
        v.status = "DISABLED";
        v.updatedAt = new Date().toISOString();
        tab.getRange(i + 2, 1, 1, VOUCHER_SHEET_HEADERS.length).setValues([voucherObjToRow_(v)]);
        return ContentService.createTextOutput(JSON.stringify({
          status: "success",
          version: GAS_ENGINE_VERSION,
          code: code,
          voucherStatus: "DISABLED"
        })).setMimeType(ContentService.MimeType.JSON);
      }
    }
    return ContentService.createTextOutput(JSON.stringify({ status: "error", message: "Voucher not found" }))
      .setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService.createTextOutput(JSON.stringify({ status: "error", message: err.toString() }))
      .setMimeType(ContentService.MimeType.JSON);
  } finally {
    try { lock.releaseLock(); } catch (e) {}
  }
}


// =========================================================================
// FITUR B.15: ABSENSI HARIAN BARBER (CLOCK-IN / CLOCK-OUT REAL-TIME CLOUD)
// =========================================================================
function safeAttCell_(val) {
  var s = String(val == null ? "" : val);
  return /^[=+\-@\t\r]/.test(s) ? "'" + s : s;
}

function getOrCreateAttendanceSheet_() {
  var mainSheet = getOrCreateShadowSheet();
  if (!mainSheet) return null;
  var ss = mainSheet.getParent();
  var sheet = ss.getSheetByName("Staff_Attendance");
  var headers = [
    "Timestamp", "Date", "Staff_ID", "Staff_Name", "Role",
    "Action", "Time_WIB", "Clock_In_TS", "Duration_Minutes", "Branch_ID",
    "Scheduled_Start", "Is_Late", "Late_Minutes"
  ];
  if (!sheet) {
    sheet = ss.insertSheet("Staff_Attendance");
    sheet.appendRow(headers);
    sheet.getRange(1, 1, 1, headers.length).setFontWeight("bold");
  } else if (sheet.getLastColumn() < headers.length) {
    var startCol = sheet.getLastColumn() + 1;
    var extra = headers.slice(startCol - 1);
    sheet.getRange(1, startCol, 1, extra.length).setValues([extra]).setFontWeight("bold");
  }
  return sheet;
}

function handleLogAttendance_(data) {
  try {
    var apiKey = data.apiKey || data.key || "";
    if (!ADMIN_API_KEY || !apiKey || apiKey !== ADMIN_API_KEY) {
      return ContentService.createTextOutput(JSON.stringify({
        status: "error",
        message: "Unauthorized: Invalid Admin API Key"
      })).setMimeType(ContentService.MimeType.JSON);
    }

    var sheet = getOrCreateAttendanceSheet_();
    if (!sheet) {
      return ContentService.createTextOutput(JSON.stringify({
        status: "error",
        message: "Master Spreadsheet belum tersedia."
      })).setMimeType(ContentService.MimeType.JSON);
    }

    var ts = Number(data.timestamp) || Date.now();
    var dateStr = String(data.date || Utilities.formatDate(new Date(ts), "Asia/Jakarta", "yyyy-MM-dd")).trim();
    var staffId = String(data.staffId || "").trim();
    var staffName = String(data.staffName || "").trim();
    var role = String(data.role || "Barber").trim();
    var act = String(data.attendanceAction || data.type || "Clock-In").trim();
    var timeStr = String(data.time || Utilities.formatDate(new Date(ts), "Asia/Jakarta", "HH:mm") + " WIB").trim();
    var clockInTs = Number(data.clockInTimestamp) || (act === "Clock-In" ? ts : 0);
    var durationMin = Math.max(0, Number(data.durationMinutes) || 0);
    var branchId = String(data.branch_id || "GW-KBP-01").trim();
    var scheduledStart = String(data.scheduledStart || "").trim();
    var isLate = Boolean(data.isLate);
    var lateMinutes = Math.max(0, Number(data.lateMinutes) || 0);

    if (!staffId || !staffName) {
      return ContentService.createTextOutput(JSON.stringify({
        status: "error",
        message: "staffId dan staffName wajib diisi."
      })).setMimeType(ContentService.MimeType.JSON);
    }

    sheet.appendRow([
      ts,
      safeAttCell_(dateStr),
      safeAttCell_(staffId),
      safeAttCell_(staffName),
      safeAttCell_(role),
      safeAttCell_(act),
      safeAttCell_(timeStr),
      clockInTs,
      durationMin,
      safeAttCell_(branchId),
      safeAttCell_(scheduledStart),
      isLate ? "LATE" : "ON_TIME",
      lateMinutes
    ]);

    return ContentService.createTextOutput(JSON.stringify({
      status: "success",
      record: {
        timestamp: ts,
        date: dateStr,
        staffId: staffId,
        staffName: staffName,
        role: role,
        action: act,
        time: timeStr,
        clockInTimestamp: clockInTs,
        durationMinutes: durationMin,
        branch_id: branchId,
        scheduledStart: scheduledStart,
        isLate: isLate,
        lateMinutes: lateMinutes
      }
    })).setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService.createTextOutput(JSON.stringify({
      status: "error",
      message: err.toString()
    })).setMimeType(ContentService.MimeType.JSON);
  }
}

function handleGetAttendance_(clientKey) {
  try {
    if (!ADMIN_API_KEY || !clientKey || clientKey !== ADMIN_API_KEY) {
      return ContentService.createTextOutput(JSON.stringify({
        status: "error",
        message: "Unauthorized: Invalid Admin API Key"
      })).setMimeType(ContentService.MimeType.JSON);
    }

    var sheet = getOrCreateAttendanceSheet_();
    if (!sheet) {
      return ContentService.createTextOutput(JSON.stringify({
        status: "success",
        count: 0,
        records: []
      })).setMimeType(ContentService.MimeType.JSON);
    }

    var values = sheet.getDataRange().getValues();
    var records = [];

    for (var i = 1; i < values.length; i++) {
      var row = values[i];
      if (!row[2]) continue;
      records.push({
        timestamp: Number(row[0]) || 0,
        date: String(row[1] || ""),
        staffId: String(row[2] || ""),
        staffName: String(row[3] || ""),
        role: String(row[4] || "Barber"),
        action: String(row[5] || ""),
        time: String(row[6] || ""),
        clockInTimestamp: Number(row[7]) || 0,
        durationMinutes: Number(row[8]) || 0,
        branch_id: String(row[9] || "GW-KBP-01"),
        scheduledStart: String(row[10] || ""),
        isLate: String(row[11] || "").toUpperCase() === "LATE",
        lateMinutes: Number(row[12]) || 0
      });
    }

    records.sort(function(a, b) { return (b.timestamp || 0) - (a.timestamp || 0); });
    if (records.length > 250) records = records.slice(0, 250);

    return ContentService.createTextOutput(JSON.stringify({
      status: "success",
      count: records.length,
      records: records
    })).setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService.createTextOutput(JSON.stringify({
      status: "error",
      message: err.toString()
    })).setMimeType(ContentService.MimeType.JSON);
  }
}

// =========================================================================
// FITUR B.16: PAPAN PERSIAPAN BELLBOY & STATUS LAYANAN (BARBER -> BELLBOY -> KASIR)
// =========================================================================
function getOrCreatePrepBoardSheet_() {
  var mainSheet = getOrCreateShadowSheet();
  if (!mainSheet) return null;
  var ss = mainSheet.getParent();
  var sheet = ss.getSheetByName("Chair_Prep_Board");
  if (!sheet) {
    sheet = ss.insertSheet("Chair_Prep_Board");
    sheet.appendRow([
      "Booking_Code", "Chair_ID", "Barber_Name", "Guest_First_Name", "Service_Name",
      "Addons_JSON", "Shave_Or_Trim", "Started_At", "Pickup_At", "Consultation_Done_At",
      "Bellboy_Ready_At", "Status", "Updated_At"
    ]);
    sheet.getRange(1, 1, 1, 13).setFontWeight("bold");
  }
  return sheet;
}

function handleSavePrepOrder_(data) {
  try {
    var apiKey = data.apiKey || data.key || "";
    if (!ADMIN_API_KEY || !apiKey || apiKey !== ADMIN_API_KEY) {
      return ContentService.createTextOutput(JSON.stringify({ status: "error", message: "Unauthorized" }))
        .setMimeType(ContentService.MimeType.JSON);
    }
    var sheet = getOrCreatePrepBoardSheet_();
    if (!sheet) {
      return ContentService.createTextOutput(JSON.stringify({ status: "error", message: "Master Spreadsheet belum tersedia." }))
        .setMimeType(ContentService.MimeType.JSON);
    }

    var bookingCode = String(data.bookingCode || "").trim();
    if (!bookingCode) {
      return ContentService.createTextOutput(JSON.stringify({ status: "error", message: "bookingCode wajib diisi." }))
        .setMimeType(ContentService.MimeType.JSON);
    }

    var now = Date.now();
    var lastRow = sheet.getLastRow();
    var foundRow = -1;
    var existing = null;
    if (lastRow > 1) {
      var codes = sheet.getRange(2, 1, lastRow - 1, 13).getValues();
      for (var i = codes.length - 1; i >= 0; i--) {
        if (String(codes[i][0] || "").trim() === bookingCode) {
          foundRow = i + 2;
          existing = codes[i];
          break;
        }
      }
    }

    var chairId = String(data.chairId || (existing ? existing[1] : "") || "").trim();
    var barberName = String(data.barberName || (existing ? existing[2] : "") || "").trim();
    var guestFirst = String(data.guestFirstName || (existing ? existing[3] : "") || "Tamu").trim().split(/\s+/)[0];
    var serviceName = String(data.serviceName || (existing ? existing[4] : "") || "The Cut").trim();
    var addonsJson = data.addons !== undefined
      ? JSON.stringify(Array.isArray(data.addons) ? data.addons : [])
      : (existing ? String(existing[5] || "[]") : "[]");
    var shaveOrTrim = data.shaveOrTrim !== undefined
      ? String(data.shaveOrTrim || "").trim()
      : (existing ? String(existing[6] || "") : "");
    var startedAt = Number(data.startedAt) || (existing ? Number(existing[7]) || 0 : 0);
    var pickupAt = data.pickupAt !== undefined ? (Number(data.pickupAt) || 0) : (existing ? Number(existing[8]) || 0 : 0);
    var consultAt = data.consultationDoneAt !== undefined ? (Number(data.consultationDoneAt) || 0) : (existing ? Number(existing[9]) || 0 : 0);
    var readyAt = data.bellboyReadyAt !== undefined ? (Number(data.bellboyReadyAt) || 0) : (existing ? Number(existing[10]) || 0 : 0);
    var status = String(data.status || (existing ? existing[11] : "CHECKED_IN")).trim();

    var rowArr = [
      safeAttCell_(bookingCode),
      safeAttCell_(chairId),
      safeAttCell_(barberName),
      safeAttCell_(guestFirst),
      safeAttCell_(serviceName),
      addonsJson,
      safeAttCell_(shaveOrTrim),
      startedAt,
      pickupAt,
      consultAt,
      readyAt,
      safeAttCell_(status),
      now
    ];

    if (foundRow > 0) {
      sheet.getRange(foundRow, 1, 1, 13).setValues([rowArr]);
    } else {
      sheet.appendRow(rowArr);
    }

    var tgAlert = { sent: false, reason: "NOT_REPING" };
    if (data.telegramReping === true || String(data.telegramReping) === "true") {
      tgAlert = sendBarberArrivalTelegram_({
        kind: (String(data.bookingSource || "").toUpperCase() === "WALK-IN") ? "WALK-IN" : "BOOKING",
        isReping: true,
        bookingCode: bookingCode,
        barberName: barberName,
        chairId: chairId,
        guestFirstName: guestFirst,
        serviceName: serviceName,
        timeSlot: String(data.timeSlot || "").trim()
      });
    }

    return ContentService.createTextOutput(JSON.stringify({
      status: "success",
      telegramAlert: tgAlert,
      order: {
        bookingCode: bookingCode,
        chairId: chairId,
        barberName: barberName,
        guestFirstName: guestFirst,
        serviceName: serviceName,
        addons: JSON.parse(addonsJson || "[]"),
        shaveOrTrim: shaveOrTrim,
        startedAt: startedAt,
        pickupAt: pickupAt,
        consultationDoneAt: consultAt,
        bellboyReadyAt: readyAt,
        status: status,
        updatedAt: now
      }
    })).setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService.createTextOutput(JSON.stringify({ status: "error", message: err.toString() }))
      .setMimeType(ContentService.MimeType.JSON);
  }
}

function handleGetPrepBoard_(clientKey) {
  try {
    if (!ADMIN_API_KEY || !clientKey || clientKey !== ADMIN_API_KEY) {
      return ContentService.createTextOutput(JSON.stringify({ status: "error", message: "Unauthorized" }))
        .setMimeType(ContentService.MimeType.JSON);
    }
    var sheet = getOrCreatePrepBoardSheet_();
    if (!sheet || sheet.getLastRow() <= 1) {
      return ContentService.createTextOutput(JSON.stringify({ status: "success", count: 0, orders: [] }))
        .setMimeType(ContentService.MimeType.JSON);
    }
    var rows = sheet.getRange(2, 1, sheet.getLastRow() - 1, 13).getValues();
    var cutoff = Date.now() - (36 * 60 * 60 * 1000);
    var orders = [];
    for (var i = 0; i < rows.length; i++) {
      var r = rows[i];
      if (!r[0]) continue;
      var upd = Number(r[12]) || Number(r[7]) || 0;
      var st = String(r[11] || "");
      if (st === "COMPLETED" && upd > 0 && upd < cutoff) continue;
      var addonsParsed = [];
      try { addonsParsed = JSON.parse(String(r[5] || "[]")); } catch (e) {}
      orders.push({
        bookingCode: String(r[0] || ""),
        chairId: String(r[1] || ""),
        barberName: String(r[2] || ""),
        guestFirstName: String(r[3] || "Tamu"),
        serviceName: String(r[4] || "The Cut"),
        addons: Array.isArray(addonsParsed) ? addonsParsed : [],
        shaveOrTrim: String(r[6] || ""),
        startedAt: Number(r[7]) || 0,
        pickupAt: Number(r[8]) || 0,
        consultationDoneAt: Number(r[9]) || 0,
        bellboyReadyAt: Number(r[10]) || 0,
        status: st,
        updatedAt: upd
      });
    }
    orders.sort(function(a, b) { return (b.updatedAt || 0) - (a.updatedAt || 0); });
    return ContentService.createTextOutput(JSON.stringify({
      status: "success",
      count: orders.length,
      orders: orders.slice(0, 60)
    })).setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService.createTextOutput(JSON.stringify({ status: "error", message: err.toString() }))
      .setMimeType(ContentService.MimeType.JSON);
  }
}

// =========================================================================
// FITUR B.17: LOG KELUHAN TAMU & KEJADIAN / INSIDEN
// =========================================================================
function getOrCreateIncidentsSheet_() {
  var mainSheet = getOrCreateShadowSheet();
  if (!mainSheet) return null;
  var ss = mainSheet.getParent();
  var sheet = ss.getSheetByName("Incidents_Log");
  if (!sheet) {
    sheet = ss.insertSheet("Incidents_Log");
    sheet.appendRow([
      "ID", "Timestamp", "Date", "Type", "Guest_Name", "Staff_Name",
      "Reported_By", "Description", "Action_Taken", "Status"
    ]);
    sheet.getRange(1, 1, 1, 10).setFontWeight("bold");
  }
  return sheet;
}

function handleSaveIncident_(data) {
  try {
    var apiKey = data.apiKey || data.key || "";
    if (!ADMIN_API_KEY || !apiKey || apiKey !== ADMIN_API_KEY) {
      return ContentService.createTextOutput(JSON.stringify({ status: "error", message: "Unauthorized" }))
        .setMimeType(ContentService.MimeType.JSON);
    }
    var sheet = getOrCreateIncidentsSheet_();
    if (!sheet) {
      return ContentService.createTextOutput(JSON.stringify({ status: "error", message: "Master Spreadsheet belum tersedia." }))
        .setMimeType(ContentService.MimeType.JSON);
    }
    var ts = Number(data.timestamp) || Date.now();
    var id = String(data.id || ("INC-" + ts)).trim();
    var dateStr = String(data.date || Utilities.formatDate(new Date(ts), "Asia/Jakarta", "yyyy-MM-dd")).trim();
    var type = String(data.type || "Keluhan Tamu").trim();
    var guestName = String(data.guestName || "-").trim();
    var staffName = String(data.staffName || "-").trim();
    var reportedBy = String(data.reportedBy || data._verifiedActor || "-").trim();
    var desc = String(data.description || "").trim();
    var actionTaken = String(data.actionTaken || "").trim();
    var status = String(data.status || "Tercatat").trim();

    if (!desc) {
      return ContentService.createTextOutput(JSON.stringify({ status: "error", message: "Uraian kejadian wajib diisi." }))
        .setMimeType(ContentService.MimeType.JSON);
    }

    sheet.appendRow([
      safeAttCell_(id),
      ts,
      safeAttCell_(dateStr),
      safeAttCell_(type),
      safeAttCell_(guestName),
      safeAttCell_(staffName),
      safeAttCell_(reportedBy),
      safeAttCell_(desc),
      safeAttCell_(actionTaken),
      safeAttCell_(status)
    ]);

    return ContentService.createTextOutput(JSON.stringify({
      status: "success",
      incident: {
        id: id, timestamp: ts, date: dateStr, type: type,
        guestName: guestName, staffName: staffName, reportedBy: reportedBy,
        description: desc, actionTaken: actionTaken, status: status
      }
    })).setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService.createTextOutput(JSON.stringify({ status: "error", message: err.toString() }))
      .setMimeType(ContentService.MimeType.JSON);
  }
}

function handleGetIncidents_(clientKey) {
  try {
    if (!ADMIN_API_KEY || !clientKey || clientKey !== ADMIN_API_KEY) {
      return ContentService.createTextOutput(JSON.stringify({ status: "error", message: "Unauthorized" }))
        .setMimeType(ContentService.MimeType.JSON);
    }
    var sheet = getOrCreateIncidentsSheet_();
    if (!sheet || sheet.getLastRow() <= 1) {
      return ContentService.createTextOutput(JSON.stringify({ status: "success", count: 0, incidents: [] }))
        .setMimeType(ContentService.MimeType.JSON);
    }
    var rows = sheet.getRange(2, 1, sheet.getLastRow() - 1, 10).getValues();
    var list = [];
    for (var i = 0; i < rows.length; i++) {
      var r = rows[i];
      if (!r[0]) continue;
      list.push({
        id: String(r[0] || ""),
        timestamp: Number(r[1]) || 0,
        date: String(r[2] || ""),
        type: String(r[3] || ""),
        guestName: String(r[4] || ""),
        staffName: String(r[5] || ""),
        reportedBy: String(r[6] || ""),
        description: String(r[7] || ""),
        actionTaken: String(r[8] || ""),
        status: String(r[9] || "Tercatat")
      });
    }
    list.sort(function(a, b) { return (b.timestamp || 0) - (a.timestamp || 0); });
    return ContentService.createTextOutput(JSON.stringify({
      status: "success",
      count: list.length,
      incidents: list.slice(0, 200)
    })).setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService.createTextOutput(JSON.stringify({ status: "error", message: err.toString() }))
      .setMimeType(ContentService.MimeType.JSON);
  }
}

// =========================================================================
// FITUR B.18: SERAH TERIMA SHIFT KASIR & TUTUP SHIFT DENGAN SAKSI
// =========================================================================
function getOrCreateShiftEventsSheet_() {
  var mainSheet = getOrCreateShadowSheet();
  if (!mainSheet) return null;
  var ss = mainSheet.getParent();
  var sheet = ss.getSheetByName("Cashier_Shift_Logs");
  if (!sheet) {
    sheet = ss.insertSheet("Cashier_Shift_Logs");
    sheet.appendRow([
      "ID", "Timestamp", "Date", "Event_Type", "Outgoing_Cashier", "Incoming_Or_Witness",
      "Physical_Cash", "Expected_Cash", "Variance", "Open_Bills_Count", "Pending_Messages", "Notes", "Payload_JSON"
    ]);
    sheet.getRange(1, 1, 1, 13).setFontWeight("bold");
  }
  return sheet;
}

function handleSaveShiftEvent_(data) {
  try {
    var apiKey = data.apiKey || data.key || "";
    if (!ADMIN_API_KEY || !apiKey || apiKey !== ADMIN_API_KEY) {
      return ContentService.createTextOutput(JSON.stringify({ status: "error", message: "Unauthorized" }))
        .setMimeType(ContentService.MimeType.JSON);
    }
    var sheet = getOrCreateShiftEventsSheet_();
    if (!sheet) {
      return ContentService.createTextOutput(JSON.stringify({ status: "error", message: "Master Spreadsheet belum tersedia." }))
        .setMimeType(ContentService.MimeType.JSON);
    }
    var ts = Number(data.timestamp) || Date.now();
    var id = String(data.id || ("SHF-" + ts)).trim();
    var dateStr = String(data.date || Utilities.formatDate(new Date(ts), "Asia/Jakarta", "yyyy-MM-dd")).trim();
    var eventType = String(data.eventType || "HANDOVER").trim();
    var outgoing = String(data.outgoingCashier || data.cashierName || "").trim();
    var secondPerson = String(data.incomingCashier || data.witnessName || "").trim();
    var physicalCash = Number(data.physicalCash || data.actualCashInDrawer) || 0;
    var expectedCash = Number(data.expectedCash || data.expectedCashInDrawer) || 0;
    var variance = physicalCash - expectedCash;
    var openBillsCount = Number(data.openBillsCount) || 0;
    var pendingMessages = String(data.pendingMessages || "").trim();
    var notes = String(data.notes || data.closingNotes || "").trim();

    sheet.appendRow([
      safeAttCell_(id),
      ts,
      safeAttCell_(dateStr),
      safeAttCell_(eventType),
      safeAttCell_(outgoing),
      safeAttCell_(secondPerson),
      physicalCash,
      expectedCash,
      variance,
      openBillsCount,
      safeAttCell_(pendingMessages),
      safeAttCell_(notes),
      JSON.stringify(data.payload || {})
    ]);

    return ContentService.createTextOutput(JSON.stringify({
      status: "success",
      event: {
        id: id, timestamp: ts, date: dateStr, eventType: eventType,
        outgoingCashier: outgoing, secondPerson: secondPerson,
        physicalCash: physicalCash, expectedCash: expectedCash, variance: variance,
        openBillsCount: openBillsCount, pendingMessages: pendingMessages, notes: notes
      }
    })).setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService.createTextOutput(JSON.stringify({ status: "error", message: err.toString() }))
      .setMimeType(ContentService.MimeType.JSON);
  }
}

function handleGetShiftEvents_(clientKey) {
  try {
    if (!ADMIN_API_KEY || !clientKey || clientKey !== ADMIN_API_KEY) {
      return ContentService.createTextOutput(JSON.stringify({ status: "error", message: "Unauthorized" }))
        .setMimeType(ContentService.MimeType.JSON);
    }
    var sheet = getOrCreateShiftEventsSheet_();
    if (!sheet || sheet.getLastRow() <= 1) {
      return ContentService.createTextOutput(JSON.stringify({ status: "success", count: 0, events: [] }))
        .setMimeType(ContentService.MimeType.JSON);
    }
    var rows = sheet.getRange(2, 1, sheet.getLastRow() - 1, 13).getValues();
    var events = [];
    for (var i = 0; i < rows.length; i++) {
      var r = rows[i];
      if (!r[0]) continue;
      var parsedPayload = null;
      try { if (r[12]) parsedPayload = JSON.parse(String(r[12])); } catch (pe) {}
      events.push({
        id: String(r[0] || ""),
        timestamp: Number(r[1]) || 0,
        date: String(r[2] || ""),
        eventType: String(r[3] || ""),
        outgoingCashier: String(r[4] || ""),
        secondPerson: String(r[5] || ""),
        incomingCashier: String(r[5] || ""),
        witnessName: String(r[5] || ""),
        physicalCash: Number(r[6]) || 0,
        expectedCash: Number(r[7]) || 0,
        variance: Number(r[8]) || 0,
        openBillsCount: Number(r[9]) || 0,
        pendingMessages: String(r[10] || ""),
        notes: String(r[11] || ""),
        payload: parsedPayload
      });
    }
    events.sort(function(a, b) { return (b.timestamp || 0) - (a.timestamp || 0); });
    return ContentService.createTextOutput(JSON.stringify({
      status: "success",
      count: events.length,
      events: events.slice(0, 120)
    })).setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService.createTextOutput(JSON.stringify({ status: "error", message: err.toString() }))
      .setMimeType(ContentService.MimeType.JSON);
  }
}
