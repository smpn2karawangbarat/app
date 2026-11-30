# AUDIT KONSISTENSI DOKUMEN RISET TAHAP 1

**Proyek:** Sistem Informasi dan Ekosistem Digitalisasi Sekolah SMPN 2 Karawang Barat
**Tanggal:** 2026-12-01
**Metode:** Verifikasi ulang langsung terhadap sumber asli `docs/hasil_dapodik.md` (7 worksheet), bukan menyalin klaim dokumen.
**Status:** SELESAI — ada **4 ketidaksesuaian** yang wajib dicatat dan diputuskan.

> Dokumen ini **tidak mengubah** hasil audit lama secara diam-diam. Dokumen riset 01/02/03
> dibiarkan sebagai catatan historis; keputusan terbaru mengacu ke dokumen ini dan akan
> diterapkan pada implementasi Tahap 1.

---

## 0. RINGKASAN EKSEKUTIF

Dokumen riset menyebut: **36 guru, 173 pembelajaran, 15 rombel, 11 mapel, dan "data siswa belum tersedia"**.
Hasil verifikasi ulang sumber asli menunjukkan angka yang **berbeda**:

| Item | Klaim Dokumen Riset | **Fakta Sumber Asli** | Selisih |
|---|---|---|---|
| Guru | 36 | **36** (sheet Daftar Guru) + 6 tendik (sheet terpisah) | Guru cocok; tendik belum dihitung |
| Baris pembelajaran | 173 | **349 baris** | **+176** |
| Rombel | 15 | **30 rombel** (7.A–7.J, 8.A–8.J, 9.A–9.J) | **+15** |
| Mata pelajaran | 11 | **13 mapel** | **+2** |
| Data siswa | "Belum tersedia" | **1.285 siswa tersedia** (Nama + NIPD + JK) | **Tersedia** |
| NUPTK di sheet Daftar Guru | "34/36 terisi" | **0/36 terisi (semua NaN)** | **Salah** |

**Kesimpulan:** Dokumen riset lama **tidak akurat** pada jumlah rombel/pembelajaran/mapel dan status data siswa.
Implementasi Tahap 1 **WAJIB** memakai angka fakta di dokumen ini, bukan angka dokumen riset lama.

---

## 1. STRUKTUR ASLI `hasil_dapodik.md`

File berisi **7 worksheet**, bukan 2:

| # | Worksheet | Baris data | Isi |
|---|---|---|---|
| 1 | `daftar-guru` | 36 | Identitas guru (NUPTK & NIP kosong) |
| 2 | `daftar-pembelajaran` | **349** | Relasi Rombel–Guru–Mapel |
| 3 | `daftar-tendik` | 6 | Tenaga kependidikan |
| 4 | `daftar_pd` | **1.285** | Peserta didik (NIPD terisi, NISN kosong) |
| 5 | `formulir_ptk_Abdul Azis` | — | Formulir detail PTK (data pribadi) |
| 6 | `formulir_ptk_Ciptono` | — | Formulir detail PTK (data pribadi) |
| 7 | `profil` | — | Profil sekolah (NPSN 20217931, dll) |

> **Catatan privasi:** worksheet `formulir_ptk_*` dan `profil` memuat data pribadi/detail.
> Worksheet ini **tidak boleh** dipakai untuk seed/clone sekolah lain.

---

## 2. TEMUAN & KEPUTUSAN PER MASALAH

### Temuan 1 — Jumlah rombel: 15 vs 30

**Fakta sumber (sheet `daftar-pembelajaran`, kolom `Nama Rombel`):**
- 7.A–7.J = 10 rombel
- 8.A–8.J = 10 rombel
- 9.A–9.J = 10 rombel
- **Total = 30 rombel** (tingkat 7, 8, 9 lengkap)

**Analisis penyebab:** audit lama hanya membaca sebagian file (kemungkinan hanya sheet guru + sebagian pembelajaran), sehingga 15 rombel = tingkat 7 dan 8 saja; tingkat 9 terlewat.

**Keputusan:**
- Rombel **= 30** per semester.
- Model `classrooms` memakai kunci `(academic_year_id, grade_level, parallel)` dengan `grade_level` 7/8/9.
- Dokumen riset lama dinyatakan **tidak dipakai sebagai sumber angka**; sumber angka resmi = `hasil_dapodik.md`.

---

### Temuan 2 — Kunci pencocokan data pembelajaran

