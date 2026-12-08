# sLJO — Simple Lembar Jawaban Online

sLJO adalah versi ringan LJO untuk siswa: **tanpa login**, cukup membuka link
kegiatan, memilih nama/No. Peserta, lalu memindahkan jawaban dari kertas
(A/B/C/D). Data disimpan ke **database aplikasi utama (Supabase)**, sehingga
langsung sinkron dengan menu **LJO siswa** dan **Hasil Penilaian** guru.

Proyek lama **`D:\GitHub\ljo`** (Google Apps Script + Google Sheets) tetap
berjalan terpisah dan tidak diubah.

## 1. Alamat

```
https://smpn2karawangbarat.github.io/app/sljo/?event=<EVENT_ID>
```

Link juga bisa dibuka dari aplikasi utama:
**Kegiatan Penilaian → pilih kegiatan → Buka sLJO / Salin Link sLJO**.

## 2. Alur siswa

1. Buka link sLJO dari HP.
2. Pilih **Tingkat → Kelas**, atau cari nama.
3. Pilih nama sendiri (identitas = No. Peserta).
4. Pilih mapel yang sedang berjadwal → isi A/B/C/D.
5. Pilih perangkat HP yang digunakan.
6. **Kirim Jawaban** → nilai dan status remedial tampil bila kunci sudah ada.

Jawaban sementara disimpan otomatis (draft) ke Supabase dan bisa dilanjutkan
dari HP lain. Jika siswa sudah mengirim lewat aplikasi utama, sLJO menampilkan
status **Selesai**.

## 3. Sinkronisasi data

| Kejadian | Efek |
|---|---|
| sLJO simpan draft | `assessment_answers` status `draft` |
| sLJO kirim | status `submitted`, `correct_count`, `score`, `submitted_at` |
| Aplikasi utama membuka LJO | draft/status yang sama terlihat |
| Guru melihat Hasil/Rekap | jawaban sLJO langsung masuk |
| Kunci diperbarui di aplikasi | skor dihitung ulang oleh trigger yang sama |

Tidak ada tabel/sheet duplikat. sLJO **tidak** memakai Google Sheets.

## 4. Aturan & keamanan

- Tanpa login; **UUID event di URL** berlaku sebagai token akses.
- Tidak ada device lock — satu HP boleh dipakai bergantian.
- Mapel mengikuti jadwal `assessment_subjects.starts_at`/`ends_at`.
  Waktu selesai sudah termasuk toleransi 120 menit dari aplikasi; sLJO tidak
  menambah toleransi lagi.
- Hanya pilihan ganda. Mapel esai harus memakai LJO aplikasi.
- Kunci jawaban **tidak pernah** dikirim ke browser siswa.
- RPC `sljo_*` memakai `SECURITY DEFINER`, hanya menerima event + No. Peserta,
  dan tidak membuka tabel secara langsung.
- Draft memakai baris `assessment_answers` yang sama dengan aplikasi.

## 5. RPC backend

| RPC | Fungsi |
|---|---|
| `sljo_event(event_id)` | info kegiatan + daftar kelas |
| `sljo_participants(event_id, grade, class, query)` | daftar/cari peserta |
| `sljo_student(event_id, no_peserta)` | detail siswa + status mapel |
| `sljo_paper(event_id, no_peserta, subject_id)` | draft/lembar jawaban |
| `sljo_save(...)` | simpan draft |
| `sljo_submit(...)` | kirim + hitung nilai/remedial |

Migrasi: `supabase/migrations/20261208097000_sljo_public.sql`.

## 6. Batasan

- Tidak menampilkan teks soal (input dari kertas).
- Tidak ada halaman rekap guru di sLJO; rekap tetap di aplikasi utama.
- Nilai akan kosong sampai kunci jawaban lengkap; skor diisi otomatis saat
  kunci diperbarui di aplikasi.
- Multijawaban Bahasa Sunda (`A+B+C`, dll.) mengikuti aturan penilaian yang
  sama dengan aplikasi; perlu koreksi manual bila diperlukan.

## 7. Deploy

sLJO adalah file statis di `public/sljo/` dan ikut ter-build ke
`dist/sljo/` pada deploy GitHub Pages. Tidak ada server tambahan dan tidak
memakai kuota Apps Script.
