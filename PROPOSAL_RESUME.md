# SapaWA — Resume Produk & Spesifikasi Teknis

**Lokasi Source Code:** `/Users/fadhilakbar/SOURCE CODE/sapawa`  
**Repository GitHub:** `https://github.com/fadhilakbar/sapawa`  
**Demo Live:** `http://193.176.37.193:8977` / `https://sapa-wa.bprsaa.co.id`

---

## 1. Ringkasan Produk
**SapaWA** adalah aplikasi *WhatsApp Messaging Gateway* mandiri yang terhubung langsung (mode *read-only*) ke database **Core Banking MySQL 5.5** untuk kebutuhan operasional BPR/Koperasi: layanan informasi mandiri nasabah (*self-service bot*), notifikasi transaksi real-time, pengingat tagihan/jatuh tempo terjadwal, broadcast tersegmentasi, hingga inbox layanan CS multi-petugas.

---

## 2. Keunggulan Utama untuk Proposal
1. **Integrasi Langsung Core Banking (MySQL 5.5)** — Tidak perlu mengubah atau memodifikasi aplikasi Core Banking lama; seluruh pembacaan data menggunakan koneksi *read-only* dan query SQL yang dapat dikustomisasi.
2. **Proteksi Anti-Ban Multi-Lapis** — Validasi nomor terdaftar (`onWhatsApp`) dengan caching JID, simulasi mengetik, dukungan *spintax* variasi teks, jeda acak antar pesan, *cooldown* per batch, kuota batas per jam & per hari, jam operasional aktif, dan *circuit breaker* otomatis.
3. **Anti-Duplikasi Notifikasi Real-Time** — Pencatatan penanda transaksi lokal (`node:sqlite`) mencegah pesan terkirim ganda saat sinkronisasi berjalan.
4. **Multi-User CS & Pemisahan Hak Akses** — Mendukung role `ADMIN` dan `CS` untuk penanganan tiket percakapan nasabah di menu Inbox.
5. **Laporan Siap Cetak (.xlsx & .pdf)** — Ekspor laporan resmi Excel (`.xlsx`) dan PDF langsung dari backend, bukan sekadar CSV.
6. **Fleksibel di Linux maupun Windows** — Tersedia dalam paket **Docker + Watchtower** untuk server Linux dan **Installer Windows (`SapaWA-Setup.exe`)** berbasis Windows Service (NSSM) yang otomatis berjalan saat startup.

---

## 3. Daftar Fitur & Modul Aplikasi

| Modul | Fungsi Utama |
| :--- | :--- |
| **Overview** | Monitoring status perangkat WhatsApp (QR pairing), latensi koneksi Core MySQL 5.5, statistik harian, antrean aktif, kirim pesan cepat, dan daftar kata kunci bot. |
| **Bot Self-Service** | Respon otomatis 24/7 untuk kata kunci `MENU`, `SALDO`, `MUTASI`, `KREDIT`, `DEPOSITO`, dan eskalasi `CS`. |
| **Inbox CS** | Kotak masuk percakapan nasabah, fitur *claim* tiket oleh petugas CS, balas pesan langsung, dan penutupan tiket (`RESOLVED`). |
| **Broadcast** | Filter target nasabah (kantor, status, pencarian), opsi sembunyikan/tampilkan saldo, template variabel `{nama}` & `{saldo}`, dan pratinjau pesan WhatsApp. |
| **Template Notif & Jadwal** | Notifikasi real-time setoran/penarikan tabungan & realisasi/angsuran kredit, plus penjadwalan harian tagihan kredit, jatuh tempo deposito, dan ucapan ulang tahun. |
| **Query SQL Kustom** | Pengaturan & uji coba langsung 9 query default Core MySQL 5.5 tanpa perlu edit kode sumber. |
| **Laporan** | Rekap aktivitas pengiriman, notifikasi, serta ekspor file `.xlsx` dan `.pdf`. |
| **Riwayat & System Logs** | Log riwayat pesan dan **System Logs** persisten (`INFO` / `WARN` / `ERROR`) untuk audit dan troubleshooting teknis. |
| **Manajemen User & Pengaturan** | Kelola akun `ADMIN`/`CS`, konfigurasi database MySQL, identitas lembaga, dan parameter Anti-Ban. |

---

## 4. Arsitektur & Teknologi
- **Backend:** Node.js 24, Express 4, Baileys 7.2 (WhatsApp Web multi-device), `mysql2` (konektor MySQL 5.5), `node:sqlite` (penyimpanan lokal persisten), ExcelJS, PDFKit.
- **Frontend:** React 19, TypeScript 5, Vite 7, Tailwind CSS v4 (responsif desktop & mobile, mode terang/gelap).
- **Keamanan:** Autentikasi berbasis token, enkripsi/hash password di database lokal, koneksi Core DB *read-only*, serta pemisahan hak akses `ADMIN` vs `CS`.
- **Deployment:**
  - **Linux VPS:** Docker Container + Watchtower auto-update + Nginx Reverse Proxy (port default `8977`).
  - **Windows:** Installer `SapaWA-Setup.exe` (Inno Setup + NSSM Windows Service otomatis, dibangun via GitHub Actions).
