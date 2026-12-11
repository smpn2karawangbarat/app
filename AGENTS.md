# AGENTS.md - Panduan Permanen untuk AI Agent

Proyek: SIM Sekolah / Ekosistem Digitalisasi Sekolah SMPN 2 Karawang Barat.
Baca file ini di awal setiap sesi. Jangan membaca dokumen detail kecuali relevan (lihat bagian 5).

## 1. Arsitektur

- Frontend: React + Vite + TypeScript + Tailwind, HashRouter (SPA).
- Backend: Supabase (PostgreSQL + Auth + Storage). RLS wajib di semua tabel.
- Hosting staging: GitHub Pages, https://smpn2karawangbarat.github.io/app/ (repo smpn2karawangbarat/app).
- Frontend hanya memakai publishable/anon key. Operasi privileged lewat RPC `SECURITY DEFINER`.
- Integrasi Dapodik: hanya import XLSX/CSV. e-Rapor: hanya format ekspor/impor. Jangan mengarang endpoint.

### Folder utama

| Folder | Isi |
|---|---|
| `src/` | Kode frontend (pages, components, context, lib, navigation) |
| `supabase/` | `migrations/` (aditif, idempoten, nama `YYYYMMDDHHMMSS_modul_deskripsi.sql`) dan `seed.sql` (hanya lokal) |
| `scripts/` | Skrip uji dan utilitas (`test-e2e.mjs`, `prepare-clone.mjs`, provisioning staging) |
| `public/sljo/` | sLJO: aplikasi statis tanpa login (`app.js`), ikut ter-build ke `dist/sljo/` |
| `files/` | Berkas data lokal (foto profil per cohort, CSV hasil/rekap PSAS). Berisi data pribadi siswa: jangan dicetak ke log atau commit sembarangan |
| `docs/` | Dokumentasi pendukung dan riset |

## 2. Aturan bisnis dan data (tidak boleh dilanggar)

1. Label mapel LJO: **"Seni, Budaya dan Prakarya"** (kode Dapodik 600012000, singkatan SBP) sama dengan "Seni / Prakarya" pada ekspor/sheet LJO. Keduanya mapel yang sama. Jangan ganti menjadi "Seni Rupa". Importer mengenali alias Seni/Prakarya. Mapel "Prakarya" (600070000) adalah mapel terpisah.
2. Token **"E"** pada jawaban = jawaban kosong (diterima impor hasil LJO, migrasi `20261208099000`). Token `-` pada kunci jawaban = soal dianulir (semua jawaban benar). Pemisah `|` pada kunci dinormalisasi menjadi koma.
3. Impor hasil LJO alternatif dikirim dalam **chunk/batch 400 baris** per panggilan RPC. Jangan menaikkan tanpa uji.
4. **sLJO single-RPC**: untuk link langsung (`#/siswa/...` atau `#/ujian/...`) `public/sljo/app.js` hanya memanggil satu RPC detail dan melewati pengambilan meta/daftar kelas/peserta. Jangan menambah panggilan jaringan pada jalur ini.
5. sLJO berbagi tabel `assessment_answers` dengan LJO aplikasi. Jangan membuat tabel/sheet duplikat. Kunci jawaban tidak pernah dikirim ke browser siswa.
6. Kunci pembelajaran: `(semester_id, classroom_id, subject_id, teacher_id)`. Siswa dikunci NIPD (NISN opsional). Wali kelas bersumber dari `teaching_assignments.is_homeroom`.
7. Jangan ubah tabel inti untuk modul baru; tambah tabel baru. Tabel baru wajib: PK UUID, `school_id`, `created_at`/`updated_at`, RLS, minimal 1 index, dan grant DML untuk `authenticated`.
8. Jangan tambahkan data sensitif ke skema (NIK, KK, alamat detail, kontak pribadi, KIP/KPS, koordinat). Jangan hapus data historis akademik.
9. **Dilarang meng-commit isi folder `files/`** (foto profil, CSV hasil/rekap PSAS, JSON analisis/hasil impor). Isinya data pribadi siswa. `.gitignore` sudah memuat `files/*.csv` dan `files/*.json`; jangan memakai `git add -f` untuk file di folder ini dan jangan melonggarkan aturan tersebut.
10. Nomor peserta format `YY-GGGG-KKK-T`. Mapel agama hanya untuk siswa seagama (PAIDBP hanya Muslim). Periode (Tahun/Semester) mengikuti login.
11. Supabase `.range`/PostgREST memotong di 1.000 baris: pakai `fetchAllRows` untuk data lebih besar.

## 3. Kredensial dan token (JANGAN dimodifikasi atau diekspos)

- `.env`, `.env.production.local`: konfigurasi Supabase (lokal dan online). Gitignored.
- `.test-accounts.local`: kredensial akun staging. Gitignored.
- Token Supabase CLI tersimpan di **Windows Credential Manager** (bukan di repo).
- Larangan: jangan membaca isi, mencetak, menyalin ke log/dokumen/commit, atau mengubah file tersebut. Jangan commit `.env*` atau `.test-accounts.local`. Service role key tidak boleh ada di frontend, repo, atau log.
- Jangan menjalankan `seed.sql` atau E2E terhadap database online (jangan set `E2E_ALLOW_REMOTE=1`).

## 4. Alur kerja

- Awal sesi: `git status`, `git log -5`; pilih satu item (prioritas FIX, lalu WIP, lalu TODO).
- Satu fitur per iterasi. Uji: `npm run typecheck`, `npm run build`, `node scripts/test-e2e.mjs` (baseline terakhir tercatat 200 PASS / 0 FAIL; jalankan lokal setelah `npm run db:reset`).
- Status DONE hanya dengan bukti uji nyata. Jangan mengarang hash commit atau angka uji.
- Perbarui dokumen status setelah fitur selesai; commit dengan pesan jelas (`feat(...)`, `fix(...)`, `docs(...)`).
- Wajib minta persetujuan sebelum: akun nyata massal, reset password, perintah yang menghapus/menimpa data, import produksi, `db push` ke online, merge ke `main` bila build/uji gagal.
- Gunakan data dummy untuk pengembangan; jangan tampilkan data pribadi siswa di log/laporan.

## 5. Dokumentasi detail (baca hanya bila relevan)

| File | Baca saat |
|---|---|
| `DATABASE_STATUS.md` | Menyentuh skema, migrasi, RLS, RPC, atau tabel |
| `FEATURE_MATRIX.md` | Perlu tahu status fitur, rute, peran, pemetaan fitur ke berkas/tabel/fungsi |
| `PROJECT_STATUS.md` | Perlu status tahap, keputusan penting, risiko, dan backlog berjalan |
| `MASTERPLAN-PROJEK.md` | Memilih item backlog atau memperbarui progres (sumber kebenaran prioritas) |
| `docs/SLJO.md`, `docs/IMPORT-LJO.md` | Mengubah sLJO atau impor hasil LJO |
| `CLONE_GUIDE.md` | Menyiapkan klon untuk sekolah lain |
