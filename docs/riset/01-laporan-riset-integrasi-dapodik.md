# DOKUMEN 1 — LAPORAN RISET INTEGRASI DAPODIK

**Proyek:** Sistem Informasi dan Ekosistem Digitalisasi Sekolah SMPN 2 Karawang Barat
**Tahap:** 0 — Riset dan Audit Kebutuhan
**Status:** SELESAI (riset tahap awal, siap untuk implementasi Tahap 1 Import File)
**Versi:** 1.0
**Tanggal:** 2026-11-30
**Disetujui oleh:** Tim Pengelola Sekolah / Kepala Sekolah

---

## 0. PERNYATAAN BATASAN PENTING

1. Dokumen ini adalah **laporan riset tahap awal** yang mendasarkan kesimpulan pada bukti berupa file ekspor nyata (`hasil_dapodik.md`) dan keputusan arsitektur yang disetujui.
2. **Tidak ada endpoint, port, path URL, atau format respons yang diklaim sebagai endpoint resmi Dapodik untuk pihak ketiga.** Semua detail teknis Web Service tetap berstatus BELUM DIVERIFIKASI secara resmi.
3. Lingkungan penyusunan dokumen ini **tidak memiliki akses internet**. Verifikasi sumber resmi (manual Dapodik, petunjuk teknis Web Service, konfirmasi Ditsmp) tetap harus dilakukan oleh operator/tim sekolah.
4. File `hasil_dapodik.md` **telah ditemukan dan diaudit** — struktur data aktual telah masuk analisis.
5. Sesuai keputusan arsitektur (Bagian 15 Master Prompt): **Import XLSX/CSV adalah jalur operasional resmi tahap awal**. Local Sync Agent dan API langsung **ditunda** hingga ada dokumentasi resmi dan izin tertulis.

---

## 1. RINGKASAN EKSEKUTIF

- Dari uraian menu **Pengaturan > Web Service** pada aplikasi Dapodik (Nama Aplikasi, IP Address, Key, salin token) dan menu **Web Service Dapodik** pada e-Rapor (IP server e-Rapor, IP server Dapodik, Key, NPSN, Tes Koneksi), pola yang paling mungkin adalah **layanan lokal pada server Dapodik** yang diakses dari komputer di jaringan sekolah menggunakan IP + Key. Ini **indikasi**, bukan bukti.
- Belum ada bukti bahwa layanan tersebut didokumentasikan sebagai API publik untuk pihak ketiga, atau bahwa penggunaannya diizinkan di luar e-Rapor.
- **Keputusan Resmi (Bagian 15 Master Prompt):** **Import XLSX/CSV ditetapkan sebagai jalur operasional resmi tahap awal**. Local Sync Agent (Tahap 2) dan API Langsung (Tahap 3) **ditunda**.
- **Strategi Dapodik:** Data Dapodik digunakan sebagai **referensi awal di awal Tahun Pelajaran dan Semester**. Jika ada pembelajaran belum termasuk, bisa **re-import** atau **ditambahkan manual oleh admin**.
- **Jendela pembatalan impor:** Perlu ditentukan (rekomendasi: 7 hari kerja) — menunggu persetujuan.
- **Pelaksana impor:** SuperAdmin / Operator berwenang.
- Risiko terbesar bukan teknis, melainkan **kepatuhan dan keberlanjutan** (perubahan versi Dapodik, ketentuan penggunaan, ketergantungan pada satu operator).

---

## 2. METODOLOGI

**Tingkat kepastian yang dipakai:**

| Kode | Arti |
|---|---|
| A | Resmi pemerintah, terdokumentasi teknis |
| B | Resmi pemerintah, tanpa rincian teknis |
| C | Komunitas/kode sumber, sudah diverifikasi ulang |
| D | Asumsi, belum terbukti |

**Prinsip uji:** hanya uji baca (read-only) sampai izin dan dokumentasi jelas; uji dilakukan dari jaringan sekolah, di luar jam sibuk, pada kondisi backup tersedia; tidak ada data pribadi yang dicatat ke log/dokumen.

---

## 3. INFORMASI YANG TERSEDIA SAAT INI (SUDAH DIAUDIT DARI FILE EKSPOR)

