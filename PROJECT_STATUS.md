# PROJECT STATUS — WebApp Digitalisasi Sekolah

**Proyek:** SIM Sekolah (WebApp Digitalisasi Sekolah)
**Sekolah percontohan:** SMPN 2 Karawang Barat
**Tanggal status:** 2026-12-01
**Tahap:** Tahap 1 selesai; Tahap 2 (Deployment Online & Uji Coba Terbatas) — **SEDANG BERJALAN / TERBLOKIR SEBAGIAN**
**Status keseluruhan:** **STAGING / UJI COBA TERBATAS** — fondasi Tahap 1 lulus uji lokal; database online & hosting belum terpasang karena kredensial proyek Supabase belum tersedia.

---

## 1. Ringkasan Eksekutif

Tahap 1 membangun fondasi yang dapat diuji, bukan sekadar desain:

| Area | Status | Bukti |
|---|---|---|
| Audit konsistensi dokumen riset | ✅ Selesai | `docs/AUDIT-KONSISTENSI-TAHAP1.md` |
| UI dashboard, sidebar, header, menu kategori | ✅ Selesai | Diuji di browser untuk Admin, Guru, Siswa |
| Database inti PostgreSQL/Supabase | ✅ Selesai | 10 migrasi, 16 tabel, 29 policy |
| Auth & role (Admin, Guru, Siswa) | ✅ Selesai | 55 uji E2E lulus |
| RLS & isolasi data | ✅ Selesai | Uji per peran + uji antar sekolah |
| Import XLSX/CSV 8 entitas | ✅ Selesai | Uji dummy + uji UI + rollback |
| Kesiapan clone | ✅ Selesai | `scripts/prepare-clone.mjs` + `CLONE_GUIDE.md` |
| Import data produksi | ⏸️ Ditunda (sesuai instruksi) | Menunggu file valid & persetujuan |
| Aplikasi mobile / Local Sync Agent | ⏸️ Di luar Tahap 1 | Ditunda ke tahap berikutnya |

**Kesimpulan:** database, autentikasi, keamanan, dan mesin import sudah lulus pengujian sehingga
layak dinyatakan **siap untuk pengujian import data sekolah** (bukan untuk langsung menimpa data produksi).

---

## 2. Urutan Pekerjaan & Status

| # | Pekerjaan | Status | Catatan |
|---|---|---|---|
| 1 | Audit konsistensi dokumen riset | ✅ | 4 temuan, keputusan dicatat; sumber angka = `docs/hasil_dapodik.md` |
| 2 | Desain & implementasi dashboard/sidebar | ✅ | Responsif, ikon per grup, label "Dalam Pengembangan" |
| 3 | Database inti | ✅ | 10 migrasi idempoten, relasi, index, riwayat |
| 4 | Auth & hak akses | ✅ | Username login, 6 role, RLS, guard UI |
| 5 | Kerangka import | ✅ | Wizard 3 langkah, pemetaan, validasi, riwayat, rollback |
| 6 | Pengujian data dummy | ✅ | 8 entitas, duplikat, rollback, import gagal atomik |
| 7 | Persiapan import nyata | ⏸️ | Panduan siap; eksekusi menunggu file & persetujuan sekolah |
| 8 | Dokumentasi clone | ✅ | `CLONE_GUIDE.md`, `docs/INSTALL.md`, skrip sanitasi |

---

## 3. Yang Sudah Berfungsi (Teruji)

### 3.1 UI & Navigasi
- Login satu halaman dengan username/NIP/NIPD/NISN (tanpa Google).
- Dashboard berbeda per peran (SuperAdmin/Operator/Kepala Sekolah/Guru/Wali Kelas/Siswa).
- Sidebar berkelompok: Utama, Data Referensi, Import Dapodik, Akademik, Kesiswaan, LMS, Laporan, Sistem.
- Setiap item yang belum tersedia berlabel **Dalam Pengembangan** dan tidak berpura-pura selesai.
- Halaman data referensi (baca): Profil Sekolah, Tahun Pelajaran, Guru/PTK, Peserta Didik, Rombel & Anggota, Mata Pelajaran, Pembelajaran.
- Halaman sistem: Pengguna & Role (baca), Audit Log, Keamanan & RLS.
- Guard rute berbasis role; akses tidak sah menampilkan "Akses ditolak" (dan tetap dijaga RLS).

### 3.2 Database
- 16 tabel `public`, seluruhnya mengaktifkan RLS (16/16) dengan 29 policy.
- Relasi UUID + foreign key + index + unique/partial index.
- Riwayat import (`dapodik_imports`, `import_issues`), audit (`audit_logs`), backup before-image (`backup jsonb`).
- Seed demo terpisah dari data produksi.

