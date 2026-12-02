# ANALISIS BUTIR SOAL — Riset, Rumus, dan Rancangan

**Status:** diimplementasikan pada 2026-12-02 (LJO Fase D lanjutan).
**Ruang lingkup saat ini:** soal pilihan ganda yang sudah dikirim siswa.

---

## 1. Tujuan

Membantu guru/admin menilai kualitas setiap butir soal setelah ujian:

- Apakah soal terlalu mudah/sukar?
- Apakah soal membedakan siswa pandai dan kurang?
- Apakah soal mengukur hal yang sama dengan tes secara keseluruhan?
- Apakah pilihan pengecoh berfungsi?
- Apakah tes cukup reliabel?

Hasil analisis disimpan sebagai snapshot agar dapat dibandingkan antar pelaksanaan dan
menjadi fondasi integrasi **Bank Soal** pada pengembangan berikutnya.

---

## 2. Sumber Data

| Data | Tabel/Kolom |
|---|---|
| Jawaban siswa | `assessment_answers.answers` (JSON `{"1":"A","2":"B",...}`) |
| Status kirim | `assessment_answers.status = 'submitted'` |
| Skor total | `assessment_answers.correct_count` |
| Kunci | `assessment_answer_keys.answer_key` + `key_mode` |
| Jumlah soal/pilihan | `assessment_subjects.question_count`, `options_count` |
| Kelas siswa | `class_memberships` + `classrooms` |
| Peserta | `assessment_participants` |

Hanya jawaban **submitted** yang dihitung. Essay dan survey belum dianalisis.

---

## 3. Rumus dan Interpretasi

### 3.1 Tingkat Kesukaran (P)

Untuk soal dichotomous (benar=1, salah=0):

```
P = B / N
B = jumlah siswa yang menjawab benar
N = jumlah siswa yang mengirim jawaban
```

Kategori yang dipakai:

| P | Kategori |
|---|---|
| < 0,30 | Sukar |
| 0,30–0,70 | Sedang |
| > 0,70 | Mudah |

### 3.2 Daya Pembeda (D)

Menggunakan 27% kelompok atas dan 27% kelompok bawah berdasarkan skor total:

```
D = P_atas - P_bawah
P_atas = proporsi benar kelompok atas
P_bawah = proporsi benar kelompok bawah
g = max(1, round(0.27 × N))
```

| D | Kategori |
|---|---|
| ≥ 0,40 | Sangat baik |
| 0,30–0,39 | Baik |
| 0,20–0,29 | Cukup |
| < 0,20 | Kurang |

### 3.3 Validitas Butir

Korelasi **item–total terkoreksi** (corrected item-total correlation), agar skor butir
tidak ikut menggelembungkan skor total:

```
x = 1 jika benar, 0 jika salah
y = skor_total - x
r = (NΣxy - ΣxΣy) / √((NΣx² - (Σx)²)(NΣy² - (Σy)²))
```

Signifikansi memakai transformasi Fisher z:

```
z = atanh(r) × √(N - 3)
p = erfc(|z| / √2)
```

Butir dianggap **Valid** jika `r > 0` dan `p < 0,05`. Untuk N kecil, hasil perlu
ditafsirkan hati-hati.

### 3.4 Reliabilitas Tes

Menggunakan **KR-20** untuk soal dichotomous:

```
KR-20 = (k / (k - 1)) × (1 - Σ(pq) / SD_total²)
k = jumlah butir
p = tingkat kesukaran butir
q = 1 - p
SD_total² = varians skor total (sample variance)
```

Nilai mendekati 1 menunjukkan konsistensi internal tinggi. KR-20 tidak dihitung jika
varians skor total 0 atau jumlah butir ≤ 1.

### 3.5 Efektivitas Pengecoh (Distractor)

Untuk setiap pilihan non-kunci:

```
persentase = jumlah pemilih / N
efektif jika persentase ≥ 5%
```

Catatan: ambang 5% adalah kebijakan awal; dapat diubah menjadi 10% atau dikombinasikan
dengan analisis kelompok atas/bawah pada pengembangan berikutnya.

### 3.6 Laporan dan Rekap

Ringkasan per mapel/kelas:

- jumlah peserta submitted;
- jumlah butir;
- rata-rata dan simpangan baku skor total;
- reliabilitas KR-20;
- tabel butir: kunci, P, kategori P, D, kategori D, r, p-value, validitas,
  distribusi pilihan, efektivitas pengecoh, catatan/rekomendasi.

Rekomendasi otomatis:

- D < 0,20 → tinjau ulang soal/opsi;
- P < 0,30 → soal terlalu sukar;
- P > 0,90 → soal terlalu mudah;
- validitas tidak valid → validitas butir rendah;
- tidak ada pengecoh efektif → pengecoh perlu diperbaiki.

---

## 4. Desain Database

### 4.1 `assessment_analysis_runs`

Snapshot satu proses analisis.

