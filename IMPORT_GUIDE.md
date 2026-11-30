# IMPORT GUIDE — Import Dapodik (XLSX/CSV)

**Berlaku untuk:** Tahap 1
**Hak akses:** SuperAdmin dan Operator
**Status:** Mesin import sudah diuji end-to-end dengan data dummy. **Import produksi belum dijalankan.**

---

## 1. Prinsip Dasar

1. **Atomik** — satu file diproses dalam satu transaksi. Jika ada error kritis, tidak ada data yang tersimpan.
2. **Idempoten per file** — file dengan isi identik (SHA-256 sama) tidak dapat diimpor dua kali untuk entitas yang sama **setelah sukses**. File gagal atau sudah di-rollback boleh diimpor ulang.
3. **Tidak menyimpan data sensitif** — kolom sensitif tidak dipetakan dan tidak masuk database.
4. **Dapat diaudit** — setiap sesi tercatat di `dapodik_imports`, issue per baris di `import_issues`, dan aksi di `audit_logs`.
5. **Dapat dibatalkan** — rollback memulihkan before-image untuk record yang diperbarui dan menghapus record yang dibuat.

---

## 2. Urutan Import yang Disarankan

Ikuti urutan ini agar relasi sudah tersedia saat entitas anak diimpor:

| Urutan | Entitas | Prasyarat |
|---|---|---|
| 1 | Profil Sekolah | — |
| 2 | Tahun Pelajaran & Semester | Sekolah |
| 3 | Guru / PTK | Sekolah |
| 4 | Peserta Didik | Sekolah |
| 5 | Rombel | Tahun Pelajaran |
| 6 | Anggota Rombel | Siswa + Rombel |
| 7 | Mata Pelajaran | Sekolah |
| 8 | Pembelajaran | Semester + Rombel + Mapel + Guru |

> Pembelajaran dapat membuat mapel baru otomatis bila `subject_code` belum ada **dan** `subject_name` diisi.
> Guru juga dapat dibuat otomatis (status `needs_review`) bila belum ditemukan.

---

## 3. Format File

| Aspek | Ketentuan |
|---|---|
| Ekstensi | `.xlsx`, `.xls`, `.csv` |
| Baris header | Terdeteksi otomatis; boleh tidak di baris pertama |
| Multi-sheet | Didukung; sistem memilih sheet dengan kolom paling cocok, sheet lain dapat dipilih manual |
| Baris kosong | Dilewati |
| Nilai kosong | `NaN`, `null`, `undefined`, `-` dianggap kosong |
| Tanggal | `YYYY-MM-DD`, `DD/MM/YYYY`, atau serial Excel |
| Angka | Hanya bilangan bulat (desimal `.0` diterima) |
| Boolean | `true/false`, `1/0`, `ya/tidak`, `Induk/Non Induk` |
| Gender | `L/P`, `Laki-laki/Perempuan`, `M/F` |
| Encoding CSV | UTF-8 |

Template XLSX per entitas dapat diunduh langsung dari wizard (**Template XLSX**).

---

## 4. Entitas & Kolom

Kolom di bawah adalah **nama field internal**; wizard memetakan nama kolom file (termasuk alias seperti
`JK`, `NIPD`, `Nama Rombel`) ke field ini secara otomatis.

### 4.1 Profil Sekolah (`school`)

| Field | Wajib | Catatan |
|---|---|---|
| `npsn` | ✅ | Kunci sekolah; 8 digit |
| `name` | ✅ | Nama sekolah |
| `level`, `status` | — | Jenjang/status |
| `address`, `kelurahan`, `kecamatan`, `kabupaten`, `provinsi`, `kode_pos` | — | Alamat (bukan alamat rumah pribadi) |
| `phone`, `email` | — | Kontak sekolah |

### 4.2 Tahun Pelajaran & Semester (`academic_period`)

| Field | Wajib | Catatan |
|---|---|---|
| `academic_year_code` | ✅ | Contoh `2026/2027` |
| `academic_year_name`, `academic_year_start`, `academic_year_end` | — | — |
| `semester_code` | ✅ | Format Dapodik `20261` |
| `semester_no`, `semester_name`, `semester_start`, `semester_end` | — | — |
| `is_active` | — | Boolean |

Satu baris menghasilkan **dua record** (tahun pelajaran + semester) bila keduanya baru.
Karena itu `success_count` dapat lebih besar dari jumlah baris.

### 4.3 Guru / PTK (`teacher`)