### 3.3 Auth & Keamanan
- Login: `admin`, `operator`, `kepsek`, `guru`, `siswa` (password demo `Demo123!`).
- Siswa dan guru memakai username; email internal dibuat otomatis oleh operator.
- RLS membatasi: siswa hanya dirinya, guru hanya kelas yang diampu, kepala sekolah baca, operator/superadmin kelola.
- Uji tenant kedua membuktikan data sekolah lain tidak terlihat dan tidak dapat ditulis.

### 3.4 Import Dapodik
- Entitas: Profil Sekolah, Tahun/Semester, Guru/PTK, Peserta Didik, Rombel, Anggota Rombel, Mata Pelajaran, Pembelajaran.
- Format XLSX/XLS/CSV, deteksi header, pemetaan otomatis + manual, pratinjau 5 baris.
- Validasi tipe (angka, tanggal, boolean, gender), deteksi duplikat dalam file dan duplikat file sukses.
- Kolom sensitif (NIK, KK, NPWP, rekening, keluarga, alamat detail, kontak pribadi, koordinat, KIP/KPS) tidak dipetakan.
- Import atomik: gagal = tidak ada data parsial.
- Rollback 7 hari kalender dengan pemulihan before-image.
- Riwayat lengkap: status, jumlah baris, issue, hash file, rollback.

---

## 4. Bukti Pengujian

| Pengujian | Perintah | Hasil |
|---|---|---|
| Build TypeScript + Vite | `npm run build` | ✅ Lulus (hanya peringatan ukuran bundle) |
| E2E database/auth/RLS/import | `node scripts/test-e2e.mjs` | ✅ **55 PASS / 0 FAIL** |
| UI Admin | Browser manual | ✅ Dashboard, import dummy (+2 record), riwayat, rollback |
| UI Siswa | Browser manual | ✅ Hanya data sendiri, nav terbatas, `/sekolah` ditolak |
| UI Guru | Browser manual | ✅ 4 siswa, 2 pembelajaran, 7.A wali kelas, 7.B mapel |
| Clone sanitasi | `npm run clone:prepare` + `clone:check` | ✅ 45 berkas dipindai; 0 token terlarang; uji token sintetis berhasil ditolak |

Catatan: hasil E2E dapat berubah jika database tidak di-reset. Jalankan `npm run db:reset` sebelum uji ulang.

Verifikasi akhir **2026-12-01**: `supabase db reset` → `node scripts/test-e2e.mjs` = **55 lulus, 0 gagal**;
`npm run build` lulus; `npm run clone:prepare` menghasilkan `D:\GitHub\sim-sekolah-clone` tanpa
`.env`, `docs/hasil_dapodik.md`, `docs/riset`, `node_modules`, atau `dist`.

---

## 5. Keputusan Penting yang Sudah Diambil

1. **Angka resmi** menggantikan dokumen riset lama: 36 guru, 349 pembelajaran, 30 rombel, 13 mapel, 1.285 siswa.
2. **Kunci pembelajaran** `(semester_id, classroom_id, subject_id, teacher_id)`; resolusi guru NUPTK → nama+gender → manual review.
3. **Siswa** dikunci NIPD; NISN opsional; keanggotaan rombel butuh file terpisah.
4. **Auth** memakai email internal + username mapping; siswa tidak wajib Google.
5. **Import** hanya XLSX/CSV; Local Sync Agent/API langsung ditunda.
6. **e-Rapor** hanya lewat format ekspor/impor yang kompatibel (tanpa akses langsung DB/API).
7. **Rollback** 7 hari kalender (implementasi saat ini; usulan kebijakan 7 hari kerja menunggu persetujuan resmi sekolah).
8. **Clone** memakai branding generik; data pribadi SMPN 2 tidak boleh terbawa.

---

## 6. Risiko & Keterbatasan

| Risiko | Dampak | Mitigasi |
|---|---|---|
| File siswa belum punya NISN & rombel | e-Rapor/anggota rombel belum lengkap | Minta ekspor ulang + file Anggota Rombel |
| Rollback 7 hari (kalender) belum disetujui | Kebijakan operasional belum final | Ajukan persetujuan; bila sekolah memilih 7 hari kerja, ubah `interval '7 days'` di migrasi rollback |
| Audit log baru mencakup import/rollback | Perubahan DML manual belum terekam | Tambah trigger audit generik tahap berikutnya |
| Bundle >500 KB (xlsx) | Waktu muat awal | Code-splitting/dynamic import tahap berikutnya |
| Belum ada UI kelola akun | Pembuatan akun via SQL/Admin API | Bangun CRUD pengguna tahap berikutnya |
| Halaman data masih baca-saja | Operator belum bisa edit langsung | CRUD menyusul; import sudah tersedia |

