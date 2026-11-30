# INSTALL — Panduan Pemasangan

Panduan ini mencakup pemasangan **lokal (pengembangan)** dan **produksi (Supabase Cloud + hosting statis)**.

---

## 1. Prasyarat

| Perangkat | Versi minimal | Catatan |
|---|---|---|
| Node.js | 20 LTS | `node -v` |
| npm | 10 | Ikut Node.js |
| Docker Desktop | terbaru | Untuk Supabase lokal |
| Supabase CLI | 2.x | `npm i -g supabase` atau Scoop/Homebrew |
| Git | terbaru | Opsional untuk clone |

Windows: gunakan PowerShell. Pastikan Docker Desktop berjalan sebelum `supabase start`.

---

## 2. Pemasangan Lokal

### 2.1 Ambil kode

```powershell
git clone <repo-url> sim-sekolah
cd sim-sekolah
```

Atau salin folder proyek (tanpa `node_modules`, `dist`, `.env`).

### 2.2 Pasang dependensi

```powershell
npm install
```

### 2.3 Nyalakan Supabase lokal

```powershell
supabase start
```

Perintah ini mengunduh image (sekali), menjalankan PostgreSQL/Auth/Studio, menerapkan
**10 migrasi**, dan menjalankan `supabase/seed.sql` (data demo).

Jika database sudah ada tetapi ingin bersih:

```powershell
supabase db reset
```

> `db reset` **menghapus** data lokal lalu menerapkan ulang migrasi + seed.

### 2.4 Ambil kunci lokal

```powershell
supabase status
```

Catat:
- `API URL` → `VITE_SUPABASE_URL` (biasanya `http://127.0.0.1:54321`)
- `anon key` → `VITE_SUPABASE_ANON_KEY`

### 2.5 Buat `.env`

```powershell
Copy-Item .env.example .env
```

Isi:

```env
VITE_SUPABASE_URL=http://127.0.0.1:54321
VITE_SUPABASE_ANON_KEY=<anon-key-dari-supabase-status>
VITE_SCHOOL_NAME=SMP Contoh Digital
VITE_SCHOOL_NPSN=00000000
```

`.env` sudah masuk `.gitignore`. Jangan commit.

### 2.6 Jalankan aplikasi

```powershell
npm run dev
```

Buka `http://localhost:5173`.

### 2.7 Login demo

| Username | Password | Peran |
|---|---|---|
| `admin` | `Demo123!` | SuperAdmin |
| `operator` | `Demo123!` | Operator |
| `kepsek` | `Demo123!` | Kepala Sekolah |
| `guru` | `Demo123!` | Guru / Wali Kelas |
| `siswa` | `Demo123!` | Siswa |

Jika login gagal dengan "Database error querying schema", jalankan `supabase db reset`
(seed harus melengkapi kolom token GoTrue).

---

## 3. Verifikasi Pemasangan

```powershell
# 1) Build
npm run build

# 2) Uji E2E (Supabase lokal harus berjalan)
node scripts/test-e2e.mjs
```

Hasil yang diharapkan: `55 lulus, 0 gagal`.

Di aplikasi:
1. Login `admin` → dashboard menampilkan 3 guru, 6 siswa, 3 rombel, 3 mapel, 4 pembelajaran.
2. Buka **Import Dapodik** → **Muat Data Dummy** → impor → cek **Riwayat Import** → rollback.
3. Buka **Sistem > Keamanan & RLS** → semua 16 tabel RLS aktif.
4. Login `siswa` → hanya data sendiri; buka `/sekolah` → "Akses ditolak".

---

## 4. Pemasangan Produksi (Supabase Cloud)

### 4.1 Buat proyek Supabase

