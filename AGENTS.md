# AGENTS.md — Panduan Kerja Agen: Mind Overthinking (LMS BK)

Panduan ini menjadi acuan wajib bagi setiap agen AI atau pengembang yang membaca, memperbaiki, maupun menambah fitur pada repositori **Mind Overthinking** (LMS Bimbingan Konseling interaktif berbasis TPACK).

---

## 1. Tujuan & Prinsip Utama (Anti-"AI Slop")

- **Berfungsi nyata, bukan pajangan:** Setiap tombol, tautan header, kartu dashboard, tautan footer, dan modal wajib terhubung ke fitur aktif atau diberi keterangan status yang jelas. Dilarang membuat elemen mati, tombol tanpa aksi, atau klik yang memantul senyap tanpa umpan balik.
- **Desain tenang & fungsional:** Jaga identitas visual yang bersih, ramah siswa, memiliki kontras terbaca, dan sesuai konteks Bimbingan Konseling (BK). Hindari dekorasi berlebihan, gradien generik yang ramai, animasi mengganggu, teks pengisi (*lorem ipsum*), dan klaim kosong.
- **Tepat sasaran & minim risiko:** Lakukan perubahan sekecil mungkin (*minimal diff*) yang menyelesaikan akar masalah. Dilarang melakukan refactor besar, mengganti library, atau menghapus fitur aktif tanpa diminta.
- **Jujur terhadap keterbatasan:** Bedakan temuan yang sudah diverifikasi langsung dari file dan asumsi yang masih menunggu file/runtime terkait.

---

## 2. Peta File Proyek

| File | Peran | Status & Catatan Penting |
|---|---|---|
| `AGENTS.md` | Standar arsitektur, keamanan, UI, pengujian regresi, dan alur kerja agen | Selalu perbarui jika ada perubahan kontrak data, rute/view, atau alur autentikasi. |
| `Mind_Overthinking_GoogleSheets_Integrated.html` | Aplikasi frontend SPA (HTML, Tailwind CSS v3 CDN, Vanilla JS, dan aset PDF flipbook) | File utama (`408.593` karakter). **Wajib jaga keutuhan blok `<script id="ebook-pdf-base64">`** (panjang `109.498` karakter, SHA-256 prefix `0787E241131FA61F`). |
| `GoogleAppsScript_Code.gs` | Endpoint backend Web App Google Apps Script untuk pencatatan dan pembacaan data Google Sheets | **Belum diperkuat:** baru memiliki `doPost(e)` dasar (`70` baris). Belum ada `doGet(e)`, `LockService`, auto-header, validasi token/payload, maupun sanitasi formula injection. |
| `server.ps1` | Server lokal PowerShell (`HttpListener`, default `http://127.0.0.1:8080/`) | **Sudah diaudit (`811` baris).** Password di-hash PBKDF2-SHA256 (`100.000` iterasi, salt 16 byte, perbandingan constant-time), sesi in-memory (`admin_session` HttpOnly SameSite=Lax + Bearer/X-Admin-Token), CORS terbatas `127.0.0.1`/`localhost`, upload video admin-only maks 100 MB dengan validasi magic-byte MP4/WebM dan streaming `Range` (`206`). |
| `users.json` | Penyimpanan data akun pengguna lokal | **Sudah diaudit (`16` baris).** Tidak ada password plaintext; seluruh akun memakai format `pbkdf2$100000$<salt>$<hash>`. Skema per item: `{ username, passwordHash, role: "admin" \| "user", displayName, studentClass }`. |
| `videos.json` | Metadata daftar video/media digital lokal | **Sudah diaudit (`10` baris).** Skema per item: `{ id, title, filename, size_mb, mime_type, created_at }`. File fisik disimpan di folder `./videos/<id>.<ext>`. |
| `start.bat` | Skrip peluncur server lokal | Menjalankan `powershell -ExecutionPolicy Bypass -File ".\server.ps1" -Port 8080`. |

---

