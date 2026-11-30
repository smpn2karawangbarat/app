# DOKUMEN 3 â€” BLUEPRINT TEKNIS SINKRONISASI DATA

**Proyek:** Sistem Informasi dan Ekosistem Digitalisasi Sekolah SMPN 2 Karawang Barat
**Tahap:** 0 â€” Riset dan Audit Kebutuhan
**Status:** SEDANG DIKERJAKAN (rancangan, menunggu persetujuan)
**Versi:** 0.1

> Dokumen ini merancang **mekanisme** sinkronisasi. Detail API Dapodik/e-Rapor tetap menunggu Dokumen 1 & 2. Rancangan dibuat agar **tidak bergantung** pada asumsi endpoint.

---

## 1. PRINSIP DASAR

1. Database aplikasi sekolah adalah **database operasional tersendiri**, bukan salinan Dapodik.
2. Dapodik = sumber referensi awal; **bukan** penghapus histori.
3. UUID internal sebagai primary key; ID Dapodik hanya referensi pencocokan.
4. NISN/NIK/NIP **bukan** primary key.
5. Tidak menimpa database produksi saat pengujian; gunakan data dummy.
6. Setiap impor/sinkronisasi **dapat diaudit** dan **dapat dibatalkan**.
7. Jalur operasional utama tahap awal = **import file**.

---

## 2. DIAGRAM ARSITEKTUR (KONSEPTUAL)

```
                    +---------------------------+
                    |  Browser (React/TS)       |
                    |  Portal & Modul Sekolah   |
                    +------------+--------------+
                                 | HTTPS (JWT)
                                 v
                    +---------------------------+
                    |  Supabase (Backend)       |
                    |  Auth | Postgres | Storage|
                    |  Edge Functions           |
                    +------+-------------+------+
                           |             ^
        (opsional, bersyarat)             |  (hasil impor/sinkron)
                           v             |
                 +------------------+    |
                 | Local Sync Agent |----+
                 | (komputer sekolah)|  HTTPS keluar
                 +--------+---------+    (antrean + retry)
                          | LAN (baca)
                          v
                 +------------------+
                 | Server Dapodik   |  <-- HANYA jika Dokumen 1 mengizinkan
                 +------------------+

   Jalur utama (selalu aman):
   Operator ekspor XLSX/CSV dari Dapodik --> upload ke Portal --> Import
```

**Catatan:** kotak Local Sync Agent dan akses ke Server Dapodik **nonaktif** sampai kelayakan & izin terverifikasi.

---

## 3. TIGA JENIS DATA (PEMISAHAN WAJIB)

| Jenis | Contoh | Sumber | Boleh ditimpa sinkron? |
|---|---|---|---|
| Referensi Dapodik | sekolah, TP, semester, PTK, siswa, rombel, anggota, pembelajaran, mapel, ruang | Dapodik | Ya (dengan histori) |
| Operasional sekolah | presensi, jurnal, perangkat, bank soal, tugas, LMS, catatan wali | Aplikasi | **Tidak** |
| Hasil belajar | formatif, sumatif, tugas, ujian, rapor, deskripsi, riwayat | Aplikasi | **Tidak** |

---

## 4. ALUR 1 â€” IMPORT FILE (TAHAP 1, PRIORITAS)

```
Upload file -> Deteksi tipe & header -> Pratinjau (belum menulis)
   -> Mapping kolom -> Validasi format -> Deteksi duplikat -> Deteksi perubahan
   -> Pilihan: hanya tambah / perbarui / lewati
   -> BACKUP sebelum terapkan -> Terapkan dalam transaksi -> Laporan hasil
   -> Simpan riwayat impor (file hash, jumlah, status, operator)
```

Aturan:
- Jika ada kesalahan kritis (mis. kolom wajib hilang, duplikat kunci bisnis dalam file), **batalkan seluruh transaksi**.
- Impor selalu menghasilkan **laporan baris berhasil/gagal**.
- File asli disimpan di Storage (bukan di tabel) untuk audit.
- Tidak ada auto-overwrite database.

---

## 5. ALUR 2 â€” LOCAL SYNC AGENT (TAHAP 2, BERSYARAT)

Fungsi: baca data diizinkan dari jaringan lokal, kirim ke backend via HTTPS keluar.

```
Baca konfigurasi (secret) -> Panggil layanan lokal (jika diizinkan)
   -> Validasi skema respons -> Simpan di antrean lokal (SQLite)
   -> Kirim ke backend (HTTPS) -> Backend validasi & staging
   -> Dry-run -> Terapkan (transaksi) -> Log sinkronisasi
```

Ketentuan:
- Antrean & retry jika internet putus; idempoten (kunci: jenis + versi + hash).
- Token di **secret storage** OS/agen; tidak pernah di frontend.
- Tidak membuka port server Dapodik ke internet.
- **Nonaktif sampai Dokumen 1 selesai & izin ada.**

---

## 6. ALUR 3 â€” API LANGSUNG (TAHAP 3, BERSYARAT PENUH)

