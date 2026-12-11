# Impor Hasil LJO Alternatif

Fitur ini memasukkan hasil dari **aplikasi LJO alternatif** (Google Apps Script /
Google Sheets / file CSV) ke database aplikasi utama.

Lokasi tombol: **Kegiatan Penilaian → Hasil Penilaian → Impor LJO**.

## 1. Sumber data

Dua cara:

1. **Link Google Sheets publik (CSV)**
   - Publish to web: `File → Share → Publish to web → CSV`
   - Contoh: `https://docs.google.com/spreadsheets/d/<ID>/pub?output=csv`
   - Alternatif: `https://docs.google.com/spreadsheets/d/<ID>/gviz/tq?tqx=out:csv&sheet=REKAP`
2. **Unggah file CSV/XLSX/XLS** — disarankan bila link diblokir CORS.

Kolom standar (urutan bebas):

```
Timestamp, Email Address, Score, Nama Lengkap, Nomor Peserta, Kelas,
Email_Belajar, Mata Pelajaran, Mulai, Jawaban, HP yg digunakan, Selesai
```

`Jawaban` boleh dipisah `|`, koma, atau spasi. Contoh: `A|B|C|D|A`.

## 2. Alur validasi

Saat pengguna menekan **Ambil**/unggah file, sistem menjalankan **pratinjau
dry-run** di server (tidak menulis apa pun):

- **Peserta** dicocokkan lewat `Nomor Peserta`; bila gagal, fallback ke
  `Email_Belajar`/`Email Address`, lalu nama (harus unik).
- **Kelas/nama** yang berbeda diberi peringatan, tetapi impor tetap memakai
  identitas peserta yang cocok.
- **Mata Pelajaran** dicocokkan dengan jadwal event. Alias yang didukung:
  PAI, PPS, BIN, SBP/Seni/Prakarya, IPA, SUN/Bahasa Sunda, IPS, ING,
  PJK/PJOK, MTK/Matematika, INF/Informatika.
- **Jawaban** harus lengkap sesuai jumlah soal; pilihan divalidasi.
- **Duplikat sumber** (peserta + mapel sama) dilewati.
- **Jawaban yang sudah ada** (submitted/draft) dilewati kecuali opsi
  **Timpa jawaban yang sudah ada** dicentang.
- **Score** dari sheet dibandingkan dengan skor resmi. Skor sistem dihitung
  ulang dari kunci; bila kunci belum lengkap, Score sheet dipakai.
- **Waktu** `Mulai`/`Selesai` dipakai bila valid; jika tidak, memakai waktu
  impor dan diberi peringatan.

Ringkasan: `siap diimpor`, `perlu periksa`, `error`, `sudah ada`, `duplikat`.
Baris error/duplikat tidak diimpor. Bila ada peringatan, tombol impor meminta
konfirmasi.

## 3. Penyimpanan

Data masuk ke `assessment_answers` yang sama dengan LJO aplikasi:

| Kolom | Isi |
|---|---|
| `answers` | JSON `{"1":"A","2":"B",...}` |
| `score` / `correct_count` | hasil hitung kunci resmi |
| `status` | `submitted` |
| `started_at` / `submitted_at` | dari Mulai/Selesai |
| `survey_answers` | `ljo_hp`, `import_source`, email/mapel |

Karena memakai tabel yang sama, hasil langsung tampil di **Hasil Penilaian**,
**Rekap**, **Analisis**, dan **sLJO**.

## 5. Impor banyak baris (anti-timeout)

Impor diproses bertahap **400 baris per batch** oleh UI, lalu hasilnya
digabung. Dengan cara ini file besar tidak mengirim satu request raksasa ke
server.

Contoh nyata (8 Des 2026, file `PSAS-GANJIL-2026-REKAP.csv`):

| Item | Hasil |
|---|---|
| Total baris | **4.088** |
| Batch | 11 × 400 |
| Diimpor | **1.982** |
| Sudah ada (dilewati) | 2.065 |
| Jawaban tidak lengkap | 41 |
| Duplikat sumber | 0 |
| Beda skor sheet vs hitung | 57 |
| Waktu proses | ±9 detik |

Baris yang tidak lengkap tidak diimpor; perbaiki di sumber atau gunakan LJO
aplikasi untuk melengkapi. Baris yang sudah ada tidak ditimpa kecuali opsi
timpa dicentang.

**Token `E`** dapat dipakai sebagai pengganti jawaban kosong untuk mapel
4 pilihan (A–D). E dihitung salah dan diberi peringatan. Pada file PSAS,
41 baris tidak lengkap diisi E: **39 diimpor**, 2 sudah ada di sistem.

## 6. RPC

- `assessment_import_ljo_results(event_id, rows, options, dry_run)`
  - `dry_run = true` untuk pratinjau.
  - `dry_run = false` untuk menulis.
  - `options.overwrite_existing` untuk menimpa jawaban yang ada.
  - Hanya untuk pengguna yang boleh mengelola event (`can_manage_assessment_event`).
- `assessment_ljo_parse_ts(text)` — parser waktu CSV/Sheets.

Migrasi: `supabase/migrations/20261208098000_import_ljo_results.sql`.

## 7. Catatan

- Maksimum 5.000 baris per panggilan RPC; UI otomatis memecah menjadi batch 400.
- Impor ulang aman: jawaban yang sudah ada dilewati (kecuali opsi timpa).
- Proyek `D:\GitHub\ljo` (GAS/Sheets) tetap terpisah; impor ini menjembatani
  datanya ke sistem utama.

## 8. Kaitan dengan PIN & susulan semua mapel (2026-12-11)

- Baris hasil impor disimpan dengan status `submitted`, sehingga tidak
  memerlukan PIN saat siswa hanya melihat hasil.
- Peserta yang sudah punya jawaban `submitted` tidak lagi dimasukkan saat
  admin mengaktifkan **Susulan Semua Mapel**. Untuk membuka ulang, hapus
  jawaban lebih dahulu melalui aksi **Hapus Jawaban** di tab Hasil.
- Impor ulang tetap aman: baris yang sudah ada dilewati kecuali opsi
  **Timpa jawaban** dicentang.
