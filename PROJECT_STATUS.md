# PROJECT STATUS — WebApp Digitalisasi Sekolah

**Proyek:** SIM Sekolah (WebApp Digitalisasi Sekolah)
**Sekolah percontohan:** SMPN 2 Karawang Barat
**Tanggal status:** 2026-12-12 (pembaruan terakhir: fix crash halaman publik `/publik/hasil` React #310 dan revisi tabel hasil publik dengan kolom Rata-rata + scroll dinamis, lihat `CHANGELOG.md` 0.24.1 dan 0.24.2; typecheck dan build lulus, uji browser menunggu verifikasi)
**Tahap:** Tahap 1 & 2 selesai; Tahap B (CRUD Data Referensi + Akun) — **BERJALAN**, Fase A + LJO Fase B–D DONE
**Status keseluruhan:** **STAGING / UJI COBA TERBATAS** — database online, hosting GitHub Pages, dan akun nyata Admin/Operator/Guru/Siswa sudah aktif. Import data produksi tetap menunggu persetujuan.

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
- Halaman sistem: Pengguna & Role (CRUD), Audit Log, Keamanan & RLS.
- Halaman **Email Belajar** (import email alternatif login), **Ekstrakurikuler** (ekskul, pembina, anggota, Copy/Excel/Import), **Ruang** (CRUD ruang), **Monitoring Pengguna**, dan **Kegiatan Penilaian** (LJO Fase B).
- Guard rute berbasis role; akses tidak sah menampilkan "Akses ditolak" (dan tetap dijaga RLS).

### 3.2 Database
- 16 tabel `public`, seluruhnya mengaktifkan RLS (16/16) dengan 29 policy.
- Relasi UUID + foreign key + index + unique/partial index.
- Riwayat import (`dapodik_imports`, `import_issues`), audit (`audit_logs`), backup before-image (`backup jsonb`).
- Seed demo terpisah dari data produksi.

### 3.3 Auth & Keamanan
- Login lokal: `admin`, `operator`, `kepsek`, `guru`, `siswa` (password demo `Demo123!`; hanya tampil di dev).
- Staging memakai akun nyata: `superadmin`, `admin`, `operator`, `guru`, `siswa` (kredensial di `.test-accounts.local`).
- Pengelolaan akun oleh SuperAdmin lewat RPC **SECURITY DEFINER** (`admin_create_account` dkk.) — tanpa service role di browser.
- Tambah akun, ubah nama, reset password, ubah role, aktif/nonaktif, hapus, dan tautkan guru/siswa; audit tercatat.
- Siswa dan guru memakai username; email internal dibuat otomatis bila tidak diisi.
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

## 9. Tahap 2 — Deployment Online & Uji Coba Terbatas (selesai 2026-12-01)

**Status tahap: `STAGING / UJI COBA TERBATAS` — production penuh belum.**

| Pekerjaan | Status | Keterangan |
|---|---|---|
| Konfigurasi frontend ke Supabase sekolah | ✅ Selesai | URL & publishable key di `.env` (gitignored); tidak ada key di source |
| Verifikasi proyek Supabase tujuan | ✅ Selesai | `https://ivqytkymppcvhbnvexsj.supabase.co` reachable, Auth `v2.199.0` sehat, skema `public` ada |
| Deploy migrasi ke database online | ✅ Selesai | `supabase db push` — 13 migrasi (termasuk `account_management` & `school_identity`) |
| Verifikasi 16 tabel / 33 policy online | ✅ Selesai | 16 tabel RLS aktif, 33 policy, 34 fungsi `public` |
| Identitas sekolah online | ✅ Selesai | `SMPN 2 Karawang Barat`, NPSN `20217931` |
| Akun nyata 5 login | ✅ Selesai | superadmin, admin, operator, guru, siswa — kredensial di `.test-accounts.local` (gitignored) |
| Manajemen akun B-12 | ✅ Selesai | RPC SECURITY DEFINER + UI Pengguna & Role; E2E bagian 6 |
| Commit GitHub | ✅ Selesai | `476f1d9` (HashRouter SPA staging + favicon) di branch `main` |
| Push GitHub | ✅ Selesai | Push ke `smpn2karawangbarat/app.git` berhasil |
| Deploy frontend ke hosting | ✅ Selesai | GitHub Pages: `https://smpn2karawangbarat.github.io/app/` (HTTP 200, SPA fallback) |
| Uji login/RLS online | ✅ Selesai | Login 5 akun & `current_user_context` sesuai peran; RLS via `security_overview()` |
| Uji lokal | ✅ Lulus | `node scripts/test-e2e.mjs`: **75 PASS / 0 FAIL**; `npm run typecheck` & `build` lulus |

**URL Deployment:** `https://smpn2karawangbarat.github.io/app/`

**Akun Nyata Staging (kredensial di `.test-accounts.local`, gitignored):**

| Role | Username | Email | Password |
|---|---|---|---|
| SuperAdmin (teknis) | superadmin | superadmin@staging.sekolah.local | (lihat `.test-accounts.local`) |
| Admin | admin | admin@sekolah.local | (lihat `.test-accounts.local`) |
| Operator | operator | operator@staging.sekolah.local | (lihat `.test-accounts.local`) |
| Guru | guru | guru@staging.sekolah.local | (lihat `.test-accounts.local`) |
| Siswa | siswa | siswa@staging.sekolah.local | (lihat `.test-accounts.local`) |

**Catatan:** Login online diuji via Supabase Auth REST API (HTTP 200, access_token diterima untuk semua 4 akun). RLS diverifikasi melalui `security_overview()` RPC yang menunjukkan 16 tabel dengan RLS aktif dan policy lengkap. Uji interaktif di browser (navigasi per role) dapat dilakukan di URL deployment.

---

## 10. Tahap B - CRUD Data Referensi (sedang berjalan, mulai 2026-12-01)

**Status tahap: WIP.** Backlog rinci ada di `MASTERPLAN-PROJEK.md` bagian 4.2.

| Item | Status | Bukti |
|---|---|---|
| B-01 Perbaiki query Rombel (kolom fiktif `homeroom_teacher_name`) | DONE | Build LULUS; E2E 58 PASS; wali kelas dari `teaching_assignments` |
| B-02 Form Buat Rombel (pilih Tahun Pelajaran, validasi) | WIP | Kode ada; belum diuji ulang |
| B-03 Form Edit Rombel | WIP | Kode ada; belum diuji ulang |
| B-04 Hapus Rombel + konfirmasi | FIX | Belum ada dialog konfirmasi |
| B-05 Tambah Anggota Rombel (input NIPD) | DONE | Modal Anggota Rombel; validasi NIPD & duplikat; smoke test |
| B-06 Keluarkan Anggota + update `student_count` | DONE | Konfirmasi + update `student_count`; smoke test |
| B-07 Halaman Pembelajaran | DONE | File orphan dihapus; halaman nyata dari `dataConfigs`; build LULUS; E2E 58 PASS |
| B-12 Manajemen akun & role | DONE | `UsersPage.tsx` CRUD + 7 RPC `admin_*`; E2E 75 PASS; 5 akun staging login OK |
| B-13 Reset password | WIP | Reset oleh SuperAdmin selesai; reset mandiri belum |
| B-15 Login Tahun Pelajaran & Semester | DONE | RPC `login_period_options`, `PeriodContext`, localStorage, header; smoke test |
| B-16 Profil akun & menu pengguna | DONE | Modal Profil, `/profil`, menu Ubah Tampilan, Info Aplikasi |
| B-19 Ubah Tampilan (tema) | DONE | 7 aksen, ukuran teks, kerapatan, terang/gelap/sistem; localStorage; smoke test; tanpa migrasi |
| B-20 Email Belajar | DONE | Format `No/NIPD/NAMA/KLS/EMAIL_BELAJAR`; domain `@smp.belajar.id`; validasi nama/NIPD; 1.283 email staging; E2E |
| B-21 Fondasi Ekstrakurikuler | DONE | Ekskul + Pembina + anggota + Copy/Excel/Import; 9 ekskul staging; E2E |
| B-22 Generator pilih semua + Semua | DONE | Pilih semua hasil, pagination Semua, chunk 50 + progress; E2E |
| B-23 Daftar akun, Peserta Didik, Rombel guru, email longgar, export | DONE | Total akun 1.333 (fetchAll); Peserta Didik kelas/filter/sort/export; guru hanya kelas diampu; email 2+ token valid; Copy/Excel/PDF/Print |
| B-24 Email kelas, filter/sort/export Pembelajaran & Mapel, Rombel tingkat, modal resizable | DONE | Email NIPD >1.000 terbaca (fetchAll) + kelas/filter/sort/export; Pembelajaran filter kelas/mapel/guru + sort/export; Mapel sort/export; Rombel filter tingkat + sort; modal drag-resize |
| B-25 Data Ruang + ruang pada Rombel | DONE | Tabel `rooms`, `classrooms.room_id`, halaman `/ruang` CRUD Admin/Operator, aksi atur ruang di Rombel, export kolom Ruang; migrasi `20261202130000` |
| B-26 Foto Profil siswa (Supabase Storage) | DONE | `student_photos` + bucket privat `student-photos`; upload/ganti/hapus Walas/Admin; folder cohort `2627/2526/2425`; auto-detect `.jpg/.jpeg/.png`; signed URL; klik nama di Peserta Didik |
| B-27 Monitoring Pengguna | DONE | `user_presence` + `user_login_events`; heartbeat Layout saat pindah menu & 60 detik; halaman `/sistem/monitoring`; Admin/Operator/Kepsek semua, Guru/Walas sesuai tugas |
| B-28 LJO Fase B: Kegiatan Penilaian admin | DONE | Tabel `assessment_events/subjects/answer_keys/participants`; halaman `/akademik/penilaian`; jadwal mapel + kunci admin-only; generate/impor No. Peserta; ruang/kursi/kehadiran; kartu peserta; E2E 132 PASS |
| B-29 LJO Fase C: Lembar Jawaban siswa | DONE | `/ljo`: 40 soal/4 halaman, simpan draf, review + peringatan, submit sekali, skor otomatis, read-only, rekap, kartu digital, esai/survey, susulan; E2E 148 PASS. Fase D (hasil Guru/Walas) belum |
| B-30 LJO Fase D: Hasil Guru/Walas + PH/PTS guru | DONE | Tab **Hasil Penilaian** di `/akademik/penilaian`; hasil terfilter per peran; filter mapel/kelas, rekap rata-rata, Copy/Excel/PDF/Print; guru dapat membuat/mengelola PTS/PH kelasnya; E2E 160 PASS |
| B-17 Generator akun Guru/Siswa | DONE | RPC `admin_generate_person_accounts`; maks 50/batch; E2E; belum massal staging |
| B-18 Modal Rombel + pagination | DONE | Wali kelas clickable (`admin_set_homeroom`), Anggota Rombel, Pembelajaran, pagination; E2E 93 PASS |

**Catatan lingkungan pengembangan:**
- `.env` pengembangan kini menunjuk Supabase lokal (`http://127.0.0.1:54321`) agar E2E dapat berjalan.
- Build deploy tetap memakai `.env.production.local` (Supabase online `ivqytkymppcvhbnvexsj`).
- `supabase db reset` di mesin ini butuh waktu >120 detik; REST lokal merespons 200 dan E2E lulus penuh.
- E2E terakhir: **93 PASS / 0 FAIL**; smoke test browser mencakup login+periode, tab/profil/generator akun,
  ganti wali kelas, modal Anggota Rombel, modal Pembelajaran, pagination, dan menu pengguna.
- Migrasi `20261201110000_accounts_periods_homeroom.sql` menambahkan opsi periode login,
  generator akun, dan penetapan wali kelas; belum dijalankan massal di staging.
- Staging kini memiliki **30 rombel**, **1.285 anggota rombel**, **349 pembelajaran**, dan
  **9 ekskul** (Basket, Bulu Tangkis, Paduan Suara, Paskibra, PMR, Pramuka, Tari, Tenis Meja, Voli)
  dengan pembina. **Basket memiliki 16 anggota** hasil import file; ekskul lain siap diimpor.
- **Email Belajar**: **1.283 email** tersimpan; 31 peringatan typo nama; 2 baris `-` + 1 akun
  dummy belum punya email. 2 email tertukar (Sekar ↔ Aruna) sudah diperbaiki & diimpor.
- **Hotfix permission**: tabel baru (`student_learning_emails`, `extracurriculars`,
  `extracurricular_members`) kini memiliki grant DML untuk `authenticated`; `SELECT`/`DELETE`
  langsung terverifikasi. Default privileges ditambahkan untuk tabel baru berikutnya.
- **Total akun** staging: **1.333** (2 SuperAdmin, 1 Operator, 44 Guru, 1.286 Siswa); halaman
  Pengguna tidak lagi terpotong di 1.000.
- **Peserta Didik**: kolom Kelas, filter kelas, sort Nama/Kelas AZ-ZA, Copy/Excel/PDF/Print.
- **Rombel guru**: hanya kelas yang ada di `teaching_assignments`; akun `guru` staging belum
  punya penugasan sehingga kosong. Admin/Operator/Kepala Sekolah melihat semua.
- **Email Belajar** dilonggarkan: 2+ token nama valid, 1 token warning, 0 ditolak; nama file
  berbeda menjadi warning. ADELIA INTAN MAULID valid dan tersimpan.
- **Email Belajar NIPD/NISN tidak ditemukan** diperbaiki: `.limit(4000)` tetap dipotong
  PostgREST ke 1.000; halaman kini memakai `fetchAllRows` (1.286 siswa & 1.283 email).
- **Email Belajar** kini punya Kelas, filter kelas, sort Nama/Kelas, dan export.
- **Pembelajaran** filter Kelas/Mapel/Guru + sort + export; **Mapel** sort + export;
  **Rombel** filter Tingkat (bukan TP) + sort; **modal dapat di-resize** (drag).
- Generator dapat memilih **semua hasil** dan pagination **Semua**; proses dibagi otomatis 50 akun
  per permintaan dengan progress. Akun massal nyata belum dijalankan di staging (menunggu keputusan).
- **Ubah Tampilan** (aksen, ukuran teks, kerapatan, mode gelap versi awal) tersedia di
  `/pengaturan/tampilan`; preferensi per perangkat.
- **Fase A (B-25..B-27)** selesai: Data Ruang, Foto Profil, Monitoring Pengguna.
  Staging memiliki 23 tabel, 45 policy, 64 fungsi; bucket `student-photos` privat.
  Cohort foto terverifikasi: kelas 7 = `2627`, kelas 8 = `2526`, kelas 9 = `2425`.
  Tahun pelajaran 2026/2027 dikoreksi menjadi `2026-07-01` s/d `2027-06-30`
  (sebelumnya `2027-07-01` sehingga cohort salah menjadi `2728`).
- **Uji terakhir: 201 PASS / 0 FAIL**; `npm run typecheck` dan `npm run build` lulus.
- **Import Jadwal Mapel** dari XLSX/XLS/CSV dengan pratinjau, template, dan RPC
  `assessment_import_subjects` yang idempoten.
- **Kunci jawaban**: mode Teks/Daftar; token `-` = dianulir (semua jawaban benar) dan
  revisi kunci otomatis menghitung ulang skor.
- **Sort & filter**: filter Tingkat sebelum Kelas di seluruh tab; sort kolom di
  Jadwal/Peserta/Kartu/Hasil/Rekap/Analisis; pivot Kelas × Mapel di Rekap
  dipecah menjadi 3 tabel per tingkat.
- **KKM & Remedial**: KKM di Jadwal; kolom Remedial (Ya/Tidak) di Hasil dan LJO
  siswa; tidak tampil jika KKM kosong.
- **Download Nilai**: Apa adanya atau Standarisasi min–max per kelas (hanya jika
  nilai terkumpul ≥90%); nilai database tidak berubah.
- **Hasil publik tanpa login**: `/publik/hasil?event=...` dengan 11 mapel dan
  tabel per tingkat; bisa di-iframe; dokumen `docs/PUBLIKASI-HASIL.md`.
- **sLJO (Simple LJO)**: `/sljo/?event=...` tanpa login, memakai No. Peserta;
  menulis ke `assessment_answers` yang sama dengan LJO aplikasi sehingga draft,
  jawaban, nilai, KKM/remedial otomatis sinkron; proyek `D:\GitHub\ljo` tetap
  berjalan terpisah; dokumen `docs/SLJO.md`.
- **PIN tanggal lahir (2026-12-11)**: membuka/melanjutkan LJO (aplikasi dan sLJO)
  wajib PIN `DDMMYYYY`; input password dengan tombol ikon mata; maksimal 5
  percobaan lalu terkunci 5 menit; verifikasi di server, tanggal lahir tidak
  dikirim ke sLJO.
- **Susulan semua mapel (2026-12-11)**: centang **Aktifkan Susulan Semua Mapel**
  di tab Hasil Penilaian; hanya aktif setelah jadwal mapel terakhir berakhir;
  membuka mapel yang belum dikirim; mematikan centang hanya menghapus akses
  otomatis (`assessment_makeups` bertanda `[AUTO]`). Migrasi
  `20261211120000` diterapkan online 2026-12-11 (33 tabel, 62 policy,
  121 fungsi). Migrasi `20261211130000` mengganti fungsi aktivasi dengan
  join langsung + CTE agar tidak kena statement timeout, dan menambah policy
  baca `assessment_pin_attempts` (63 policy).
- **Impor Hasil LJO Alternatif**: tombol **Impor LJO** di Hasil Penilaian;
  sumber link Google Sheets publik/CSV/XLSX; pratinjau validasi, duplikat,
  konfirmasi, timpa opsional, penskoran otomatis dari kunci; dokumen
  `docs/IMPORT-LJO.md`.
- **Perbaikan timeout hasil Walas/Guru**: default mapel + kelas yang diampu,
  pilihan kelas dibatasi kewenangan.
- **Pembuat kegiatan** tampil di tabel Kegiatan Penilaian.
- **Foto**: guru mapel dapat melihat foto kelas yang diampu; nama Wali Kelas tampil
  di Rombel via `classroom_homerooms`.
- **Rancangan Pengumuman & Notifikasi**: `docs/PENGUMUMAN-NOTIFIKASI.md` (desain, belum kode).
- **Peserta Didik**: tampilkan foto (default mati), filter foto, dan sort JK.
- **Monitoring Pengguna**: online default, sort kolom, ringkasan + detail perangkat.
- **Email Belajar Guru**: impor email guru dan login lewat email; 39 email sudah masuk.
- **Rekap dan Laporan**: tab baru antara Hasil dan Analisis (peserta kirim, grafik nilai,
  min/max/rata-rata, rekap per kelas/mapel).
- **Foto**: folder dipindah ke `files/`; foto kelas 9 (2425) disinkronkan (416 foto).
- **Analisis Butir Soal** tersedia di tab **Analisis Soal**: P, D, validitas, KR-20,
  pengecoh, rekomendasi; snapshot tersimpan di `assessment_analysis_runs` dan
  `assessment_item_stats`. Riset/rumus di `docs/ANALISIS-SOAL.md`.
- **Mapel Agama sesuai agama peserta**: PAIDBP hanya untuk siswa Muslim; siswa
  non-Muslim otomatis tidak melihatnya. Admin menambahkan mapel agama yang sesuai
  (Kristen/Katolik/Hindu/Buddha/Khonghucu) ke kegiatan PSAS/PSAT. Prosedur di
  `docs/AGAMA-MAPEL-PSAS.md`.
- **Reset jawaban** di tab Hasil: ikon hapus + peringatan; Admin/Walas/Guru dapat
  menghapus jawaban siswa agar dapat mengulang (tercatat di audit).
- **Kegiatan Penilaian** kini memiliki tab **Jadwal Mapel, Peserta, Kartu Peserta, Hasil
  Penilaian** (paling kanan). Setiap tab punya Copy/Excel/PDF/Print.
- **Peserta**: filter kelas, sort Nama/Kelas/Ruang; kolom Kehadiran dihilangkan sementara.
- **Kartu Peserta**: filter kelas + filter photo, sort Nama/Kelas/Ruang/Agama, preview foto,
  dan **Cetak 12 Kartu/A4**.
- Rencana kustomisasi kartu (Logo Pemda/Sekolah, Kop, Stempel, TTD Kepsek/Walas) dicatat
  di MasterPlan.
- **Impor Ruang** tersedia di `/ruang` (CSV/XLSX + template).
- **Generate peserta** dapat mencentang ruang dari Rombel dan No. Meja/Kursi otomatis
  (Meja: 2 siswa/meja; Kursi: 1 siswa/kursi).
- **Impor No. Peserta** menerima `NIPD,NoPeserta,Ruang,No.Meja/Kursi`.
- **Rombel → Ruang** memakai dropdown pilih ruang di modal, lalu Simpan.
- Uji Coba LJO 1 staging sudah memakai `Meja-1/Meja-2`; ruang masih kosong sampai Admin
  mengimpor ruang dan menautkannya ke Rombel.
- **Fase D LJO selesai**: tab **Hasil Penilaian** di `/akademik/penilaian` untuk Admin/
  Operator/Kepsek, Guru (mapel/kelas diampu), Walas (semua mapel kelasnya); filter
  mapel/kelas, rekap rata-rata, export; guru dapat membuat/mengelola PTS/PH kelasnya
  (hanya mapel yang diampu).
- **Periode mengikuti login**: filter Tahun Pelajaran/Semester dihapus dari menu operasional;
  untuk pindah periode logout lalu login ke periode tujuan.
- **Nomor peserta baru** `YY-GGGG-KKK-T` (contoh `26-0001-001-7`); event PSAS staging
  (1.286 peserta) sudah diformat ulang. Tersedia tombol Format Ulang Nomor.
- **Uji Coba LJO 1** sudah aktif di staging: mapel dummy `Uji Coba LJO 1`, 20 soal/4 halaman,
  1.286 peserta, dapat dicoba siswa sebelum PSAS.
- **Esai belum dipakai**; rencana satu textarea paragraf per mapel, penilaian manual guru,
  unduh Excel, impor nilai, opsi AI API key (dictat di MasterPlan).
- **LJO (Kegiatan Penilaian)** Fase B selesai dan teruji; Fase C–D (LJO siswa, hasil
  guru/walas, PH/PTS oleh guru) belum diimplementasikan.
- Data ruang staging masih 0; Admin perlu mengisi nama/kapasitas ruang nyata.
- Foto profil disimpan privat; akses memakai signed URL kedaluwarsa 1 jam.