| Field | Wajib | Catatan |
|---|---|---|
| `full_name` | ✅ | Nama lengkap |
| `nuptk` | — | Nullable; unik bila terisi |
| `nip` | — | Nullable; unik bila terisi |
| `gender` | — | L/P |
| `employment_type`, `ptk_type` | — | Kepegawaian/jenis PTK |
| `email` | — | Email sekolah |

Guru tanpa NUPTK tetap dibuat dan ditandai `needs_review`.

### 4.4 Peserta Didik (`student`)

| Field | Wajib | Catatan |
|---|---|---|
| `full_name` | ✅ | Nama siswa |
| `nisd` | ✅ | NIPD; kunci unik per sekolah |
| `nisn` | — | Nullable (kosong pada sumber audit) |
| `gender` | — | L/P |
| `birth_place`, `birth_date`, `religion` | — | — |

### 4.5 Rombel (`classroom`)

| Field | Wajib | Catatan |
|---|---|---|
| `academic_year_code` | ✅ | Harus sudah ada |
| `grade_level` | ✅ | 7/8/9 |
| `parallel` | ✅ | A–J |
| `name` | — | Default dapat dibentuk dari tingkat+paralel |
| `class_type`, `curriculum`, `student_count` | — | — |

Kunci unik: `(academic_year_id, grade_level, parallel)`.

### 4.6 Anggota Rombel (`class_membership`)

| Field | Wajib | Catatan |
|---|---|---|
| `student_nisd` | ✅ | NIPD siswa |
| `classroom_name` | ✅ | Nama rombel, mis. `7.A` |
| `academic_year_code` | ✅ | Tahun pelajaran rombel |
| `is_active` | — | Default perilaku aktif |

Satu siswa hanya boleh punya **satu rombel aktif per tahun** (partial unique index).

### 4.7 Mata Pelajaran (`subject`)

| Field | Wajib | Catatan |
|---|---|---|
| `code` | ✅ | Kode mapel Dapodik |
| `name` | — | Nama mapel |
| `curriculum` | — | — |

### 4.8 Pembelajaran (`teaching_assignment`)

| Field | Wajib | Catatan |
|---|---|---|
| `semester_code` | ✅ | Contoh `20261` |
| `classroom_name` | ✅ | Harus sudah ada |
| `subject_code` | ✅ | Boleh dibuat otomatis bila `subject_name` diisi |
| `teacher_nuptk` | — | Prioritas resolusi guru |
| `teacher_name` | — | Fallback resolusi; juga dipakai saat membuat guru baru |
| `teacher_gender` | — | Membantu resolusi nama |
| `employment_type` | — | Dipakai saat membuat guru baru |
| `subject_name` | — | Untuk membuat mapel baru |
| `is_homeroom` | — | Wali kelas; hanya satu per rombel/semester |
| `jjm`, `sk_number`, `sk_date`, `curriculum_status` | — | Atribut pembelajaran |

**Kunci unik:** `(semester_id, classroom_id, subject_id, teacher_id)`.

---

## 5. Resolusi Guru pada Pembelajaran

Urutan yang dipakai `import_apply`:

1. **NUPTK** — cocokkan `teachers.nuptk` dalam sekolah.
2. **Nama ternormalisasi + gender** — bila tepat **satu** guru cocok.
3. **Nama ternormalisasi** tanpa gender — bila tepat **satu** guru cocok.
4. **Buat guru baru** (`needs_review = true`) dari `teacher_name`, lalu catat issue `teacher_created`.
5. **Ambigu** (lebih dari satu kandidat) — baris **dilewati**, dicatat sebagai `review` (`teacher_ambiguous`).

Kolom `teacher_nuptk_raw` dan `teacher_name_raw` disimpan untuk audit.

---

## 6. Validasi & Laporan

| Tingkat | Perilaku |
|---|---|
| **Error** (merah) | Baris tidak siap; tombol impor diblokir |
| **Peringatan** (kuning) | Baris tetap diproses; nilai diabaikan/dinormalisasi |
| **Review** (ungu) | Data dibuat tetapi perlu verifikasi manual (mis. guru baru) |

Validasi yang dilakukan:
- Field wajib kosong.
- Angka/tanggal/boolean tidak valid.
- Duplikat **dalam file** (peringatan; tetap di-upsert).
- Duplikat **file sukses** (ditolak sebelum menulis).
- Kolom sensitif terdeteksi (diabaikan; ditampilkan sebagai peringatan).

Issues disimpan per baris di `import_issues` dan dapat dilihat pada Riwayat Import.

---

## 7. Kolom Sensitif yang Tidak Diimpor

Sistem memblokir pemetaan kolom berikut (berdasarkan nama header):