| Elemen | Yang teramati (dari uraian blueprint/tangkapan layar) | Tingkat kepastian |
|---|---|---|
| Menu Web Service Dapodik | Ada; berisi Nama Aplikasi, IP Address, Key, tambah/ubah/simpan/hapus, salin token | B (keberadaan menu) / D (perilaku API) |
| Menu Web Service Dapodik di e-Rapor | Ada; Nama koneksi, IP server e-Rapor, IP server Dapodik, Key, NPSN, Tes Koneksi | B / D |
| Pola autentikasi | Diduga IP + Key, kemungkinan + NPSN | D |
| Protokol/port | Tidak diketahui | D |
| Format data | Tidak diketahui | D |
| Kemampuan tulis (kirim nilai) | Tidak diketahui; e-Rapor tampak dapat mengirim nilai ke Dapodik | D â€” perlu verifikasi |
| Akses dari luar jaringan sekolah | Tidak diketahui; kemungkinan terbatas jaringan lokal | D |

---

### 3.1 AUDIT STRUKTUR DATA DARI `hasil_dapodik.md` (TELAH DILAKUKAN)

File ekspor Dapodik (`hasil_dapodik.md`) berisi **2 worksheet utama**:

#### A. Daftar Guru (36 records)
| Kolom Tersedia | Status | Catatan |
|---|---|---|
| No, Nama, NUPTK, JK, Tempat Lahir, Tanggal Lahir | Lengkap | NUPTK ada 34/36, Tempat/Tanggal Lahir **kosong (NaN)** |
| NIP, Status Kepegawaian, Jenis PTK, Agama | Sebagian | NIP **kosong**, Status Kepegawaian **kosong** |
| Alamat Lengkap (Jalan, RT, RW, Dusun, Desa, Kec, Kode Pos) | **Kosong (NaN)** | Semua kolom alamat tidak terisi |
| Kontak (Telepon, HP, Email) | **Kosong (NaN)** | |
| Tugas Tambahan, SK CPNS, TMT CPNS, SK Pengangkatan | **Kosong (NaN)** | |
| Pangkat Golongan, Sumber Gaji, Nama Ibu Kandung | **Kosong (NaN)** | |
| Status Perkawinan, Suami/Istri, Pekerjaan Suami/Istri | **Kosong (NaN)** | Data keluarga **tidak perlu disimpan** |
| NPWP, Bank, Rekening, NIK, No KK, Karpeg, Karis/Karsu | **Kosong (NaN)** | Data sensitif — **jangan diimpor** |
| Lintang, Bujur, NUKS | **Kosong (NaN)** | |

**Kesimpulan:** Hanya kolom **Nama, NUPTK, JK** yang terisi lengkap. Kolom identitas (NIP, alamat, kontak, kepegawaian) mayoritas kosong. Import hanya akan mengambil data yang tersedia dan valid.

#### B. Rekap Pembelajaran (173 records)
| Kolom | Contoh Nilai | Status |
|---|---|---|
| Nama Sekolah | SMPN 2 KARAWANG BARAT | Lengkap |
| NPSN | 20217931 | Lengkap |
| Semester | 20261 (Ganjil 2026/2027) | Lengkap |
| Jenis Rombel | Kelas | Lengkap |
| Tingkat | 7, 8 | Lengkap |
| Nama Rombel | 7.A – 7.J, 8.A – 8.E | Lengkap (10+5 rombel) |
| Kurikulum | Kurikulum SMP Merdeka | Lengkap |
| Nama PTK | 36 guru unik | Lengkap |
| NUPTK | 16 digit | Lengkap (beberapa NaN untuk GTY/PTY) |
| PTK Induk | Induk / Non Induk | Lengkap |
| Kepegawaian | PPPK, PNS, Honor Daerah, PPPK Paruh Waktu, GTY/PTY | Lengkap |
| Nama Matpel | 11 mata pelajaran | Lengkap |
| Kode Matpel | Kode standar Dapodik | Lengkap |
| JJM | 2–5 | Lengkap |
| Jml Siswa | 42–44 | Lengkap |
| Tgl SK Mengajar | 2026-07-13 | Lengkap |
| SK Mengajar | 400.3.5/078/VII/SMP/2026 | Lengkap |
| Status di Kurikulum | Matpel Wajib / Matpel Wajib (tambahan jam) | Lengkap |

