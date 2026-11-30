# TAHAP 2 — DEPLOYMENT ONLINE & UJI COBA TERBATAS

**Status:** `STAGING / UJI COBA TERBATAS`
**Tanggal:** 2026-12-01

Dokumen ini adalah prosedur operasional Tahap 2. Pada tanggal tersebut, langkah database,
akun uji, hosting, dan uji login online **belum dijalankan** karena kredensial proyek Supabase
sekolah dan kredensial hosting/GitHub belum tersedia. Jangan menandai selesai sebelum setiap
langkah di bawah benar-benar diverifikasi.

> **Aturan rahasia:** password database, access token Supabase, service role key, dan password
> akun uji **tidak boleh** masuk repo, commit, chat publik, atau frontend. Simpan di environment
> variable atau berkas lokal yang gitignored.

---

## 1. Prasyarat kredensial (disediakan pemilik proyek, kanal aman)

| Kebutuhan | Dipakai untuk | Cara aman |
|---|---|---|
| Password database proyek `ivqytkymppcvhbnvexsj` **atau** Supabase access token yang berwenang | `supabase link` + `supabase db push` | environment variable / secret lokal |
| `service_role` key proyek **atau** akses SQL setara | buat akun uji via Auth Admin API | environment variable sementara, jangan frontend |
| Kredensial host (Vercel/Netlify/Cloudflare) | deploy frontend | login CLI / token di environment |
| Akun GitHub dengan izin tulis ke `smpn2karawangbarat/app` | push | Git Credential Manager / PAT di environment |

Verifikasi proyek yang benar sebelum menulis apa pun:

```powershell
# Harus menunjuk ke ivqytkymppcvhbnvexsj
curl.exe -s -o NUL -w "%{http_code}`n" https://ivqytkymppcvhbnvexsj.supabase.co/auth/v1/health
```

---

## 2. Terapkan migrasi database (jangan reset)

```powershell
cd D:\GitHub\app
$env:SUPABASE_DB_PASSWORD = "<password-db>"   # jangan commit
supabase link --project-ref ivqytkymppcvhbnvexsj

# Periksa daftar migrasi yang akan diterapkan
supabase db push --dry-run

# Terapkan 10 migrasi secara terkontrol
supabase db push
```

**Dilarang:** `supabase db reset`, `drop schema`, atau menjalankan `supabase/seed.sql` pada
database sekolah. Seed hanya untuk database demo lokal.

Verifikasi wajib:

```sql
select count(*) from information_schema.tables where table_schema = 'public'; -- harus 16
select count(*) from pg_policies where schemaname = 'public';                  -- harus 29
select count(*) from pg_proc p join pg_namespace n on n.oid=p.pronamespace
  where n.nspname='public';                                                    -- 25 fungsi
```

Jika jumlah berbeda, **jangan lanjut** ke akun/hosting sebelum diperbaiki.

---

## 3. Buat akun uji (4 peran)

Skrip: `scripts/create-test-users.mjs`. Skrip memakai Supabase Auth Admin API, menyimpan
password hanya di Supabase Auth, dan menulis kredensial ke `.test-accounts.local` (gitignored).

```powershell
$env:SUPABASE_URL = "https://ivqytkymppcvhbnvexsj.supabase.co"
$env:SUPABASE_SERVICE_ROLE_KEY = "<service-role-key>"

# Pratinjau tanpa menulis
npm run staging:accounts:dry

