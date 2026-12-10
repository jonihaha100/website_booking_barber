# Greenwood Barbers — Aturan UX Kasir & Pembayaran

1. **Hanya 3 Metode Pembayaran di POS:** `💵 Tunai`, `💳 Credit`, dan `📱 QRIS`. Jangan tambahkan metode lain (seperti Virtual Account atau Transfer/EDC) kecuali diminta eksplisit.
2. **Bebas Istilah Teknis di Layar Kasir & Nota:**
   - Jangan tampilkan tulisan `iPay88` pada tombol, label, atau nota yang dilihat kasir/tamu.
   - Jangan tampilkan input manual `RefNo` di layar kasir — `RefNo` harus selalu dibuat otomatis di belakang layar agar tidak terjadi salah ketik atau duplikasi nomor transaksi.
   - Jangan tampilkan dropdown teknis `PaymentId` (`35/52`, `120/141`, dll.) di layar kasir — gunakan channel aktif default (`35` untuk Credit Card Seamless, `120` untuk QRIS Dynamic Seamless) secara otomatis.
3. **Alur Kartu Kredit (Semi-Self-Service Tablet):**
   - Saat kasir memilih `💳 Credit`, hanya tampilkan kolom **Email Tamu (wajib)** dan panduan singkat memutar tablet ke tamu untuk input Nomor Kartu, CVV & OTP 3DS.
   - Saat kasir memilih `📱 QRIS`, tidak perlu ada input tambahan — kasir langsung klik Bayar dan QR langsung tampil.