## 3. Arsitektur Aplikasi & Layout (`Header - Main - Footer`)

### 3.1 Struktur Halaman
- **`<header>`:** Memuat identitas aplikasi, HUD progres, navigasi berbasis peran, serta tombol logout. Pastikan navigasi untuk setiap halaman utama (termasuk **Kelas Digital** dan **Teacher Dashboard** saat login sebagai guru) hadir secara konsisten dan selaras dengan logika status aktif di `updateHUD()` (misalnya `data-nav="kelas_digital"`).
- **`<main>`:** Area konten dinamis untuk view aktif (`welcome`, peta game 6 level, Level 5 Calm Corner, media digital/flipbook, `kelas_digital`, `quiz`/Bank Soal, dan dashboard guru).
- **`<footer>`:** Memuat tautan navigasi cepat yang aktif dan akurat, informasi aplikasi, serta tautan eksternal nyata. Ganti tautan generik (seperti halaman utama platform media sosial) dengan URL resmi proyek atau hapus jika belum tersedia.

### 3.2 Routing & Navigasi
- **Pemetaan view lengkap:** Setiap nilai `view` di `renderApp()` wajib merender fungsinya sendiri. Contoh: `view === 'kelas_digital'` wajib memanggil `renderKelasDigital(container)`, bukan kembali ke `renderWelcomeScreen(root)`.
- **Konsistensi guard autentikasi:** Semua tautan ke halaman khusus pengguna login—termasuk tautan di `<footer>` (Game Interaktif, Media Digital, Kelas Digital, Bank Soal)—wajib memakai atribut/guard yang konsisten (`data-auth-only="true"`). Jika tamu (guest) mengaksesnya, alihkan ke halaman login disertai pesan singkat agar tidak terlihat seperti tombol rusak.
- **Sinkronisasi URL hash:** `navigateTo()` wajib memperbarui `window.location.hash` dan aplikasi wajib membaca hash saat inisialisasi maupun event `hashchange`, sehingga *refresh* browser mengembalikan pengguna ke view terakhir yang dibuka (tetap tunduk pada guard autentikasi).
- **Satu aturan akses Bank Soal (`quiz`):** Terapkan satu kebijakan akses yang konsisten di header, kartu dashboard, dan `openFinalQuizFromAchievement()` (baik terkunci hingga `6/6` level selesai maupun terbuka bebas; jangan campur keduanya).

---

## 4. Peran, Autentikasi & Keamanan

### 4.1 Pemisahan Peran
- **Teacher / Admin:** Mengelola materi/media, kuis/bank soal, data siswa, serta memantau rekap hasil kuis (`quizHistory` dan data Google Sheets) melalui `renderTeacherDashboard()`.
- **Student / User:** Mengakses peta petualangan 6 level, aktivitas interaktif, Calm Corner, refleksi, media digital/flipbook, dan Bank Soal (`quiz`).

### 4.2 Standar Autentikasi & Sesi
- **Satu jalur login konsisten:** Semua pintu masuk siswa wajib melewati verifikasi kredensial yang sama. Tutup jalur bypass di `renderStudentLogin()` yang mengizinkan login hanya bermodalkan nama dan kelas tanpa kata sandi, kecuali secara eksplisit ditetapkan sebagai mode latihan lokal.
- **Tanpa kredensial plaintext di sisi klien:** Hapus kredensial hardcoded (seperti `TEACHER_DEMO_CREDENTIALS` dan akun fallback siswa) dari HTML produksi. Simpan dan verifikasi kredensial di sisi server lokal (`server.ps1` + `users.json`) menggunakan hashing password yang aman (tidak menyimpan plaintext).
- **Pertahankan input saat login gagal:** Pada `drawGuestPortal()`, simpan nilai `username` yang sudah diketik agar tidak terhapus ketika pesan error ditampilkan atau komponen dirender ulang.
- **Logout bersih (`logoutRole()`):** Saat logout, bersihkan seluruh data sesi aktif (`gameState.session`, `studentName`, `studentClass`) serta data milik pengguna sebelumnya di `localStorage` (`quizProfile`, `quizResult`, `quizHistory`, progres level, dan refleksi)—atau pisahkan namespace key `localStorage` berdasarkan ID pengguna jika satu perangkat dipakai bergantian.