# Buat/rotasi akun
npm run staging:accounts
```

Akun yang dibuat (username login, bukan email):

| Peran | Username | Email internal |
|---|---|---|
| SuperAdmin | `superadmin` | `superadmin@staging.sekolah.local` |
| Operator | `operator` | `operator@staging.sekolah.local` |
| Guru | `guru` | `guru@staging.sekolah.local` |
| Siswa | `siswa` | `siswa@staging.sekolah.local` |

- Password acak kuat, hanya di Auth + berkas lokal.
- Data guru/siswa yang ditautkan adalah dummy (`Guru Uji Coba`, `Siswa Uji Coba`).
- Setelah uji selesai: hapus akun uji via Dashboard/Auth Admin dan hapus `.test-accounts.local`.

---

## 4. Deploy frontend

Konfigurasi SPA sudah disiapkan: `vercel.json`, `netlify.toml`, `public/_redirects`.

Environment variable di panel hosting (hanya publishable/anon key):

```
VITE_SUPABASE_URL=https://ivqytkymppcvhbnvexsj.supabase.co
VITE_SUPABASE_ANON_KEY=<publishable-key>
VITE_SCHOOL_NAME=SMPN 2 Karawang Barat
VITE_SCHOOL_NPSN=20217931
```

Build & verifikasi lokal:

```powershell
npm run build
npm run preview
```

Contoh deploy:

```powershell
# Netlify
npx netlify deploy --prod --dir=dist

# Vercel
npx vercel --prod
```

Checklist setelah deploy:

- [ ] URL aplikasi terbuka (HTTPS).
- [ ] Login `superadmin` berhasil.
- [ ] Refresh halaman di rute dalam (mis. `/guru`) tidak 404.
- [ ] Routing semua menu yang tersedia berjalan.
- [ ] DevTools > Network: tidak ada `service_role`/`sb_secret_`/password DB.
- [ ] `robots.txt` staging tetap `Disallow: /`.

---

## 5. Uji online per peran (wajib dicatat apa adanya)

| Uji | SuperAdmin | Operator | Guru | Siswa |
|---|---|---|---|---|
| Login | ☐ | ☐ | ☐ | ☐ |
| Logout | ☐ | ☐ | ☐ | ☐ |
| Login ulang | ☐ | ☐ | ☐ | ☐ |
| Dashboard sesuai peran | ☐ | ☐ | ☐ | ☐ |
| Halaman terlarang ditolak | ☐ | ☐ | ☐ | ☐ |
| Isolasi data (hanya data sendiri/kelas) | ☐ | ☐ | ☐ | ☐ |
| Akses tanpa login ditolak | ☐ | ☐ | ☐ | ☐ |

Uji RLS langsung (anon key, tanpa login) harus gagal membaca data:

```powershell
curl.exe -s -o NUL -w "%{http_code}`n" `
  -H "apikey: <publishable-key>" `
  "https://ivqytkymppcvhbnvexsj.supabase.co/rest/v1/students?select=id&limit=1"
# Harapan: 200 dengan [] (RLS) atau 401/403 — bukan deretan data siswa.
```

Catat hasil nyata di `PROJECT_STATUS.md`, `FEATURE_MATRIX.md`, dan `DATABASE_STATUS.md`.
Jangan menyatakan login online berhasil sebelum diuji pada URL deployment.

---

## 6. Push GitHub

Repo: `https://github.com/smpn2karawangbarat/app.git`, branch `main`.

Jika push ditolak `403` (akun Git aktif tidak punya izin tulis):

```powershell
# Opsi A — login ulang lewat Git Credential Manager (browser, tanpa bagi password)
git credential-manager github logout
git credential-manager github login

# Opsi B — PAT berizin 'repo' di environment (jangan tulis ke repo)
$env:GITHUB_TOKEN = "<pat>"
# gunakan helper yang membaca token, atau:
git push https://x-access-token:$env:GITHUB_TOKEN@github.com/smpn2karawangbarat/app.git main
```

Jangan pernah meminta/menyimpan password akun GitHub. Setelah berhasil, catat commit hash
dan branch di dokumentasi.

---

## 7. Rollback / pemulihan

- Sebelum `db push`: buat backup logis dari dashboard Supabase (Database > Backups) atau
  `pg_dump` bila koneksi tersedia. Catat waktu backup.
- Migrasi bersifat aditif/idempoten; tidak ada `drop table`/`truncate` pada data.
- Bila verifikasi gagal: hentikan, jangan lanjut; pulihkan dari backup/snapshot proyek.
- Frontend: redeploy commit sebelumnya; tidak ada migrasi data yang bergantung pada frontend.
