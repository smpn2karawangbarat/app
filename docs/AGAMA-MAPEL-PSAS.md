# Mapel Pendidikan Agama Sesuai Agama Peserta (PSAS/PSAT)

## 1. Latar Belakang

Dalam e-Rapor SMP, mapel **Pendidikan Agama dan Budi Pekerti** diikuti sesuai agama
masing-masing peserta didik. Peserta didik non-Muslim **tidak boleh** mengerjakan
**Pendidikan Agama Islam dan Budi Pekerti (PAIDBP)**. Jika soal agama non-Muslim
tersedia, Admin menambahkan mapel agama yang sesuai ke Kegiatan Penilaian (PSAS/PSAT).

## 2. Daftar Mapel Pendidikan Agama

| Agama | Kode Dapodik | Nama Mapel |
|---|---|---|
| Islam | `100011070` | Pendidikan Agama Islam dan Budi Pekerti |
| Kristen | `100021070` | Pendidikan Agama Kristen dan Budi Pekerti |
| Katolik | `100031070` | Pendidikan Agama Katolik dan Budi Pekerti |
| Hindu | `100041070` | Pendidikan Agama Hindu dan Budi Pekerti |
| Buddha | `100051070` | Pendidikan Agama Buddha dan Budi Pekerti |
| Khonghucu | `100061070` | Pendidikan Agama Khonghucu dan Budi Pekerti |

> Kode singkat pada dokumen lama sering tertukar (mis. PAKDBP untuk Kristen dan
> Katolik). Sistem memakai **nama agama** pada kolom `subjects.religion`, bukan
> singkatan, agar tidak ambigu.

## 3. Desain Database

### 3.1 `subjects.religion`

Kolom baru `text` pada `public.subjects`:

- `null` / kosong → **mapel umum**, berlaku untuk semua siswa.
- terisi (mis. `Islam`, `Kristen`) → **mapel agama**, hanya untuk siswa dengan
  agama yang sama.

### 3.2 Normalisasi agama

`public.normalize_religion(text)` menyeragamkan penulisan dari Dapodik:

| Variasi | Hasil |
|---|---|
| islam, muslim | Islam |
| kristen, protestan, kristen protestan | Kristen |
| katolik, katholik, katolik roma | Katolik |
| buddha, budha, buda | Buddha |
| hindu | Hindu |
| konghucu, khonghucu, konghuchu, kong hu chu | Konghucu |

### 3.3 Kelayakan mapel

`public.subject_applies_to_student(subject_id, student_id)`:

```
mapel.religion kosong          -> true  (semua siswa)
normalize(student.religion)
  = mapel.religion             -> true
selain itu                     -> false
```

Agama siswa kosong/tidak dikenal **tidak** dianggap cocok dengan mapel agama mana
pun. Admin perlu melengkapi data agama siswa.

## 4. Logika di LJO

| Fungsi | Perilaku |
|---|---|
| `ljo_student_overview` | Hanya menampilkan mapel yang sesuai agama siswa. |
| `ljo_get_paper` | Menolak (`MAPEL_AGAMA_TIDAK_SESUAI`) jika mapel bukan agamanya. |
| `ljo_save_answers` | Menolak menyimpan draf ke mapel agama lain. |
| `ljo_submit` | Menolak submit ke mapel agama lain. |
| `assessment_results_rows` | Hasil per mapel hanya memuat siswa yang berhak. |
| `assessment_subjects_list` | Menyertakan `religion` untuk badge di UI Admin. |

Peserta kegiatan (`assessment_participants`) tetap bersifat **per kegiatan**, bukan
per mapel. Jadi satu siswa tetap punya nomor peserta dan kartu, tetapi hanya melihat
mapel agamanya.

## 5. Prosedur Admin (PSAS/PSAT)

1. **Pastikan data agama siswa benar** di menu Peserta Didik / hasil import Dapodik.
2. Buka **Kegiatan Penilaian** → pilih kegiatan PSAS/PSAT.
3. Tab **Jadwal Mapel** → **Tambah Jadwal Mapel**.
4. Tambahkan **PAIDBP** untuk siswa Muslim:
   - pilih mapel `Pendidikan Agama Islam dan Budi Pekerti`,
   - isi waktu, jumlah soal, kunci jawaban.
5. Tambahkan mapel agama untuk siswa non-Muslim yang ada di sekolah, misalnya
   **PAKDBP (Kristen)** atau **PABDBP (Buddha)**:
   - pilih mapel agamanya,
   - isi waktu, jumlah soal, dan kunci jawaban.
6. Ulangi untuk setiap agama yang memiliki peserta dan soalnya tersedia.
7. Mapel agama yang **tidak** dijadwalkan otomatis tidak muncul untuk siswa agama
   tersebut (mereka tidak mendapat soal agama).
8. Bagikan kartu peserta seperti biasa; kartu tetap memuat semua peserta.

### Contoh

Kelas 7.A berisi 30 siswa: 27 Islam, 3 Kristen.

- Jadwalkan **PAIDBP** → hanya 27 siswa Islam yang melihat soal.
- Jadwalkan **PAKDBP** → hanya 3 siswa Kristen yang melihat soal.
- Jika PAKDBP belum dijadwalkan, 3 siswa Kristen tidak melihat mapel agama apa pun
  sampai Admin menambahkannya.

## 6. Tampilan

- Tab **Jadwal Mapel** menampilkan badge agama di samping nama mapel.
- Saat memilih mapel agama di form, muncul keterangan:
  *"Mapel agama X: hanya siswa beragama X yang akan melihat soal ini."*
- Tab **Hasil Penilaian** menampilkan badge agama pada kolom mapel dan hanya
  memuat siswa yang berhak.
- Halaman **LJO siswa** otomatis menyembunyikan mapel agama lain.

## 7. Catatan & Batasan

- Mapel agama non-Muslim dibuat otomatis saat migrasi untuk sekolah yang sudah ada,
  dan disertakan pada `seed.sql` untuk instalasi baru.
- Jika sekolah menambah mapel agama baru, pastikan kolom `religion` diisi.
- Siswa dengan agama kosong tidak akan melihat mapel agama mana pun; lengkapi datanya.
- Perilaku ini berlaku untuk semua jenis kegiatan (PSAS, PSAT, PTS, PH, Lainnya).
- Soal dan kunci tetap disimpan per mapel; tidak ada pencampuran kunci antar agama.