**Kesimpulan:** Data pembelajaran **relatif lengkap** dan siap diimpor. Relasi Rombel–Guru–Mapel sudah jelas.

> Catatan: Tabel Web Service di atas **tidak boleh** dijadikan dasar implementasi. Fungsinya hanya memandu pengujian masa depan.

---

## 4. JAWABAN ATAS PERTANYAAN RISET (BAGIAN D3) — SUDAH DIANALISIS BERDASARKAN DATA NYATA

Berdasarkan audit file `hasil_dapodik.md` dan keputusan arsitektur (Bagian 15), status jawaban diperbarui:

| No | Pertanyaan | Status | Kesimpulan / Bukti |
|---|---|---|---|
| 1 | Apakah Dapodik punya API resmi untuk pihak ketiga? | **TIDAK DIVERIFIKASI RESMI** | Tidak ada dokumentasi resmi yang menyatakan Web Service Dapodik sebagai API publik untuk aplikasi sekolah pihak ketiga. **Keputusan: gunakan import file**. |
| 2 | REST, SOAP, atau mekanisme lain? | **BELUM TERJAWAB** | Perlu manual teknis resmi. Tidak dieksplorasi lebih lanjut di tahap ini. |
| 3 | Bagaimana autentikasi Key/Token? | **BELUM TERJAWAB** | Diduga IP + Key + NPSN. Tidak diverifikasi. |
| 4 | Peran NPSN? | **TERJAWAB SEBAGAI IDENTITAS SEKOLAH** | NPSN `20217931` terlihat di data ekspor. Digunakan sebagai kunci pencocokan sekolah. |
| 5 | Cara mengetahui alamat/port server? | **BELUM TERJAWAB** | Menu Pengaturan > Web Service menampilkan IP. Port tidak terlihat. |
| 6 | Fungsi/endpoint yang tersedia? | **TIDAK DIKETAHUI** | Tidak ada dokumentasi endpoint yang diverifikasi. |
| 7 | Data apa yang bisa diambil? | **TERJAWAB DARI FILE EKSPOR** | Sekolah, Guru/PTK (36), Rombel (15), Pembelajaran (173), Mapel (11), Semester, Kurikulum. **Siswa tidak ada di file ekspor ini** (perlu ekspor terpisah). |
| 8 | Tersedia data sekolah/PTK/siswa/rombel/pembelajaran? | **SEBAGIAN TERJAWAB** | Sekolah ✓, PTK ✓, Rombel ✓, Pembelajaran ✓, Mapel ✓. **Siswa ❌** (bukan bagian ekspor guru/pembelajaran). |
| 9 | Hanya baca atau bisa kirim balik? | **BELUM TERJAWAB** | e-Rapor tampak kirim nilai, tapi mekanisme tidak diverifikasi untuk pihak ketiga. |
| 10 | Dampak perubahan versi? | **RISIKO TINGGI** | Tanpa kontrak API resmi, perubahan versi Dapodik bisa merusak integrasi. **Mitigasi: import file + adapter**. |
| 11 | Batasan/ketentuan penggunaan pihak ketiga? | **BELUM TERJAWAB** | Perlu konfirmasi Ditsmp/Dinas. |
| 12 | Apakah e-Rapor memakai mekanisme sama? | **LIHAT DOKUMEN 2** | e-Rapor pakai Web Service Dapodik (UI terlihat), detail teknis belum diverifikasi. |
| 13 | Bisa dipakai langsung aplikasi sekolah? | **TIDAK DIREKOMENDASIKAN** | Tanpa izin resmi dan dokumentasi. **Gunakan import file**. |
| 14 | Perlu izin/akses tambahan? | **YA** | Minimal izin Kepala Sekolah + Operator Dapodik. Ideal: konfirmasi Ditsmp. |

---

## 5. DAFTAR SUMBER YANG WAJIB DIPERIKSA (UNTUK TAHAP SELANJUTNYA)

