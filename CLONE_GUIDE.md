# CLONE GUIDE — Menyalin Aplikasi ke Sekolah Lain

**Tujuan:** Memasang aplikasi yang sama untuk sekolah lain **tanpa** membawa data pribadi,
data siswa/guru, atau identitas SMPN 2 Karawang Barat.

**Prinsip:** Clone membawa **kode + skema + dokumentasi + template**, bukan data.

---

## 1. Yang Dibawa vs Tidak Dibawa

| Dibawa ✅ | Tidak dibawa ❌ |
|---|---|
| `src/` (kode UI) | `.env` (kunci asli) |
| `supabase/migrations/` (skema) | `supabase/seed.sql`? **Hati-hati** — lihat §4 |
| `scripts/` (uji & sanitasi) | `docs/hasil_dapodik.md` (data sumber asli) |
| Konfigurasi build (`vite`, `tsconfig`, `tailwind`, `postcss`) | `docs/riset/` (dokumen riset internal) |
| `package.json` + `package-lock.json` | `docs/AUDIT-KONSISTENSI-TAHAP1.md` (memuat NPSN/nama guru) |
| `.env.example`, `.gitignore` | `node_modules/`, `dist/`, `supabase/.temp/`, `supabase/.branches/` |
| `README.md`, `docs/INSTALL.md`, panduan | Riwayat import/rollback, `backup jsonb`, log |
| | Data tabel mana pun (sekolah, guru, siswa, dll.) |

Skrip `scripts/prepare-clone.mjs` mengimplementasikan daftar ini secara otomatis dan
memindai token terlarang.

---

## 2. Menjalankan Skrip Clone

Prasyarat: Node.js 20+ dan repositori ini sudah terpasang.

```powershell
# Dari root repositori
npm run clone:prepare
```

Hasil default: folder **`../sim-sekolah-clone`** (di samping repositori).

Tentukan lokasi lain:

```powershell
npm run clone:prepare -- --out D:\Sekolah\smp-baru
```

Perilaku skrip:
1. Menolak menimpa folder tujuan yang tidak kosong kecuali `--force`.
2. Menyalin hanya berkas yang diizinkan.
3. Memindai isi berkas teks untuk token terlarang:
   - `20217931` (NPSN sekolah percontohan)
   - `SMPN 2 KARAWANG` (berbagai kapitalisasi)
   - `SMPN 2 Karawang Barat`
   - `HANI PATUNNISA`
4. Gagal dengan kode keluar ≠ 0 bila token ditemukan, sambil menampilkan berkas/baris.
5. Menulis `CLONE-INFO.md` berisi instruksi pemasangan.

Periksa hasil clone:

```powershell
npm run clone:check
# atau: node scripts/prepare-clone.mjs --check ../sim-sekolah-clone
```

---

## 3. Membuat Proyek Supabase Baru