Hanya jika ada dokumentasi + izin: panggilan dilakukan di **backend/edge function** (bukan browser), token di server, selalu **dry-run** dulu, hasil disimpan sebagai **staging** sebelum diterapkan.

---

## 7. STRATEGI PENCOCOKAN IDENTITAS

Urutan pencocokan (berhenti pada yang pertama cocok dan unik):

| Entitas | Kunci bisnis berurutan | Catatan |
|---|---|---|
| Sekolah | NPSN | unik nasional |
| Tahun pelajaran | nama/rentang | mis. 2025/2026 |
| Semester | (tahun, semester) | 1/2 |
| PTK/Guru | ID Dapodik PTK -> NIP -> nama+TTL | NIP bisa kosong |
| Siswa | ID Dapodik siswa -> NISN -> NIS lokal | **jangan** nama saja |
| Rombel | (tahun, tingkat, paralel) | mis. VII.A 2025/2026 |
| Mapel | kode mapel Dapodik | |
| Pembelajaran | (rombel, mapel, guru, tahun) | |

Aturan:
- Jika **>1 kandidat** atau **0 kandidat** -> masuk **manual review**, bukan auto-merge.
- Perubahan nama/gelar **tidak** membuat entitas baru.
- Setiap entitas menyimpan `dapodik_id` (nullable, indexed) untuk penelusuran.

---

## 8. HISTORI DATA

- `academic_years`, `semesters` sebagai dimensi waktu.
- Relasi **berwaktu** (mis. `class_memberships` dengan tahun pelajaran; siswa naik kelas -> record baru, record lama tetap).
- Perubahan guru mengajar -> record pembelajaran baru per tahun; histori tetap.
- Tabel audit merekam siapa/kapan/perubahan (before/after ringkas).

---

## 9. VALIDASI

| Lapis | Contoh |
|---|---|
| Format | header wajib, tipe kolom, encoding |
| Domain | semester âˆˆ {1,2}, tingkat âˆˆ {7,8,9}, tanggal valid |
| Relasi | anggota rombel harus punya rombel & siswa valid |
| Bisnis | 1 siswa 1 rombel per tahun; NISN unik dalam sekolah |
| Integritas | tak ada FK menggantung setelah staging |

---

## 10. ERROR HANDLING

- Impor **all-or-nothing** untuk kesalahan kritis; parsial hanya untuk baris opsional yang ditandai.
- Setiap error diberi kode (mis. `E_DUP_NISN`, `E_MISSING_COL`, `E_FK_ORPHAN`) + baris + kolom.
- Laporan diunduh (CSV) tanpa data pribadi berlebih.
- Percobaan ulang aman (idempoten).

---

## 11. KEAMANAN

- RLS: guru hanya data penugasan; siswa hanya miliknya; wali kelas hanya kelasnya; admin sesuai kewenangan.
- Token/Key & AI key di server/secret; **bukan** frontend.
- Tidak ada koneksi browser langsung ke server Dapodik.
- Log riset/produksi **tidak** memuat NISN/NIK/nama lengkap.
- Akses impor dibatasi role operator; jejak audit wajib.

---

## 12. BACKUP & ROLLBACK

- Snapshot logis (tabel terdampak) sebelum menerapkan impor; simpan ke Storage.
- Impor dijalankan dalam satu transaksi; gagal -> rollback otomatis.
- Impor yang sudah diterapkan dapat **dibatalkan** dengan memulihkan snapshot (dalam jendela waktu tertentu).
- Backup terjadwal database (harian) + uji restore berkala.
- Larangan: menguji pada database produksi.

---

## 13. MAPPING DATA (KERANGKA)

Contoh baris mapping yang akan diisi setelah `hasil_dapodik.md` tersedia:

| Kolom file Dapodik | Tabel tujuan | Kolom | Transformasi | Wajib |
|---|---|---|---|---|
| NPSN | schools | npsn | trim | ya |
| Nama Sekolah | schools | name | trim | ya |
| Nama PTK | teachers | full_name | trim | ya |
| NIP | teachers | nip | normalisasi digit | tidak |
| NISN | students | nisn | normalisasi digit | tidak* |
| Nama Peserta Didik | students | full_name | trim | ya |
| Rombel | classrooms | name | parse tingkat+paralel | ya |

\* NISN opsional untuk pencocokan, bukan kunci primer.

---

## 14. KRITERIA SELESAI DOKUMEN INI

- [x] Diagram arsitektur
- [x] Alur import / sync / API
- [x] Strategi pencocokan identitas
- [x] Histori, validasi, error handling, keamanan, backup/rollback
- [ ] Mapping kolom final (menunggu `hasil_dapodik.md`)
- [ ] Konfirmasi izin API (menunggu Dokumen 1)

---

## 15. KEPUTUSAN YANG MENUNGGU PERSETUJUAN

1. Setuju menjadikan **import file** sebagai jalur operasional resmi tahap awal?
2. Jendela waktu **pembatalan impor** (mis. 24 jam / 7 hari)?
3. Siapa **operator** berwenang menjalankan impor?
4. Apakah Local Sync Agent akan dipertimbangkan (bersyarat) atau ditunda?
