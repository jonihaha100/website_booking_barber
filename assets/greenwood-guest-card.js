/**
 * GREENWOOD BARBERS — SHARED 4-ZONE GUEST CARD & DETAIL POTONGAN MODULE
 * 100% faithful to the original Greenwood Ledger concept (estate-records.html):
 * - Zona 1: Profil Tamu, Status UU PDP, & 1-Tap Repeat Last Cut
 * - Zona 2: Detail Potongan — 12 Fixed Formula Resep Pangkas
 * - Zona 3: Hospitalitas & Preferensi Personal Tamu
 * - Zona 4: Galeri Foto 6 Sudut (Depan, Kiri, Kanan, Belakang, Atas, Before),
 *           Komparasi 2 Kunjungan Berdampingan, & Timeline Riwayat Kunjungan
 * - Mesin Percakapan 3-Layer (UU PDP No. 27/2022) + Modal Persetujuan Foto UU PDP
 *
 * Used by both barber.html and kasir.html with strict RBAC per role.
 */
(function (global) {
  'use strict';

  let mounted = false;
  let activeCustomerDetail = null;
  let activeGuestCard = null;
  let onUpdateCb = null;

  function safePhoto(url, fallback) {
    const ok = (typeof GreenwoodAdminDB !== 'undefined' && GreenwoodAdminDB.isValidPhotoUrl)
      ? GreenwoodAdminDB.isValidPhotoUrl(url)
      : (typeof url === 'string' && url.startsWith('data:image/'));
    return ok ? url : (fallback !== undefined ? fallback : '');
  }

  function esc(s) {
    return String(s === null || s === undefined ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function rupiah(n) {
    return 'Rp ' + Number(n || 0).toLocaleString('id-ID');
  }

  function notifyParent() {
    if (typeof onUpdateCb === 'function') {
      try { onUpdateCb(); } catch (e) {}
    }
  }

  function injectStyles() {
    if (document.getElementById('gwGuestCardStyles')) return;
    const style = document.createElement('style');
    style.id = 'gwGuestCardStyles';
    style.textContent = `
      .gwgc-backdrop {
        display: none;
        position: fixed;
        inset: 0;
        z-index: 500;
        background: rgba(0, 0, 0, 0.78);
        align-items: center;
        justify-content: center;
        padding: 14px;
      }
      .gwgc-box {
        width: 100%;
        max-width: 960px;
        max-height: 92vh;
        overflow-y: auto;
        background: var(--surface, #091c13);
        color: var(--text, #f3efe6);
        border: 1px solid var(--border-strong, rgba(197, 155, 72, 0.55));
        border-radius: 14px;
        padding: 20px;
        box-shadow: 0 24px 60px rgba(0, 0, 0, 0.55);
      }
      .gwgc-box.gwgc-consent { max-width: 580px; z-index: 520; }
      .gwgc-titlebar {
        display: flex;
        justify-content: space-between;
        align-items: center;
        gap: 10px;
        flex-wrap: wrap;
        padding-bottom: 12px;
        border-bottom: 1px solid var(--border, rgba(197, 155, 72, 0.25));
        margin-bottom: 14px;
      }
      .gwgc-title {
        margin: 0;
        font-family: 'Lora', Georgia, serif;
        font-size: 19px;
        color: var(--gold-bright, #e5b95f);
      }
      .gwgc-close {
        background: none;
        border: none;
        color: var(--muted, #93a89c);
        font-size: 24px;
        line-height: 1;
        cursor: pointer;
        padding: 2px 6px;
      }
      .gwgc-consent-pill {
        display: inline-flex;
        align-items: center;
        gap: 5px;
        font-size: 11px;
        font-weight: 700;
        padding: 4px 10px;
        border-radius: 999px;
        border: 1px solid rgba(197, 155, 72, 0.45);
        cursor: pointer;
      }
      .gwgc-consent-pill.ok { color: #4ade80; border-color: rgba(74, 222, 128, 0.45); background: rgba(34, 197, 94, 0.12); }
      .gwgc-consent-pill.warn { color: #f87171; border-color: rgba(239, 68, 68, 0.45); background: rgba(239, 68, 68, 0.12); }
      body.light-mode .gwgc-consent-pill.ok { color: #15803d; background: #dcfce7; }
      body.light-mode .gwgc-consent-pill.warn { color: #b91c1c; background: #fee2e2; }

      .gwgc-followup-banner {
        display: none;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        flex-wrap: wrap;
        background: rgba(56, 189, 248, 0.12);
        border: 1px solid rgba(56, 189, 248, 0.45);
        border-radius: 10px;
        padding: 10px 14px;
        margin-bottom: 14px;
        font-size: 12.5px;
      }
      .gwgc-zone {
        background: var(--surface-2, #0e291c);
        border: 1px solid var(--border, rgba(197, 155, 72, 0.25));
        border-radius: 11px;
        padding: 16px;
        margin-bottom: 14px;
      }
      .gwgc-zone-head {
        display: flex;
        justify-content: space-between;
        align-items: center;
        gap: 8px;
        flex-wrap: wrap;
        border-bottom: 1px solid var(--border, rgba(197, 155, 72, 0.25));
        padding-bottom: 8px;
        margin-bottom: 12px;
      }
      .gwgc-zone-title {
        margin: 0;
        font-family: 'Lora', Georgia, serif;
        font-size: 15px;
        color: var(--gold-bright, #e5b95f);
        display: flex;
        align-items: center;
        gap: 6px;
      }
      .gwgc-zone-sub { font-size: 11px; color: var(--muted, #93a89c); }

      .gwgc-profile-row {
        display: flex;
        justify-content: space-between;
        align-items: center;
        gap: 14px;
        flex-wrap: wrap;
      }
      .gwgc-profile-left { display: flex; align-items: center; gap: 14px; min-width: 0; }
      .gwgc-avatar {
        width: 72px;
        height: 72px;
        border-radius: 10px;
        object-fit: cover;
        border: 2px solid var(--gold, #c59b48);
        background: #040d09;
        flex-shrink: 0;
      }
      .gwgc-meta-grid {
        display: flex;
        flex-wrap: wrap;
        gap: 12px;
        margin-top: 6px;
        font-size: 12px;
        color: var(--muted, #93a89c);
      }
      .gwgc-meta-grid strong { color: var(--text, #f3efe6); }
      .gwgc-tier-badge {
        display: inline-block;
        font-size: 10.5px;
        font-weight: 700;
        padding: 2px 8px;
        border-radius: 999px;
        background: rgba(197, 155, 72, 0.18);
        border: 1px solid var(--gold, #c59b48);
        color: var(--gold-bright, #e5b95f);
      }

      .gwgc-recipe-grid {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
        gap: 11px;
      }
      .gwgc-recipe-grid-2 {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(260px, 1fr));
        gap: 11px;
        margin-top: 11px;
      }
      .gwgc-field { display: flex; flex-direction: column; gap: 4px; }
      .gwgc-label {
        font-size: 11px;
        font-weight: 700;
        text-transform: uppercase;
        letter-spacing: 0.4px;
        color: var(--muted, #93a89c);
      }
      .gwgc-input, .gwgc-select {
        width: 100%;
        padding: 8px 10px;
        border-radius: 7px;
        border: 1px solid var(--border, rgba(197, 155, 72, 0.3));
        background: rgba(0, 0, 0, 0.25);
        color: var(--text, #f3efe6);
        font-size: 12.5px;
        font-family: inherit;
        outline: none;
      }
      .gwgc-input:focus, .gwgc-select:focus { border-color: var(--gold-bright, #e5b95f); }
      .gwgc-input:disabled, .gwgc-select:disabled { opacity: 0.78; cursor: not-allowed; }
      body.light-mode .gwgc-input, body.light-mode .gwgc-select {
        background: #ffffff;
        color: #1c1917;
        border-color: #d6d3c8;
      }

      .gwgc-verdict-row {
        display: flex;
        gap: 8px;
        flex-wrap: wrap;
        margin-top: 6px;
      }
      .gwgc-verdict-btn {
        flex: 1;
        min-width: 150px;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 6px;
        padding: 9px 12px;
        border-radius: 8px;
        border: 1px solid var(--border, rgba(197, 155, 72, 0.3));
        background: rgba(0, 0, 0, 0.2);
        color: var(--text, #f3efe6);
        font-size: 12px;
        font-weight: 600;
        cursor: pointer;
      }
      body.light-mode .gwgc-verdict-btn { background: #fff; color: #1c1917; }
      .gwgc-verdict-btn.active-loved { border-color: #22c55e; background: rgba(34, 197, 94, 0.18); color: #4ade80; }
      .gwgc-verdict-btn.active-fine { border-color: #38bdf8; background: rgba(56, 189, 248, 0.18); color: #7dd3fc; }
      .gwgc-verdict-btn.active-change { border-color: #f59e0b; background: rgba(245, 158, 11, 0.18); color: #fcd34d; }
      body.light-mode .gwgc-verdict-btn.active-loved { background: #dcfce7; color: #15803d; }
      body.light-mode .gwgc-verdict-btn.active-fine { background: #e0f2fe; color: #0369a1; }
      body.light-mode .gwgc-verdict-btn.active-change { background: #fef3c7; color: #b45309; }

      .gwgc-photos-grid {
        display: grid;
        grid-template-columns: repeat(6, minmax(0, 1fr));
        gap: 10px;
        align-items: stretch;
      }
      @media (max-width: 980px) {
        .gwgc-photos-grid { grid-template-columns: repeat(3, minmax(0, 1fr)); }
      }
      @media (max-width: 560px) {
        .gwgc-photos-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
      }
      .gwgc-photo-card {
        background: rgba(3, 12, 8, 0.45);
        border: 1px solid var(--border, rgba(197, 155, 72, 0.28));
        border-radius: 10px;
        padding: 10px 8px 9px;
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 7px;
        height: 100%;
        box-sizing: border-box;
        transition: border-color 0.2s, box-shadow 0.2s, transform 0.2s;
      }
      .gwgc-photo-card:hover {
        border-color: rgba(216, 178, 94, 0.62);
        box-shadow: 0 6px 18px rgba(0, 0, 0, 0.28);
      }
      body.light-mode .gwgc-photo-card { background: #faf9f5; }
      .gwgc-photo-badge {
        font-size: 9.5px;
        font-weight: 700;
        letter-spacing: 0.4px;
        padding: 3px 9px;
        border-radius: 999px;
        background: rgba(197, 155, 72, 0.14);
        border: 1px solid var(--border-strong, rgba(197, 155, 72, 0.45));
        color: var(--gold-bright, #e5b95f);
        white-space: nowrap;
      }
      .gwgc-photo-badge.is-optional {
        background: rgba(255, 255, 255, 0.04);
        border-color: rgba(163, 184, 153, 0.35);
        color: var(--muted, #a3b899);
      }
      .gwgc-photo-thumb {
        width: 100%;
        aspect-ratio: 1 / 1;
        border-radius: 8px;
        overflow: hidden;
        background: #040d09;
        border: 1px solid rgba(197, 155, 72, 0.18);
      }
      .gwgc-photo-thumb img { width: 100%; height: 100%; object-fit: cover; display: block; }
      .gwgc-photo-cap {
        font-size: 10.5px;
        line-height: 1.3;
        color: var(--muted, #93a89c);
        text-align: center;
        min-height: 2.6em;
        display: flex;
        align-items: center;
        justify-content: center;
        padding: 0 2px;
      }
      .gwgc-photo-upload-btn {
        margin-top: auto;
        width: 100%;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 5px;
        padding: 6px 8px;
        font-size: 11px;
        font-weight: 600;
        white-space: nowrap;
        box-sizing: border-box;
      }

      .gwgc-compare-box {
        margin-top: 14px;
        background: rgba(0, 0, 0, 0.22);
        border: 1px solid var(--border, rgba(197, 155, 72, 0.25));
        border-radius: 9px;
        padding: 12px;
      }
      body.light-mode .gwgc-compare-box { background: #faf9f5; }
      .gwgc-compare-grid {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
        gap: 12px;
        margin-top: 10px;
      }
      .gwgc-compare-card {
        background: var(--surface, #091c13);
        border: 1px solid var(--gold, #c59b48);
        border-radius: 8px;
        padding: 10px;
      }

      .gwgc-table-wrap {
        overflow-x: auto;
        max-height: 200px;
        overflow-y: auto;
        border: 1px solid var(--border, rgba(197, 155, 72, 0.25));
        border-radius: 8px;
        margin-top: 6px;
      }
      .gwgc-table { width: 100%; border-collapse: collapse; font-size: 11.5px; }
      .gwgc-table th, .gwgc-table td {
        padding: 7px 9px;
        text-align: left;
        border-bottom: 1px solid var(--border, rgba(197, 155, 72, 0.2));
      }
      .gwgc-table th {
        font-size: 10px;
        text-transform: uppercase;
        color: var(--muted, #93a89c);
        background: rgba(0, 0, 0, 0.2);
        position: sticky;
        top: 0;
      }
      body.light-mode .gwgc-table th { background: #f3f1ea; }

      .gwgc-topic-wrap { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 6px; }
      .gwgc-topic-pill {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        padding: 4px 10px;
        border-radius: 999px;
        font-size: 11.5px;
        background: rgba(197, 155, 72, 0.14);
        border: 1px solid var(--gold, #c59b48);
        color: var(--gold-bright, #e5b95f);
      }
      .gwgc-topic-rm { cursor: pointer; font-weight: 700; color: #f87171; }

      .gwgc-layer3-box {
        background: rgba(56, 189, 248, 0.06);
        border: 1px solid rgba(56, 189, 248, 0.35);
        border-radius: 9px;
        padding: 12px;
      }
      .gwgc-note-card {
        display: flex;
        justify-content: space-between;
        align-items: flex-start;
        gap: 10px;
        background: rgba(0, 0, 0, 0.22);
        border: 1px solid var(--border, rgba(197, 155, 72, 0.25));
        border-radius: 8px;
        padding: 9px 10px;
      }
      body.light-mode .gwgc-note-card { background: #ffffff; }
      .gwgc-note-card.is-risk-high { border-color: #ef4444; background: rgba(239, 68, 68, 0.12); }
      .gwgc-note-card.is-risk-med { border-color: #f59e0b; background: rgba(245, 158, 11, 0.12); }
      .gwgc-note-meta { font-size: 10.5px; color: var(--muted, #93a89c); margin-top: 3px; }
      .gwgc-btn-sm {
        padding: 4px 8px;
        border-radius: 6px;
        border: 1px solid var(--border, rgba(197, 155, 72, 0.35));
        background: transparent;
        color: var(--text, #f3efe6);
        font-size: 11px;
        font-weight: 600;
        cursor: pointer;
      }
      .gwgc-btn-sm.del { border-color: rgba(239, 68, 68, 0.45); color: #f87171; }
      .gwgc-btn-gold {
        background: linear-gradient(135deg, #c59b48, #e5b95f);
        color: #030c08;
        border: none;
        padding: 9px 14px;
        border-radius: 8px;
        font-size: 12.5px;
        font-weight: 700;
        cursor: pointer;
        display: inline-flex;
        align-items: center;
        gap: 6px;
      }
      .gwgc-btn-outline {
        background: transparent;
        color: var(--text, #f3efe6);
        border: 1px solid var(--border, rgba(197, 155, 72, 0.35));
        padding: 8px 12px;
        border-radius: 8px;
        font-size: 12px;
        font-weight: 600;
        cursor: pointer;
        display: inline-flex;
        align-items: center;
        gap: 6px;
      }
      .gwgc-btn-outline:hover { border-color: var(--gold-bright, #e5b95f); }
      .gwgc-footer-bar {
        display: flex;
        justify-content: space-between;
        align-items: center;
        gap: 10px;
        flex-wrap: wrap;
        margin-top: 14px;
        padding-top: 12px;
        border-top: 1px solid var(--border, rgba(197, 155, 72, 0.25));
      }
      .gwgc-consent-opt {
        display: flex;
        align-items: flex-start;
        gap: 10px;
        cursor: pointer;
        background: rgba(0, 0, 0, 0.25);
        padding: 12px;
        border-radius: 8px;
        border: 1px solid var(--border, rgba(197, 155, 72, 0.25));
      }
      body.light-mode .gwgc-consent-opt { background: #faf9f5; }
    `;
    document.head.appendChild(style);
  }

  function injectModals() {
    if (document.getElementById('gwgcModalDetail')) return;
    const wrap = document.createElement('div');
    wrap.id = 'gwgcRootContainer';
    wrap.innerHTML = `
      <!-- MODAL KARTU TAMU 4-ZONA & DETAIL POTONGAN (KONSEP ASLI GREENWOOD LEDGER) -->
      <div class="gwgc-backdrop" id="gwgcModalDetail">
        <div class="gwgc-box">
          <div class="gwgc-titlebar">
            <div style="display:flex; align-items:center; gap:10px; flex-wrap:wrap;">
              <h3 class="gwgc-title" id="gwgcModalTitle">🪞 Kartu Tamu</h3>
              <span class="gwgc-consent-pill warn" id="gwgcConsentBadge" onclick="GreenwoodGuestCard.openConsent()">⚠️ Belum Izin Foto UU PDP</span>
            </div>
            <button type="button" class="gwgc-close" onclick="GreenwoodGuestCard.close()">&times;</button>
          </div>

          <div class="gwgc-followup-banner" id="gwgcFollowUpAlert">
            <div>
              <strong style="color:#38bdf8;">🔔 Pengingat Obrolan Kunjungan Lalu:</strong>
              <span id="gwgcFollowUpText"></span>
            </div>
            <button type="button" class="gwgc-btn-sm" onclick="GreenwoodGuestCard.markFollowUpDone()">✓ Sudah Ditanyakan</button>
          </div>

          <!-- ZONA 1: PROFIL TAMU & REPEAT LAST CUT -->
          <div class="gwgc-zone">
            <div class="gwgc-profile-row">
              <div class="gwgc-profile-left">
                <img id="gwgcAvatarImg" class="gwgc-avatar" src="assets/cuts/cust001_front.svg" alt="Foto Tamu">
                <div>
                  <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
                    <strong id="gwgcGuestName" style="font-size:17px; font-family:'Lora',serif;">-</strong>
                    <span id="gwgcTierBadge" class="gwgc-tier-badge">Reguler</span>
                  </div>
                  <div id="gwgcHowToAddress" style="font-size:12px; color:var(--gold-bright); margin-top:2px;">Sapaan: -</div>
                  <div class="gwgc-meta-grid">
                    <span>Kunjungan: <strong id="gwgcVisitsCount">0x</strong></span>
                    <span>Terakhir: <strong id="gwgcLastVisit">-</strong></span>
                    <span>Barber Langganan: <strong id="gwgcUsualBarber" style="color:var(--gold-bright);">-</strong></span>
                    <span>Kontak: <strong id="gwgcPhone">-</strong></span>
                  </div>
                </div>
              </div>
              <div id="gwgcRepeatWrap" style="display:flex; flex-direction:column; gap:4px; align-items:flex-end;">
                <button type="button" class="gwgc-btn-gold" onclick="GreenwoodGuestCard.repeatLastCut()">
                  🔁 Ulangi Resep Terakhir (Repeat Last Cut)
                </button>
                <span style="font-size:10.5px; color:var(--muted);">Salin resep potongan sebelumnya dalam 1 ketukan</span>
              </div>
            </div>
          </div>

          <!-- ZONA 2: DETAIL POTONGAN — 12 FIXED FORMULA RESEP PANGKAS -->
          <div class="gwgc-zone">
            <div class="gwgc-zone-head">
              <h4 class="gwgc-zone-title">✂️ Zona 2: Detail Potongan &amp; Formula Resep Pangkas (12 Field Tetap)</h4>
              <span class="gwgc-zone-sub">Ukuran pasti yang bisa diulang barber mana pun secara presisi</span>
            </div>

            <div class="gwgc-recipe-grid">
              <div class="gwgc-field">
                <label class="gwgc-label">1. Nama Model (Style Name)</label>
                <input type="text" id="gwgcStyleName" class="gwgc-input" placeholder="e.g. Textured crop, mid fade" list="gwgcPresetStyle">
                <datalist id="gwgcPresetStyle">
                  <option value="Textured crop, mid fade">
                  <option value="Classic Side Part, Low Taper">
                  <option value="French Textured Crop">
                  <option value="Buzz Cut Taper Fade">
                  <option value="Pompadour Low Fade">
                  <option value="Classic Scissor Cut">
                </datalist>
              </div>
              <div class="gwgc-field">
                <label class="gwgc-label">2. Samping &amp; Belakang (Sides &amp; Back Guard)</label>
                <input type="text" id="gwgcSidesBack" class="gwgc-input" placeholder="e.g. Guard #2 to #0.5, mid fade" list="gwgcPresetGuard">
                <datalist id="gwgcPresetGuard">
                  <option value="Guard #2 to #0.5, mid fade">
                  <option value="Guard #1 to skin fade">
                  <option value="Guard #3 to #1 taper">
                  <option value="Guard #4 to #2 natural">
                  <option value="Scissor over comb (No clipper)">
                </datalist>
              </div>
              <div class="gwgc-field">
                <label class="gwgc-label">3. Tinggi &amp; Tipe Fade (Fade Height &amp; Type)</label>
                <select id="gwgcFadeType" class="gwgc-select">
                  <option value="Mid, skin / drop / taper">Mid, skin / drop / taper</option>
                  <option value="Low taper fade">Low taper fade</option>
                  <option value="High skin drop fade">High skin drop fade</option>
                  <option value="Temple taper">Temple taper</option>
                  <option value="Natural taper (No fade)">Natural taper (No fade)</option>
                </select>
              </div>
              <div class="gwgc-field">
                <label class="gwgc-label">4. Panjang &amp; Teknik Atas (Top Length)</label>
                <input type="text" id="gwgcTopLength" class="gwgc-input" placeholder="e.g. 4 cm, point-cut texture">
              </div>
              <div class="gwgc-field">
                <label class="gwgc-label">5. Poni &amp; Belahan (Fringe &amp; Part)</label>
                <select id="gwgcFringePart" class="gwgc-select">
                  <option value="Forward fringe, no part">Forward fringe, no part</option>
                  <option value="Side swept right, subtle part">Side swept right, subtle part</option>
                  <option value="Side part kiri, combed back">Side part kiri, combed back</option>
                  <option value="Slicked back, no part">Slicked back, no part</option>
                  <option value="Blunt crop fringe">Blunt crop fringe</option>
                </select>
              </div>
              <div class="gwgc-field">
                <label class="gwgc-label">6. Garis Leher (Neckline)</label>
                <select id="gwgcNeckline" class="gwgc-select">
                  <option value="Tapered / natural">Tapered / natural (Rapi memudar)</option>
                  <option value="Blocked / square">Blocked / square (Garis tegas kotak)</option>
                  <option value="Rounded">Rounded (Melingkar halus)</option>
                </select>
              </div>
              <div class="gwgc-field">
                <label class="gwgc-label">7. Kumis &amp; Jenggot (Beard &amp; Shave)</label>
                <input type="text" id="gwgcBeard" class="gwgc-input" placeholder="e.g. Trim #3, sharp cheek line">
              </div>
              <div class="gwgc-field">
                <label class="gwgc-label">8. Produk Penataan (Products Used)</label>
                <input type="text" id="gwgcProducts" class="gwgc-input" placeholder="e.g. Matte clay, sea-salt spray" list="gwgcPresetProd">
                <datalist id="gwgcPresetProd">
                  <option value="Matte clay, sea-salt spray">
                  <option value="Water-based Pomade High Shine">
                  <option value="Styling Hair Powder & Matte Clay">
                  <option value="Cooling Scalp Tonic & Light Cream">
                </datalist>
              </div>
            </div>

            <div class="gwgc-recipe-grid-2">
              <div class="gwgc-field">
                <label class="gwgc-label">9. Petunjuk Styling (Styling)</label>
                <input type="text" id="gwgcStyling" class="gwgc-input" placeholder="e.g. Blow-dried forward, rough finish">
              </div>
              <div class="gwgc-field">
                <label class="gwgc-label">10. Karakter Rambut (Hair Notes)</label>
                <input type="text" id="gwgcHairNotes" class="gwgc-input" placeholder="e.g. Cowlick at the crown, leave 1 cm longer there">
              </div>
            </div>

            <div style="margin-top:12px;">
              <label class="gwgc-label">11. Penilaian Tamu (Guest's Verdict) &bull; 1 Ketukan</label>
              <div class="gwgc-verdict-row">
                <button type="button" class="gwgc-verdict-btn" id="gwgcVerdictLoved" onclick="GreenwoodGuestCard.selectVerdict('loved')">❤️ Loved It (Sangat Puas)</button>
                <button type="button" class="gwgc-verdict-btn" id="gwgcVerdictFine" onclick="GreenwoodGuestCard.selectVerdict('fine')">👍 Fine (Sesuai)</button>
                <button type="button" class="gwgc-verdict-btn" id="gwgcVerdictChange" onclick="GreenwoodGuestCard.selectVerdict('change')">🔄 Change Next Time (Penyesuaian)</button>
              </div>
              <input type="hidden" id="gwgcVerdictValue" value="loved">
            </div>

            <div class="gwgc-field" style="margin-top:11px;">
              <label class="gwgc-label">12. Catatan Kunjungan Berikutnya (Next Time)</label>
              <input type="text" id="gwgcNextTime" class="gwgc-input" placeholder="e.g. Go 0.5 cm shorter on top">
            </div>

            <div style="display:flex; justify-content:flex-end; margin-top:12px;" id="gwgcSaveRecipeWrap">
              <button type="button" class="gwgc-btn-gold" onclick="GreenwoodGuestCard.saveCutRecord()">
                💾 Simpan Formula Resep Pangkas
              </button>
            </div>
          </div>

          <!-- ZONA 3: HOSPITALITAS & PREFERENSI PERSONAL -->
          <div class="gwgc-zone">
            <div class="gwgc-zone-head">
              <h4 class="gwgc-zone-title">☕ Zona 3: Hospitalitas &amp; Preferensi Personal Tamu</h4>
              <span class="gwgc-zone-sub">Diakses Kasir &amp; Barber &bull; Minuman &amp; kenyamanan sesi</span>
            </div>

            <div class="gwgc-recipe-grid">
              <div class="gwgc-field">
                <label class="gwgc-label">Minuman Favorit &amp; Takaran</label>
                <input type="text" id="gwgcHospDrink" class="gwgc-input" placeholder="e.g. Iced black coffee no sugar">
              </div>
              <div class="gwgc-field">
                <label class="gwgc-label">Preferensi Suasana Obrolan</label>
                <select id="gwgcHospChat" class="gwgc-select">
                  <option value="quiet">🤫 Tenang / Quiet (Fokus relaksasi pangkas)</option>
                  <option value="chatty">💬 Ramah / Chatty (Senang berbincang santai)</option>
                </select>
              </div>
              <div class="gwgc-field">
                <label class="gwgc-label">Sensitivitas Kulit &amp; Produk</label>
                <input type="text" id="gwgcHospSens" class="gwgc-input" placeholder="e.g. Sensitif pisau razor langsung, gunakan foam hangat">
              </div>
              <div class="gwgc-field">
                <label class="gwgc-label">Catatan Tambahan (Opsional)</label>
                <input type="text" id="gwgcHospNotes" class="gwgc-input" placeholder="Contoh: Tidak suka handuk terlalu panas, sering buru-buru">
              </div>
            </div>

            <div style="display:flex; justify-content:flex-end; margin-top:10px;" id="gwgcHospSaveWrap">
              <button type="button" class="gwgc-btn-outline" style="border-color:var(--gold); color:var(--gold-bright);" onclick="GreenwoodGuestCard.saveHospitality()">
                💾 Simpan Preferensi Hospitalitas
              </button>
            </div>
          </div>

          <!-- ZONA 4: GALERI FOTO 6 SUDUT + KOMPARASI 2 KUNJUNGAN + RIWAYAT -->
          <div class="gwgc-zone">
            <div class="gwgc-zone-head">
              <h4 class="gwgc-zone-title">📷 Zona 4: Galeri Foto 4 Sudut (+ Atas &amp; Before) &amp; Komparasi Kunjungan</h4>
              <span class="gwgc-zone-sub">Depan, Samping Kiri, Samping Kanan, Belakang</span>
            </div>

            <div class="gwgc-photos-grid">
              ${[
                { key: 'front', badge: '1. DEPAN', opt: false, cap: 'Wajah & Poni', def: 'assets/cuts/cust001_front.svg?v=20261219_v50' },
                { key: 'left', badge: '2. KIRI', opt: false, cap: 'Fade & Cambang', def: 'assets/cuts/cust001_left.svg?v=20261219_v50' },
                { key: 'right', badge: '3. KANAN', opt: false, cap: 'Fade & Telinga', def: 'assets/cuts/cust001_right.svg?v=20261219_v50' },
                { key: 'back', badge: '4. BELAKANG', opt: false, cap: 'Leher & Pusar', def: 'assets/cuts/cust001_back.svg?v=20261219_v50' },
                { key: 'top', badge: '5. ATAS', opt: true, cap: 'Tekstur (Opsional)', def: 'assets/cuts/cust001_top.svg?v=20261219_v50' },
                { key: 'before', badge: 'BEFORE', opt: true, cap: 'Awal (Opsional)', def: 'assets/cuts/cust001_before.svg?v=20261219_v50' }
              ].map(p => `
                <div class="gwgc-photo-card" id="gwgcPhotoCard_${p.key}">
                  <span class="gwgc-photo-badge${p.opt ? ' is-optional' : ''}">${p.badge}</span>
                  <div class="gwgc-photo-thumb">
                    <img id="gwgcThumb_${p.key}" src="${p.def}" alt="${p.badge}">
                  </div>
                  <div class="gwgc-photo-cap">${p.cap}</div>
                  <label class="gwgc-btn-sm gwgc-photo-upload-btn" style="cursor:pointer;">
                    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/></svg>
                    <span>Upload</span>
                    <input type="file" accept="image/*" style="display:none;" onchange="GreenwoodGuestCard.uploadPhoto('${p.key}', event)">
                  </label>
                </div>
              `).join('')}
            </div>

            <div class="gwgc-compare-box">
              <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap;">
                <span class="gwgc-label" style="color:var(--gold-bright);">🔍 Komparasi 2 Kunjungan Berdampingan ("Seperti Potongan Bulan Agustus")</span>
                <div style="display:flex; gap:6px; align-items:center; flex-wrap:wrap;">
                  <select id="gwgcCompareA" class="gwgc-select" style="width:auto; font-size:11px; padding:4px 8px;" onchange="GreenwoodGuestCard.renderCompare()"></select>
                  <span style="font-size:11.5px; color:var(--muted);">vs</span>
                  <select id="gwgcCompareB" class="gwgc-select" style="width:auto; font-size:11px; padding:4px 8px;" onchange="GreenwoodGuestCard.renderCompare()"></select>
                </div>
              </div>
              <div id="gwgcCompareOut" class="gwgc-compare-grid"></div>
            </div>

            <div style="margin-top:14px;">
              <label class="gwgc-label">Timeline Riwayat Kunjungan &amp; Formula Potongan</label>
              <div class="gwgc-table-wrap">
                <table class="gwgc-table">
                  <thead>
                    <tr>
                      <th>Tanggal</th>
                      <th>No. Nota</th>
                      <th>Barber</th>
                      <th>Layanan</th>
                      <th>Detail Formula Potongan</th>
                      <th>Total</th>
                      <th>Status / Koreksi</th>
                    </tr>
                  </thead>
                  <tbody id="gwgcHistoryBody"></tbody>
                </table>
              </div>
            </div>
          </div>

          <!-- MESIN PERCAKAPAN 3-LAYER (UU PDP NO. 27/2022) -->
          <div class="gwgc-zone">
            <div class="gwgc-zone-head">
              <h4 class="gwgc-zone-title">💬 Mesin Percakapan 3-Layer (UU PDP No. 27/2022)</h4>
              <span style="font-size:11px; color:#4ade80;">🛡️ Privasi Terisolasi per Barber</span>
            </div>

            <div style="margin-bottom:12px;">
              <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap;">
                <label class="gwgc-label" style="color:var(--gold-bright);">🤝 Pesan Handover Barber (Jika Barber Langganan Libur)</label>
                <div style="display:flex; gap:6px;">
                  <button type="button" class="gwgc-btn-sm" onclick="GreenwoodGuestCard.saveHandover()">Simpan Pesan</button>
                  <button type="button" id="gwgcBtnDelHandover" class="gwgc-btn-sm del" style="display:none;" onclick="GreenwoodGuestCard.deleteHandover()">Hapus Handover</button>
                </div>
              </div>
              <div id="gwgcHandoverMeta" style="display:none; font-size:11px; color:var(--muted); margin-top:4px;"></div>
              <input type="text" id="gwgcHandoverInput" class="gwgc-input" style="margin-top:6px;" placeholder="Contoh: Aden yang menangani hari ini; tamu baru kembali dari Bali...">
            </div>

            <div style="margin-bottom:12px;">
              <div style="display:flex; justify-content:space-between; align-items:center; gap:8px;">
                <label class="gwgc-label" style="color:var(--gold-bright);">Layer 2: Topik Minat Umum (Terbuka Semua Barber &amp; Kasir)</label>
                <button type="button" class="gwgc-btn-sm" onclick="GreenwoodGuestCard.addRapportTopic()">+ Tambah Topik</button>
              </div>
              <div id="gwgcRapportPills" class="gwgc-topic-wrap"></div>
            </div>

            <div id="gwgcLayer3Box" class="gwgc-layer3-box">
              <div style="display:flex; justify-content:space-between; align-items:center; gap:6px; flex-wrap:wrap;">
                <label id="gwgcLayer3Label" class="gwgc-label" style="color:#38bdf8;">Layer 3: Catatan Obrolan Personal Anda (Privat • Kadaluarsa 60 Hari)</label>
                <span id="gwgcLayer3Hint" style="font-size:10px; color:var(--muted);">Auto-purge 60 hari • Mode tambah saja untuk Barber</span>
              </div>
              <div id="gwgcPersonalList" style="display:flex; flex-direction:column; gap:8px; margin-top:8px;"></div>
              <div style="display:flex; gap:8px; margin-top:10px;">
                <input type="text" id="gwgcNewPersonalNote" class="gwgc-input" style="flex:1;" placeholder="Catat topik pembicaraan (cth: Berlibur ke Bali 15 Des, tanyakan kesannya)...">
                <button type="button" class="gwgc-btn-gold" style="padding:7px 12px; font-size:11.5px;" onclick="GreenwoodGuestCard.addPersonalNote()">+ Simpan Catatan</button>
              </div>
              <div style="font-size:10px; color:var(--muted); margin-top:5px;">
                ⚠️ Anti-Poaching &amp; UU PDP: Dilarang mencatat nomor WA pribadi/transaksi luar, kata kasar, isu SARA, politik, medis, atau keuangan.
              </div>
            </div>
          </div>

          <div class="gwgc-footer-bar">
            <button type="button" id="gwgcBtnWaReminder" class="gwgc-btn-outline" style="color:#4ade80; border-color:rgba(37,211,102,0.45);" onclick="GreenwoodGuestCard.sendWaFollowUp()">
              💬 WhatsApp Pengingat 35 Hari
            </button>
            <div style="display:flex; gap:8px; flex-wrap:wrap;">
              <button type="button" class="gwgc-btn-outline" style="color:var(--gold-bright);" onclick="GreenwoodGuestCard.openConsent()">🛡️ Kelola Izin UU PDP</button>
              <button type="button" class="gwgc-btn-outline" onclick="GreenwoodGuestCard.close()">Tutup Kartu Tamu</button>
            </div>
          </div>
        </div>
      </div>

      <!-- MODAL PERSETUJUAN FOTO TAMU (UU PDP NO. 27/2022) -->
      <div class="gwgc-backdrop" id="gwgcModalConsent" style="z-index:550;">
        <div class="gwgc-box gwgc-consent">
          <div class="gwgc-titlebar">
            <h3 class="gwgc-title">🛡️ Persetujuan Foto Tamu (UU PDP No. 27/2022)</h3>
            <button type="button" class="gwgc-close" onclick="GreenwoodGuestCard.closeConsent()">&times;</button>
          </div>
          <div style="font-size:12.5px; color:var(--muted); line-height:1.5; margin-bottom:12px;">
            Sesuai UU Pelindungan Data Pribadi (UU No. 27 Tahun 2022), pengambilan dan penyimpanan foto pelanggan wajib memiliki persetujuan eksplisit.
          </div>
          <div style="background:rgba(197,155,72,0.12); border-left:3px solid var(--gold); padding:10px 12px; border-radius:6px; margin-bottom:14px;">
            <div style="font-size:10.5px; text-transform:uppercase; color:var(--gold-bright); font-weight:700; margin-bottom:4px;">Naskah Resmi Barber ke Tamu (SOP Konsultasi):</div>
            <div style="font-size:12px; font-style:italic; line-height:1.45;">
              "Boleh saya foto rambutnya dari depan, samping dan belakang? Fotonya hanya disimpan di catatan Bapak, supaya barber mana pun bisa mengulang potongan ini persis sama. Tidak akan kami unggah ke mana pun tanpa izin Bapak."
            </div>
          </div>
          <div style="display:flex; flex-direction:column; gap:10px;">
            <label class="gwgc-consent-opt">
              <input type="checkbox" id="gwgcConsentRef" style="margin-top:3px; accent-color:var(--gold);">
              <div>
                <div style="font-weight:700; font-size:13px;">1. Foto Referensi Pangkas Internal (Wajib Izin)</div>
                <div style="font-size:11.5px; color:var(--muted); margin-top:2px;">Foto pangkas 4 sudut disimpan di Kartu Tamu privat agar barber dapat mengulang potongan persis sama di kunjungan berikutnya.</div>
              </div>
            </label>
            <label class="gwgc-consent-opt">
              <input type="checkbox" id="gwgcConsentPortfolio" style="margin-top:3px; accent-color:var(--gold);">
              <div>
                <div style="font-weight:700; font-size:13px;">2. Publikasi Portofolio Medsos (Opt-in Terpisah)</div>
                <div style="font-size:11.5px; color:var(--muted); margin-top:2px;">Greenwood Barbers diizinkan menampilkan hasil pangkas untuk portofolio resmi. (Bukan default).</div>
              </div>
            </label>
          </div>
          <div class="gwgc-footer-bar">
            <button type="button" class="gwgc-btn-outline" style="color:#f87171; border-color:rgba(239,68,68,0.45);" onclick="GreenwoodGuestCard.withdrawConsent()">🗑️ Cabut Izin &amp; Hapus Foto</button>
            <div style="display:flex; gap:8px;">
              <button type="button" class="gwgc-btn-outline" onclick="GreenwoodGuestCard.closeConsent()">Batal</button>
              <button type="button" class="gwgc-btn-gold" onclick="GreenwoodGuestCard.saveConsent()">💾 Simpan Persetujuan</button>
            </div>
          </div>
        </div>
      </div>
    `;
    document.body.appendChild(wrap);
  }

  function ensureMounted() {
    if (mounted) return;
    injectStyles();
    injectModals();
    mounted = true;
  }

  function selectVerdict(val) {
    const inp = document.getElementById('gwgcVerdictValue');
    if (inp) inp.value = val;
    const map = { loved: 'gwgcVerdictLoved', fine: 'gwgcVerdictFine', change: 'gwgcVerdictChange' };
    Object.keys(map).forEach(k => {
      const btn = document.getElementById(map[k]);
      if (btn) btn.className = (k === val) ? `gwgc-verdict-btn active-${k}` : 'gwgc-verdict-btn';
    });
  }

  function renderCompare() {
    if (!activeGuestCard) return;
    const selA = document.getElementById('gwgcCompareA');
    const selB = document.getElementById('gwgcCompareB');
    const out = document.getElementById('gwgcCompareOut');
    if (!selA || !selB || !out) return;

    const vA = (activeGuestCard.allVisits || []).find(v => (v.visitId === selA.value || v.date === selA.value));
    const vB = (activeGuestCard.allVisits || []).find(v => (v.visitId === selB.value || v.date === selB.value));
    if (!vA || !vB || !vA.cutRecord || !vB.cutRecord) return;

    const cardHtml = (v, label) => `
      <div class="gwgc-compare-card">
        <div style="display:flex; justify-content:space-between; align-items:center; border-bottom:1px solid var(--border); padding-bottom:4px; margin-bottom:8px;">
          <strong style="color:var(--gold-bright); font-size:12px;">${label}: ${esc(v.date)}</strong>
          <span style="font-size:11px; color:var(--muted);">${esc(v.barberName || '-')}</span>
        </div>
        <div style="width:100%; height:130px; border-radius:6px; overflow:hidden; background:#040d09; margin-bottom:8px;">
          <img src="${esc(safePhoto(v.cutRecord.photos && v.cutRecord.photos.front, 'assets/cuts/cust001_front.svg?v=20261219_v50'))}" style="width:100%; height:100%; object-fit:cover;">
        </div>
        <div style="font-size:12.5px; font-weight:700;">${esc(v.cutRecord.styleName || '-')}</div>
        <div style="font-size:11px; color:var(--muted); margin-top:2px;">Samping: <strong>${esc(v.cutRecord.sidesBackGuard || '-')}</strong></div>
        <div style="font-size:11px; color:var(--muted); margin-top:2px;">Atas: <strong>${esc(v.cutRecord.topLengthTechnique || '-')}</strong></div>
        <div style="font-size:11px; color:var(--muted); margin-top:2px;">Leher: <strong>${esc(v.cutRecord.neckline || '-')}</strong></div>
        <div style="margin-top:6px; font-size:11px; color:var(--gold-bright);">Verdict: ${v.cutRecord.verdict === 'loved' ? '❤️ Loved It' : (v.cutRecord.verdict === 'fine' ? '👍 Fine' : '🔄 Change')}</div>
      </div>
    `;
    out.innerHTML = cardHtml(vA, 'Kunjungan A') + cardHtml(vB, 'Kunjungan B');
  }

  function populateComparison(visits) {
    const selA = document.getElementById('gwgcCompareA');
    const selB = document.getElementById('gwgcCompareB');
    const out = document.getElementById('gwgcCompareOut');
    if (!selA || !selB || !out) return;
    const cutVisits = (visits || []).filter(v => v && v.cutRecord);
    if (cutVisits.length < 2) {
      selA.innerHTML = '<option value="">(Butuh min. 2 kunjungan)</option>';
      selB.innerHTML = '<option value="">(Butuh min. 2 kunjungan)</option>';
      out.innerHTML = '<div style="grid-column:1/-1; color:var(--muted); font-size:11.5px; text-align:center; padding:10px;">Komparasi berdampingan akan aktif setelah tamu memiliki minimal 2 riwayat potongan tersimpan.</div>';
      return;
    }
    const opts = cutVisits.map(v => `<option value="${esc(v.visitId || v.date)}">${esc(v.date)} &bull; ${esc(v.serviceName || 'The Cut')} (${esc(v.cutRecord.styleName || 'Gaya')})</option>`).join('');
    selA.innerHTML = opts;
    selB.innerHTML = opts;
    selA.selectedIndex = 0;
    selB.selectedIndex = Math.min(1, cutVisits.length - 1);
    renderCompare();
  }

  function renderHistory(visits) {
    const tbody = document.getElementById('gwgcHistoryBody');
    if (!tbody) return;
    if (!visits || visits.length === 0) {
      tbody.innerHTML = '<tr><td colspan="7" style="text-align:center; padding:14px; color:var(--muted);">Belum ada riwayat pangkas.</td></tr>';
      return;
    }
    const role = GreenwoodAdminDB.getActiveRole();
    const canVoid = ['Owner', 'Manager', 'Cashier'].includes(role);
    const canRestore = ['Owner', 'Manager'].includes(role);
    tbody.innerHTML = visits.map((h, i) => {
      const cut = h.cutRecord;
      const formula = cut
        ? [cut.styleName, cut.sidesBackGuard, cut.topLengthTechnique].filter(Boolean).join(' • ') || '-'
        : (h.notes || '-');
      const stLow = String(h.status || '').toLowerCase();
      const isCancelled = stLow === 'cancelled' || stLow === 'no-show' || stLow === 'dibatalkan';
      const visitKey = String(h.receiptId || h.bookingCode || h.visitId || `idx:${i}`).trim();
      const safeKey = visitKey.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
      const safeLabel = String(h.receiptId || h.bookingCode || h.date || '').replace(/\\/g, '\\\\').replace(/'/g, "\\'");
      let statusHtml = (cut && cut.isComplete)
        ? '<span style="color:#4ade80; font-weight:700;">✓ Lengkap (Resep+Foto)</span>'
        : '<span style="color:var(--muted);">Belum Lengkap</span>';
      if (isCancelled) {
        statusHtml = '<span style="display:inline-block;padding:2px 7px;border-radius:999px;font-size:10.5px;font-weight:700;background:rgba(239,68,68,0.16);color:#fca5a5;border:1px solid rgba(239,68,68,0.4);">✖ Dibatalkan / Salah Input</span>';
        if (canRestore) {
          statusHtml += `<div style="margin-top:4px;"><button type="button" style="font-size:10.5px;padding:2px 7px;border-radius:6px;border:1px solid #38bdf8;background:transparent;color:#7dd3fc;cursor:pointer;" onclick="GreenwoodGuestCard.restoreVisit('${esc(safeKey)}','${esc(safeLabel)}')">↩ Pulihkan</button></div>`;
        }
      } else if (canVoid && (stLow === 'completed' || stLow === 'in-progress' || stLow === 'confirmed' || String(h.receiptId || '').startsWith('RCP-'))) {
        statusHtml += `<div style="margin-top:4px;"><button type="button" style="font-size:10.5px;padding:2px 7px;border-radius:6px;border:1px solid rgba(239,68,68,0.55);background:transparent;color:#fca5a5;cursor:pointer;" onclick="GreenwoodGuestCard.voidVisit('${esc(safeKey)}','${esc(safeLabel)}')">✖ Salah Input</button></div>`;
      }
      const totalHtml = isCancelled
        ? `<span style="text-decoration:line-through;color:var(--muted);">${rupiah(h.total || 0)}</span>`
        : `<strong>${rupiah(h.total || 0)}</strong>`;
      return `
        <tr${isCancelled ? ' style="opacity:0.72;"' : ''}>
          <td>${esc(h.date || '-')}</td>
          <td><code>${esc(h.receiptId || h.bookingCode || '-')}</code></td>
          <td>${esc(h.barberName || '-')}</td>
          <td>${esc(h.serviceName || '-')}</td>
          <td style="color:var(--gold-bright);">${esc(formula)}</td>
          <td>${totalHtml}</td>
          <td>${statusHtml}</td>
        </tr>
      `;
    }).join('');
  }

  function renderRapport(topics) {
    const box = document.getElementById('gwgcRapportPills');
    if (!box) return;
    const role = GreenwoodAdminDB.getActiveRole();
    const canMod = role === 'Owner' || role === 'Manager';
    if (!topics || topics.length === 0) {
      box.innerHTML = '<span style="font-size:11.5px; color:var(--muted); font-style:italic;">Belum ada topik minat. Klik "+ Tambah Topik" untuk mencatat minat umum tamu.</span>';
      return;
    }
    box.innerHTML = topics.map(t => {
      const safeJs = String(t).replace(/\\/g, '\\\\').replace(/'/g, "\\'");
      return `<span class="gwgc-topic-pill"><span>${esc(t)}</span>${canMod ? `<span class="gwgc-topic-rm" onclick="GreenwoodGuestCard.removeRapportTopic('${esc(safeJs)}')">&times;</span>` : ''}</span>`;
    }).join('');
  }

  function renderPersonalNotes(notes) {
    const box = document.getElementById('gwgcPersonalList');
    if (!box) return;
    const role = GreenwoodAdminDB.getActiveRole();
    const canMod = role === 'Owner' || role === 'Manager';
    if (role === 'Cashier') {
      box.innerHTML = '<div style="font-size:12px; color:var(--muted); font-style:italic;">Catatan personal Barber dilindungi dari akses Kasir.</div>';
      return;
    }
    const list = (notes || []).filter(n => n.layer === 'personal');
    if (list.length === 0) {
      box.innerHTML = '<div style="font-size:12px; color:var(--muted); font-style:italic;">Belum ada catatan obrolan personal aktif.</div>';
      return;
    }
    box.innerHTML = list.map(n => {
      const expStr = n.expiresAt ? new Date(n.expiresAt).toLocaleDateString('id-ID', { day: 'numeric', month: 'short' }) : '60 hari';
      const author = n.authorAccount ? `${n.authorBarberName || 'Barber'} (@${n.authorAccount})` : (n.authorBarberName || 'Barber');
      const risk = n.risk || (GreenwoodAdminDB.scanNoteRisk ? GreenwoodAdminDB.scanNoteRisk(n.text) : { isRisky: false });
      const riskCls = (canMod && risk && risk.isRisky) ? (risk.severity === 'high' ? ' is-risk-high' : ' is-risk-med') : '';
      const safeCid = esc(activeCustomerDetail.id).replace(/'/g, "\\'");
      const safeNid = esc(n.id).replace(/'/g, "\\'");
      return `
        <div class="gwgc-note-card${riskCls}">
          <div style="flex:1; min-width:0;">
            ${risk && risk.isRisky ? `<div style="font-size:10.5px; color:#fca5a5; font-weight:700; margin-bottom:2px;">⚠️ ${esc((risk.categories || []).join(' / '))}</div>` : ''}
            <div style="font-size:12.5px;">"${esc(n.text)}"</div>
            <div class="gwgc-note-meta">Oleh: <strong>${esc(author)}</strong> &bull; ${n.isDone ? '✓ Selesai' : `Aktif (Kadaluarsa: ${expStr})`}</div>
          </div>
          <div style="display:flex; gap:5px; flex-wrap:wrap;">
            ${!n.isDone ? `<button type="button" class="gwgc-btn-sm" onclick="GreenwoodGuestCard.markNoteDone('${safeCid}','${safeNid}')">✓ Selesai</button>` : ''}
            ${canMod ? `<button type="button" class="gwgc-btn-sm" onclick="GreenwoodGuestCard.editPersonalNote('${safeCid}','${safeNid}')">Edit</button>` : ''}
            ${canMod ? `<button type="button" class="gwgc-btn-sm del" onclick="GreenwoodGuestCard.deletePersonalNote('${safeCid}','${safeNid}')">Hapus</button>` : ''}
          </div>
        </div>
      `;
    }).join('');
  }

  function open(custId, opts) {
    if (typeof GreenwoodAdminDB === 'undefined') return;
    ensureMounted();
    if (opts && typeof opts.onUpdate === 'function') onUpdateCb = opts.onUpdate;

    const card = GreenwoodAdminDB.getGuestCard(custId);
    if (!card) return;
    activeCustomerDetail = card.customer;
    activeGuestCard = card;

    const role = GreenwoodAdminDB.getActiveRole();
    const canMod = role === 'Owner' || role === 'Manager';
    const last = card.lastCut || {};
    const perms = card.permissions || {};

    document.getElementById('gwgcModalTitle').textContent = `🪞 Kartu Tamu & Detail Potongan: ${card.customer.name}`;

    const cb = document.getElementById('gwgcConsentBadge');
    if (card.consent && card.consent.referencePhotos) {
      cb.className = 'gwgc-consent-pill ok';
      cb.textContent = '🟢 Izin Foto UU PDP Aktif';
    } else {
      cb.className = 'gwgc-consent-pill warn';
      cb.textContent = '⚠️ Belum Izin Foto UU PDP';
    }

    const fAlert = document.getElementById('gwgcFollowUpAlert');
    if (card.pendingFollowUp) {
      fAlert.style.display = 'flex';
      document.getElementById('gwgcFollowUpText').textContent = `"${card.pendingFollowUp.followUpText || card.pendingFollowUp.text}"`;
    } else {
      fAlert.style.display = 'none';
    }

    // Zona 1
    document.getElementById('gwgcAvatarImg').src = safePhoto(last.photos && last.photos.front, 'assets/cuts/cust001_front.svg?v=20261219_v50');
    document.getElementById('gwgcGuestName').textContent = card.customer.name;
    document.getElementById('gwgcTierBadge').textContent = (card.customer.tags && card.customer.tags.includes('VIP')) ? '⭐ VIP' : 'Reguler';
    document.getElementById('gwgcHowToAddress').textContent = `Sapaan: ${card.customer.howToAddress || card.customer.name.split(' ')[0]}`;
    document.getElementById('gwgcVisitsCount').textContent = `${card.customer.visitCount || 0}x`;
    document.getElementById('gwgcLastVisit').textContent = card.customer.lastVisit || '-';
    document.getElementById('gwgcUsualBarber').textContent = card.customer.lastBarber || 'Barber';
    document.getElementById('gwgcPhone').textContent = card.customer.phone || '-';
    document.getElementById('gwgcRepeatWrap').style.display = perms.canEditRecipe ? 'flex' : 'none';

    // Zona 2 (12 Fixed Recipe Fields)
    const canEditRecipe = Boolean(perms.canEditRecipe);
    const setVal = (id, val, disabled) => {
      const el = document.getElementById(id);
      if (el) { el.value = val; el.disabled = Boolean(disabled); }
    };
    setVal('gwgcStyleName', last.styleName || '', !canEditRecipe);
    setVal('gwgcSidesBack', last.sidesBackGuard || '', !canEditRecipe);
    setVal('gwgcFadeType', last.fadeHeightType || 'Mid, skin / drop / taper', !canEditRecipe);
    setVal('gwgcTopLength', last.topLengthTechnique || '', !canEditRecipe);
    setVal('gwgcFringePart', last.fringePart || 'Forward fringe, no part', !canEditRecipe);
    setVal('gwgcNeckline', last.neckline || 'Tapered / natural', !canEditRecipe);
    setVal('gwgcBeard', last.beard || '', !canEditRecipe);
    setVal('gwgcProducts', last.productsUsed || '', !canEditRecipe);
    setVal('gwgcStyling', last.styling || '', !canEditRecipe);
    setVal('gwgcHairNotes', last.hairNotes || '', !canEditRecipe);
    setVal('gwgcNextTime', last.nextTimeNotes || '', !canEditRecipe);
    selectVerdict(last.verdict || 'loved');
    ['gwgcVerdictLoved', 'gwgcVerdictFine', 'gwgcVerdictChange'].forEach(id => {
      const b = document.getElementById(id);
      if (b) b.disabled = !canEditRecipe;
    });
    document.getElementById('gwgcSaveRecipeWrap').style.display = canEditRecipe ? 'flex' : 'none';

    // Zona 3 (Hospitality)
    const hosp = card.hospitality || {};
    const canEditHosp = Boolean(perms.canEditHospitality);
    setVal('gwgcHospDrink', hosp.drinkPreference || '', !canEditHosp);
    setVal('gwgcHospChat', hosp.chatPreference || 'quiet', !canEditHosp);
    setVal('gwgcHospSens', hosp.sensitivities || '', !canEditHosp);
    setVal('gwgcHospNotes', hosp.specialNotes || '', !canEditHosp);
    document.getElementById('gwgcHospSaveWrap').style.display = canEditHosp ? 'flex' : 'none';

    // Zona 4 (6-Angle Photos + Comparison + History)
    const photos = last.photos || {};
    const defaults = {
      front: 'assets/cuts/cust001_front.svg?v=20261219_v50',
      left: 'assets/cuts/cust001_left.svg?v=20261219_v50',
      right: 'assets/cuts/cust001_right.svg?v=20261219_v50',
      back: 'assets/cuts/cust001_back.svg?v=20261219_v50',
      top: 'assets/cuts/cust001_top.svg?v=20261219_v50',
      before: 'assets/cuts/cust001_before.svg?v=20261219_v50'
    };
    Object.keys(defaults).forEach(k => {
      const img = document.getElementById('gwgcThumb_' + k);
      if (img) img.src = safePhoto(photos[k], defaults[k]);
    });
    document.querySelectorAll('.gwgc-photo-upload-btn').forEach(lbl => {
      lbl.style.display = perms.canUploadPhotos ? 'inline-flex' : 'none';
    });
    populateComparison(card.allVisits);
    renderHistory(card.allVisits);

    // 3-Layer Conversation Engine
    const handoverObj = card.customer.handoverNote || {};
    const hText = handoverObj.text || '';
    document.getElementById('gwgcHandoverInput').value = hText;
    document.getElementById('gwgcBtnDelHandover').style.display = (canMod && hText.trim()) ? 'inline-block' : 'none';
    const hMeta = document.getElementById('gwgcHandoverMeta');
    if (hText.trim() && handoverObj.authorBarberName) {
      hMeta.textContent = `Ditulis oleh: ${handoverObj.authorBarberName}`;
      hMeta.style.display = 'block';
    } else {
      hMeta.style.display = 'none';
    }
    renderRapport(card.rapportTopics);

    const l3Box = document.getElementById('gwgcLayer3Box');
    l3Box.style.display = (role === 'Cashier') ? 'none' : 'block';
    document.getElementById('gwgcLayer3Label').textContent = canMod
      ? 'Layer 3: Semua Catatan Obrolan Barber (Mode Monitoring & Moderasi)'
      : 'Layer 3: Catatan Obrolan Personal Anda (Privat • Hanya Terlihat oleh Anda)';
    document.getElementById('gwgcLayer3Hint').textContent = canMod
      ? 'Owner & Manager dapat Edit / Hapus (tercatat di Audit Trail)'
      : 'Auto-purge 60 hari • Barber hanya dapat menambah';
    renderPersonalNotes(card.conversationNotes);

    document.getElementById('gwgcBtnWaReminder').style.display = perms.canViewPhone ? 'inline-flex' : 'none';
    document.getElementById('gwgcModalDetail').style.display = 'flex';
  }

  function close() {
    const m = document.getElementById('gwgcModalDetail');
    if (m) m.style.display = 'none';
    activeCustomerDetail = null;
    activeGuestCard = null;
  }

  function repeatLastCut() {
    if (!activeCustomerDetail) return;
    const recipe = GreenwoodAdminDB.repeatLastCut(activeCustomerDetail.id);
    if (!recipe) {
      alert('Belum ada resep kunjungan sebelumnya untuk disalin.');
      return;
    }
    document.getElementById('gwgcStyleName').value = recipe.styleName || '';
    document.getElementById('gwgcSidesBack').value = recipe.sidesBackGuard || '';
    document.getElementById('gwgcFadeType').value = recipe.fadeHeightType || 'Mid, skin / drop / taper';
    document.getElementById('gwgcTopLength').value = recipe.topLengthTechnique || '';
    document.getElementById('gwgcFringePart').value = recipe.fringePart || 'Forward fringe, no part';
    document.getElementById('gwgcNeckline').value = recipe.neckline || 'Tapered / natural';
    document.getElementById('gwgcBeard').value = recipe.beard || '';
    document.getElementById('gwgcProducts').value = recipe.productsUsed || '';
    document.getElementById('gwgcStyling').value = recipe.styling || '';
    document.getElementById('gwgcHairNotes').value = recipe.hairNotes || '';
    document.getElementById('gwgcNextTime').value = recipe.nextTimeNotes || '';
    selectVerdict(recipe.verdict || 'loved');
    alert('⚡ Resep pangkas terakhir berhasil disalin ke formulir hari ini!');
  }

  function saveCutRecord() {
    if (!activeCustomerDetail) return;
    const photos = {
      front: safePhoto(document.getElementById('gwgcThumb_front')?.src, ''),
      left: safePhoto(document.getElementById('gwgcThumb_left')?.src, ''),
      right: safePhoto(document.getElementById('gwgcThumb_right')?.src, ''),
      back: safePhoto(document.getElementById('gwgcThumb_back')?.src, ''),
      top: safePhoto(document.getElementById('gwgcThumb_top')?.src, ''),
      before: safePhoto(document.getElementById('gwgcThumb_before')?.src, '')
    };
    const data = {
      styleName: document.getElementById('gwgcStyleName').value.trim(),
      sidesBackGuard: document.getElementById('gwgcSidesBack').value.trim(),
      fadeHeightType: document.getElementById('gwgcFadeType').value,
      topLengthTechnique: document.getElementById('gwgcTopLength').value.trim(),
      fringePart: document.getElementById('gwgcFringePart').value,
      neckline: document.getElementById('gwgcNeckline').value,
      beard: document.getElementById('gwgcBeard').value.trim(),
      productsUsed: document.getElementById('gwgcProducts').value.trim(),
      styling: document.getElementById('gwgcStyling').value.trim(),
      hairNotes: document.getElementById('gwgcHairNotes').value.trim(),
      verdict: document.getElementById('gwgcVerdictValue').value || 'loved',
      nextTimeNotes: document.getElementById('gwgcNextTime').value.trim(),
      photos: photos
    };
    const res = GreenwoodAdminDB.saveCutRecord(activeCustomerDetail.id, null, data);
    if (res) {
      alert('✅ Formula resep potongan berhasil disimpan ke Kartu Tamu!');
      open(activeCustomerDetail.id);
      notifyParent();
    }
  }

  function saveHospitality() {
    if (!activeCustomerDetail) return;
    GreenwoodAdminDB.saveHospitalityPreferences(activeCustomerDetail.id, {
      drinkPreference: document.getElementById('gwgcHospDrink').value.trim(),
      chatPreference: document.getElementById('gwgcHospChat').value,
      sensitivities: document.getElementById('gwgcHospSens').value.trim(),
      specialNotes: document.getElementById('gwgcHospNotes').value.trim()
    });
    alert('✅ Preferensi hospitalitas tamu berhasil disimpan!');
    open(activeCustomerDetail.id);
    notifyParent();
  }

  function uploadPhoto(angle, event) {
    const file = event.target.files && event.target.files[0];
    if (!file || !activeCustomerDetail) return;
    const reader = new FileReader();
    reader.onload = function (e) {
      const img = new Image();
      img.onload = function () {
        const dataUrl = (typeof GreenwoodAdminDB !== 'undefined' && GreenwoodAdminDB.compressPhotoForCloud)
          ? GreenwoodAdminDB.compressPhotoForCloud(img, 6400)
          : (function () {
              const maxDim = 300;
              let w = img.width, h = img.height;
              if (w > maxDim || h > maxDim) {
                if (w > h) { h = Math.round((h * maxDim) / w); w = maxDim; }
                else { w = Math.round((w * maxDim) / h); h = maxDim; }
              }
              const canvas = document.createElement('canvas');
              canvas.width = w; canvas.height = h;
              canvas.getContext('2d').drawImage(img, 0, 0, w, h);
              return canvas.toDataURL('image/jpeg', 0.62);
            })();

        const thumb = document.getElementById('gwgcThumb_' + angle);
        if (thumb) thumb.src = dataUrl;
        if (angle === 'front') {
          const av = document.getElementById('gwgcAvatarImg');
          if (av) av.src = dataUrl;
        }
        GreenwoodAdminDB.savePhotoAngle(activeCustomerDetail.id, angle, dataUrl);
        if (event && event.target) event.target.value = '';
        const card = document.getElementById('gwgcPhotoCard_' + angle);
        if (card) {
          card.style.borderColor = '#4ade80';
          card.style.boxShadow = '0 0 12px rgba(74,222,128,0.4)';
          setTimeout(() => { card.style.borderColor = ''; card.style.boxShadow = ''; }, 1800);
        }
        notifyParent();
      };
      img.src = e.target.result;
    };
    reader.readAsDataURL(file);
  }

  function saveHandover() {
    if (!activeCustomerDetail) return;
    const val = document.getElementById('gwgcHandoverInput').value.trim();
    const ok = GreenwoodAdminDB.saveHandoverNote(activeCustomerDetail.id, val);
    if (!ok) {
      alert('Kebijakan Append-Only: Barber tidak dapat menghapus pesan handover yang sudah ada. Hubungi Owner/Manager.');
      open(activeCustomerDetail.id);
      return;
    }
    alert('🤝 Pesan handover barber berhasil disimpan!');
    open(activeCustomerDetail.id);
    notifyParent();
  }

  function deleteHandover() {
    if (!activeCustomerDetail) return;
    const reason = prompt('Alasan penghapusan pesan handover (tercatat di Audit Trail):', 'Moderasi kebijakan toko');
    if (reason === null) return;
    if (GreenwoodAdminDB.deleteHandoverNote(activeCustomerDetail.id, reason.trim() || 'Moderasi')) {
      open(activeCustomerDetail.id);
      notifyParent();
    }
  }

  function addRapportTopic() {
    if (!activeCustomerDetail) return;
    const topic = prompt('Masukkan topik minat umum tamu (contoh: Golf, Otomotif, Kopi KBP):');
    if (!topic || !topic.trim()) return;
    const list = (activeGuestCard && activeGuestCard.rapportTopics) ? activeGuestCard.rapportTopics.slice() : [];
    if (!list.includes(topic.trim())) {
      list.push(topic.trim());
      GreenwoodAdminDB.saveRapportTopics(activeCustomerDetail.id, list);
      open(activeCustomerDetail.id);
      notifyParent();
    }
  }

  function removeRapportTopic(topic) {
    if (!activeCustomerDetail) return;
    const reason = prompt(`Alasan menghapus topik "${topic}":`, 'Moderasi');
    if (reason === null) return;
    const list = (activeGuestCard && activeGuestCard.rapportTopics) ? activeGuestCard.rapportTopics.filter(t => t !== topic) : [];
    GreenwoodAdminDB.saveRapportTopics(activeCustomerDetail.id, list, reason.trim() || 'Moderasi');
    open(activeCustomerDetail.id);
    notifyParent();
  }

  function addPersonalNote() {
    if (!activeCustomerDetail) return;
    const inp = document.getElementById('gwgcNewPersonalNote');
    const txt = (inp && inp.value || '').trim();
    if (!txt) return;
    const added = GreenwoodAdminDB.addConversationNote(activeCustomerDetail.id, {
      layer: 'personal',
      text: txt,
      followUp: true,
      followUpText: txt
    });
    inp.value = '';
    if (added && added.risk && added.risk.isRisky) {
      alert(`⚠️ Catatan tersimpan, namun terdeteksi kata berisiko (${added.risk.categories.join(', ')}). Ditandai untuk tinjauan Owner/Manager.`);
    }
    open(activeCustomerDetail.id);
    notifyParent();
  }

  function markNoteDone(custId, noteId) {
    GreenwoodAdminDB.markFollowUpDone(custId, noteId);
    open(custId);
    notifyParent();
  }

  function markFollowUpDone() {
    if (!activeCustomerDetail || !activeGuestCard || !activeGuestCard.pendingFollowUp) return;
    markNoteDone(activeCustomerDetail.id, activeGuestCard.pendingFollowUp.id);
  }

  function editPersonalNote(custId, noteId) {
    const existing = (activeGuestCard && activeGuestCard.conversationNotes || []).find(n => n.id === noteId);
    const next = prompt('Edit isi catatan (teks asli tetap tersimpan di Audit Trail):', existing ? existing.text : '');
    if (next === null || !next.trim()) return;
    const reason = prompt('Alasan moderasi:', 'Koreksi redaksi');
    if (reason === null) return;
    const res = GreenwoodAdminDB.editConversationNote(custId, noteId, next.trim(), reason.trim() || 'Koreksi');
    if (res && !res.ok) alert(res.error || 'Gagal mengedit.');
    open(custId);
    notifyParent();
  }

  function deletePersonalNote(custId, noteId) {
    const reason = prompt('Alasan penghapusan catatan (tercatat di Audit Trail):', 'Konten tidak sesuai kebijakan');
    if (reason === null) return;
    if (!confirm('Hapus catatan ini dari Kartu Tamu?')) return;
    const res = GreenwoodAdminDB.deleteConversationNote(custId, noteId, reason.trim() || 'Moderasi');
    if (res && !res.ok) alert(res.error || 'Gagal menghapus.');
    open(custId);
    notifyParent();
  }

  function openConsent() {
    if (!activeGuestCard) return;
    document.getElementById('gwgcConsentRef').checked = Boolean(activeGuestCard.consent && activeGuestCard.consent.referencePhotos);
    document.getElementById('gwgcConsentPortfolio').checked = Boolean(activeGuestCard.consent && activeGuestCard.consent.portfolioUse);
    document.getElementById('gwgcModalConsent').style.display = 'flex';
  }

  function closeConsent() {
    const m = document.getElementById('gwgcModalConsent');
    if (m) m.style.display = 'none';
  }

  function saveConsent() {
    if (!activeCustomerDetail) return;
    GreenwoodAdminDB.recordPhotoConsent(activeCustomerDetail.id, {
      referencePhotos: document.getElementById('gwgcConsentRef').checked,
      portfolioUse: document.getElementById('gwgcConsentPortfolio').checked
    });
    alert('🛡️ Persetujuan UU PDP berhasil dicatat dalam audit trail!');
    closeConsent();
    open(activeCustomerDetail.id);
    notifyParent();
  }

  function withdrawConsent() {
    if (!activeCustomerDetail) return;
    if (!confirm('Peringatan UU PDP: Cabut izin foto tamu ini? Seluruh foto pangkas akan DIHAPUS PERMANEN.')) return;
    GreenwoodAdminDB.withdrawPhotoConsent(activeCustomerDetail.id);
    alert('🗑️ Izin foto dicabut & seluruh foto pangkas telah dihapus permanen.');
    closeConsent();
    open(activeCustomerDetail.id);
    notifyParent();
  }

  function sendWaFollowUp() {
    if (!activeCustomerDetail) return;
    const raw = activeCustomerDetail.rawPhone || activeCustomerDetail.phone || '';
    const digits = GreenwoodAdminDB.normalizePhoneDigits ? GreenwoodAdminDB.normalizePhoneDigits(raw) : String(raw).replace(/\D/g, '');
    if (!digits) { alert('Nomor WhatsApp tamu belum tersedia.'); return; }
    const msg = `Halo ${activeCustomerDetail.name},\n\nTerima kasih telah mempercayakan perawatan rambut Anda di Greenwood Barbers. Formula potongan rambut Anda telah tersimpan rapi di Kartu Tamu digital kami untuk kunjungan berikutnya.\n\nIngin menjadwalkan sesi pangkas kembali bersama ${activeCustomerDetail.lastBarber || 'barber pilihan Anda'}?\n\nhttps://greenwood.id/booking.html`;
    window.open(`https://wa.me/${digits}?text=${encodeURIComponent(msg)}`, '_blank', 'noopener');
  }

  function voidVisit(visitKey, label) {
    if (!activeCustomerDetail || !GreenwoodAdminDB.markVisitVoided) return;
    const ok = confirm(
      `Tandai kunjungan ${label || visitKey} sebagai SALAH INPUT / DIBATALKAN?\n\n` +
      `• Hitungan kunjungan & total belanja tamu otomatis dihitung ulang dan disinkronkan ke Cloud.\n` +
      `• Resep & foto potongan tetap aman tersimpan.`
    );
    if (!ok) return;
    const res = GreenwoodAdminDB.markVisitVoided(activeCustomerDetail.id, visitKey, 'Salah input kasir');
    if (!res || !res.ok) {
      alert((res && res.error) || 'Gagal membatalkan kunjungan.');
      return;
    }
    open(activeCustomerDetail.id);
    notifyParent();
  }

  function restoreVisit(visitKey, label) {
    if (!activeCustomerDetail || !GreenwoodAdminDB.restoreVoidedVisit) return;
    if (!confirm(`Pulihkan kunjungan ${label || visitKey} kembali ke hitungan kunjungan aktif?`)) return;
    const res = GreenwoodAdminDB.restoreVoidedVisit(activeCustomerDetail.id, visitKey);
    if (!res || !res.ok) {
      alert((res && res.error) || 'Gagal memulihkan kunjungan.');
      return;
    }
    open(activeCustomerDetail.id);
    notifyParent();
  }

  global.GreenwoodGuestCard = {
    open,
    close,
    selectVerdict,
    repeatLastCut,
    saveCutRecord,
    saveHospitality,
    uploadPhoto,
    renderCompare,
    saveHandover,
    deleteHandover,
    addRapportTopic,
    removeRapportTopic,
    addPersonalNote,
    markNoteDone,
    markFollowUpDone,
    editPersonalNote,
    deletePersonalNote,
    openConsent,
    closeConsent,
    saveConsent,
    withdrawConsent,
    sendWaFollowUp,
    voidVisit,
    restoreVisit
  };
})(window);