1. Buat proyek di [Supabase](https://supabase.com/dashboard) milik sekolah baru.
2. Simpan **Project URL**, **anon/publishable key**, dan **service role key** (rahasia).
3. Jangan menyalin database dari proyek lama. Skema dibuat dari migrasi.
4. Untuk pengembangan lokal, gunakan Supabase CLI + Docker:

```powershell
supabase start
```

---

## 4. Migrasi & Seed

### 4.1 Terapkan migrasi

```powershell
supabase link --project-ref <project-ref-baru>
supabase db push
```

Atau untuk lokal:

```powershell
supabase db reset
```

### 4.2 Tentang `supabase/seed.sql`

- `seed.sql` berisi **data demo fiktif** (sekolah `00000000`, akun demo, 3 guru/6 siswa).
- Aman untuk pengembangan, **jangan** dijalankan di produksi sekolah baru.
- Untuk produksi: terapkan migrasi saja, lalu buat sekolah + akun admin pertama secara terkontrol.
- Skrip clone **tidak** menyalin data dari database lama; seed hanya jika Anda memilihnya.

### 4.3 Membuat admin pertama (produksi)

Buat user melalui Supabase Dashboard > Authentication, lalu isi tabel `users`,
`user_roles`, dan `user_identities` (lihat `DATABASE_STATUS.md` untuk struktur).
Gunakan `identity_type = 'username'` dan `is_primary = true`.

---

## 5. Konfigurasi Lingkungan

Salin `.env.example` menjadi `.env`:

```env
VITE_SUPABASE_URL=https://<project-ref-baru>.supabase.co
VITE_SUPABASE_ANON_KEY=<anon-key-baru>
VITE_SCHOOL_NAME=Nama Sekolah Baru
VITE_SCHOOL_NPSN=<npsn-baru>
```

Ketentuan:
- **Jangan** memakai URL/kunci proyek lama.
- **Jangan** commit `.env`.
- Ganti nama sekolah dan NPSN agar branding tidak menyebut sekolah percontohan.
- Service role key hanya untuk operasi admin di server, **tidak** untuk frontend.

---

## 6. Build & Deploy

```powershell
npm ci
npm run build
npm run preview   # uji lokal hasil build
```

Deploy folder `dist/` ke hosting statis (Vercel, Netlify, Cloudflare Pages, atau hosting sekolah).
Atur environment variable `VITE_*` di dashboard hosting, lalu build ulang.

Checklist produksi:
- [ ] `VITE_SUPABASE_URL` mengarah ke proyek baru.
- [ ] `VITE_SUPABASE_ANON_KEY` milik proyek baru.
- [ ] Nama sekolah/NPSN sudah diganti.
- [ ] HTTPS aktif.
- [ ] RLS aktif di semua tabel (`security_overview`).
- [ ] Akun demo **tidak** dibuat.
- [ ] Seed produksi tidak berisi data sekolah lain.

---

## 7. Data Sekolah Baru

1. Import **Profil Sekolah** sekolah baru (NPSN baru).
2. Import **Tahun Pelajaran & Semester**.
3. Import **Guru**, **Siswa**, **Rombel**, **Anggota Rombel**, **Mapel**, **Pembelajaran**.
4. Buat akun login (SuperAdmin/Operator) sebelum menyerahkan sistem.
5. Verifikasi hitung data dan uji login tiap peran.

Panduan lengkap: `IMPORT_GUIDE.md`.

---

## 8. Larangan Data Pribadi

Data berikut **tidak boleh** dibawa dari instalasi lama:

- Nama/NIPD/NISN siswa, nama/NUPTK/NIP guru, atau data tenaga kependidikan.
- NIK, KK, NPWP, rekening bank, data keluarga, alamat rumah, kontak pribadi.
- Riwayat import, issue, backup before-image, audit log.
- Dokumen `docs/hasil_dapodik.md` dan `docs/riset/`.
- Kunci Supabase, password, token, atau `.env`.

Jika repositori masih melacak `docs/hasil_dapodik.md`, putuskan secara sadar:

```powershell
# Dokumentasi saja — JANGAN jalankan tanpa persetujuan pemilik repo.
# git rm --cached docs/hasil_dapodik.md
```

Menghapus dari indeks Git tidak menghapus riwayat; bersihkan riwayat bila file pernah ter-commit
dan repositori akan dibagikan.

---

## 9. Verifikasi Clone

| Pemeriksaan | Cara |
|---|---|
| Tidak ada data pribadi | `npm run clone:check` |
| Build lulus | `npm run build` |
| Migrasi bersih | `supabase db reset` pada proyek kosong |
| Login berfungsi | Buat akun uji, login tiap peran |
| RLS aktif | Halaman Sistem > Keamanan & RLS |
| Import dummy | Wizard > Muat Data Dummy > impor > rollback |
| Branding benar | Judul aplikasi, login, sidebar |

**Bukti verifikasi 2026-12-01:**
- `npm run clone:prepare` → 45 berkas teks dipindai, 0 token terlarang.
- Berkas terlarang (`.env`, `docs/hasil_dapodik.md`, `docs/riset`, `node_modules`, `dist`) tidak ada di salinan.
- Uji negatif: token `SMPN 2 KARAWANG` yang ditanam pada folder uji berhasil terdeteksi (exit code 1).

---

## 10. Ringkasan Perintah

```powershell
# 1) Buat salinan bersih
npm run clone:prepare -- --out D:\Sekolah\smp-baru

# 2) Periksa
node scripts/prepare-clone.mjs --check D:\Sekolah\smp-baru

# 3) Masuk ke folder clone
cd D:\Sekolah\smp-baru

# 4) Pasang dependensi
npm ci

# 5) Siapkan .env dari .env.example (isi proyek Supabase baru)

# 6) Terapkan migrasi
supabase link --project-ref <ref-baru>
supabase db push

# 7) Build
npm run build
```

---

## 11. Catatan

- Skrip clone tidak memodifikasi repositori asal.
- Skrip clone hanya menyalin berkas yang diizinkan; `--force` hanya membersihkan folder tujuan.
- Bila ada token terlarang di kode/dokumentasi baru, perbaiki sumbernya lalu jalankan ulang.
- Untuk sekolah baru, pertimbangkan mengganti nama paket dan judul aplikasi sesuai identitas sekolah.

---

## 12. Catatan Deployment Online (Tahap 2)

Status: `STAGING / UJI COBA TERBATAS`. Panduan ini masih berlaku untuk clone lokal; deployment
online sekolah **belum** selesai karena kredensial Supabase dan hosting belum tersedia.

### 12.1 Frontend ke proyek Supabase sekolah

Jangan commit kredensial. Untuk build staging/produksi, isi environment variable pada mesin
build atau panel hosting:

```
VITE_SUPABASE_URL=https://<project-ref>.supabase.co
VITE_SUPABASE_ANON_KEY=<publishable-key>
VITE_SCHOOL_NAME=<nama sekolah>
VITE_SCHOOL_NPSN=<npsn>
```

Gunakan hanya **publishable/anon key**. **Jangan** memakai `service_role` di frontend.

### 12.2 Menerapkan migrasi ke database sekolah

Prasyarat: akses pemilik proyek (password database atau access token yang berwenang).

```powershell
supabase link --project-ref <project-ref>
supabase db push --dry-run   # periksa daftar migrasi bila tersedia
supabase db push             # terapkan 10 migrasi
```

**Jangan** menjalankan `supabase db reset` pada database sekolah/produksi.

Verifikasi setelah push:

```sql
select count(*) from information_schema.tables where table_schema='public'; -- 16
select count(*) from pg_policies where schemaname='public';                   -- 29
```

### 12.3 Seed dan akun uji

- `supabase/seed.sql` adalah data demo; **jangan** dijalankan pada database sekolah.
- Akun uji 4 peran (SuperAdmin, Operator, Guru, Siswa) harus dibuat via Supabase Auth Admin API
  atau backend aman. Password hanya di Supabase Auth, tidak di tabel publik.
- Kredensial akun uji diberikan terpisah dari repositori.

### 12.4 Hosting

Build: `npm run build` (menghasilkan `dist/`). SPA memerlukan fallback ke `index.html`
(rewrite semua rute ke `/index.html`) agar refresh halaman tidak 404. Set environment variable
di panel hosting, lalu verifikasi: URL terbuka, login, refresh, routing, dan tidak ada secret
di browser/DevTools.
