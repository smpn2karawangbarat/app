# FEATURE MATRIX — Tahap 1

**Tanggal:** 2026-12-01
**Legenda status:** ✅ Berfungsi & teruji · 🟡 Baca-saja / terbatas · 🧪 Dummy-tested · ⏸️ Dalam Pengembangan · 🚫 Tidak tersedia

> Tidak ada fitur yang ditandai ✅ tanpa pengujian. Item ⏸️ sengaja diberi label
> "Dalam Pengembangan" di aplikasi.

---

## 1. Fondasi & UI

| Fitur | Status | Peran | Rute | Bukti / Catatan |
|---|---|---|---|---|
| Login username (+password) | ✅ | Semua | `/login` | 5 akun demo, E2E + browser |
| Logout | ✅ | Semua | header | Browser |
| Dashboard per peran | ✅ | Semua | `/` | Admin/Guru/Siswa diuji |
| Sidebar berkelompok + ikon | ✅ | Semua | — | `src/navigation.ts` |
| Header + menu pengguna | ✅ | Semua | — | `src/components/Layout.tsx` |
| Label "Dalam Pengembangan" | ✅ | Semua | rute WIP | `WipPage.tsx` |
| Guard rute berbasis role | ✅ | Semua | — | `src/App.tsx`; siswa ditolak di `/sekolah` |
| Responsif (mobile/desktop) | ✅ | Semua | — | Tailwind breakpoint |
| Halaman 404 | ✅ | Semua | `*` | `App.tsx` |

---

## 2. Data Referensi

| Fitur | Status | Peran | Rute | Tabel | Catatan |
|---|---|---|---|---|---|
| Profil Sekolah (baca) | 🟡 | SuperAdmin, Operator, Kepala Sekolah | `/sekolah` | `schools` | Edit belum ada |
| Tahun Pelajaran (baca) | 🟡 | Staf | `/tahun-pelajaran` | `academic_years`, `semesters` | Edit belum ada |
| Guru / PTK (baca) | 🟡 | Staf, Guru, Wali Kelas | `/guru` | `teachers` | Guru melihat sesuai kewenangan |
| Peserta Didik (baca) | 🟡 | Staf, Guru, Wali Kelas | `/siswa` | `students` | Siswa via dashboard saja |
| Rombel & Anggota (baca) | 🟡 | Staf, Guru, Wali Kelas | `/rombel` | `classrooms`, `class_memberships`, `teaching_assignments` | — |
| Mata Pelajaran (baca) | 🟡 | Staf | `/mapel` | `subjects` | — |
| Pembelajaran (baca) | 🟡 | Staf, Guru, Wali Kelas | `/pembelajaran` | `teaching_assignments` | — |
| CRUD manual data referensi | ⏸️ | Admin/Operator | — | — | Gunakan import sementara |

---

## 3. Import Dapodik

| Fitur | Status | Peran | Rute | Tabel | Catatan |
|---|---|---|---|---|---|
| Wizard 3 langkah | ✅ | SuperAdmin, Operator | `/import` | `dapodik_imports` | Unggah → petakan → hasil |
| Upload XLSX/XLS/CSV | ✅ | SuperAdmin, Operator | `/import` | — | `src/lib/import-parser.ts` |
| Deteksi header otomatis | ✅ | SuperAdmin, Operator | `/import` | — | Berdasarkan alias kolom |
| Pemetaan kolom otomatis/manual | ✅ | SuperAdmin, Operator | `/import` | — | — |
| Pratinjau data | ✅ | SuperAdmin, Operator | `/import` | — | 5 baris, semua header |
| Validasi tipe & wajib | ✅ | SuperAdmin, Operator | `/import` | — | Error memblokir apply |
| Deteksi duplikat dalam file | ✅ | SuperAdmin, Operator | `/import` | — | Peringatan |
| Tolak file sukses yang sama | ✅ | SuperAdmin, Operator | `/import` | `dapodik_imports` | SHA-256 + unique parsial |
| Filter kolom sensitif | ✅ | SuperAdmin, Operator | `/import` | — | Tidak dipetakan |
| Import atomik | ✅ | SuperAdmin, Operator | `/import` | semua entitas | Gagal = rollback total |
| Import 8 entitas | ✅ | SuperAdmin, Operator | `/import` | 8 tabel | E2E |
| Muat data dummy | ✅ | SuperAdmin, Operator | `/import` | — | Untuk uji mekanisme |
| Unduh template XLSX | ✅ | SuperAdmin, Operator | `/import` | — | Per entitas |
| Riwayat import | ✅ | SuperAdmin, Operator | `/import/riwayat` | `dapodik_imports`, `import_issues` | Filter/urutan waktu |
| Rollback 7 hari kalender | ✅ | SuperAdmin, Operator | `/import/riwayat` | semua entitas | Before-image dipulihkan |
| Laporan issue per baris | ✅ | SuperAdmin, Operator | `/import/riwayat` | `import_issues` | — |
| Backup file asli | 🟡 | — | — | `summary`, `backup jsonb` | Hash + before-image; file fisik tidak disimpan |
| Import produksi nyata | ⏸️ | Operator | — | — | Menunggu file valid & persetujuan |