1. Masuk [Supabase Dashboard](https://supabase.com/dashboard).
2. **New project** → pilih organisasi, nama, region (Singapore untuk Indonesia), password DB kuat.
3. Tunggu provisioning.

### 4.2 Ambil kredensial

Project Settings > API:
- **Project URL** → `VITE_SUPABASE_URL`
- **anon public / publishable key** → `VITE_SUPABASE_ANON_KEY`
- **service_role key** → hanya untuk admin/server, **jangan** di frontend

### 4.3 Terapkan migrasi

```powershell
supabase login
supabase link --project-ref <project-ref>
supabase db push
```

Alternatif: jalankan isi `supabase/migrations/*.sql` berurutan melalui SQL Editor.

> **Jangan** menjalankan `seed.sql` di produksi. Seed berisi akun demo/data fiktif.

### 4.4 Buat admin pertama

1. Authentication > Users > **Add user** (email internal + password kuat, konfirmasi email).
2. Catat UUID user.
3. Di SQL Editor, isi profil, role, dan identitas login. Contoh:

```sql
-- Ganti nilai <...> sesuai sekolah.
insert into public.schools (npsn, name, level, status)
values ('<NPSN>', '<Nama Sekolah>', 'SMP', 'Negeri');

insert into public.users (id, school_id, full_name, email, primary_role)
values ('<uuid-auth-user>', '<school-id>', '<Nama Admin>', '<email-internal>', 'superadmin');

insert into public.user_roles (user_id, role_id, school_id)
select '<uuid-auth-user>', id, '<school-id>' from public.roles where code = 'superadmin';

insert into public.user_identities (user_id, school_id, identity_type, value, is_primary)
values ('<uuid-auth-user>', '<school-id>', 'username', 'admin', true);
```

4. Login memakai username `admin` + password yang dibuat.

### 4.5 Konfigurasi Auth

- Authentication > Providers > Email: aktifkan.
- Matikan pendaftaran publik bila tidak diperlukan (**Disable signup**).
- Atur **Site URL** ke domain aplikasi.
- Atur template email bila fitur reset password ditambahkan.

### 4.6 Build frontend

```powershell
# .env produksi
# VITE_SUPABASE_URL=https://<ref>.supabase.co
# VITE_SUPABASE_ANON_KEY=<anon-key>
# VITE_SCHOOL_NAME=<Nama Sekolah>
# VITE_SCHOOL_NPSN=<NPSN>

npm ci
npm run build
```

Hasil ada di `dist/`.

### 4.7 Deploy hosting statis

Pilih salah satu:

| Hosting | Langkah singkat |
|---|---|
| Vercel | Import repo → framework Vite → tambah env → deploy |
| Netlify | Build command `npm run build`, publish `dist` |
| Cloudflare Pages | Build `npm run build`, output `dist` |
| Hosting sekolah | Unggah isi `dist/` via FTP/panel; pastikan HTTPS |

Atur environment variable `VITE_*` di dashboard hosting, lalu **build ulang** (Vite menanam
nilai env saat build, bukan runtime).

### 4.8 Routing SPA

Aplikasi memakai React Router. Konfigurasikan fallback ke `index.html`:

- **Vercel**: otomatis untuk Vite.
- **Netlify**: buat `_redirects` berisi `/* /index.html 200`.
- **Nginx**:

```nginx
location / {
  try_files $uri $uri/ /index.html;
}
```

---

## 5. Pasca-Instalasi

- [ ] Login admin berhasil.
- [ ] `security_overview` menunjukkan 16 tabel RLS aktif.
- [ ] Tidak ada akun demo di produksi.
- [ ] Import profil sekolah baru (NPSN baru).
- [ ] Import tahun/semester, guru, siswa, rombel, anggota rombel, mapel, pembelajaran (urutan di `IMPORT_GUIDE.md`).
- [ ] Buat akun operator/guru/siswa sesuai kebutuhan.
- [ ] Uji login tiap peran dan batas aksesnya.
- [ ] Backup database dijadwalkan (Supabase > Database > Backups).
- [ ] Domain & HTTPS aktif.

---

## 6. Pembaruan Aplikasi

```powershell
git pull
npm ci
supabase db push        # bila ada migrasi baru
npm run build
```

Deploy ulang `dist/`. Rollback aplikasi = deploy versi sebelumnya; rollback database = restore backup.

---

## 7. Troubleshooting

| Masalah | Solusi |
|---|---|
| `supabase start` gagal | Pastikan Docker Desktop berjalan; port 54321–54324 tidak dipakai proses lain |
| Login "Database error querying schema" | `supabase db reset` (seed harus lengkap) |
| `resolve_login_identifier` tidak ditemukan | Migrasi belum diterapkan; `supabase db reset` |
| Env tidak terbaca | Pastikan nama variabel `VITE_*` dan file `.env` di root; restart `npm run dev` |
| Halaman 404 saat refresh di produksi | Atur SPA fallback ke `index.html` |
| Build gagal TypeScript | `npm run typecheck`, perbaiki error, ulangi |
| Import ditolak `duplicate_file` | File sama sudah sukses; gunakan file lain atau rollback dulu |
| Rollback ditolak | Lewat 7 hari atau status bukan sukses |

---

## 8. Keamanan Operasional

- Jangan pernah commit `.env`, service role key, atau password.
- Batasi akses Dashboard Supabase (MFA untuk admin).
- Service role key hanya di server/CI, tidak di bundle frontend.
- Aktifkan backup otomatis dan uji restore.
- Tinjau audit log secara berkala.
- Untuk sekolah baru, gunakan `CLONE_GUIDE.md` dan `npm run clone:check`.