- NIK, No. KK, NPWP
- Bank, nomor rekening
- Nama ibu kandung, data keluarga/orang tua
- Alamat rumah detail, kontak pribadi
- Koordinat/geolokasi
- NUKS, detail KIP/KPS

Jika file memuat kolom tersebut, wizard memberi peringatan dan **tidak** memetakannya.
Skema database juga tidak memiliki kolom untuk data tersebut.

---

## 8. Status Import

| Status | Arti |
|---|---|
| `completed` | Semua baris berhasil tanpa review/skip |
| `completed_with_warnings` | Berhasil, ada review/skip/update |
| `failed` | Gagal kritis; transaksi dibatalkan |
| `rolled_back` | Sudah dibatalkan dan before-image dipulihkan |

Makna penghitung:
- `row_count` — jumlah baris sumber.
- `success_count` — record **dibuat** (bisa > baris untuk tahun/semester).
- `update_count` — record diperbarui.
- `skip_count` — baris dilewati (mis. guru ambigu).
- `error_count` — error tercatat.
- `review_count` — record perlu review.

---

## 9. Rollback

- Hanya untuk status `completed` / `completed_with_warnings`.
- Jendela **7 hari kalender** sejak import (`interval '7 days'`). Usulan kebijakan 7 hari kerja belum disetujui; perubahan memerlukan migrasi baru.
- Record yang **dibuat** dihapus; record yang **diperbarui** dipulihkan dari `before-image`.
- Rollback menghormati urutan foreign key (anak lebih dulu).
- Setelah rollback, file yang sama boleh diimpor ulang.
- Rollback hanya untuk SuperAdmin/Operator dan tercatat di audit log.

---

## 10. Data Dummy & Template

- **Muat Data Dummy** membuat file in-memory berisi data contoh sesuai entitas; tidak membaca file eksternal.
- Data dummy memakai sekolah/tahun/rombel demo yang sudah di-seed, sehingga relasi valid.
- Data dummy **bukan** data produksi dan tidak boleh dipakai sebagai data resmi.
- **Template XLSX** berisi header + satu baris contoh.

---

## 11. Prosedur Import Produksi (Setelah Disetujui)

> **Jangan** menjalankan langkah ini pada database produksi sampai semua prasyarat terpenuhi.

1. **Persetujuan** — kepala sekolah menyetujui cakupan data, kebijakan privasi, dan jendela rollback.
2. **Salinan** — uji pada salinan/staging Supabase, bukan produksi.
3. **File valid** — gunakan ekspor resmi; untuk siswa minimal memuat NIPD; NISN dan anggota rombel menyusul.
4. **Urutan** — ikuti Bagian 2.
5. **Pratinjau** — periksa jumlah baris, error, peringatan, dan kolom sensitif.
6. **Import** — jalankan per entitas, bukan sekaligus.
7. **Verifikasi** — bandingkan `success_count`/`update_count` dengan hitungan sumber.
8. **Review** — tangani guru `needs_review` dan baris `review`.
9. **Arsip** — simpan file asli + hash + laporan issue di luar aplikasi.
10. **Produksi** — ulangi hanya setelah staging bersih dan disetujui.

---

## 12. Troubleshooting

| Gejala | Penyebab umum | Solusi |
|---|---|---|
| `duplicate_file` | File sama sudah sukses diimpor | Gunakan file berbeda; rollback dulu bila perlu impor ulang |
| `IMPORT_CRITICAL:semester ... belum ada` | Semester belum diimpor | Import Tahun/Semester lebih dulu |
| `IMPORT_CRITICAL:rombel ... belum ada` | Rombel belum diimpor | Import Rombel lebih dulu |
| Banyak `teacher_ambiguous` | Nama guru duplikat | Lengkapi NUPTK atau perbaiki nama di file |
| Tombol impor nonaktif | Masih ada error / kolom wajib belum dipetakan | Perbaiki pemetaan/validasi |
| Login gagal setelah reset | Seed belum dijalankan | `npm run db:reset` |
| Rollback ditolak | Lewat 7 hari atau status bukan sukses | Rollback manual oleh DBA (di luar UI) |

---

## 13. Batasan Tahap 1

- Hanya XLSX/CSV; belum ada Local Sync Agent atau API Dapodik langsung.
- Belum ada import otomatis keanggotaan rombel dari `daftar_pd` (kolom rombel kosong pada sumber).
- Belum ada versi file fisik tersimpan; hanya hash dan before-image JSON.
- Belum ada penjadwalan import berkala.
- e-Rapor hanya via format ekspor/impor (Option A), bukan akses langsung.
