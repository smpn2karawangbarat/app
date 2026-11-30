# CHANGELOG

Semua perubahan penting Tahap 1 dicatat di sini.
Format mengikuti [Keep a Changelog](https://keepachangelog.com/id/1.1.0/); versi mengikuti
[Semantic Versioning](https://semver.org/lang/id/).

## [0.2.0] — 2026-12-01 — Tahap 2: Deployment Online (sebagian, terblokir)

### Ditambahkan
- Konfigurasi build staging/produksi memakai environment variable:
  `.env.production.local` (gitignored) berisi `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`
  (publishable), dan branding sekolah. Tidak ada key di source code.
- Build produksi terverifikasi mengarah ke `https://ivqytkymppcvhbnvexsj.supabase.co`
  (URL tertanam sekali di bundle; tidak ada service role/secret).
- `.gitignore` diperluas: `.env.*` (kecuali `.env.example`), `docs/hasil_dapodik.md`, `docs/riset/`.
- Sanitasi: `docs/hasil_dapodik.md` dan `docs/riset/` dikeluarkan dari indeks Git (file tetap di disk);
  nama guru pada `docs/AUDIT-KONSISTENSI-TAHAP1.md` disamarkan.
- Mekanisme akun uji aman: `scripts/create-test-users.mjs` (Auth Admin API, password acak,
  kredensial hanya di `.test-accounts.local` yang gitignored; data guru/siswa dummy).
- Konfigurasi hosting SPA: `vercel.json`, `netlify.toml`, `public/_redirects`; `public/robots.txt`
  staging (`Disallow: /`).
- `docs/TAHAP2-DEPLOYMENT.md`: prosedur deployment, verifikasi 16 tabel/29 policy, uji online,
  dan penanganan kredensial secara aman.

### Status / Kendala
- Proyek Supabase tujuan reachable (Auth `v2.199.0`) tetapi **skema `public` belum ada**;
  10 migrasi **belum** diterapkan. CLI tidak berwenang (403) dan password DB/access token belum tersedia.
- Database online, akun uji, hosting, dan uji login/RLS online **belum** dijalankan.
- Push GitHub **terblokir**: kredensial aktif tidak punya izin tulis ke repo sekolah.
- Status tahap: `STAGING / UJI COBA TERBATAS`; belum production.

### Diverifikasi ulang (lokal)
- `node scripts/test-e2e.mjs`: **55 PASS / 0 FAIL**.
- `npm run build`: lulus.
- `npm run clone:prepare`: lulus (45 file, 0 token terlarang).

## [0.1.0] — 2026-12-01 — Tahap 1: Fondasi & Import Dapodik

### Ditambahkan

#### Audit & dokumentasi
- `docs/AUDIT-KONSISTENSI-TAHAP1.md`: verifikasi ulang sumber asli; mencatat 4 ketidaksesuaian
  (rombel 15→30, pembelajaran 173→349, mapel 11→13, data siswa "tidak ada"→1.285, NUPTK 34/36→0/36)
  beserta keputusan implementasi.
- `DATABASE_STATUS.md`, `PROJECT_STATUS.md`, `FEATURE_MATRIX.md`, `CHANGELOG.md`,
  `IMPORT_GUIDE.md`, `CLONE_GUIDE.md`, `README.md`, `docs/INSTALL.md`.

#### Aplikasi (React + TypeScript + Vite + Tailwind)
- Login username/NIP/NIPD/NISN tanpa Google; pemetaan ke email internal.
- Dashboard per peran (SuperAdmin, Operator, Kepala Sekolah, Guru, Wali Kelas, Siswa).
- Layout responsif: sidebar berkelompok + ikon, header, menu pengguna, footer status.
- Halaman data referensi baca-saja: Profil Sekolah, Tahun Pelajaran, Guru/PTK, Peserta Didik,
  Rombel & Anggota, Mata Pelajaran, Pembelajaran.
- Halaman sistem: Pengguna & Role, Audit Log, Keamanan & RLS.
- Halaman "Dalam Pengembangan" untuk modul yang belum tersedia.
- Guard rute berbasis role dan penanganan profil belum lengkap.

#### Import Dapodik
- Wizard 3 langkah: pilih entitas → unggah/petakan → hasil.
- Parser XLSX/XLS/CSV: deteksi header, multi-sheet, SHA-256, sanitasi nilai.
- Pemetaan kolom otomatis + manual; filter kolom sensitif.
- Validasi tipe (int, date, bool, gender), field wajib, duplikat dalam file.
- 8 entitas import: sekolah, tahun/semester, guru, siswa, rombel, anggota rombel, mapel, pembelajaran.
- Template XLSX per entitas dan mode "muat data dummy".
- Riwayat import, laporan issue, dan rollback 7 hari kalender dengan pemulihan before-image.
- Penolakan file sukses yang sama (SHA-256 + unique index parsial).

#### Database (Supabase/PostgreSQL)
- 10 migrasi: ekstensi/enum, referensi inti, struktur akademik, identitas/auth, import/audit,
  helper+RLS, RPC auth, mesin import, rollback, ringkasan keamanan.
- 16 tabel dengan UUID, foreign key, index, unique/partial index, trigger `updated_at`.
- RLS di 16/16 tabel (29 policy) + isolasi antar sekolah.
- Fungsi: `resolve_login_identifier`, `current_user_context`, `import_apply`,
  `import_rollback`, `security_overview`, dan helper akses.
- Seed demo: 1 sekolah fiktif, 3 rombel, 3 mapel, 3 guru, 6 siswa, 4 pembelajaran, 5 akun.

#### Kesiapan clone
- `scripts/prepare-clone.mjs`: menyalin instalasi bersih, mengecualikan data pribadi,
  dan memindai token terlarang.
- Perintah `npm run clone:prepare` dan `npm run clone:check`.
- Branding generik: judul "SIM Sekolah", nama sekolah dari `VITE_SCHOOL_NAME`,
  nama paket `sim-sekolah-webapp`, `.env.example` memakai sekolah demo `00000000`.

#### Pengujian
- `scripts/test-e2e.mjs`: **55 pemeriksaan** (auth, RLS per peran, 8 entitas import,
  duplikasi, rollback, import atomik, riwayat/audit, isolasi tenant).
- `npm run build` lulus (TypeScript + Vite).

### Diperbaiki
- `jsonb_set` pada backup import memakai path array (bukan string path).
- `min(uuid)` tidak tersedia di PostgreSQL → diganti `(array_agg(id))[1]`.
- Seed `auth.users` melengkapi kolom token GoTrue agar login tidak gagal ("Database error querying schema").
- Login baru bernavigasi setelah sesi + konteks profil siap (mencegah dashboard kosong/berkedip).
- Index idempotensi file hanya memblokir status sukses; file gagal/rollback boleh diimpor ulang.
- Label riwayat import dibedakan antara "baris" (sumber) dan "record" (dibuat).
- Branding login tidak lagi memuat nama sekolah percontohan.
- Seed dan metadata tidak lagi memuat identitas sekolah/guru sumber: deskripsi `index.html` dibuat generik,
  header migrasi memakai nama generik, dan guru contoh tanpa NUPTK dinamai fiktif (`Rina Kartika`).

### Keamanan
- Kolom sensitif (NIK, KK, NPWP, bank/rekening, keluarga, alamat detail, kontak pribadi,
  koordinat, KIP/KPS) tidak dipetakan dan tidak disimpan.
- `security_overview` hanya dapat dibaca staf sekolah.
- Import hanya untuk SuperAdmin/Operator; kepala sekolah dan guru ditolak.

### Diketahui / Ditunda
- Import data produksi belum dijalankan (menunggu file valid & persetujuan sekolah).
- File siswa belum memuat NISN dan rombel; butuh ekspor ulang + file "Anggota Rombel".
- Rollback 7 hari kalender belum disetujui resmi oleh sekolah.
- Audit log baru mencakup import/rollback, belum seluruh DML.
- Belum ada UI CRUD pengguna/data referensi.
- Bundle frontend >500 KB karena `xlsx`; code-splitting ditunda.
- Local Sync Agent, API langsung, aplikasi mobile, dan integrasi e-Rapor langsung berada di luar Tahap 1.