---

## 7. Pekerjaan Berikutnya (Rekomendasi)

1. Persetujuan resmi sekolah untuk jendela rollback (7 hari kalender vs 7 hari kerja) dan kebijakan data pribadi.
2. Lengkapi file sumber: "Anggota Rombel" dan ekspor siswa dengan NISN.
3. Uji import produksi di **salinan** database (bukan langsung produksi), lalu verifikasi hitung.
4. Bangun CRUD Pengguna/Role dan halaman edit data referensi.
5. Tambah trigger audit generik untuk seluruh DML.
6. Code-splitting bundle; tambah unit test komponen.
7. Integrasi e-Rapor hanya via format ekspor/impor (Option A).

---

## 8. Pernyataan Status

> **DATABASE SIAP UNTUK PENGUJIAN IMPORT DATA SEKOLAH.**
>
> Kesiapan ini berarti skema, RLS, autentikasi, dan mesin import telah lulus pengujian.
> Import data produksi **belum** dijalankan dan tetap menunggu file sumber yang valid,
> persetujuan sekolah, serta verifikasi pada salinan database.

---

## 9. Tahap 2 — Deployment Online & Uji Coba Terbatas (status per 2026-12-01)

**Status tahap: `STAGING / UJI COBA TERBATAS` — belum production penuh.**

| Pekerjaan | Status | Keterangan |
|---|---|---|
| Konfigurasi frontend ke Supabase sekolah | ✅ Selesai (build) | URL & publishable key di `.env.production.local` (gitignored); tidak ada key di source |
| Verifikasi proyek Supabase tujuan | ⚠️ Sebagian | `https://ivqytkymppcvhbnvexsj.supabase.co` reachable, Auth `v2.199.0` sehat; **skema `public` belum ada** (REST 404 `PGRST205`) |
| Deploy 10 migrasi ke database online | ❌ Terblokir | Tidak ada password database / access token yang berwenang untuk proyek `ivqytkymppcvhbnvexsj`. CLI login hanya melihat proyek lain dan `projects api-keys` mengembalikan **403** |
| Verifikasi 16 tabel / 29 policy online | ❌ Belum dapat dijalankan | Menunggu migrasi |
| Commit GitHub | ✅ Lokal | `726abf6` (kode+docs Tahap 2) dan `5e3056a` (sanitasi) di branch `main`; belum ter-push |
| Push GitHub | ❌ Terblokir | Kredensial Git aktif (`wendirosandi`) tidak punya izin tulis; token sekolah tersimpan sudah kedaluwarsa; tidak ada SSH key. Perlu login GCM akun berizin/PAT |
| Deploy frontend ke hosting | ❌ Terblokir | Belum ada kredensial Vercel/Netlify/Cloudflare; konfigurasi SPA (`vercel.json`, `netlify.toml`, `_redirects`) sudah siap |
| Akun uji 4 peran | ⏳ Siap dijalankan | Skrip aman `scripts/create-test-users.mjs` sudah ada; menunggu service role key |
| Uji login/RLS online | ❌ Belum dijalankan | Tidak akan diklaim berhasil sebelum diuji pada URL deployment |
| Uji lokal (bukti Tahap 1) | ✅ Lulus | `node scripts/test-e2e.mjs`: **55 PASS / 0 FAIL**; `npm run build` lulus; `npm run clone:prepare` lulus (45 file, 0 token terlarang) |

**Blokir utama:** kredensial proyek Supabase sekolah (password database atau access token
berwenang) belum tersedia. Kunci `publishable` hanya dapat membaca/menulis data setelah skema ada,
tidak dapat menjalankan DDL. Tanpa itu, deployment database, akun uji, uji login online, dan
hosting fungsional tidak dapat diselesaikan.

**Yang tidak boleh diklaim:** aplikasi **belum** online, login online **belum** diuji, dan
RLS pada database sekolah **belum** terverifikasi.

**Tindakan berikutnya:** pemilik proyek menyediakan password database atau access token proyek
melalui kanal aman (variabel lingkungan/secret lokal, bukan chat/repo); lalu `supabase link` +
`supabase db push`, verifikasi 16 tabel/29 policy, buat 4 akun uji via Admin API, deploy frontend,
dan jalankan uji login/RLS online.