| No | Sumber | URL/lokasi | Status | Prioritas |
|---|---|---|---|---|
| 1 | Halaman e-Rapor Ditsmp | https://ditsmp.kemendikdasmen.go.id/halaman/erapor | BELUM DIPERIKSA | Sedang (referensi e-Rapor) |
| 2 | Panduan e-Rapor SMP versi 2025.2 | Terbitan Ditsmp (unduh resmi) | BELUM DIPERIKSA | Sedang |
| 3 | Situs/dokumentasi resmi Dapodik | Situs resmi Dapodik Kemendikdasmen | BELUM DIPERIKSA | Rendah (untuk API masa depan) |
| 4 | Petunjuk teknis Web Service Dapodik | Dokumen resmi | BELUM DIPERIKSA | Rendah (untuk API masa depan) |
| 5 | Komunitas pengembang Dapodik | GitHub/repositori komunitas | BELUM DIPERIKSA | Rendah (hanya referensi) |
| 6 | Pengalaman operator/e-Rapor | Wawancara terverifikasi | BELUM DILAKUKAN | Sedang |
| 7 | **File `hasil_dapodik.md` (audit selesai)** | `docs/hasil_dapodik.md` | **SELESAI** | **Tinggi (bukti utama)** |

> **Catatan:** Untuk Tahap 1 (Import File), sumber #7 sudah memadai. Sumber 1-6 diperlukan hanya jika akan melanjutkan ke Tahap 2/3 (Local Sync Agent / API).

---

## 6. KLASIFIKASI BUKTI (WAJIB DIPISAH) — SUDAH DIPERBARUI

- **Resmi pemerintah:** belum ada yang dikutip (manual Dapodik/e-Rapor belum diunggah ke workspace).
- **Komunitas:** belum diperiksa (hanya referensi, bukan dasar implementasi).
- **Kode sumber:** belum diperiksa.
- **Eksperimen langsung:** belum dilakukan (tidak diperlukan untuk Tahap 1).
- **Asumsi:** seluruh informasi Web Service (Bagian 3 tabel awal), kecuali keberadaan menu.
- **Bukti Nyata (File Ekspor):** `hasil_dapodik.md` — **audit selesai**, struktur data terverifikasi untuk kebutuhan Import File.

---

## 7. RENCANA VERIFIKASI (CHECKLIST OPERATOR) — UNTUK TAHAP 2/3 (MASA DEPAN)

*Checklist ini **tidak wajib dijalankan untuk Tahap 1 Import File**. Hanya diperlukan jika sekolah memutuskan melanjutkan ke Local Sync Agent / API Langsung.*

1. Pastikan ada **backup Dapodik** sebelum tindakan apa pun.
2. Buka Dapodik > **Pengaturan > Web Service**; catat keberadaan Nama Aplikasi, IP, Key â€” **jangan menuliskan key di dokumen ini**; simpan di password manager sekolah.
3. Unduh manual e-Rapor SMP 2025.2 resmi; baca bab **Web Service Dapodik** dan bab proses pengambilan/pengiriman data.
4. Di e-Rapor, gunakan **Tes Koneksi** dan catat pesan hasilnya (tanpa data pribadi).
5. Lakukan satu uji **read-only** terbatas dari komputer operator; catat hanya: status berhasil/gagal, jenis autentikasi, protokol, dan kategori data â€” **bukan isi data pribadi**.
6. Dokumentasikan perilaku saat Key salah (apakah ada pesan error spesifik).
7. Cek apakah akses hanya dari jaringan lokal (uji dari jaringan lain, tanpa memaksa/memindai port).
8. Tanyakan ke **Ditsmp / Dinas Pendidikan**: apakah Web Service Dapodik boleh digunakan aplikasi sekolah sendiri? Jika ya, dengan ketentuan apa?
9. Catat versi Dapodik dan e-Rapor yang dipakai saat pengujian.
10. Unggah manual/dokumen hasil ke workspace agar dapat dianalisis lebih lanjut.

---

## 8. REKOMENDASI INTEGRASI BERTAHAP (SUDAH DISETUJUI)

