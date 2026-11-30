# DOKUMEN 2 — LAPORAN RISET INTEGRASI E-RAPOR SMP

**Proyek:** Sistem Informasi dan Ekosistem Digitalisasi Sekolah SMPN 2 Karawang Barat
**Tahap:** 0 — Riset dan Audit Kebutuhan
**Status:** SELESAI (riset tahap awal, strategi ekspor/impor ditetapkan)
**Versi:** 1.0
**Tanggal:** 2026-11-30
**Disetujui oleh:** Tim Pengelola Sekolah / Kepala Sekolah

---

## 0. PERNYATAAN BATASAN PENTING

1. Dokumen ini **tidak** menyatakan tersedia API e-Rapor untuk pihak ketiga.
2. **Tidak ada endpoint, skema database internal e-Rapor, atau format file yang diklaim resmi.**
3. Lingkungan penyusunan **tanpa akses internet**; verifikasi sumber resmi dilakukan operator/tim sekolah atau dengan mengunggah manual resmi ke workspace.
4. Sesuai aturan G dan N: tidak mengakses database internal e-Rapor secara langsung, tidak menebak endpoint, tidak mengirim nilai tanpa validasi dan persetujuan operator berwenang.
5. Integrasi Dapodik tidak otomatis berarti integrasi e-Rapor tersedia.

---

## 1. RINGKASAN EKSEKUTIF

- e-Rapor SMP adalah aplikasi resmi Ditsmp yang **mengambil data Dapodik** melalui menu Web Service Dapodik (IP server, Key, NPSN, Tes Koneksi) dan dipakai untuk pengelolaan nilai rapor.
- Yang dapat dipastikan baru **keberadaan alur UI**, bukan kontrak API publik untuk aplikasi lain.
- **Strategi Resmi (Sesuai Keputusan Bagian 15 & Dokumen 1):**
  1. **Aplikasi sekolah = Sumber Kebenaran Nilai Operasional** (formatif, sumatif, tugas, PTS/PAS/PAT, CBT, deskripsi capaian, histori).
  2. **Integrasi e-Rapor = Ekspor/Impor Format Resmi (Opsi A)** — aplikasi sekolah menyediakan ekspor kompatibel format impor e-Rapor; operator mengimpor manual di e-Rapor.
  3. **Tidak ada integrasi langsung API/DB** ke e-Rapor/Dapodik untuk pengiriman nilai di tahap ini.
  4. Data referensi (sekolah, guru, siswa, rombel, pembelajaran, mapel) diambil dari **Import File Dapodik (Tahap 1)** — bukan dari e-Rapor.
- Peran realistis: Aplikasi sekolah mengelola seluruh proses penilaian, lalu **menghasilkan file ekspor nilai** yang siap diimpor operator ke e-Rapor resmi.

---

## 2. METODOLOGI & TINGKAT KEPASTIAN

Sama dengan Dokumen 1: A (resmi terdokumentasi) → D (asumsi).
- Temuan berbasis **file ekspor nyata** (`hasil_dapodik.md`) → Tingkat A (bukti nyata).
- Temuan berbasis **keputusan arsitektur Bagian 15** → Tingkat A (telah disetujui).
- Informasi Web Service/e-Rapor tanpa manual resmi → Tingkat D (asumsi, perlu verifikasi masa depan).

---

## 3. PERTANYAAN RISET (BAGIAN G) — SUDAH DIANALISIS

