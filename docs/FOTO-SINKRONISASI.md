# Sinkronisasi Foto Profil (GitHub → Supabase Storage)

## Masalah

Foto yang di-push ke GitHub di folder:

```
files/2627/photo-profil/<NISN-atau-NIPD>.JPG
files/2526/photo-profil/<NISN-atau-NIPD>.JPG
files/2425/photo-profil/<NISN-atau-NIPD>.JPG
```

> Skrip masih mendukung struktur lama di root (`2627/...`) sebagai fallback.

**tidak otomatis muncul di aplikasi**. Aplikasi membaca foto dari **Supabase
Storage** (bucket privat `student-photos`) lewat signed URL, bukan dari repo
GitHub. Karena itu, setelah push ke GitHub, foto masih perlu diunggah ke Storage
dan diindeks ke tabel `student_photos`.

> Catatan: folder `2627/`, `2526/`, `2425/` di root repo juga tidak ikut ter-build
> oleh Vite (hanya folder `public/` yang disalin ke `dist/`), jadi tidak tersedia
> sebagai file statis di GitHub Pages.

## Cara Menjalankan

```powershell
# Semua cohort (2627, 2526, 2425) — unggah + indeks
node scripts/sync-photos.mjs

# Cohort tertentu
node scripts/sync-photos.mjs --cohorts=2627

# Uji satu foto
node scripts/sync-photos.mjs --only=0131531098

# Cek pemetaan tanpa mengunggah
node scripts/sync-photos.mjs --check

# Bersihkan bucket & indeks lalu unggah ulang (hati-hati)
node scripts/sync-photos.mjs --clean

# Target lokal (default: produksi via .env.production.local)
node scripts/sync-photos.mjs --local
```

Kredensial dibaca dari `.env.production.local` + `.test-accounts.local`
(akun `admin` SuperAdmin), atau dari environment:

- `SUPABASE_ADMIN_EMAIL` + `SUPABASE_ADMIN_PASSWORD`, atau
- `SUPABASE_SERVICE_ROLE_KEY` (bypass RLS).

Skrip akan:
1. Membaca file `*.jpg|*.jpeg|*.png` dari `files/<cohort>/photo-profil/`
   (fallback ke `<cohort>/photo-profil/`).
2. Menormalkan ekstensi menjadi huruf kecil (`.JPG` → `.jpg`).
3. Mendukung nama `NAMA-NIPD.JPG` → memakai `NIPD`.
4. Mengunggah ke `student-photos` pada path `<cohort>/photo-profil/<id>.<ext>`.
5. Menyimpan indeks ke `student_photos` (`photo_type = 'profile'`).

## Otomatisasi (GitHub Actions)

Workflow `.github/workflows/sync-photos.yml` berjalan otomatis saat ada perubahan
di folder `2627/**`, `2526/**`, atau `2425/**` pada branch `main`.

Isi dulu di **Settings → Secrets and variables → Actions**:

| Nama | Jenis | Keterangan |
|---|---|---|
| `VITE_SUPABASE_URL` | Variable | sudah ada untuk deploy |
| `VITE_SUPABASE_ANON_KEY` | Variable | sudah ada untuk deploy |
| `SUPABASE_SERVICE_ROLE_KEY` | Secret | disarankan |
| `SUPABASE_ADMIN_EMAIL` | Secret | alternatif service key |
| `SUPABASE_ADMIN_PASSWORD` | Secret | alternatif service key |

Tanpa secret tersebut, workflow akan berhenti dengan pesan yang jelas. Selama
belum diisi, jalankan skrip secara manual setelah menambah foto.

## Nama File

- Gunakan **NISN** (utama) atau **NIPD** sebagai nama file, tanpa spasi.
- Ekstensi boleh `.JPG`, `.JPEG`, atau `.PNG` (akan dinormalkan).
- Ukuran maksimal **2 MB** per foto.
- Foto dengan nama `NAMA-NIPD` tetap dikenali, tetapi disarankan cukup NIPD.

## Verifikasi

- Peserta Didik → klik nama siswa → foto tampil.
- Kartu Peserta → kolom FOTO terisi.
- LJO → kartu peserta menampilkan foto.

Foto tetap **privat**: akses lewat signed URL, bukan URL publik permanen.