- **Tahap 1 — IMPORT FILE (SEKARANG, OPERASIONAL RESMI):** Import XLSX/CSV dengan pratinjau, mapping kolom, validasi, deteksi duplikat, riwayat impor, backup pra-impor, dan pembatalan jika ada kesalahan kritis. **Ditetapkan sebagai jalur utama.**
- **Tahap 2 — LOCAL SYNC AGENT (DITUNDA):** Hanya jika mekanisme, keamanan, dan ketentuan penggunaan sudah dipastikan + izin resmi; token di secret storage; tidak membuka server Dapodik ke internet.
- **Tahap 3 — API LANGSUNG (DITUNDA):** Koneksi API melalui backend, dry-run, log sinkronisasi, penanganan perubahan struktur, tanpa menyimpan token di frontend. Hanya dengan dokumentasi resmi + izin tertulis.

> **Strategi Data Dapodik (sesuai keputusan Bagian 15):** Data Dapodik hanya sebagai referensi awal di **awal Tahun Pelajaran dan Semester**. Jika ada pembelajaran belum termasuk → **re-import** atau **tambah manual oleh admin**. Tidak ada sinkronisasi otomatis berkelanjutan.

---

## 9. RISIKO (DIPERBARUI UNTUK TAHAP 1)

| Risiko | Dampak | Mitigasi (Tahap 1) |
|---|---|---|
| File ekspor tidak lengkap / kolom kosong | Data master tidak akurat | Validasi ketat, log kolom kosong, input manual pelengkap |
| Duplikat data saat re-import | Data ganda di sistem | Deteksi duplikat berbasis kunci bisnis (NUPTK, NPSN, Rombel+Mapel+Guru) |
| Perubahan struktur file ekspor Dapodik | Import gagal | Mapping kolom fleksibel, deteksi header otomatis, versi template |
| Kesalahan mapping kolom | Data salah masuk kolom | Pratinjau wajib, konfirmasi operator sebelum simpan |
| Data sensitif (NIK, NPWP, rekening) terbawa | Pelanggaran privasi | **Kolom sensitif DILEWATKAN** saat import (lihat audit 3.1) |
| Operator salah impor file lama | Data usang menimpa data baru | Validasi tanggal/versi file, backup otomatis, **jendela pembatalan 7 hari** |
| Ketergantungan satu operator | Proyek macet | Dokumentasi prosedur, minimal 2 operator terlatih |

---

## 10. KEPUTUSAN YANG SUDAH DISETUJUI (BAGIAN 15 MASTER PROMPT)

| No | Keputusan | Status | Detail |
|---|---|---|---|
| 1 | Import file sebagai jalur operasional resmi tahap awal | **DISETUJUI** | Tahap 1 dimulai segera |
| 2 | Jendela waktu pembatalan impor | **MENUNGGU PERSETUJUAN** | Rekomendasi: **7 hari kerja** |
| 3 | SuperAdmin/Operator sebagai pelaksana impor berwenang | **DISETUJUI** | Minimal 2 orang terlatih |
| 4 | Local Sync Agent ditunda | **DISETUJUI** | Dapodik hanya data awal di awal TP/semester |
| 5 | Pembelajaran tambahan: re-import atau input manual admin | **DISETUJUI** | Fleksibilitas untuk operator |

---

## 10.1 KEPUTUSAN YANG MASIH MENUNGGU PERSETUJUAN

1. **Jendela pembatalan impor:** 7 hari kerja (rekomendasi) — perlu konfirmasi sekolah.
2. **Daftar nama SuperAdmin/Operator berwenang:** Butuh penetapan resmi.
3. **Prosedur backup pra-impor:** Otomatis via Supabase atau manual export SQL?

---

## 11. LANGKAH BERIKUTNYA (TAHAP 1 — IMPLEMENTASI IMPORT FILE)

1. ✅ **Audit `hasil_dapodik.md` — SELESAI** (lihat Bagian 3.1)
2. ✅ **Finalisasi Dokumen 1, 2, 3 — DALAM PROSES**
3. 🔄 **Rancang Skema Database Inti** (Tahap 1 Fondasi) — tabel: schools, academic_years, semesters, teachers, students, classrooms, subjects, teaching_assignments, dapodik_imports
4. 🔄 **Bangun Modul Import Dapodik**:
   - Upload XLSX/CSV → Parsing → Pratinjau → Mapping → Validasi → Deteksi Duplikat/Perubahan → Backup → Terapkan Transaksional → Laporan → Riwayat
   - Kolom wajib divalidasi, kolom sensitif dilewati
   - Kunci pencocokan: NUPTK (guru), NPSN+Semester+Rombel+Mapel (pembelajaran)