### 4.3 Keamanan Frontend & Backend
- **Wajib escaping HTML (Anti-XSS):** Setiap teks dari input pengguna atau sumber eksternal (`activeUserLabel`, `studentName`, `studentClass`, catatan refleksi, teks *Thought Builder*, data JSON/Sheets) wajib melewati `escapeHtml()` sebelum dimasukkan ke `innerHTML`, atau dipasang melalui `textContent`.
- **Tanpa path lokal absolut:** Hapus path mesin pengembang (seperti `d:\Coding`) dari pesan error atau log UI di `mountLocalVideoManager`. Gunakan pesan yang aman dan path relatif atau variabel konfigurasi.

---

## 5. Standar UI, Styling, Game Interaktif & Media

- **Kepatuhan Tailwind CSS v3:** File HTML memuat `https://cdn.tailwindcss.com` (Tailwind v3). **Dilarang** memakai utilitas khusus Tailwind v4 yang tidak dirender oleh v3 (seperti `backdrop-blur-xs`, `shadow-xs`, `shadow-2xs`). Gunakan padanan v3 (`backdrop-blur-sm`, `shadow-sm`, dst.) atau CSS kustom eksplisit.
- **Peta Level (`renderLevelMap`, 6 pulau):** Pisahkan elemen pembungkus posisi/centering (`left`, `top`, `-translate-x-1/2 -translate-y-1/2`) dari elemen yang dianimasikan (`animate-island-bob` dengan `translateY(...)`) agar transform animasi tidak menimpa posisi pulau. Pastikan pulau tepi kanan (khususnya Level 6 pada `left: 87%`) tidak terpotong di layar kecil maupun mobile (uji lebar 360px–430px hingga desktop).
- **Cleanup siklus hidup view (Anti-leak):** Setiap kali berpindah view atau keluar dari modul interaktif (terutama Level 5 Calm Corner), hentikan seluruh timer (`breathTimer` / `setInterval` / `setTimeout`), hentikan audio yang berjalan, dan cegah penumpukan event listener ganda.
- **Aksesibilitas Modal:** Tombol `Escape` dan klik backdrop wajib menutup seluruh modal yang aktif, termasuk `reward-modal` di samping `closeMediaViewer()`, `closeHowToPlay()`, dan `closeBadgeModal()`.

---

## 6. Standar I/O Fleksibel & Integrasi Google Sheets

### 6.1 Komunikasi Frontend (`Mind_Overthinking_GoogleSheets_Integrated.html`)
- Rancang I/O agar mendukung tiga jalur secara anggun: server lokal (`server.ps1`), Google Apps Script (Google Sheets), dan penyimpanan lokal (`localStorage`) sebagai fallback offline.
- Hindari pengiriman buta `fetch(..., { mode: 'no-cors' })` di `sendQuizResultToGoogleSheets()` tanpa umpan balik ke pengguna. Tampilkan indikator status yang jelas (**mengirim**, **tersimpan di server/Sheets**, atau **offline/gagal — tersimpan sementara di perangkat**).
- Lengkapi `renderTeacherDashboard()` dengan tabel rekap lokal dari `gameState.quizHistory` serta alur kelola data (materi/kuis/siswa) sesuai kemampuan backend yang tersedia.

