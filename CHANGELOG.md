# CHANGELOG

Semua perubahan penting Tahap 1 dicatat di sini.
Format mengikuti [Keep a Changelog](https://keepachangelog.com/id/1.1.0/); versi mengikuti
[Semantic Versioning](https://semver.org/lang/id/).

## [0.24.2] - 2026-12-12 - Tabel Hasil Publik: Kolom Rata-rata & Scroll Dinamis

### Ditambahkan
- Kolom **Rata-rata** di paling kanan tabel hasil publik `/publik/hasil`.
  Dihitung per siswa hanya dari nilai terisi (null, undefined, string kosong,
  dan non-angka diabaikan); semua kosong tampil `-`; tidak pernah `NaN`.
  Format 1 desimal lokal id-ID. Baris Rata-rata bawah ikut memuat rata-rata
  keseluruhan.
- Indikator rentang baris dinamis saat scroll (contoh "Menampilkan 16-25 dari
  435 siswa"), termasuk kasus data kosong dan kurang dari 10 baris.
- Dokumen prototipe `docs/prototype-highlight-table.html`.

### Diubah
- Seluruh siswa dirender langsung; tombol "Tampilkan semua" dan "Tampilkan 10
  pertama" dihapus. Container tabel setinggi header + 10 baris (396 px) dengan
  header sticky; tinggi baris dikunci 36 px; tidak dibatasi saat dicetak.
- Tabel per tingkat dipisah menjadi komponen `GradeTable` (hooks tidak lagi
  berada di dalam `map`). Reset scroll saat `resetKey` atau jumlah baris
  berubah; `setState` rentang hanya bila nilai berubah.
- Min/max highlight gradien dihitung sekali (sebelumnya per sel); badan tabel
  di-memoize.
- Hitungan "Belum Mengirim" memakai validasi angka yang sama (string kosong
  dianggap belum mengirim).
- Emoji pada judul opsi Highlighting dan beberapa karakter khusus diganti
  teks ASCII.

### Diuji
- `npm run typecheck` lulus.
- `npm run build` lulus (Vite, 1661 modul).
- Uji browser (scroll, indikator rentang, kolom Rata-rata) dan E2E belum
  dijalankan pada perubahan ini; tanpa migrasi.

## [0.24.1] - 2026-12-12 - Perbaikan Crash Halaman Publik Hasil (React #310)

### Diperbaiki
- Halaman publik `/publik/hasil` blank dengan `Minified React error #310`
  ("Rendered more hooks than during the previous render").
- Akar penyebab: dua `useMemo` (`subjects`, `allScores`) di
  `src/pages/PublicResultsPage.tsx` dipanggil setelah early return
  `loading` dan `error`, sehingga jumlah hooks berbeda antar render.
  Keduanya dipindahkan ke atas sebelum early return pertama (Rules of Hooks).
- Commit sebelumnya (`2a58f40`, `4126e4e`) hanya mengubah dependency array
  dan tidak memindahkan posisi hooks.

### Diuji
- `npm run typecheck` lulus.
- `npm run build` lulus (Vite, 1661 modul).
- E2E (`node scripts/test-e2e.mjs`) dan uji browser terhadap URL event
  belum dijalankan pada perubahan ini; perubahan hanya di sisi frontend
  tanpa migrasi.

## [0.24.0] - 2026-12-11 - PIN Tanggal Lahir & Susulan Semua Mapel

### Ditambahkan
- **PIN tanggal lahir** untuk membuka atau melanjutkan LJO, baik di aplikasi
  utama maupun **sLJO**: PIN = `DDMMYYYY` (contoh `31122012`).
- Kolom PIN bertipe password dengan tombol **ikon mata** untuk
  menampilkan/menyembunyikan PIN.
- Pembatasan **5 percobaan**; percobaan ke-5 yang salah mengunci PIN selama
  **5 menit**. Sisa percobaan dan waktu kunci ditampilkan.
- Verifikasi PIN di server (`assessment_verify_pin`, `sljo_check_pin`);
  tanggal lahir tidak pernah dikirim ke browser sLJO. Hasil yang sudah
  dikirim tetap bisa dilihat tanpa PIN.
- **Aktifkan Susulan Semua Mapel** di tab **Hasil Penilaian**:
  - hanya dapat diaktifkan setelah jadwal mapel terakhir berakhir;
  - membuka semua mapel bagi peserta yang belum mengirim jawaban;
  - mematikan centang hanya menghapus akses otomatis `[AUTO]`, susulan manual
    tetap dipertahankan.
- Migrasi `20261211120000_makeup_all_and_pin.sql`:
  `assessment_pin_attempts`, `assessment_verify_pin`, `sljo_check_pin`,
  `sljo_paper`/`ljo_get_paper` dengan `p_pin`,
  `assessment_makeup_all_status`, `assessment_set_makeup_all`.
- Migrasi `20261211130000_makeup_all_perf.sql`: `assessment_set_makeup_all`
  dihitung ulang dengan join langsung + CTE agar aktivasi susulan tidak
  melewati statement timeout; policy baca `assessment_pin_attempts` untuk
  admin sekolah.
- Cache bust aset sLJO `?v=20261211`.

### Diuji
- `npm run typecheck` lulus.
- `npm run build` lulus (Vite, 1661 modul).
- Migrasi 0049 diterapkan ke database online 2026-12-11; verifikasi:
  **33 tabel**, **62 policy RLS**, **121 fungsi public**,
  `assessment_pin_attempts` RLS aktif, `sljo_paper`/`ljo_get_paper` hanya
  tersedia dengan parameter `p_pin`.
- Uji RPC PIN di database online dalam transaksi yang di-rollback:
  `pin_required`, salah 1–5 (`pin_invalid`, sisa 4→0), percobaan ke-5
  `pin_locked`, PIN benar tetap ditolak saat terkunci, setelah kunci lewat
  hitungan dimulai ulang, dan PIN benar menghapus baris percobaan.
- Uji `assessment_set_makeup_all` dalam transaksi rollback: aktivasi membuat
  **996** akses `[AUTO]`, penonaktifan menghapus semuanya (`0`), lalu rollback;
  data produksi tidak berubah.
- Reset database lokal (50 migrasi) dan E2E penuh: **201 PASS / 0 FAIL**.
  Seed siswa demo diberi `birth_date`; E2E mengirim `p_pin` saat membuka
  lembar jawaban.
- Uji lokal `assessment_set_makeup_all`: peserta yang sudah submit tidak
  mendapat akses, peserta yang belum submit mendapat tepat 1 akses `[AUTO]`,
  dan penonaktifan menghapus akses tersebut (transaksi rollback).

## [0.23.0] - 2026-12-08 - Impor Hasil LJO Alternatif

### Ditambahkan
- Tombol **Impor LJO** di **Hasil Penilaian** (Admin/Operator/guru pengelola kegiatan).
- Modal impor dengan sumber:
  - link **Google Sheets publish web CSV** / `gviz` CSV;
  - unggah file **CSV/XLSX/XLS** (cadangan bila CORS).
- Kolom standar: `Timestamp, Email Address, Score, Nama Lengkap, Nomor Peserta,
  Kelas, Email_Belajar, Mata Pelajaran, Mulai, Jawaban, HP yg digunakan, Selesai`.
- Pratinjau validasi server sebelum impor:
  - cocokkan **No. Peserta**; fallback email/nama;
  - cocokkan mapel (termasuk alias Seni/Prakarya, Bahasa Sunda, PJOK, IPA/IPS);
  - periksa nama/kelas beda, jawaban tidak lengkap, pilihan tidak valid;
  - deteksi **duplikat sumber** dan jawaban yang sudah ada;
  - opsi **timpa jawaban submitted/draft** setelah konfirmasi.
- **Penskoran otomatis** dari kunci resmi; bila `Score` sheet ada, dibandingkan dan
  selisih diberi peringatan. Bila kunci belum lengkap, `Score` sheet dipakai.
- Baris error/duplikat dilewati; ringkasan impor ditampilkan.
- **Kunci Seni Rupa** (SBP) kelas 7–9 diperbarui sesuai lembar soal manual;
  skor SBP dihitung ulang otomatis.
- **Impor banyak baris** diproses per **400 baris** (batch) agar tidak
  `statement timeout`; progres batch ditampilkan.
- **Token E** diterima sebagai pengganti jawaban kosong pada mapel 4 pilihan
  (dihitung salah, diberi peringatan).
- Dokumen `docs/IMPORT-LJO.md`.

### Diuji
- E2E: **200 PASS / 0 FAIL**.
- Uji file PSAS 4.088 baris: 11 batch × 400; **1.982 diimpor**, 2.065 sudah ada,
  41 jawaban tidak lengkap, 0 duplikat, 57 beda skor sheet; total ±9 detik.
- 41 baris tidak lengkap diisi **E**: **39 diimpor**, 2 sudah ada.
- Migrasi **48**; tabel **32**; policy **62**; fungsi public **117**.
- `typecheck`/`build` lulus.

## [0.22.0] - 2026-12-08 - sLJO (Simple Lembar Jawaban Online)

### Ditambahkan
- **sLJO** statis di `public/sljo/` (`/app/sljo/?event=<UUID>`), tanpa login.
- Identitas siswa memakai **No. Peserta**; data langsung memakai tabel
  `assessment_answers` yang sama dengan aplikasi utama (draft, kirim, nilai,
  KKM/remedial otomatis sinkron).
- RPC publik `sljo_event`, `sljo_participants`, `sljo_student`, `sljo_paper`,
  `sljo_save`, `sljo_submit` (tanpa pernah mengirim kunci jawaban).
- Tombol **Buka sLJO** dan **Salin Link sLJO** di kegiatan penilaian.
- Halaman mobile-first: pilih tingkat/kelas/cari nama, detail peserta, jadwal,
  grid jawaban A/B/C/D, resume draft, pilih HP, nilai + remedial.
- Proyek lama `D:\GitHub\ljo` (GAS/Sheets) tetap berjalan terpisah.
- Dokumen `docs/SLJO.md`.

### Diuji
- E2E: **200 PASS / 0 FAIL**.
- Migrasi **46**; tabel **32**; policy **62**; fungsi public **115**.
- `typecheck`/`build` lulus.

## [0.21.0] - 2026-12-08 - KKM, Remedial, Download Standarisasi, Hasil Publik

### Ditambahkan
- **KKM** pada Jadwal Mapel (input & kolom tabel; kosong/`-` = tanpa remedial).
- **Kolom Remedial (Ya/Tidak)** di Hasil Penilaian; hanya tampil jika KKM diisi.
- **KKM + Remedial di LJO siswa** (rekap mapel) — tidak tampil jika KKM kosong.
- **Download Nilai** di Hasil Penilaian:
  - mode **Apa adanya** atau **Standarisasi Nilai**;
  - parameter **nilai minimum & maksimum per kelas**;
  - hanya aktif jika nilai terkumpul **≥90%** pada filter;
  - nilai asli di database tidak berubah.
- **Halaman publik hasil** tanpa login (`/publik/hasil?event=...`):
  - tabel per tingkat (7/8/9),
  - **11 mapel** selalu tampil (PAI, PPS, IND, SBP, IPA, SUN, IPS, ING, PJK, MTK, INF),
  - tabel “Belum mengirim per kelas”, tombol Cetak, bisa di-iframe;
  - mapel yang tidak dijadwalkan pada suatu tingkat ditandai `—` (tidak
    dihitung sebagai seluruh siswa belum mengirim).
- **Publikasikan Hasil / Batalkan Publikasi** + **Salin Link Publik** di kegiatan.
- Dokumen `docs/PUBLIKASI-HASIL.md` + contoh Apps Script Google Sheets.
- **Pivot Rekap dipecah 3 tabel** (Tingkat 7/8/9), tanpa sel `—` kosong.

### Diperbaiki
- **Timeout hasil untuk Walas/Guru**: default mapel pertama + kelas yang diampu,
  pilihan kelas dibatasi sesuai kewenangan, dan query staf tidak mengecek izin per baris.
- **Hasil lebih cepat**: pemeriksaan izin per baris diganti satu `EXISTS` ke
  `teaching_assignments`/`class_memberships`. “Semua mapel” satu kelas turun dari
  ±15 detik menjadi ±0,1 detik; hasil tetap sama dengan aturan izin sebelumnya.
- **Rekap lebih cepat untuk Walas/Guru**: `assessment_recap` memakai pemeriksaan
  izin yang sama tanpa memanggil fungsi berlapis. Rekap satu mapel turun dari
  ±12 detik menjadi ±0,2 detik; pivot/matriks tetap sama.
- **Kunci jawaban** bisa diimpor/diisi dengan pemisah **`|`** (otomatis
  dinormalisasi menjadi koma), selain koma, spasi, dan baris baru.
- **Daftar siswa lebih ringan**: policy RLS `students_select` tidak lagi
  memanggil fungsi per baris; daftar 1.000 siswa turun dari ±6,8 detik menjadi
  ±0,7 detik (dan lebih cepat setelah query hangat). Aturan akses tetap sama.

### Diuji
- E2E: **200 PASS / 0 FAIL**.
- Migrasi **45**; tabel **32**; policy **62**; fungsi public **107**.
- `typecheck`/`build` lulus.

## [0.20.0] - 2026-12-07 - Import Jadwal Mapel dari Excel/CSV

### Ditambahkan
- **Import Jadwal Mapel** di tab Jadwal:
  - unggah XLSX/XLS/CSV, pratinjau validasi per baris;
  - kolom: No, Mapel, Kode, Agama, Tingkat, Mulai, Selesai, Soal,
    Per Halaman, Skor Maks, Esai, Kunci;
  - template unduhan;
  - mendukung format tanggal Indonesia (`8 Des 2026, 10.30`) dan serial Excel;
  - kunci delimiter otomatis (token `-` = dianulir).
- RPC **`assessment_import_subjects`**: validasi, audit, dan **idempoten**
  (mapel + tingkat yang sama akan diperbarui, bukan diduplikasi).

### Diuji
- E2E: **200 PASS / 0 FAIL** (termasuk impor jadwal + impor ulang idempoten).
- Migrasi **37**; tabel **32**; policy **60**; fungsi public **103**.
- `typecheck`/`build` lulus.

## [0.19.0] - 2026-12-04 - Kunci Dianulir, Sort/Filter, Pembuat, Desain Notifikasi

### Ditambahkan
- **Kunci Jawaban mode Daftar**: toggle **Teks / Daftar**, grid nomor + kunci
  (2/4 kolom), ringkasan terisi & dianulir.
- **Kunci dianulir `-`**: soal dianulir dianggap benar untuk semua jawaban;
  revisi kunci otomatis **menghitung ulang skor** jawaban yang sudah dikirim.
- **Kolom Pembuat** pada tabel Kegiatan Penilaian (nama Admin/Operator/Guru).
- **Filter Tingkat** sebelum filter Kelas di: Jadwal, Peserta, Kartu, Hasil,
  Rekap, Analisis, Peserta Didik, Pembelajaran, dan Email Belajar Siswa.
- **Sort tambahan**:
  - Jadwal: Mapel, Tingkat, Jadwal;
  - Peserta & Kartu: No. Peserta;
  - Hasil: semua kolom kecuali No/Aksi;
  - Rekap per Kelas/Mapel: semua kolom;
  - Analisis: semua kolom kecuali No.
- **Pivot Kelas × Mapel** di Rekap: 2 kolom (Sudah/Belum) per mapel + total
  kanan & bawah.
- **Akses foto untuk Guru mapel**: guru yang mengajar kelas siswa dapat melihat
  foto (unggah tetap hanya Walas/Admin/Operator).
- **RPC `classroom_homerooms`**: nama Wali Kelas tampil di menu Rombel untuk
  Guru/Walas juga.
- Dokumen desain: `docs/PENGUMUMAN-NOTIFIKASI.md`.

### Diubah
- Rekap & Hasil: kartu ringkasan mengikuti filter yang aktif.

### Diuji
- E2E: **196 PASS / 0 FAIL** (termasuk kunci dianulir + hitung ulang skor).
- Migrasi **36**; tabel **32**; policy **60**; fungsi public **102**.
- `typecheck`/`build` lulus.

## [0.18.0] - 2026-12-03 - Foto Peserta, Monitoring Perangkat, Email Guru, Rekap

### Ditambahkan
- **Peserta Didik**:
  - checkbox **Tampilkan Foto** (default tidak dicentang) dengan pratinjau kecil;
  - filter foto **Semua / Sudah ada / Belum ada**;
  - sort **JK (L/P)**.
- **Monitoring Pengguna**:
  - **Online saja** aktif secara default saat halaman dibuka;
  - sort kolom **Nama, Role, Kelas, Menu Aktif, Status, Login Terakhir**;
  - ringkasan perangkat (browser · OS) dan **modal detail** berisi jenis
    perangkat, browser + versi, OS, login terakhir, dan user agent.
- **Email Belajar Guru**:
  - tabel & impor email guru (`teacher_learning_emails`);
  - domain `@guru.smp.belajar.id` / `@admin.smp.belajar.id`;
  - guru dapat **login memakai email belajar** (identitas `email` di `user_identities`);
  - 39 email guru berhasil diimpor ke produksi.
- **Tab Rekap dan Laporan** di Kegiatan Penilaian (antara Hasil dan Analisis):
  - rekap peserta **sudah/belum kirim** + persentase;
  - grafik distribusi nilai;
  - nilai **tertinggi, terendah, rata-rata**;
  - tabel rekap per kelas dan per mapel;
  - filter mapel & kelas + Copy/Excel/PDF/Print.
- Foto profil dipindahkan ke **`files/<cohort>/photo-profil/`**.
- Batas ukuran foto dinaikkan menjadi **2 MB**.

### Diperbaiki
- Foto kelas 9 (**2425**) disinkronkan ke Storage: **416 foto** berhasil.
- Sinkronisasi foto membaca folder baru `files/`.

### Diuji
- E2E: **189 PASS / 0 FAIL** (termasuk rekap, email guru, login lewat email).
- Migrasi **34**; tabel **32**; policy **60**; fungsi public **98**.
- `typecheck`/`build` lulus.

## [0.17.0] - 2026-12-02 - Mapel Agama Sesuai Agama Peserta

### Ditambahkan
- Kolom **`subjects.religion`** untuk menandai mapel Pendidikan Agama.
- Fungsi **`normalize_religion`** dan **`subject_applies_to_student`**.
- Mapel PA non-Muslim otomatis tersedia: **Kristen, Katolik, Hindu, Buddha,
  Khonghucu** (kode Dapodik resmi), di samping PAIDBP.
- Badge agama pada tab **Jadwal Mapel** dan **Hasil Penilaian**.
- Petunjuk di form jadwal: mapel agama hanya untuk siswa dengan agama tersebut.
- Dokumen desain & prosedur: `docs/AGAMA-MAPEL-PSAS.md`.

### Diubah
- **LJO siswa** hanya menampilkan mapel sesuai agama (`ljo_student_overview`).
- **Buka kertas, simpan draf, dan submit** menolak mapel agama lain
  (`MAPEL_AGAMA_TIDAK_SESUAI`).
- **Hasil Penilaian** menyaring siswa yang tidak berhak atas mapel agama.
- Peserta didik non-Muslim tidak lagi melihat/mengerjakan **PAIDBP**; Admin cukup
  menambahkan mapel agama yang sesuai ke kegiatan PSAS/PSAT.

### Diuji
- E2E: **184 PASS / 0 FAIL** (termasuk skenario siswa Kristen ditolak di mapel
  Islam, hanya melihat mapel Kristen, dan hasil terfilter per agama).
- Migrasi **32**; tabel **31**; policy **58**; fungsi public **93**.
- `typecheck`/`build` lulus.

## [0.16.0] - 2026-12-02 - Desain Ulang Halaman Login

### Diubah
- **Halaman login** dirancang ulang dengan banner sambutan bergaya aplikasi e-Rapor:
  - panel hijau bergradasi dengan logo sekolah, nama aplikasi **SPENDA**, dan motto
    *Belajar • Berkarya • Berprestasi*;
  - judul **"Sekolah Digital, Masa Depan Cemerlang."** dan deskripsi yang mudah dipahami;
  - tiga kartu fitur: **Data Sekolah Rapi**, **Ujian Online**, **Akses Sesuai Peran**;
  - versi ringkas otomatis untuk layar HP.
- **Kalimat teknis dihapus/diganti** dengan bahasa yang ramah pengguna, misalnya
  "Selamat datang kembali — Masuk untuk melanjutkan ke dashboard sekolah Anda."
- Form login lebih bersih: label **Username** dengan petunjuk NIP/NIPD/NISN/email,
  tombol **lihat password**, tombol **Masuk** dengan panah, dan bantuan akun yang jelas.
- Tampilan tetap responsif desktop & mobile serta mengikuti warna aksen tema.

## [0.15.0] - 2026-12-02 - Sinkronisasi Foto GitHub ke Supabase Storage

### Ditambahkan
- **Skrip `scripts/sync-photos.mjs`** untuk mengunggah foto dari folder repo
  `<cohort>/photo-profil/` ke bucket privat `student-photos` dan mengindeksnya ke
  tabel `student_photos`, sehingga muncul di Peserta Didik, Kartu Peserta, dan LJO.
  - Normalisasi ekstensi `.JPG` → `.jpg`, dukungan nama `NAMA-NIPD.JPG`.
  - Mode `--check`, `--dry-run`, `--only`, `--cohorts`, `--clean`, `--local`.
- **Workflow `.github/workflows/sync-photos.yml`** untuk sinkronisasi otomatis
  setiap kali foto di folder `2627/`, `2526/`, atau `2425/` berubah di `main`.
- Dokumen `docs/FOTO-SINKRONISASI.md`.

### Diperbaiki
- Foto yang hanya di-push ke GitHub tidak lagi "hilang": sekarang disinkronkan ke
  Storage. Proses otomatis mendeteksi foto yang sudah ada.
- Auto-deteksi foto di Peserta Didik kini mencoba ekstensi huruf besar
  (`.JPG`, `.JPEG`, `.PNG`) selain huruf kecil.

### Data
- 823 foto profil berhasil diunggah & diindeks ke Storage produksi.
- 14 file tidak cocok dengan siswa mana pun (NIPD tidak ada di database).

## [0.14.0] - 2026-12-02 - Analisis Butir Soal + Reset Jawaban

### Ditambahkan
- **Tab Analisis Soal** di Kegiatan Penilaian:
  - Tingkat kesukaran (P) + kategori.
  - Daya pembeda (D) 27% kelompok atas/bawah + kategori.
  - Validitas butir (korelasi butir–total terkoreksi, p-value Fisher z).
  - Reliabilitas KR-20.
  - Distribusi pengecoh dan efektivitas ≥5%.
  - Rekomendasi otomatis per butir.
  - Copy/Excel/PDF/Print.
- **Snapshot analisis**:
  - `assessment_analysis_runs`
  - `assessment_item_stats`
  - RPC `assessment_item_analysis`.
- **Reset jawaban** di tab Hasil Penilaian:
  - ikon hapus + dialog peringatan;
  - RPC `ljo_reset_answer` (Admin/Walas/Guru mapel-kelas);
  - audit `RESET_LJO_ANSWER`.
- Dokumen riset & rumus: `docs/ANALISIS-SOAL.md`.
- Rencana integrasi ke Bank Soal dicatat.

### Diuji
- E2E: **173 PASS / 0 FAIL** (analisis 6 siswa/10 butir, snapshot 10 baris, reset jawaban).
- Migrasi **31**; tabel **31**; policy **58**; fungsi public **91**.
- `typecheck`/`build` lulus.

## [0.13.0] - 2026-12-02 - Tab Hasil, Filter/Sort Peserta & Kartu, Cetak 12/A4

### Diubah
- **Hasil Penilaian dipindah** dari menu utama menjadi tab paling kanan di
  **Kegiatan Penilaian**, bersama Jadwal Mapel, Peserta, dan Kartu Peserta.
- **Tab Peserta**:
  - tambah filter kelas;
  - hapus kolom Kehadiran untuk sementara;
  - sort Nama, Kelas, Ruang;
  - Copy/Excel/PDF/Print.
- **Tab Kartu Peserta**:
  - filter kelas dan filter photo (semua/sudah ada/belum ada);
  - sort Nama, Kelas, Ruang, Agama;
  - preview foto kecil;
  - Copy/Excel/PDF/Print + **Cetak 12 Kartu/A4**.
- **Jadwal Mapel** dan **Hasil** mendapat Copy/Excel/PDF/Print.
- Layout cetak kartu 2 kolom × 6 baris (12 kartu per A4), dengan kolom nomor peserta,
  nama, email belajar, NISN/NIPD, TTL, L/P, kelas, ruang, foto, dan area TTD.
- Catatan rencana: upload Logo Pemda/Sekolah, Kop, Stempel, TTD Kepsek/Walas.

### Diuji
- `typecheck`/`build` lulus; E2E **165 PASS / 0 FAIL** (backend tidak berubah).
- Halaman Hasil lama `/akademik/hasil` dihapus dari navigasi.

## [0.12.0] - 2026-12-02 - Impor Ruang, Ruang/Meja/Kursi Otomatis, Impor Peserta Lengkap

### Ditambahkan
- **Impor Ruang** di `/ruang`:
  - CSV/XLSX dengan kolom `Kode Ruang, Nama Ruang, Kapasitas, Lokasi, Status`.
  - Menerima ekspor Dapodik `Jenis Prasarana, Kode Ruang, Nama Ruang` (jenis diabaikan).
  - Pratinjau 10 baris + unduh template XLSX.
- **Generate peserta** punya opsi:
  - centang **Ruang samakan dengan Rombel siswa masing-masing**;
  - centang **Isi No. Meja/Kursi otomatis** dengan pilihan **No. Meja** atau **No. Kursi**.
  - No. Meja: 2 siswa per meja berurutan per kelas (`Meja-1`, `Meja-2`, …); siswa ganjil terakhir sendiri.
  - No. Kursi: 1 siswa per kursi (`Kursi-1`, `Kursi-2`, …).
- **Impor No. Peserta** diperluas menjadi:
  `NIPD,NoPeserta,Ruang,No.Meja/Kursi`
  - ruang boleh kode (`R.01`) atau nama ruang;
  - nomor peserta/ruang/meja-kursi boleh sebagian.
- RPC baru `assessment_apply_room_seats`.

### Diuji
- E2E: **165 PASS / 0 FAIL** (ruang dari Rombel, Kursi-1/Kursi-2, impor ruang+meja, renumber).
- Staging: Uji Coba LJO 1 diisi `Meja-1/Meja-2` otomatis; PSAS 1.286 peserta memakai format baru.

## [0.11.0] - 2026-12-02 - Periode Login, Nomor Peserta Baru, Uji Coba LJO

### Diubah
- **Filter Tahun Pelajaran/Semester dihapus** dari menu operasional:
  - Kegiatan Penilaian, Hasil Penilaian, dan Ekstrakurikuler kini mengikuti periode login.
  - Untuk pindah tahun pelajaran: logout lalu login ke periode tujuan.
  - Form kegiatan menampilkan periode aktif (read-only), bukan pemilih tahun.
- **Format nomor peserta baru** `YY-GGGG-KKK-T`:
  - `YY` tahun 2 digit, `GGGG` urutan semua peserta, `KKK` urutan kelas, `T` tingkat.
  - Contoh `26-0001-001-7`.
  - Generate peserta otomatis memakai format ini.
  - Tombol **Format Ulang Nomor** untuk kegiatan lama (ditolak jika sudah ada jawaban submitted).
  - Event PSAS staging (1.286 peserta) sudah diformat ulang.

### Ditambahkan
- **Uji Coba LJO 1**: kegiatan terpisah + mapel dummy `Uji Coba LJO 1` (`UJICOBA1`),
  20 soal/4 halaman, status aktif, 1.286 peserta. Siswa dapat mencoba alur LJO
  sebelum PSAS dimulai.

### Rencana (belum dipakai)
- Esai: satu textarea paragraf per mapel; penilaian manual guru; unduh Excel; impor nilai;
  opsi AI API key. Belum diaktifkan pada uji coba.

### Diuji
- `node scripts/test-e2e.mjs`: **161 PASS / 0 FAIL** (termasuk format nomor & renumber).
- Migrasi total **29**; fungsi public **88**; tabel **29**; policy **56**.

## [0.10.1] - 2026-12-02 - Guard Mapel PH/PTS Guru

### Diperbaiki
- Guru hanya dapat menambahkan **mapel yang diampu** pada jadwal PH/PTS kelasnya.
  Trigger `trg_assessment_subject_guard` menolak mapel lain; pilihan mapel di UI ikut difilter.
- Mencegah guru membuat jadwal yang hasilnya tidak dapat ia lihat sendiri.

### Diuji
- `node scripts/test-e2e.mjs`: **160 PASS / 0 FAIL**; typecheck/build lulus.
- Migrasi total **28**; fungsi public **87**.

## [0.10.0] - 2026-12-02 - LJO Fase D: Hasil Guru/Walas & PH/PTS Guru

### Ditambahkan
- **Halaman Hasil Penilaian** (`/akademik/hasil`):
  - Filter kegiatan, mapel, kelas, pencarian; rekap jumlah siswa, sudah kirim, rata-rata.
  - Tabel status per siswa/mapel: benar, nilai, maksimal, waktu kirim.
  - Copy/Excel/PDF/Print.
- **Akses hasil berjenjang**:
  - Admin/Operator/Kepala Sekolah: semua.
  - Guru: hanya mapel/kelas yang diampu (`assessment_results_rows` + RLS).
  - Walas: semua mapel kelasnya.
  - Siswa: hasil dirinya sendiri.
- **Guru membuat PH/PTS**:
  - Form Kegiatan Penilaian menyesuaikan peran: guru hanya PTS/PH, scope kelas terkunci,
    kelas dibatasi yang diampu.
  - Guru dapat menambah jadwal mapel, generate peserta, dan menghapus PH/PTS kelasnya.
  - Guru **tidak** dapat membuat PSAS/PSAT, kegiatan sekolah, atau PTS kelas lain.
- **RPC/helper baru**: `can_manage_assessment_event`, `assessment_results_rows`.

### Diuji
- `npm run typecheck` dan `npm run build`: LULUS.
- `node scripts/test-e2e.mjs`: **160 PASS / 0 FAIL** (bagian 12: guru buat PTS, jadwal,
  generate peserta, hasil guru/admin/siswa, tolak kegiatan sekolah/kelas lain).
- Smoke test browser guru: form hanya PTS/PH, scope terkunci, kelas 7.A/7.B.
- Migrasi total: **27**; tabel **29**; policy **56**; fungsi public **86**.

## [0.9.1] - 2026-12-02 - Perketat Akses LJO

### Diperbaiki
- **Guru tidak lagi melihat seluruh peserta/jawaban satu kegiatan.** RLS dan RPC
  `assessment_participant_cards` sekarang membatasi:
  - peserta/kartu: staf, siswa sendiri, walas kelasnya, atau guru kelas siswa;
  - jawaban: guru hanya pada **mapel yang diampu** di kelas siswa; walas semua mapel
    kelasnya;
  - susulan: hanya Admin, Walas siswa, atau guru yang mengajar siswa tersebut.
- Helper baru: `can_view_assessment_student`, `can_view_assessment_answer`.

### Diuji
- `node scripts/test-e2e.mjs`: **149 PASS / 0 FAIL** (tambahan: siswa hanya menerima
  1 kartu peserta, yaitu dirinya).
- Migrasi total: **26**; fungsi public **84**; tabel **29**; policy **56**.

## [0.9.0] - 2026-12-02 - LJO Fase C: Lembar Jawaban Online Siswa

### Ditambahkan
- **Menu LJO** (`/ljo`, siswa):
  - Daftar kegiatan/mapel yang diikuti + status (buka/tutup/selesai), nomor peserta,
    ruang, dan rekap nilai.
  - Kartu peserta digital: foto (signed URL), NIPD, NISN, nama, rombel, email belajar,
    L/P, TTL, agama, nomor peserta, ruang.
- **Pengerjaan**:
  - 40 soal dibagi halaman A–D (10 soal/halaman, dapat diatur Admin).
  - Pilihan A–D (jumlah pilihan dapat diatur).
  - Simpan draf, review + peringatan soal belum dijawab sebelum kirim.
  - Submit sekali; setelah submit jawaban **read-only** dan nilai langsung tampil.
  - Esai dan survey muncul jika Admin mengaktifkan/mengisi konfigurasinya.
- **Skor otomatis** di server:
  - Kunci delimiter (`A,B,C,D`) atau string (`ABCD`), tidak pernah dikirim ke siswa.
  - Skor = benar/jumlah soal × skor maksimal; tersimpan di `assessment_answers`.
- **Susulan**:
  - RPC `ljo_open_makeup` untuk Admin/Walas/Guru sesuai tugas.
  - Tombol **Susulan** di tab Peserta Kegiatan Penilaian; membuka satu mapel sampai
    batas waktu tertentu meski jadwal sudah lewat.
- **RPC baru**: `ljo_student_overview`, `ljo_get_paper`, `ljo_save_answers`, `ljo_submit`,
  `ljo_results`, `ljo_open_makeup`.

### Diuji
- `npm run typecheck` dan `npm run build`: LULUS.
- `node scripts/test-e2e.mjs`: **148 PASS / 0 FAIL** (bagian 11: overview, paper tanpa kunci,
  draf, submit 40 benar = 100, tolak submit kedua, read-only, rekap, susulan).
- Smoke test browser: login siswa → LJO → kerjakan → pilih jawaban → simpan draf →
  review + peringatan.
- Migrasi total: **25**; tabel **29**; policy **56**; fungsi public **82**.

### Catatan
- Fase D (halaman hasil Guru/Walas yang lengkap + pembuatan PH/PTS oleh guru) belum.
- Kunci jawaban tetap hanya di tabel admin-only; hasil siswa tidak menampilkan kunci.

## [0.8.0] - 2026-12-02 - LJO Fase B: Kegiatan Penilaian & Peserta

### Ditambahkan
- **Kegiatan Penilaian** (`/akademik/penilaian`, Admin/Operator):
  - Tabel `assessment_events` (PSAS/PSAT/PTS/PH/LAINNYA, cakupan sekolah/kelas).
  - Tabel `assessment_subjects` (jadwal mapel, jumlah soal, halaman, skor, esai, survey).
  - Tabel `assessment_answer_keys` terpisah dan **admin-only** agar kunci tidak terbaca
    siswa/guru sebelum submit.
  - Tabel `assessment_participants` (nomor peserta, ruang, kursi, kehadiran).
  - Tabel `assessment_answers` + `assessment_makeups` disiapkan untuk Fase C.
- **Alur admin**:
  - Buat/edit/hapus kegiatan, atur periode, kelas, tanggal, dan status.
  - Tambah/edit/hapus jadwal mapel: mapel, tingkat, tanggal/jam, jumlah soal per halaman,
    pilihan A–D, skor maks, kunci (delimiter/string), esai, skema survey.
  - Generate peserta otomatis (semua siswa atau satu kelas) + nomor peserta berurutan
    (mis. `PSAS-2627-0001`), ruang default dari ruang rombel.
  - Impor nomor peserta berdasarkan NIPD/NISN.
  - Atur ruang/kursi/kehadiran peserta langsung dari tabel.
  - **Kartu Peserta**: No, NIPD, Nama, Rombel, Email Belajar, NISN, L/P, TTL, Ruang,
    No-Peserta, Agama, Photo; tampil foto via signed URL dan cetak.
- **RLS & keamanan**:
  - Admin/Operator menulis; Kepala Sekolah membaca; siswa hanya peserta dirinya.
  - Guru/Walas dapat membaca kegiatan/peserta sesuai kelas/mapel yang menjadi tugasnya.
  - Kunci jawaban dipisah di tabel admin-only; siswa terverifikasi tidak dapat membacanya.

### Diuji
- `npm run typecheck` dan `npm run build`: LULUS.
- `node scripts/test-e2e.mjs`: **132 PASS / 0 FAIL** (bagian 10: event, jadwal, kunci,
  generate peserta, kartu, isolasi siswa, impor nomor, hapus).
- Migrasi total: **24**; tabel **29**; policy public **56**; fungsi public **76**.
- Smoke test browser: buat kegiatan, tambah jadwal, generate 6 peserta, buka kartu peserta.

### Catatan
- Fase C (lembar jawaban siswa, submit, skor, read-only, esai/survey, susulan) belum.
- Fase D (hasil Guru/Walas, PH/PTS oleh guru) belum.
- Data ruang staging masih kosong; nomor peserta hasil generate memakai prefix `PSAS-2627`.

## [0.7.0] - 2026-12-02 - Fase A: Ruang, Foto Profil, Monitoring Pengguna

### Ditambahkan
- **Data Ruang**:
  - Tabel `rooms` + kolom `classrooms.room_id`.
  - Halaman **Data Referensi → Ruang** (CRUD Admin/Operator, baca staf).
  - Rombel memiliki kolom **Ruang** + aksi **Ruang** untuk menautkan ruang.
  - Export Rombel menyertakan kolom Ruang.
- **Foto Profil Siswa**:
  - Tabel `student_photos` (`profile`, `photo7`, `photo8`, `photo9`, `lainnya`) +
    bucket privat `student-photos` (JPG/JPEG/PNG, maks 1 MB).
  - Folder: `<cohort>/photo-profil/<nisn-atau-nipd>.<ext>`; cohort dihitung dari tahun masuk
    (kelas 7 2026/2027 → `2627`, kelas 8 → `2526`, kelas 9 → `2425`).
  - Upload/ganti/hapus oleh **Walas kelas siswa atau Admin/Operator**; siswa/staf dapat melihat.
  - Foto otomatis terdeteksi bila file sudah ada di folder (probe `.jpg/.jpeg/.png`),
    tanpa harus upload ulang; tampilan memakai signed URL.
  - Klik nama siswa di **Peserta Didik** → modal foto profil.
- **Monitoring Pengguna**:
  - Tabel `user_presence` (heartbeat menu aktif) + `user_login_events`.
  - Layout mengirim heartbeat saat pindah menu dan tiap 60 detik; login/logout dicatat.
  - Halaman **Sistem → Monitoring Pengguna**: online/offline, menu aktif, login terakhir.
  - Admin/Operator/Kepsek melihat semua; Guru/Walas melihat siswa di kelas/mapelnya.
- **Koreksi tanggal** tahun pelajaran 2026/2027 (sempat `2027-07-01`) menjadi
  `2026-07-01` s/d `2027-06-30`; semester 20261/20262 disesuaikan.

### Diuji
- `npm run typecheck` dan `npm run build`: LULUS.
- `node scripts/test-e2e.mjs`: **120 PASS / 0 FAIL** (bagian 9: presence, monitoring,
  ruang, RLS guru, konteks foto, upload Storage, signed URL, hapus).
- Verifikasi staging: bucket `student-photos` ada; ruang/foto/monitoring berfungsi;
  cohort 7/8/9 = `2627`/`2526`/`2425`.
- Migrasi total: **23**; tabel **23**; policy public **45**; fungsi public **64**.

### Catatan
- Data ruang belum diisi otomatis; Admin menentukan nama/kapasitas ruang nyata.
- Foto disimpan privat; akses memakai signed URL (kedaluwarsa 1 jam).
- Rencana LJO (Kegiatan Penilaian, jadwal mapel, peserta, jawaban, hasil, esai/survey,
  susulan) sudah ditulis di MasterPlan sebagai Fase B–E, belum diimplementasikan.

## [0.6.4] - 2026-12-02 - Email Kelas, Filter/Sort/Export Pembelajaran & Mapel, Modal Resizable

### Diperbaiki
- **Email Belajar: “NIPD/NISN tidak ditemukan”** padahal siswa ada.
  Penyebab: halaman masih memakai `.limit(4000)`, yang tetap dipotong PostgREST ke
  **1.000 baris**. Sekarang memakai `fetchAllRows` (1.286 siswa + 1.283 email), sehingga
  NIPD di atas 1.000 dikenali dan email Adelia/rombongan akhir tampil.
- **Email Belajar** kini punya:
  - Kolom **Kelas** (dari `class_memberships`).
  - **Filter kelas** + Tanpa kelas.
  - **Sort Nama** dan **Kelas** (AZ/ZA).
  - **Copy / Excel / PDF / Print**.
- **Pembelajaran** (`/pembelajaran`): halaman khusus dengan **Filter Kelas/Mapel/Nama Guru**,
  **Sort Kelas/Mapel/Kode/Nama Guru**, dan **Copy/Excel/PDF/Print**.
- **Mata Pelajaran** (`/mapel`): **Sort Kode/Nama Mapel** + **Copy/Excel/PDF/Print**.
- **Rombel**:
  - Filter **Tahun Pelajaran dihapus**; diganti **Filter Tingkat** (7/8/9).
  - **Sort Rombel, Tingkat, Wali Kelas**.
  - **Copy/Excel/PDF/Print** (sudah ada) tetap tersedia.
- **Modal Box dapat di-resize** (drag sudut kanan bawah) seperti aplikasi Dapodik;
  tinggi/lebar mengikuti kebutuhan, maksimal 95vw/90vh.

### Diuji
- `npm run typecheck` dan `npm run build`: LULUS.
- E2E database: **109 PASS / 0 FAIL** (perubahan UI tidak mengubah skema).
- Smoke test browser:
  - Email Belajar menampilkan kolom/filter/sort/export.
  - Pembelajaran filter kelas/mapel/guru + sort + export.
  - Mapel sort + export.
  - Rombel hanya Filter Tingkat; sort Rombel/Tingkat/Wali.
  - Modal `resize: both`, `overflow: auto`, maxWidth 95vw/90vh.
- Total migrasi tetap **20** (perubahan ini frontend saja).

## [0.6.3] - 2026-12-02 - Daftar Akun, Peserta Didik, Rombel Guru, Email Longgar, Export

### Diperbaiki
- **Total Akun** tidak lagi berhenti di 1.000. `UsersPage` memakai `fetchAllRows`;
  total staging menjadi **1.333 akun** (2 SuperAdmin, 1 Operator, 44 Guru, 1.286 Siswa).
- **Peserta Didik** (`/siswa`) menjadi halaman khusus:
  - Kolom **Kelas** dari `class_memberships` (bukan dari catatan audit).
  - **Filter kelas** + opsi **Tanpa kelas**.
  - **Sort AZ/ZA** pada kolom **Nama** dan **Kelas** (ikon panah).
  - Pagination + **Copy / Excel / PDF / Print**.
  - Catatan audit “1.285 siswa … NISN dan Rombel kosong” dihapus.
- **Rombel untuk Guru/Wali Kelas**:
  - Hanya menampilkan kelas yang ada di `teaching_assignments` milik guru tersebut.
  - Akun guru staging (`guru`) terhubung ke “Guru Uji Coba” yang belum punya penugasan,
    sehingga daftar kosong; akun guru nyata akan menampilkan kelasnya.
  - Admin/Operator/Kepala Sekolah tetap melihat semua kelas.
- **Email Belajar lebih longgar**:
  - **2+ token nama cocok** → valid.
  - **1 token cocok** (nama tengah/inisial) → peringatan, tetap diimpor.
  - **0 token cocok** → ditolak (indikasi email milik siswa lain).
  - Nama file yang berbeda dengan data siswa → peringatan, bukan penolakan.
  - ADELIA INTAN MAULID / `adelia.intan670@smp.belajar.id` kini **valid** dan tersimpan.
- **Rombel & Peserta Didik** memiliki toolbar **Copy / Excel / PDF / Print**.
  PDF memakai dialog cetak browser (Save as PDF).

### Diuji
- `npm run typecheck` dan `npm run build`: LULUS.
- Verifikasi staging: users **1.333**, students **1.286**, class_memberships **1.285**,
  email belajar **1.283**; Adelia punya 1 email.
- Validasi SQL: Adelia `ok=true warning=false`; nama tengah `ok=true warning=true`;
  email tertukar `ok=false`.

### Catatan
- Export PDF/Print membuka jendela cetak browser.
- Data anggota rombel tetap berasal dari import “Anggota Rombel” terpisah, bukan dari data siswa.

## [0.6.2] - 2026-12-02 - Hotfix permission denied tabel baru

### Diperbaiki
- Error **`permission denied for table student_learning_emails`** pada halaman Email Belajar.
  Penyebab: tabel baru hanya memiliki grant `REFERENCES/TRIGGER/TRUNCATE` untuk role
  `authenticated`, bukan `SELECT/INSERT/UPDATE/DELETE`. RLS saja tidak cukup.
- Migrasi `20261202100000_grant_new_table_privileges.sql` memberi DML kepada `authenticated`
  dan `all` kepada `service_role` untuk:
  `student_learning_emails`, `extracurriculars`, `extracurricular_members`.
- Migrasi `20261202100100_default_privileges.sql` menetapkan **default privileges** agar tabel
  dan sequence baru berikutnya otomatis mendapat grant DML (RLS tetap penjaga baris).

### Diuji
- Login admin staging → `SELECT` ketiga tabel: OK.
- Uji `SELECT` + `DELETE` langsung pada `student_learning_emails` (jalur halaman): OK.
- Data email saat ini: **1.283 email** (2 email tertukar Sekar/Aruna sudah diperbaiki/diimpor);
  2 baris `-` + 1 akun dummy belum punya email.

## [0.6.1] - 2026-12-01 - Validasi & Import Email Belajar

### Ditambahkan
- Format import Email Belajar mengikuti file sekolah:
  **`No | NIPD | NAMA | KLS | EMAIL_BELAJAR`**.
- Validasi server-side `learning_email_check`:
  - Wajib domain **`@smp.belajar.id`**.
  - Nama pada file harus cocok dengan siswa pemilik NIPD/NISN.
  - Email harus cocok dengan nama siswa (nama depan wajib cocok; nama kedua menjadi
    **peringatan** bila berbeda karena typo).
  - Kosong / `-` / domain salah / email milik nama lain **dilewati** dan dilaporkan.
- Template import diperbarui ke format file sekolah.
- `fetchAllRows` untuk melewati batas 1.000 baris PostgREST:
  DataPage, generator siswa, dan halaman Email Belajar kini membaca seluruh 1.286 siswa.

### Diuji
- `npm run typecheck` dan `npm run build`: LULUS.
- `node scripts/test-e2e.mjs`: **109 PASS / 0 FAIL** (termasuk domain salah, email tertukar,
  nama file tidak cocok).
- Import file `EMAIL_BELAJAR.xlsx` ke staging:
  **1.281 email tersimpan**, 31 peringatan typo nama, **4 dilewati** (2 baris `-` dan
  2 email tertukar Sekar ↔ Aruna). 5 siswa belum punya email.

### Catatan
- Dua email tertukar (SEKAR KINANTI ISMAIL ↔ ARUNA PUTRI QAILA) sengaja **tidak diimpor**;
  perbaiki baris pada file lalu import ulang.
- Satu siswa tidak ada di file; dua siswa berisi `-`; semuanya belum memiliki email.

## [0.6.0] - 2026-12-01 - Tahap B: Email Belajar, Ekstrakurikuler, Generator Semua

### Ditambahkan
- **Generator akun massal**:
  - Tombol **Pilih semua hasil (N)** (bukan hanya halaman) dan tombol Kosongkan.
  - Opsi pagination **Semua** pada seluruh tabel/modal.
  - Generate massal berjalan otomatis per 50 akun (chunk) dengan progress bar;
    tetap satu klik, hasil agregat per akun, salin CSV.
- **Email Belajar siswa** (`/email-belajar`, menu Data Referensi):
  - Tabel `student_learning_emails` + RLS; email belajar sebagai **identitas login alternatif**.
  - Import XLSX/CSV (NIPD, NISN, Email Belajar) + unduh template; hasil per baris.
  - Trigger sinkronisasi ke `user_identities` saat email diimpor atau akun siswa dibuat,
    sehingga login memakai email belajar berfungsi tanpa mengubah email auth internal.
  - Login page menerima **Email Belajar** sebagai identifier.
- **Ekstrakurikuler** (`/kesiswaan/ekskul`, menu Kesiswaan):
  - Tabel `extracurriculars` + `extracurricular_members`, RLS: admin/operator atau Pembina
    ekskul dapat mengelola anggota; staf/pembina/siswa terkait dapat membaca.
  - Halaman mirip Rombel: daftar ekskul, kategori, **Pembina**, jumlah anggota; admin dapat
    tambah/edit/hapus ekskul dan memilih pembina.
  - Modal **Anggota Ekskul**: cari, pagination, tambah via NISN/NIPD, hapus anggota,
    hapus semua, **Copy** (format e-Rapor: No, Nama Siswa, NISN, Rombel, Hapus),
    **Excel**, dan **Import** anggota dari XLSX/CSV.
  - RPC: `ekskul_overview`, `ekskul_save`, `ekskul_delete`, `ekskul_members`,
    `ekskul_add_member`, `ekskul_remove_member`, `ekskul_clear_members`,
    `ekskul_import_members`, helper `is_ekskul_pembina`.
  - Staging diisi **9 ekskul** (Basket, Bulu Tangkis, Paduan Suara, Paskibra, PMR, Pramuka,
    Tari, Tenis Meja, Voli) dengan pembina yang cocok. **Basket memiliki 16 anggota** hasil
    import file `Daftar Anggota Rombel.xlsx`; ekskul lain siap diisi lewat Import.
- **Ubah Tampilan diperluas**:
  - Aksen baru: **Indigo**, **Teal** (total 7 warna).
  - Mode **Sistem** (mengikuti preferensi perangkat) selain Terang/Gelap.
  - Perbaikan cakupan mode gelap (permukaan, tabel, input, badge, hover).

### Diuji
- `npm run typecheck` dan `npm run build`: LULUS.
- `node scripts/test-e2e.mjs`: **106 PASS / 0 FAIL** (bagian 8: email belajar, import,
  login via email, ekskul + pembina + anggota + import + izin).
- Smoke test browser: halaman Email Belajar, Ekskul (buat ekskul + pembina, pagination “Semua”),
  generator “Pilih semua hasil”, tema.
- Staging: **15 migrasi**, **19 tabel**, **39 policy**, **51 fungsi**; 9 ekskul; 16 anggota
  Basket; 0 email belajar (siap diimpor).

### Catatan
- Fitur Pembina Ekskul lanjutan (jurnal mingguan, jurnal lain, laporan, absensi, perkembangan,
  deskripsi nilai e-Rapor) **dicatat di MasterPlan** sebagai backlog, belum diimplementasikan.
- Anggota ekskul dan email belajar sengaja belum diisi massal; Admin/Operator/Pembina dapat
  mengimpor melalui menu masing-masing.

## [0.5.0] - 2026-12-01 - Tahap B: Ubah Tampilan (Tema)

### Ditambahkan
- Halaman **Ubah Tampilan** (`/pengaturan/tampilan`) yang dapat diakses dari menu pengguna.
- **Warna aksen**: Hijau (default), Biru, Ungu, Merah, Abu — diterapkan melalui CSS variable
  `--brand-*` sehingga tombol, menu aktif, dan penanda status ikut berubah.
- **Ukuran teks**: Kecil (15px), Normal (16px), Besar (17px).
- **Kerapatan**: Nyaman / Padat (padding tabel, kartu, tombol).
- **Mode tampilan**: Terang / Gelap (versi awal; permukaan, teks, tabel, input, dan badge utama
  disesuaikan).
- Preferensi disimpan di `localStorage` (`sim.appearance.v1`), diterapkan sebelum React dimuat
  (inline script di `index.html`) agar tidak berkedip, dan dapat dikembalikan ke default.
- `ThemeContext` (`src/context/ThemeContext.tsx`) + `AppearancePage`.
- Konfigurasi Tailwind `brand` diubah memakai CSS variable; palet aksen di `src/index.css`.

### Diuji
- `npm run typecheck` dan `npm run build`: LULUS.
- Smoke test browser: halaman Ubah Tampilan tampil tanpa error; ganti aksen ke Biru dan mode
  Gelap → `data-accent="blue"`, `data-mode="dark"`, body `rgb(11,18,32)`; reset kembali ke
  Hijau/Terang.
- E2E database tetap **93 PASS / 0 FAIL** (tidak ada perubahan skema).

### Catatan
- Mode gelap masih **versi awal**; beberapa komponen pihak ketiga/tabel kompleks akan
  disempurnakan pada tahap berikutnya.
- Preferensi bersifat per perangkat/browser, bukan pengaturan sekolah.
- Data staging: **30 struktur rombel** (7.A–9.J, 2026/2027) dibuat agar halaman Rombel dapat
  dicoba; wali/anggota/pembelajaran belum diisi karena menunggu sumber resmi.

## [0.4.0] - 2026-12-01 - Tahap B: Periode Login, Generator Akun, Modal Rombel, Pagination

### Ditambahkan
- **Login**: pilihan Sekolah (read-only), Tahun Pelajaran, dan Semester. RPC
  `login_period_options()` dapat dipanggil anon (hanya data periode), pilihan disimpan di
  `localStorage`, dan periode kerja tampil di header.
- **Pengguna & Role**: tab **Administrator / Guru / Siswa**; klik nama membuka **modal Profil**;
  tombol **Generator** membuat akun massal guru/siswa dari NIP/NUPTK/NIPD/NISN dengan password
  batch acak (maks 50/batch, hasil per akun, salin CSV); pagination daftar akun & generator.
- **Menu pengguna**: Profil, **Ubah Tampilan** (halaman “Dalam Pengembangan”), Info Aplikasi,
  Keluar; halaman **Profil Saya** (`/profil`).
- **Rombel**:
  - Nama **Wali Kelas** dapat diklik → modal ganti wali (RPC `admin_set_homeroom`).
    Satu wali per kelas/semester; memakai `teaching_assignments.is_homeroom`; membuat penugasan
    “Wali Kelas” (JJM 0) bila guru belum mengajar di kelas tersebut.
  - Aksi **Anggota Rombel** → modal daftar anggota (cari, pagination, tambah via NIPD/keluarkan
    untuk admin).
  - Aksi **Pembelajaran** → modal daftar pembelajaran kelas (filter semester, pagination,
    mapel/kode/guru/JJM, badge wali).
- **Pagination** reusable diterapkan pada DataPage (Guru/Siswa/Mapel/dll), Akun, Rombel, dan
  modal anggota/pembelajaran/generator.
- Migrasi `20261201110000_accounts_periods_homeroom.sql`: `login_period_options`,
  `slugify_username`, `admin_set_homeroom`, `admin_generate_person_accounts`, dan penyiapan
  periode 2026/2027 + semester 20261/20262.

### Diubah
- `LoginPage`, `Layout`, `App` (rute `/profil` & `/pengaturan/tampilan`), `UsersPage`,
  `RombelPage`, `DataPage`, `main.tsx` (PeriodProvider).
- Komponen bersama: `Modal`, `Pagination`/`usePagination`, `PeriodContext`.

### Diuji
- `npm run typecheck` dan `npm run build`: LULUS.
- `node scripts/test-e2e.mjs`: **93 PASS / 0 FAIL** (bagian 7: periode anon, wali kelas &
  penolakan guru, generator siswa/guru + login + skip + pembersihan, batas 50/batch).
- Smoke test browser lokal: login (Sekolah/TP/Semester), dashboard periode, tab akun, modal
  profil, generator, ganti wali kelas (lalu dipulihkan), modal Anggota Rombel, modal
  Pembelajaran, pagination, menu Profil/Ubah Tampilan/Info Aplikasi.

### Catatan
- **Ubah Tampilan** sengaja WIP (rencana tema/aksen/ukuran teks).
- Generator **belum dijalankan massal di staging**; menunggu persetujuan pembuatan akun nyata
  massal (sesuai aturan proyek). Fitur sudah diuji dengan data dummy lokal.

## [0.3.0] - 2026-12-01 - Tahap B: Manajemen Akun Real (B-12)

### Ditambahkan
- Migrasi `20261201100000_account_management.sql`: fungsi **SECURITY DEFINER** untuk
  pengelolaan akun oleh SuperAdmin tanpa service role di browser:
  `admin_create_account`, `admin_update_account`, `admin_set_password`,
  `admin_set_account_active`, `admin_set_account_role`, `admin_delete_account`,
  `admin_link_account`, dan guard `require_superadmin`.
- Akun dapat ditautkan ke record guru/siswa; identitas turunan NIP/NIPD otomatis ditambahkan
  sebagai alternatif login.
- Audit log mencatat aksi `CREATE_USER`, `UPDATE_USER`, `RESET_PASSWORD`,
  `ACTIVATE_USER`, `DEACTIVATE_USER`, `CHANGE_ROLE`, `DELETE_USER`, `LINK_ACCOUNT`.
- `src/pages/systems/UsersPage.tsx`: halaman **Pengguna & Role** kini CRUD:
  tambah akun (Admin/Operator/Guru/Siswa), ubah nama, reset password, ubah role,
  aktif/nonaktif, hapus akun, dan pencarian guru/siswa untuk ditautkan.
- Migrasi `20261201100500_school_identity.sql`: identitas sekolah placeholder
  (`NPSN 00000000`) diganti menjadi **SMPN 2 Karawang Barat** (NPSN `20217931`).
- `scripts/provision-staging-accounts.mjs`: menyiapkan & memverifikasi akun
  Admin/Operator/Guru/Siswa di staging; kredensial hanya ditulis ke `.test-accounts.local`.
- Login demo (`Demo123!`) kini hanya tampil di pengembangan lokal atau bila
  `VITE_SHOW_DEMO_ACCOUNTS=true`; staging memakai akun nyata dari menu Pengguna & Role.

### Diubah
- `seed.sql`: sekolah demo menjadi SMPN 2 Karawang Barat (NPSN 20217931) dan
  menambahkan semester `20262` (Genap) selain `20261` (Ganjil).
- `scripts/create-test-users.mjs`: default sekolah menjadi SMPN 2 Karawang Barat.

### Diuji
- `npm run typecheck` dan `npm run build`: LULUS.
- `node scripts/test-e2e.mjs`: **75 PASS / 0 FAIL** (sebelumnya 58); bagian
  "6. Manajemen akun real per peran (B-12)" menguji create/login/duplikat,
  larangan role non-SuperAdmin, reset password, ubah role, aktif/nonaktif,
  larangan hapus diri, tautan guru/siswa, dan pembersihan akun uji.
- Staging: 2 migrasi diterapkan; sekolah `SMPN 2 Karawang Barat` (NPSN 20217931);
  login `admin`, `operator`, `guru`, `siswa` (plus `superadmin`) semuanya HTTP-valid
  dan `current_user_context` sesuai peran. Guru tertaut ke record teacher,
  siswa tertaut ke record student.

## [0.2.1] - 2026-12-01 - Tahap B: perbaikan query Rombel (B-01)

### Diperbaiki
- `src/pages/RombelPage.tsx` tidak lagi memilih kolom fiktif `homeroom_teacher_name`
  (kolom ini tidak ada di skema `classrooms`) yang menyebabkan daftar rombel gagal dimuat.
- Nama wali kelas kini diambil dari `teaching_assignments` (`is_homeroom = true`) -> `teachers.full_name`
  melalui helper `fetchHomerooms()` yang dijalankan saat halaman dimuat.
- Tabel daftar dan panel detail memakai peta `homerooms`; teks fallback diperbaiki ("Belum ditetapkan").

### Pengujian
- `npm run build`: LULUS.
- `node scripts/test-e2e.mjs`: 58 PASS / 0 FAIL (sebelumnya 55); +3 uji baru bagian "3b. Rombel & wali kelas".
- `.env` pengembangan direset ke Supabase lokal (`http://127.0.0.1:54321`); build deploy tetap memakai
  `.env.production.local` (Supabase online).

## [0.2.0] — 2026-12-01 — Tahap 2: Deployment Online (selesai)

### Ditambahkan
- Konfigurasi build staging/produksi memakai environment variable:
  `.env.production.local` (gitignored) berisi `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`
  (publishable), dan branding sekolah. Tidak ada key di source code.
- Build produksi terverifikasi mengarah ke `https://ivqytkymppcvhbnvexsj.supabase.co`
  (URL tertanam sekali di bundle; tidak ada service role/secret).
- `.gitignore` diperluas: `.env.*` (kecuali `.env.example`), `docs/hasil_dapodik.md`, `docs/riset/`.
- Sanitasi: `docs/hasil_dapodik.md` dan `docs/riset/` dikeluarkan dari indeks Git (file tetap di disk);
  nama guru pada `docs/AUDIT-KONSISTENSI-TAHAP1.md` disamarkan.
- Mekanisme akun uji aman: `scripts/create-test-users.mjs` (Auth Admin API, password acak,
  kredensial hanya di `.test-accounts.local` yang gitignored; data guru/siswa dummy).
- Konfigurasi hosting SPA: `vercel.json`, `netlify.toml`, `public/_redirects`; `public/robots.txt`
  staging (`Disallow: /`).
- `docs/TAHAP2-DEPLOYMENT.md`: prosedur deployment, verifikasi 16 tabel/29 policy, uji online,
  dan penanganan kredensial secara aman.

### Status / Kendala
- ✅ 10 migrasi diterapkan ke database online via `supabase db push` (service role).
- ✅ Verifikasi `security_overview()`: 16 tabel RLS aktif, 29 policy, 9 security_definer function.
- ✅ 4 akun uji (SuperAdmin, Operator, Guru, Siswa) dibuat via Auth Admin API.
- ✅ Login 4 peran diuji via Supabase Auth REST API — semua HTTP 200, access_token diterima.
- ✅ Push GitHub berhasil ke `smpn2karawangbarat/app.git` (commit `476f1d9`).
- ✅ Frontend di-deploy ke GitHub Pages: `https://smpn2karawangbarat.github.io/app/`.
- Status tahap: `STAGING / UJI COBA TERBATAS`; belum production penuh.

### Diverifikasi ulang (lokal)
- `node scripts/test-e2e.mjs`: **55 PASS / 0 FAIL**.
- `npm run build`: lulus.
- `npm run clone:prepare`: lulus (45 file, 0 token terlarang).

## [0.1.0] — 2026-12-01 — Tahap 1: Fondasi & Import Dapodik

### Ditambahkan

#### Audit & dokumentasi
- `docs/AUDIT-KONSISTENSI-TAHAP1.md`: verifikasi ulang sumber asli; mencatat 4 ketidaksesuaian
  (rombel 15→30, pembelajaran 173→349, mapel 11→13, data siswa "tidak ada"→1.285, NUPTK 34/36→0/36)
  beserta keputusan implementasi.
- `DATABASE_STATUS.md`, `PROJECT_STATUS.md`, `FEATURE_MATRIX.md`, `CHANGELOG.md`,
  `IMPORT_GUIDE.md`, `CLONE_GUIDE.md`, `README.md`, `docs/INSTALL.md`.

#### Aplikasi (React + TypeScript + Vite + Tailwind)
- Login username/NIP/NIPD/NISN tanpa Google; pemetaan ke email internal.
- Dashboard per peran (SuperAdmin, Operator, Kepala Sekolah, Guru, Wali Kelas, Siswa).
- Layout responsif: sidebar berkelompok + ikon, header, menu pengguna, footer status.
- Halaman data referensi baca-saja: Profil Sekolah, Tahun Pelajaran, Guru/PTK, Peserta Didik,
  Rombel & Anggota, Mata Pelajaran, Pembelajaran.
- Halaman sistem: Pengguna & Role, Audit Log, Keamanan & RLS.
- Halaman "Dalam Pengembangan" untuk modul yang belum tersedia.
- Guard rute berbasis role dan penanganan profil belum lengkap.

#### Import Dapodik
- Wizard 3 langkah: pilih entitas → unggah/petakan → hasil.
- Parser XLSX/XLS/CSV: deteksi header, multi-sheet, SHA-256, sanitasi nilai.
- Pemetaan kolom otomatis + manual; filter kolom sensitif.
- Validasi tipe (int, date, bool, gender), field wajib, duplikat dalam file.
- 8 entitas import: sekolah, tahun/semester, guru, siswa, rombel, anggota rombel, mapel, pembelajaran.
- Template XLSX per entitas dan mode "muat data dummy".
- Riwayat import, laporan issue, dan rollback 7 hari kalender dengan pemulihan before-image.
- Penolakan file sukses yang sama (SHA-256 + unique index parsial).

#### Database (Supabase/PostgreSQL)
- 10 migrasi: ekstensi/enum, referensi inti, struktur akademik, identitas/auth, import/audit,
  helper+RLS, RPC auth, mesin import, rollback, ringkasan keamanan.
- 16 tabel dengan UUID, foreign key, index, unique/partial index, trigger `updated_at`.
- RLS di 16/16 tabel (29 policy) + isolasi antar sekolah.
- Fungsi: `resolve_login_identifier`, `current_user_context`, `import_apply`,
  `import_rollback`, `security_overview`, dan helper akses.
- Seed demo: 1 sekolah fiktif, 3 rombel, 3 mapel, 3 guru, 6 siswa, 4 pembelajaran, 5 akun.

#### Kesiapan clone
- `scripts/prepare-clone.mjs`: menyalin instalasi bersih, mengecualikan data pribadi,
  dan memindai token terlarang.
- Perintah `npm run clone:prepare` dan `npm run clone:check`.
- Branding generik: judul "SIM Sekolah", nama sekolah dari `VITE_SCHOOL_NAME`,
  nama paket `sim-sekolah-webapp`, `.env.example` memakai sekolah demo `00000000`.

#### Pengujian
- `scripts/test-e2e.mjs`: **55 pemeriksaan** (auth, RLS per peran, 8 entitas import,
  duplikasi, rollback, import atomik, riwayat/audit, isolasi tenant).
- `npm run build` lulus (TypeScript + Vite).

### Diperbaiki
- `jsonb_set` pada backup import memakai path array (bukan string path).
- `min(uuid)` tidak tersedia di PostgreSQL → diganti `(array_agg(id))[1]`.
- Seed `auth.users` melengkapi kolom token GoTrue agar login tidak gagal ("Database error querying schema").
- Login baru bernavigasi setelah sesi + konteks profil siap (mencegah dashboard kosong/berkedip).
- Index idempotensi file hanya memblokir status sukses; file gagal/rollback boleh diimpor ulang.
- Label riwayat import dibedakan antara "baris" (sumber) dan "record" (dibuat).
- Branding login tidak lagi memuat nama sekolah percontohan.
- Seed dan metadata tidak lagi memuat identitas sekolah/guru sumber: deskripsi `index.html` dibuat generik,
  header migrasi memakai nama generik, dan guru contoh tanpa NUPTK dinamai fiktif (`Rina Kartika`).

### Keamanan
- Kolom sensitif (NIK, KK, NPWP, bank/rekening, keluarga, alamat detail, kontak pribadi,
  koordinat, KIP/KPS) tidak dipetakan dan tidak disimpan.
- `security_overview` hanya dapat dibaca staf sekolah.
- Import hanya untuk SuperAdmin/Operator; kepala sekolah dan guru ditolak.

### Diketahui / Ditunda
- Import data produksi belum dijalankan (menunggu file valid & persetujuan sekolah).
- File siswa belum memuat NISN dan rombel; butuh ekspor ulang + file "Anggota Rombel".
- Rollback 7 hari kalender belum disetujui resmi oleh sekolah.
- Audit log baru mencakup import/rollback, belum seluruh DML.
- Belum ada UI CRUD pengguna/data referensi.
- Bundle frontend >500 KB karena `xlsx`; code-splitting ditunda.
- Local Sync Agent, API langsung, aplikasi mobile, dan integrasi e-Rapor langsung berada di luar Tahap 1.
