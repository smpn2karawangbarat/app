# SIM Sekolah — WebApp Digitalisasi Sekolah

Aplikasi web untuk digitalisasi data sekolah: dashboard berperan, data referensi Dapodik,
import XLSX/CSV dengan validasi & rollback, serta fondasi yang aman untuk direplikasi ke sekolah lain.

**Status:** Tahap 1 selesai & teruji (fondasi UI, database, auth, import). Import data produksi
belum dijalankan. Lihat [`PROJECT_STATUS.md`](PROJECT_STATUS.md).

---

## Fitur Tahap 1

- **Dashboard per peran** — SuperAdmin, Operator, Kepala Sekolah, Guru, Wali Kelas, Siswa.
- **Login username** — NIP/NIPD/NISN dipetakan ke akun internal; siswa tidak wajib Google.
- **Data referensi** — sekolah, tahun/semester, guru, siswa, rombel, mapel, pembelajaran.
- **Import Dapodik** — XLSX/XLS/CSV, pemetaan kolom, validasi, deteksi duplikat, laporan, rollback.
- **Keamanan** — RLS di seluruh tabel, isolasi antar sekolah, audit log, filter kolom sensitif.
- **Siap clone** — skrip sanitasi dan panduan pemasangan untuk sekolah baru.

Modul yang belum tersedia diberi label **Dalam Pengembangan** di aplikasi.

---

## Teknologi

| Lapisan | Teknologi |
|---|---|
| Frontend | React 18, TypeScript, Vite, Tailwind CSS, React Router |
| Ikon | lucide-react |
| Tabel/Excel | SheetJS (`xlsx`), PapaParse |
| Backend | Supabase (PostgreSQL 17, Auth, PostgREST) |
| Uji | Skrip E2E Node.js (`@supabase/supabase-js`) |

---

## Mulai Cepat

Prasyarat: Node.js 20+, Docker Desktop, Supabase CLI.

```powershell
# 1) Pasang dependensi
npm install

# 2) Nyalakan Supabase lokal (menjalankan migrasi + seed demo)
supabase start

# 3) Salin konfigurasi
Copy-Item .env.example .env
# Isi VITE_SUPABASE_URL dan VITE_SUPABASE_ANON_KEY dari `supabase status`

# 4) Jalankan aplikasi
npm run dev
```

Buka `http://localhost:5173`.

### Akun demo (hanya lokal, password `Demo123!`)

| Username | Peran |
|---|---|
| `admin` | SuperAdmin |
| `operator` | Operator |
| `kepsek` | Kepala Sekolah |
| `guru` | Guru / Wali Kelas |
| `siswa` | Siswa |

> Akun demo dibuat oleh `supabase/seed.sql`. Jangan jalankan seed di produksi.

---

## Perintah

| Perintah | Kegunaan |
|---|---|
| `npm run dev` | Server pengembangan |
| `npm run build` | Typecheck + build produksi |
| `npm run preview` | Pratinjau hasil build |
| `npm run typecheck` | Cek TypeScript |
| `npm run db:start` / `db:stop` | Nyalakan/matikan Supabase lokal |
| `npm run db:reset` | Reset database + migrasi + seed |
| `node scripts/test-e2e.mjs` | Uji E2E auth/RLS/import (**55 pemeriksaan**) |
| `npm run clone:prepare` | Buat salinan bersih untuk sekolah lain |
| `npm run clone:check` | Pindai salinan dari data terlarang |

---

## Struktur Proyek

```
.
├── src/
│   ├── components/          # Layout, komponen UI
│   ├── context/             # AuthContext (sesi + profil)
│   ├── lib/                 # supabase client, tipe, konfigurasi & parser import
│   ├── pages/
│   │   ├── import/          # Wizard & riwayat import
│   │   ├── systems/         # Pengguna, audit, keamanan
│   │   └── ...              # Dashboard, login, data referensi
│   ├── navigation.ts        # Menu & hak akses
│   └── App.tsx              # Rute & guard
├── supabase/
│   ├── migrations/          # 10 migrasi skema + RLS + fungsi
│   └── seed.sql             # Data demo (bukan produksi)
├── scripts/
│   ├── test-e2e.mjs         # Uji end-to-end
│   └── prepare-clone.mjs    # Sanitasi & salin untuk sekolah baru
├── docs/
│   ├── AUDIT-KONSISTENSI-TAHAP1.md
│   ├── INSTALL.md
│   └── ...
├── PROJECT_STATUS.md
├── FEATURE_MATRIX.md
├── DATABASE_STATUS.md
├── IMPORT_GUIDE.md
├── CLONE_GUIDE.md
└── CHANGELOG.md
```

---

## Dokumentasi

| Dokumen | Isi |
|---|---|
| [`docs/INSTALL.md`](docs/INSTALL.md) | Pemasangan lengkap (lokal & produksi) |
| [`PROJECT_STATUS.md`](PROJECT_STATUS.md) | Status pekerjaan, bukti uji, risiko |
| [`FEATURE_MATRIX.md`](FEATURE_MATRIX.md) | Fitur per peran + rute + tabel |
| [`DATABASE_STATUS.md`](DATABASE_STATUS.md) | Skema, RLS, fungsi, bukti uji |
| [`IMPORT_GUIDE.md`](IMPORT_GUIDE.md) | Panduan import 8 entitas |
| [`CLONE_GUIDE.md`](CLONE_GUIDE.md) | Clone ke sekolah lain tanpa data pribadi |
| [`CHANGELOG.md`](CHANGELOG.md) | Riwayat perubahan |
| [`docs/AUDIT-KONSISTENSI-TAHAP1.md`](docs/AUDIT-KONSISTENSI-TAHAP1.md) | Audit angka resmi vs riset lama |

> `docs/hasil_dapodik.md` memuat data pribadi sumber dan **tidak boleh** dibawa ke instalasi
> sekolah lain. Skrip clone mengecualikannya.

---

## Keamanan & Privasi

- RLS aktif di 16/16 tabel; akses dibatasi per sekolah dan per peran.
- Kolom sensitif (NIK, KK, NPWP, rekening, keluarga, alamat detail, kontak pribadi, koordinat,
  KIP/KPS) tidak dipetakan dan tidak disimpan.
- Service role key tidak boleh dipakai di frontend.
- Setiap import/rollback tercatat di audit log.
- Rollback tersedia 7 hari kalender (menunggu persetujuan kebijakan sekolah).

---

## Lisensi

Belum ditetapkan. Tambahkan lisensi sebelum distribusi publik.