### 6.2 Aturan `GoogleAppsScript_Code.gs`
- Sediakan **`doPost(e)`** untuk menerima pengiriman hasil kuis/aktivitas dan **`doGet(e)`** untuk membaca rekap kembali ke dashboard guru dengan pengecekan akses.
- Gunakan **`LockService.getScriptLock()`** (dengan blok `finally` untuk melepas lock) agar pengiriman serentak dari banyak siswa tidak saling menimpa.
- Validasi payload masuk (field wajib, tipe data, rentang skor, panjang teks) serta validasi token/secret sederhana untuk mencegah penulisan liar.
- Periksa keberadaan baris header sheet secara otomatis dan buat jika sheet masih kosong.
- **Mitigasi Formula Injection:** Sebelum menulis string dari pengguna (`namaSiswa`, `kelas`, dan kolom teks lain) ke sel spreadsheet, awali dengan tanda apostrof (`'`) apabila karakter pertamanya adalah `=`, `+`, `-`, `@`, tab, atau baris baru.
- Kembalikan respons JSON konsisten (`{ ok: boolean, message: string, data?: ... }`) menggunakan `ContentService`.

---

## 7. Checklist Pengujian Regresi Wajib

Jalankan (atau laporkan mana yang belum dapat diuji secara otomatis) setelah setiap perubahan kode:

1. **Routing & Navigasi:**
   - Klik semua tombol `<header>`, kartu dashboard, dan tautan `<footer>` dalam kondisi tamu (guest) maupun setelah login.
   - Pastikan `kelas_digital`, Game Interaktif, Media Digital, dan Bank Soal berpindah ke halaman yang benar.
   - Uji *refresh* browser pada beberapa hash URL berbeda untuk memastikan view bertahan.
   - Pastikan aturan akses `quiz` seragam di seluruh titik masuk.