Dokumen lama memakai kunci berbeda-beda:
- Dok 1: `NPSN + Semester + Rombel + Mapel`
- Dok 2: `NISN + Semester + Rombel + Mapel`
- Dok 3: `(semester_id, classroom_id, subject_id, teacher_nuptk)`

**Fakta sumber:** terdapat seorang guru GTY/PTY (nama disamarkan) dengan **NUPTK kosong pada 10 baris pembelajaran**.
Kunci yang bergantung pada `teacher_nuptk` **gagal** untuk guru tersebut (NULL tidak unik; 10 baris akan bertabrakan).

**Uji duplikasi pada sumber asli:**
- `(rombel, kode_mapel, nuptk)` → 0 duplikat.
- `(rombel, kode_mapel, nuptk, nama_guru)` → 0 duplikat.

**Keputusan kunci pencocokan resmi:**
1. Entitas `teaching_assignments` wajib menyimpan **`teacher_id` (FK internal UUID)** hasil resolusi.
2. Kunci bisnis unik: **`(semester_id, classroom_id, subject_id, teacher_id)`**.
3. Resolusi guru:
   - Utama: **NUPTK** (jika tersedia & valid 16 digit).
   - Fallback: **normalisasi nama guru + jenis kelamin** dalam satu sekolah (karena sheet guru NUPTK kosong).
   - Jika masih ambigu/gagal → masuk **manual review**, tidak auto-merge.
4. Kolom `teacher_nuptk_raw` dan `teacher_name_raw` disimpan untuk audit/traceability.
5. NISN **tidak** dipakai sebagai kunci pembelajaran (NISN milik siswa, bukan pembelajaran).

---

### Temuan 3 — Guru tanpa NUPTK

**Fakta sumber:**
- Sheet `daftar-guru`: NUPTK **0/36 terisi** (semua `NaN`), NIP 0/36.
- Sheet `daftar-pembelajaran`: NUPTK terisi untuk 35 guru; **1 guru GTY/PTY (nama disamarkan) NUPTK kosong di 10 baris**.
- Sheet `daftar-tendik`: NUPTK 0/6.

**Keputusan:**
- `teachers.nuptk` dibuat **nullable** dan **tidak** dijadikan primary key.
- Identitas guru dapat berasal dari:
  1. NUPTK (jika ada),
  2. NIP (jika nanti ada),
  3. Kombinasi nama ternormalisasi + gender + sekolah (untuk GTY/PTY).
- Guru tanpa NUPTK tetap dibuat sebagai record `teachers` dengan `nuptk = NULL`, ditandai `needs_review = true`.
- Import guru dari sheet `daftar-guru` (NUPTK kosong) **tidak boleh** memaksa NUPTK; validasi NUPTK hanya jika kolom terisi.
- Dashboard admin menampilkan daftar guru "belum ber-NUPTK" untuk pelengkapan manual.

---

### Temuan 4 — Data peserta didik

**Fakta sumber (sheet `daftar_pd`):** **1.285 siswa**.
- `Nama`: 1.285/1.285 terisi.
- `NIPD`: 1.285/1.285 terisi, panjang 9 digit, **0 duplikat**.
- `JK`: 1.285/1.285 terisi.
- `NISN`: **0/1.285 terisi** (semua `NaN`).
- `Rombel Saat Ini`: **0/1.285 terisi** (semua `NaN`).

**Kesimpulan:** klaim lama "data siswa belum tersedia" **SALAH**. Data siswa tersedia, tetapi:
- **NISN kosong** → belum bisa dipakai sebagai kunci nasional.
- **Rombel kosong** → keanggotaan rombel harus diimpor terpisah (butuh file "anggota rombel") atau diisi manual.

**Keputusan:**
- `students` boleh diimpor dari `daftar_pd` memakai kunci **NIPD** (bukan NISN).
- `students.nisn` **nullable**; `students.nisd` (NIPD) dijadikan kunci unik per sekolah.
- `class_memberships` **tidak** diisi otomatis dari `daftar_pd` (karena kolom rombel kosong). Butuh file anggota rombel terpisah.
- Login siswa memakai **username/NIPD + password**, tidak wajib email/Google.

---

## 3. FAKTA PENDukung UNTUK IMPLEMENTASI

### 3.1 Sheet `daftar-pembelajaran` (349 baris)
- Kolom: `No, Jenis Rombel, Tingkat, Nama Rombel, Kurikulum, Program/Kompetensi Keahlian, Nama PTK, NUPTK, PTK Induk, Kepegawaian, Nama Matpel, Kode Matpel, JJM, Jml Siswa, Tgl SK Mengajar, SK Mengajar, Status di Kurikulum`.
- Rombel: 30 (lihat Temuan 1).
- Mapel unik: **13**:

| Kode | Nama Mapel | Jumlah baris |
|---|---|---|
| 100011070 | Pendidikan Agama Islam dan Budi Pekerti | 30 |
| 200010300 | Pendidikan Pancasila | 30 |
| 300110000 | Bahasa Indonesia | 30 |
| 300210000 | Bahasa Inggris | 30 |
| 300311900 | Muatan Lokal Bahasa Daerah | 30 |
| 401000000 | Matematika (Umum) | 30 |
| 401100000 | Ilmu Pengetahuan Alam (IPA) | 30 |
| 401200000 | Ilmu Pengetahuan Sosial (IPS) | 30 |
| 500010000 | Pendidikan Jasmani, Olahraga, dan Kesehatan | 30 |
| 500050000 | Bimbingan dan Konseling/Konselor (BP/BK) | 19 |
| 600012000 | Seni, Budaya dan Prakarya | 20 |
| 600070000 | Prakarya | 10 |
| 700106100 | Informatika | 30 |

- Guru unik di pembelajaran: **36**.
- `JJM` berkisar 0–5 (baris BP/BK sebagian JJM 0 → perlu validasi domain `JJM >= 0`).
- Kepegawaian: PPPK, PNS, Honor Daerah TK.II Kab/Kota, PPPK Paruh Waktu, GTY/PTY.
- `PTK Induk` hanya `Induk`/`Non Induk`; wali kelas = guru dengan `Induk` (perlu verifikasi hanya 1 per rombel).

### 3.2 Profil sekolah (sheet `profil`)
- Nama: SMPN 2 KARAWANG BARAT
- NPSN: 20217931
- Jenjang: SMP, Status: Negeri
- Alamat: Jalan dr Taruno, Adiarsa, Kec. Karawang Barat, Kab. Karawang, Jawa Barat

### 3.3 Kolom sensitif yang DILARANG diimpor
NIK, No KK, NPWP, Bank, Nomor Rekening, Nama Ibu Kandung, data keluarga, SK/CPNS, alamat rumah detail, kontak pribadi, koordinat, NUKS, KIP/KPS detail.
Import Tahap 1 **hanya** mengambil kolom yang tercantum di mapping implementasi.

---

## 4. DAMPAK TERHADAP DOKUMEN RISET

Dokumen riset 01/02/03 **tidak dihapus** (menjadi arsip), tetapi angka berikut **digantikan** oleh dokumen ini:

| Di dokumen lama | Diganti menjadi |
|---|---|
| 173 pembelajaran | **349** |
| 15 rombel | **30** |
| 11 mapel | **13** |
| "Data siswa belum tersedia" | **1.285 siswa tersedia (NISN & rombel kosong)** |
| "NUPTK 34/36 di Daftar Guru" | **NUPTK 0/36 di Daftar Guru; NUPTK tersedia di sheet pembelajaran (35 guru)** |

---

## 5. KEPUTUSAN YANG DIBUTUHKAN DARI SEKOLAH

1. **Konfirmasi 30 rombel** (7–9, masing-masing A–J) sebagai rombel semester 20261.
2. **Persetujuan kunci pembelajaran** `(semester, classroom, subject, teacher_id)` dengan resolusi NUPTK → nama+gender.
3. **Kebijakan guru tanpa NUPTK**: dibuat record `needs_review` lalu dilengkapi manual (disetujui sementara).
4. **Sumber keanggotaan rombel siswa**: perlu file "Anggota Rombel" dari Dapodik; sampai tersedia, `class_memberships` kosong.
5. **Konfirmasi NISN siswa**: file `daftar_pd` tanpa NISN; minta operator mengekspor ulang bila NISN diperlukan untuk e-Rapor.

---

## 6. LAMPIRAN — PERINTAH VERIFIKASI

Verifikasi dapat diulang dengan membaca `docs/hasil_dapodik.md` lalu menghitung:
- `COUNT(DISTINCT "Nama Rombel")` pada sheet pembelajaran → **30**.
- `COUNT(*)` baris pembelajaran → **349**.
- `COUNT(DISTINCT "Kode Matpel")` → **13**.
- `COUNT(*)` baris siswa (kolom No numerik) → **1.285**.
- `COUNT("NISN" <> 'NaN')` → **0**.