| No | Pertanyaan | Status | Kesimpulan / Bukti |
|---|---|---|---|
| 1 | Cara e-Rapor mengambil data Dapodik | **TERJAWAB SEBAGAI UMUM** | UI e-Rapor: menu Web Service Dapodik (IP, Key, NPSN, Tes Koneksi). Detail teknis belum diverifikasi resmi. |
| 2 | Struktur data yang dipakai e-Rapor | **SEBAGIAN TERJAWAB** | e-Rapor butuh: sekolah, TP, semester, guru/PTK, siswa, rombel, pembelajaran, mapel. **Data ini sudah tersedia dari Import File Dapodik (Dokumen 1)**. |
| 3 | Cara kerja Web Service Dapodik | **BELUM TERJAWAB RESMI** | Lihat Dokumen 1. Tidak dieksplorasi untuk Tahap 1. |
| 4 | Data semester & seluruh data | **TERJAWAB DARI FILE EKSPOR** | Semester `20261` (Ganjil 2026/27), 15 rombel (7.A–7.J, 8.A–8.E), 11 mapel, 36 guru, 173 pembelajaran. **Siswa tidak di file ini** (ekspor terpisah). |
| 5 | Proses penilaian | **BELUM TERJAWAB RESMI** | Perlu manual e-Rapor 2025.2. Aplikasi sekolah mengelola penilaian sendiri (formatif, sumatif, PTS/PAS/PAT, CBT, deskripsi). |
| 6 | Proses kirim nilai ke Dapodik | **BELUM TERJAWAB RESMI** | e-Rapor tampak bisa kirim, tapi mekanisme tidak diverifikasi untuk pihak ketiga. **Aplikasi sekolah TIDAK mengirim langsung**. |
| 7 | Hubungan pembelajaran â†” nilai rapor | **TERJAWAB KONSEPTUAL** | Nilai rapor di e-Rapor mengikuti struktur pembelajaran (rombongan belajar + mata pelajaran + guru). Aplikasi sekolah menggunakan `teaching_assignments` sebagai kerangka penilaian. |
| 8 | Peluang integrasi aplikasi sekolah | **DITETAPKAN: OPSI A** | **Ekspor/Impor format resmi**. Aplikasi sekolah = sumber nilai operasional; ekspor file → operator impor manual di e-Rapor. |
| 9 | Format impor/ekspor resmi | **PERLU VERIFIKASI OPERATOR** | Minta operator menyediakan templat ekspor/impor nilai e-Rapor (kosong) untuk analisis struktur kolom. |
| 10 | Dokumentasi integrasi pihak ketiga | **TIDAK ADA** | Tidak ada dokumentasi resmi Ditsmp untuk integrasi aplikasi sekolah pihak ketiga. |

---

## 4. MODEL KONSEPTUAL (SUDAH DITETAPKAN UNTUK TAHAP 1)

Arsitektur terpisah dengan alur data **satu arah** (import) dan **ekspor manual** (e-Rapor):

```
┌──────────────────┐     Import XLSX/CSV      ┌─────────────────────┐
│  Dapodik Desktop │ ───────────────────────> │  Aplikasi Sekolah   │
│  (Ekspor Manual) │   (Operator / SuperAdmin) │  (Supabase/Postgres)│
└──────────────────┘                           │  - schools          │
                                               │  - teachers         │
                                               │  - students         │
                                               │  - classrooms       │
                                               │  - subjects         │
                                               │  - teaching_assign. │
                                               │  - assessments      │
                                               │  - grades           │
                                               └──────────┬──────────┘
                                                          │
                              Ekspor Format Kompatibel    ▼
                                               ┌─────────────────────┐
                                               │  File Nilai (XLSX/  │
                                               │  CSV template       │
                                               │  e-Rapor)           │
                                               └──────────┬──────────┘
                                                          │
                                               Import Manual Operator
                                                          ▼
                                               ┌─────────────────────┐
                                               │     e-Rapor SMP     │
                                               │   (Resmi Ditsmp)    │
                                               └─────────────────────┘
```

**Prinsip:**
- **Tidak ada koneksi API langsung** antara Aplikasi Sekolah ↔ Dapodik/e-Rapor.
- Data referensi (sekolah, guru, siswa, rombel, pembelajaran, mapel) bersumber dari **Import File Dapodik**.
- Nilai operasional dikelola **penuh di Aplikasi Sekolah** (histori, validasi, deskripsi capaian).
- Hasil akhir diekspor ke **format yang kompatibel impor e-Rapor** (template resmi).
- Operator manusia tetap *in the loop* untuk impor ke e-Rapor (validasi, persetujuan).

---

## 5. STRATEGI INTEGRASI YANG DITETAPKAN (SESUAI KEPUTUSAN BAGIAN 15)