---

## 4. Sistem & Keamanan

| Fitur | Status | Peran | Rute | Tabel/Fungsi | Catatan |
|---|---|---|---|---|---|
| Pengguna & Role (CRUD) | ✅ | SuperAdmin | `/sistem/pengguna` | `users`, `user_roles`, `user_identities` | Tambah akun Admin/Operator/Guru/Siswa, ubah nama, reset password, ubah role, aktif/nonaktif, hapus, tautkan guru/siswa |
| Audit log (baca) | 🟡 | SuperAdmin, Kepala Sekolah | `/sistem/audit` | `audit_logs` | Aksi import/rollback |
| Ringkasan keamanan & RLS | ✅ | SuperAdmin | `/sistem/keamanan` | `security_overview()` | 16 tabel, 29 policy |
| RLS semua tabel | ✅ | — | — | 16 tabel | E2E |
| Isolasi antar sekolah | ✅ | — | — | semua | E2E tenant kedua |
| CRUD pengguna | ✅ | SuperAdmin | `/sistem/pengguna` | `users`, `auth.users` (via RPC) | E2E B-12; tanpa service role di browser |
| Reset password | 🟡 | SuperAdmin; mandiri belum | `/sistem/pengguna` | `auth.users` (via RPC) | Reset oleh SuperAdmin selesai; self-service belum |
| Trigger audit semua DML | ⏸️ | — | — | `audit_logs` | Baru import/rollback |

---

## 5. Modul Ditunda (berlabel "Dalam Pengembangan")

| Modul | Status | Peran | Rute | Catatan |
|---|---|---|---|---|
| Penilaian | ⏸️ | Staf, Guru, Wali Kelas | `/akademik/penilaian` | Belum diimplementasikan |
| Jurnal Mengajar | ⏸️ | Staf, Guru, Wali Kelas | `/akademik/jurnal` | — |
| Presensi | ⏸️ | Staf, Guru, Wali Kelas | `/akademik/presensi` | — |
| CBT / Ujian | ⏸️ | Staf, Guru | `/akademik/cbt` | — |
| Ekstrakurikuler | ⏸️ | Staf | `/kesiswaan/ekskul` | — |
| Prestasi | ⏸️ | Staf, Guru, Wali Kelas | `/kesiswaan/prestasi` | — |
| Bimbingan Konseling | ⏸️ | Staf, Guru, Wali Kelas | `/kesiswaan/bk` | — |
| Materi & Tugas | ⏸️ | Semua | `/lms/materi` | — |
| Bank Soal | ⏸️ | Staf, Guru | `/lms/bank-soal` | — |
| Rekap Akademik | ⏸️ | Staf | `/laporan/akademik` | — |
| Ekspor e-Rapor | ⏸️ | Staf, Guru | `/laporan/erapor` | Hanya format ekspor/impor (Option A) |
| Local Sync Agent | 🚫 | — | — | Di luar Tahap 1 |
| API langsung Dapodik/e-Rapor | 🚫 | — | — | Di luar Tahap 1 |
| Aplikasi mobile | 🚫 | — | — | Ditunda |

---

## 6. Matriks Peran vs Modul