| Kolom | Tipe | Keterangan |
|---|---|---|
| `id` | uuid PK | |
| `school_id` | uuid FK schools | |
| `event_id` | uuid FK assessment_events | |
| `assessment_subject_id` | uuid FK assessment_subjects | |
| `classroom_id` | uuid FK classrooms, nullable | null = gabungan kelas yang diizinkan |
| `n_students` | integer | peserta submitted |
| `n_items` | integer | jumlah butir |
| `mean_total` | numeric | rata-rata skor total |
| `sd_total` | numeric | simpangan baku |
| `reliability` | numeric | KR-20 |
| `method` | text | default `KR-20` |
| `computed_by` | uuid FK users | |
| `computed_at` | timestamptz | |
| `metadata` | jsonb | nama kelas, catatan |

Index: `(assessment_subject_id, computed_at desc)`, `(school_id, computed_at desc)`.

### 4.2 `assessment_item_stats`

Statistik per butir untuk satu run.

| Kolom | Tipe | Keterangan |
|---|---|---|
| `id` | uuid PK | |
| `analysis_id` | uuid FK analysis_runs cascade | |
| `item_no` | integer | nomor soal |
| `key_option` | text | kunci |
| `correct_count` | integer | jumlah benar |
| `p_value` | numeric | tingkat kesukaran |
| `p_category` | text | Sukar/Sedang/Mudah |
| `d_value` | numeric | daya pembeda |
| `d_category` | text | kategori D |
| `r_value` | numeric | korelasi butir–total |
| `r_pvalue` | numeric | p-value |
| `validity` | text | Valid/Tidak valid |
| `distractor_counts` | jsonb | `{"A":12,"B":3,...}` |
| `distractor_effective` | jsonb | `{"B":true,"C":false,...}` |
| `flag` | text | Baik/Perlu revisi |
| `recommendation` | text | catatan otomatis |
| `created_at` | timestamptz | |

Unique `(analysis_id, item_no)`.

### 4.3 RLS

- Baca: staf (Admin/Operator/Kepala Sekolah), Walas kelas, Guru kelas terkait.
- Tulis: hanya lewat RPC `SECURITY DEFINER`.
- Langsung ke tabel tidak boleh insert/update/delete.

### 4.4 RPC

`assessment_item_analysis(p_subject_id, p_classroom_id, p_save)`

- menghitung P, D, r, p-value, validitas, KR-20, pengecoh;
- hanya jawaban submitted yang boleh dilihat pemanggil;
- menyimpan snapshot ke dua tabel di atas jika `p_save = true`;
- mengembalikan JSON untuk UI.

`ljo_reset_answer(p_subject_id, p_student_id)`

- menghapus jawaban siswa agar bisa mengulang;
- hanya Admin, Walas siswa, atau Guru mapel/kelas terkait;
- tercatat di `audit_logs` sebagai `RESET_LJO_ANSWER`.

---

## 5. Rancangan Antarmuka

Tab **Analisis Soal** di halaman **Kegiatan Penilaian**:

- Filter **Mapel** dan **Kelas**.
- Ringkasan: peserta, butir, rata-rata, SD, reliabilitas KR-20.
- Tabel butir:
  - No
  - Kunci
  - P + kategori
  - D + kategori
  - r
  - p-value
  - Validitas
  - Distribusi pengecoh (A/B/C/D)
  - Catatan/rekomendasi
- Tombol **Copy, Excel, PDF, Print**.
- Setiap perhitungan disimpan sebagai snapshot (`assessment_analysis_runs`).

Pada tab **Hasil Penilaian**:

- ikon **hapus** per siswa/mapel;
- dialog peringatan bahwa nilai akan dihapus;
- siswa dapat mengulang jika jadwal masih buka atau susulan dibuka.

---

## 6. Keterbatasan Saat Ini

1. Hanya soal pilihan ganda; esai/survey belum dianalisis.
2. Validitas memakai korelasi butir–total terkoreksi dan pendekatan Fisher z.
3. Reliabilitas KR-20 untuk dichotomous; belum Cronbach alpha untuk skor politomus.
4. Efektivitas pengecoh memakai ambang 5% dan belum membandingkan kelompok atas/bawah.
5. Analisis memakai jawaban submitted saat ini; snapshot menyimpan hasil hitung, bukan
   salinan jawaban mentah.
6. Belum ada grafik/distribusi visual; masih tabel dan rekap ekspor.

---

## 7. Integrasi Bank Soal (rencana)

- Setiap butir nantinya punya identitas `question_id` di Bank Soal.
- Statistik butir dari `assessment_item_stats` dapat diakumulasikan lintas ujian:
  - rata-rata P, D, validitas, dan reliabilitas historis;
  - riwayat pemakaian soal;
  - rekomendasi soal yang perlu direvisi/dibuang.
- Bank Soal dapat menampilkan badge kualitas butir dan mencegah soal bermasalah dipakai ulang.
- Perlu migrasi tambahan untuk menghubungkan `assessment_item_stats` ke `questions`.