### ✅ Strategi Resmi: OPSI A — Ekspor/Impor Format Resmi (PRIORITAS UTAMA)
- Aplikasi sekolah menyediakan **fitur ekspor nilai** ke format yang **kompatibel dengan template impor e-Rapor resmi**.
- Operator mengimpor file tersebut **manual di e-Rapor** (validasi, persetujuan, audit trail).
- Kelebihan: Patuh ketentuan, dapat diaudit, manusia di loop, tidak bergantung API tidak resmi.

### ⏳ Opsi B — Interoperabilitas via Dapodik (DITUNDA)
- Hanya jika ada: dokumentasi resmi Web Service Dapodik + izin tertulis Ditsmp/Dinas.
- Bukan prioritas; Local Sync Agent & API langsung ditunda (keputusan Bagian 15).

### ❌ Opsi C — Integrasi Langsung e-Rapor / Database Internal (DITOLAK)
- Tidak ada dasar dokumentasi, risiko integritas nilai & kepatuhan tinggi.
- Dilarang mengakses database internal e-Rapor langsung.
- Dilarang menebak endpoint atau mengirim nilai tanpa validasi operator berwenang.

---

## 6. PERAN APLIKASI SEKOLAH YANG DITETAPKAN (TAHAP 1–8 MASTER PROMPT)

Aplikasi sekolah adalah **Sistem Informasi Utama** yang mengelola:

| Domain | Fungsi Utama | Output untuk e-Rapor |
|---|---|---|
| **Data Referensi** (dari Import Dapodik) | Sekolah, TP, Semester, Guru, Siswa, Rombel, Pembelajaran, Mapel | Sudah sinkron via Import File |
| **Penilaian Operasional** | Formatif, Sumatif, Tugas, Kuis, PTS, PAS, PAT, CBT | Nilai akhir per siswa per mapel per semester |
| **Deskripsi Capaian** | Teks deskriptif capaian belajar per siswa | Bisa diekspor sebagai kolom tambahan |
| **Histori & Audit** | Riwayat perubahan nilai, validasi guru/wali kelas | Audit trail lengkap |
| **Ekspor Kompatibel** | Template nilai siap impor e-Rapor (XLSX/CSV) | **File yang diimpor operator ke e-Rapor** |

**Batasan:** Aplikasi sekolah **TIDAK** mengirim nilai langsung ke e-Rapor/Dapodik. Semua pengiriman melalui ekspor file + impor manual operator.

---

## 7. BATASAN DAN RISIKO

| Risiko | Dampak | Mitigasi |
|---|---|---|
| Menganggap ada API e-Rapor padahal tidak | Pekerjaan sia-sia, pelanggaran | Riset resmi dulu |
| Akses DB internal langsung | Integritas & kepatuhan | Dilarang; gunakan format resmi |
| Perubahan versi e-Rapor | Format berubah | Adapter, validasi versi, uji ulang |
| Nilai terkirim tanpa validasi | Kesalahan akademik | Persetujuan operator + validasi otomatis |
| Format tidak resmi ditebak | Impor gagal | Hanya pakai templat resmi |

---

## 8. KEPUTUSAN YANG MENUNGGU PERSETUJUAN

1. Apakah operator dapat menyediakan **templat ekspor/impor nilai resmi** e-Rapor (kosong) untuk dianalisis?
2. Apakah Ditsmp/Dinas memberi ketentuan integrasi aplikasi sekolah?
3. Siapa yang berwenang **menyetujui pengiriman nilai** ke sistem resmi?

---

## 9. LANGKAH BERIKUTNYA

1. Unggah manual e-Rapor 2025.2 dan templat nilai resmi ke workspace.
2. Lengkapi Bagian 3 dengan kutipan halaman/bab.
3. Susun spesifikasi **ekspor kompatibel** (Opsi A) sebagai target jangka menengah.

---

## LAMPIRAN â€” DAFTAR YANG HARUS DIBACA DI MANUAL E-RAPOR 2025.2

- Bab instalasi & konfigurasi.
- Bab **Web Service Dapodik** (koneksi, key, NPSN, tes koneksi).
- Bab pengambilan data Dapodik.
- Bab penilaian & pembobotan.
- Bab pengiriman nilai ke Dapodik.
- Bab impor/ekspor (jika ada).
- Catatan versi & kompatibilitas Dapodik.