| Modul | SuperAdmin | Operator | Kepala Sekolah | Guru | Wali Kelas | Siswa |
|---|---|---|---|---|---|---|
| Dashboard | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| Data Referensi | ✅ | ✅ | ✅ baca | ✅ terbatas | ✅ terbatas | 🚫 |
| Import Wizard | ✅ | ✅ | 🚫 | 🚫 | 🚫 | 🚫 |
| Riwayat Import | ✅ | ✅ | 🚫 | 🚫 | 🚫 | 🚫 |
| Pengguna & Role | ✅ | 🚫 | 🚫 | 🚫 | 🚫 | 🚫 |
| Audit Log | ✅ | 🚫 | ✅ | 🚫 | 🚫 | 🚫 |
| Keamanan & RLS | ✅ | 🚫 | 🚫 | 🚫 | 🚫 | 🚫 |
| Modul WIP | sesuai rute | sesuai rute | sesuai rute | sesuai rute | sesuai rute | sebagian |

Catatan: "✅ terbatas" berarti RLS membatasi baris (guru hanya kelas diampu; wali kelas kelas tanggung jawabnya).

---

## 7. Pemetaan Fitur → Berkas → Tabel → Fungsi

| Fitur | Berkas utama | Tabel | Fungsi backend |
|---|---|---|---|
| Login | `src/pages/LoginPage.tsx`, `src/context/AuthContext.tsx` | `users`, `user_identities`, `user_roles` | `resolve_login_identifier`, `current_user_context` |
| Dashboard | `src/pages/DashboardPage.tsx` | `teachers`, `students`, `classrooms`, `subjects`, `teaching_assignments`, `dapodik_imports` | helper RLS |
| Data referensi | `src/pages/DataPage.tsx`, `src/pages/dataConfigs.tsx` | 7 tabel referensi | helper RLS |
| Import | `src/pages/import/ImportWizard.tsx`, `src/lib/import-parser.ts`, `src/lib/import-config.ts` | semua entitas | `import_apply` |
| Riwayat/rollback | `src/pages/import/ImportHistoryPage.tsx` | `dapodik_imports`, `import_issues` | `import_rollback` |
| Pengguna | `src/pages/systems/UsersPage.tsx` | `users`, `user_roles`, `user_identities`, `auth.users` | `admin_create_account`, `admin_update_account`, `admin_set_password`, `admin_set_account_active`, `admin_set_account_role`, `admin_delete_account`, `admin_link_account` |
| Audit | `SystemPages.tsx` | `audit_logs` | helper RLS |
| Keamanan | `SystemPages.tsx` | katalog `pg_class`/`pg_policies` | `security_overview` |
| Navigasi/guard | `src/navigation.ts`, `src/App.tsx`, `src/components/Layout.tsx` | — | — |

---

## 8. Status Tahap 2 — Deployment Online (selesai 2026-12-01)

**Status: `STAGING / UJI COBA TERBATAS`.** Status ✅ di atas adalah hasil uji lokal.
Fitur berikut diverifikasi pada URL online:

| Area | Status online | Catatan |
|---|---|---|
| Koneksi frontend → Supabase sekolah | ✅ Berfungsi | URL/key di `.env` (gitignored); build ke GitHub Pages |
| Skema database online | ✅ 13 migrasi diterapkan | 16 tabel, 33 policy RLS, 34 fungsi `public`; termasuk 2 migrasi B-12 |
| RLS online | ✅ Terverifikasi | `security_overview()`: 16 tabel RLS aktif, semua berpolicy |
| Login 5 akun online | ✅ Berhasil | superadmin, admin, operator, guru, siswa — `current_user_context` sesuai peran |
| Identitas sekolah online | ✅ Benar | `SMPN 2 Karawang Barat`, NPSN `20217931` |
| Manajemen akun online | ✅ Berfungsi | RPC B-12 + akun nyata; bukti di `scripts/provision-staging-accounts.mjs` |
| Hosting / URL publik | ✅ Tersedia | GitHub Pages: `https://smpn2karawangbarat.github.io/app/` |
| Akun online | ✅ Nyata | Kredensial di `.test-accounts.local` (gitignored) |

**URL Deployment:** `https://smpn2karawangbarat.github.io/app/`

**Catatan rilis:** halaman Pengguna & Role versi CRUD ada di branch `tahap-b`; URL publik
baru memuat fitur ini setelah `main` diperbarui (deploy GitHub Pages).