2. **Autentikasi, Sesi & Keamanan:**
   - Uji login guru, login siswa, dan login gagal (nilai `username` tetap terisi saat error muncul).
   - Uji tombol Logout lalu cek `localStorage` dan UI — tidak boleh tersisa nama, kelas, maupun riwayat kuis pengguna sebelumnya.
   - Masukkan input uji seperti `<b>tes</b>` atau payload script di nama/refleksi/*Thought Builder* — wajib tampil sebagai teks biasa (ter-escape).
   - Pastikan tidak ada kredensial plaintext baru maupun path lokal hardcoded yang ditambahkan.
3. **Game Interaktif, Media & Modal:**
   - Buka Level 1–6 pada lebar desktop (>=1280px) dan mobile (360px–430px); pastikan pulau Level 6 utuh di dalam viewport.
   - Jalankan Level 5 (Calm Corner), aktifkan `breathTimer`, lalu pindah halaman lewat navigasi atas / Peta Level — pastikan timer & audio benar-benar berhenti.
   - Tekan `Escape` pada semua modal termasuk `reward-modal`, `mediaViewer`, `howToPlay`, dan `badgeModal`.
4. **Integrasi Google Sheets & Offline Fallback:**
   - Kirim hasil kuis saat online dan saat koneksi diputus/endpoint gagal; pastikan status UI muncul jelas dan data tetap tersimpan lokal sebagai fallback.
   - Uji input berawalan `=`, `+`, `-`, `@` pada simulasi `doPost(e)` untuk memastikan tidak dieksekusi sebagai rumus sheet.
5. **Integritas File & Console:**
   - Verifikasi blok `<script id="ebook-pdf-base64">` utuh dan fitur Flipbook PDF tetap terbuka normal.
   - Verifikasi tidak ada error runtime di browser console.

---

## 8. Prioritas Perbaikan & Status Audit Regresi (2026-12-21)

- **P0 — Kritis:**
  - [x] Perbaiki cabang `view === 'kelas_digital'` di `renderApp()` agar memanggil `renderKelasDigital(container)`.
  - [x] Hentikan `breathTimer` saat pengguna meninggalkan Level 5 (Calm Corner) via `registerViewCleanup` / `runActiveViewCleanup`.
  - [x] Tambahkan `escapeHtml()` pada seluruh teks dinamis/input pengguna di template `innerHTML`.
  - [x] Bersihkan state sesi & `localStorage` pada `logoutRole()`.
  - [x] Tutup jalur login ganda tanpa password di `renderStudentLogin()` dan hapus kredensial hardcoded (`TEACHER_DEMO_CREDENTIALS`: 0 kemunculan) dari HTML.
- **P1 — Tinggi:**
  - [x] Tambahkan `data-auth-only="true"` (`13` atribut) + feedback redirect pada tautan navigasi/footer terlindungi.
  - [x] Sinkronkan `window.location.hash` di `navigateTo()` dan listener `hashchange` serta tombol navigasi header.
  - [x] Seragamkan aturan pembukaan Bank Soal (`quiz`) di seluruh titik masuk.
  - [ ] **Terbuka:** Hapus `mode: 'no-cors'` pada `sendQuizResultToGoogleSheets()` (baris ~5813) dan beri indikator status sukses/gagal + antrean offline yang eksplisit (menunggu pembaruan `GoogleAppsScript_Code.gs`).
  - [ ] **Terbuka:** Perkuat `GoogleAppsScript_Code.gs` (`doGet`, `LockService`, validasi token & payload, auto-header, anti-formula injection).
  - [x] Lengkapi `renderTeacherDashboard()` dengan tampilan rekap dan fitur manajemen sesuai backend lokal.
- **P2 — Menengah & Minor:**
  - [x] Pisahkan wrapper posisi pulau dari `animate-island-bob` dan perbaiki posisi tepi Level 1 (`x: 15`) / Level 6 (`x: 85`) serta ukuran responsif mobile (`360px–430px`).
  - [x] Tambahkan penutupan `reward-modal` pada listener `Escape` serta klik backdrop untuk seluruh modal (`howto-modal`, `badge-modal`, `media-viewer-modal`, `reward-modal`).
  - [x] Ganti seluruh kelas Tailwind v4 (`backdrop-blur-xs`, `shadow-xs`, `shadow-2xs`) menjadi padanan valid Tailwind v3 (`backdrop-blur-sm`, `shadow-sm`) — tersisa `0` kemunculan.
  - [x] Pertahankan input form pada `drawGuestPortal()` (`loginUsername`, `regDisplayName`, `regStudentClass`, `regUsername`) saat gagal login/register atau re-render.
  - [x] Hapus path `d:\Coding` di `mountLocalVideoManager()` dan hapus tautan sosial generik (`instagram.com`, `youtube.com`) dari footer & `SITE_CONFIG.socialLinks` (`[]`). *(Catatan: periksa apakah `SITE_CONFIG.contactEmail` = `dyah.artanadi@bk-belajar.id` perlu dipertahankan atau dikosongkan.)*
  - [x] Audit file `server.ps1`, `users.json`, dan `videos.json` (selesai; lihat Bagian 2 & kontrak endpoint di bawah).

### Kontrak Route Frontend & API Backend Lokal (Snapshot Terbaru)
- **View SPA (`renderApp()`):** `welcome`, `media` (Materi per Pertemuan + E-Book + Infografis + Video Interaktif), `kelas_digital` (dialihkan ke `media` untuk menghilangkan duplikasi), `map` / `menu` / `level` (1–6) / `achievement`, `quiz` (**CBT** — 2 tab: Latihan & Ujian CBT 1×), `chat` (Forum Kelas Umum & Chat Privat Guru BK), `teacher_dashboard` (khusus `role === 'teacher'`: tab Murid & Progres, Bank Soal PG/Esai, Koreksi CBT, Pertemuan & Video Pause Question).
- **Aturan Akses CBT:** Game Interaktif **tidak mengunci** CBT (`canAccessQuiz()` mengembalikan `isAuthenticated()`).
- **Akun Demo Prototipe Presentasi (ter-hash PBKDF2-SHA256 di `users.json`):** `guru.bk` / `Guru1234` (`admin`) dan `siswa.bk` / `Siswa1234` (`user`). Ditampilkan di halaman login untuk keperluan demo lokal (ubah saat dipakai di produksi).
- **File Penyimpanan Data Lokal (JSON):**
  - `users.json`, `sessions.json` (sesi login persisten agar tahan restart server), `videos.json` (kini memuat array `questions` untuk *pause question*), `meetings.json`, `questions.json` (Bank Soal `latihan`/`cbt`, `mc`/`essay`), `attempts.json`, `progress.json`, `chat.json`, `settings.json`.
- **Endpoint `server.ps1`:**
  - `GET /` atau `/Mind_Overthinking_GoogleSheets_Integrated.html` — menyajikan SPA.
  - `GET /videos/<filename>` — streaming video lokal dengan dukungan `Range` (`206`).
  - `POST /api/auth/login`, `POST /api/auth/register`, `GET /api/auth/me` (or `/session`), `POST /api/auth/logout`.
  - `GET /api/videos`, `POST /api/videos` *(Admin)*, `DELETE /api/videos/<id>` *(Admin)*, `PUT /api/videos/<id>/questions` *(Admin)*.
  - `GET /api/settings`, `PUT /api/settings` *(Admin)*.
  - `GET /api/meetings`, `POST /api/meetings` *(Admin)*, `PUT /api/meetings/<id>` *(Admin)*, `DELETE /api/meetings/<id>` *(Admin)*.
  - `GET /api/questions` (menyembunyikan kunci jawaban CBT untuk siswa), `POST /api/questions` *(Admin)*, `POST /api/questions/bulk` *(Admin)*, `PUT /api/questions/<id>` *(Admin)*, `DELETE /api/questions/<id>` *(Admin)*.
  - `GET /api/attempts`, `POST /api/attempts` (memaksa 1× kesempatan Ujian CBT di server), `PUT /api/attempts/<id>/grade` *(Admin)*, `DELETE /api/attempts/<id>` *(Admin reset CBT)*.
  - `GET /api/progress`, `PUT /api/progress`.
  - `GET /api/chat?channel=forum|private`, `POST /api/chat`, `PUT /api/chat/<id>/moderate` *(Admin)*, `DELETE /api/chat/<id>` *(Admin)*.
  - `GET /api/admin/students` *(Admin)*, `POST /api/admin/users` *(Admin)*, `DELETE /api/admin/users/<username>` *(Admin)*.

---

## 9. Protokol Eksekusi Agen & Pembaruan Pasca-Tugas

1. **Baca sebelum mengubah:** Periksa fungsi/file terkait secara utuh sebelum mengedit; hindari menebak struktur `server.ps1`, `users.json`, atau `videos.json`.
2. **Kerjakan bertahap:** Tangani satu kelompok perubahan terukur per langkah (mis. P0 dulu), jangan campur banyak perbaikan tak terkait dalam satu patch besar.
3. **Laporan akhir wajib di setiap tugas:**
   - Daftar perubahan per file dan fungsi yang disentuh.
   - Hasil verifikasi berdasarkan Checklist Regresi (jelaskan mana yang lolos dan mana yang perlu diuji manual di browser/Apps Script/server lokal).
   - Pembaruan yang perlu dicatat ke `AGENTS.md` (status P0/P1/P2, perubahan rute, skema JSON, atau aturan baru).
   - Saran langkah berikutnya yang singkat dan relevan tanpa langsung mengeksekusinya di luar permintaan.
4. **Bahasa:** Gunakan Bahasa Indonesia untuk UI/pesan pengguna (ramah, suportif, sesuai konteks BK) serta laporan teknis yang ringkas dan jelas.

---

## 10. Target Arsitektur Online (Vercel + Google Apps Script)

- **Hosting frontend & serverless proxy:** Vercel (`index.html` + `api/sheets.js`).
- **Backend data & rekap:** Google Apps Script (`GoogleAppsScript_Code.gs`) + Google Sheets.
- **File lokal (`server.ps1`, `users.json`, `videos.json`, `*.mp4`):** Hanya untuk pengembangan/demo lokal dan **tidak ikut di-deploy ke Vercel** (diabaikan oleh `.gitignore`).