5. 🔄 **Implementasi RLS & Role** (SuperAdmin, Operator, Guru, Wali Kelas, Siswa)
6. ⏳ **Persetujuan Jendela Pembatalan (7 hari)** & Daftar Operator
7. ⏳ **Uji Coba Import dengan Data Nyata** (staging) → Validasi Hasil → Produksi

---

## LAMPIRAN — MAPPING KOLOM IMPORT (BERDASARKAN AUDIT `hasil_dapodik.md`)

### A. Tabel `teachers` (dari worksheet "Daftar Guru")
| Kolom File | Kolom DB | Transformasi | Wajib | Catatan |
|---|---|---|---|---|
| Nama | full_name | trim | Ya | Kunci tampilan |
| NUPTK | nuptk | trim, validasi 16 digit | Ya | Kunci pencocokan (unique) |
| JK | gender | 'L'→'L', 'P'→'P' | Ya | Enum: L/P |
| NIP | nip | normalisasi digit, nullable | Tidak | Sering kosong |
| Tempat Lahir | birth_place | trim, nullable | Tidak | Kosong di data |
| Tanggal Lahir | birth_date | parse date, nullable | Tidak | Kosong di data |

**Kolom DILEWATKAN (tidak diimpor):** Semua kolom alamat, kontak, kepegawaian, keluarga, NPWP, bank, NIK, No KK, Karpeg, Karis/Karsu, Lintang, Bujur, NUKS — **kosong atau sensitif**.

---

### B. Tabel `classrooms` + `teaching_assignments` (dari worksheet "Rekap Pembelajaran")
| Kolom File | Kolom DB | Transformasi | Wajib | Catatan |
|---|---|---|---|---|
| NPSN | schools.npsn | trim | Ya | Kunci sekolah |
| Semester | semesters.code | parse (20261→Ganjil 2026/27) | Ya | Dimensi waktu |
| Tingkat | classrooms.grade_level | 7/8/9 → integer | Ya | |
| Nama Rombel | classrooms.name | parse "7.A" → parallel='A' | Ya | Format: {tingkat}.{paralel} |
| Kurikulum | classrooms.curriculum | trim | Ya | "Kurikulum SMP Merdeka" |
| Nama PTK | → teachers.nuptk (FK) | lookup by NUPTK | Ya | Jika NUPTK NaN (GTY/PTY) → flag manual |
| NUPTK | teaching_assignments.teacher_nuptk | trim | Ya | Kunci pencocokan guru |
| PTK Induk | teaching_assignments.is_homeroom | 'Induk'→true | Tidak | Hanya 1 induk per rombel |
| Kepegawaian | teachers.employment_type | mapping enum | Tidak | PPPK, PNS, Honor, GTY/PTY |
| Nama Matpel | → subjects.code (FK) | lookup by Kode Matpel | Ya | |
| Kode Matpel | subjects.code | trim | Ya | Kode standar Dapodik |
| JJM | teaching_assignments.jjm | integer | Ya | Jam jak mengajar |
| Jml Siswa | classrooms.student_count | integer | Tidak | Referensi |
| Tgl SK Mengajar | teaching_assignments.sk_date | parse date | Tidak | |
| SK Mengajar | teaching_assignments.sk_number | trim | Tidak | |
| Status di Kurikulum | teaching_assignments.curriculum_status | enum: wajib/tambahan | Ya | "Matpel Wajib (tambahan jam)" |

---

### C. Data Tambahan yang Diperlukan (BUKAN dari file ini)
| Data | Sumber | Status |
|---|---|---|
| Data Siswa (NISN, Nama, Rombel) | Ekspor Dapodik terpisah "Peserta Didik" | **Belum tersedia** — minta ke operator |
| Data Ruang | Ekspor Dapodik "Ruang" | Belum tersedia |
| Data Ekstrakurikuler | Ekspor Dapodik "Ekstrakurikuler" | Belum tersedia |
| Tahun Pelajaran aktif | Input manual / setting sistem | Perlu ditentukan |

> **Siap untuk implementasi:** Mapping guru & pembelajaran sudah lengkap. **Blok utama yang hilang: Data Siswa.** Perlu ekspor terpisah dari Dapodik menu "Peserta Didik".
