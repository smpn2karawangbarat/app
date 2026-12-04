# RANCANGAN SISTEM PENGUMUMAN & NOTIFIKASI

**Status:** Desain (belum diimplementasikan)
**Ruang lingkup:** pengumuman sebelum/sesudah login, banner, menu, notifikasi
in-app, push notification, dan notifikasi otomatis dari sistem.

---

## 1. Tujuan

1. Admin/Operator dapat menyebarkan pengumuman sekolah.
2. Guru/Wali Kelas dapat mengumumkan ke kelas/mapel yang menjadi kewenangannya.
3. Pengumuman penting tampil sebelum login (halaman login) dan/atau setelah login.
4. Pengguna dapat menutup banner, membaca detail, dan menandai sudah dibaca.
5. Sistem dapat membuat notifikasi otomatis untuk kegiatan/penilaian.
6. Mendukung push notification (in-app dulu, web push menyusul).

## 2. Prinsip

- **Satu sumber data**: semua pengumuman tersimpan di tabel `announcements`;
  notifikasi per pengguna diturunkan ke `notifications`.
- **Audiens terukur**: pengumuman menargetkan sekolah, role, tingkat, kelas,
  mapel, atau pengguna tertentu.
- **Hak akses berjenjang**: Admin/Operator = semua; Kepala Sekolah = baca semua
  + boleh membuat pengumuman sekolah; Guru = kelas/mapel yang diampu; Walas =
  kelasnya; Siswa = baca.
- **Tidak spam**: banner dapat ditutup, notifikasi tidak diulang, penting/tidak
  penting dibedakan secara visual.
- **Aman**: RLS di semua tabel; pengumuman publik sebelum login hanya memuat
  kolom yang aman.

## 3. Level Kepentingan

| Level | Kode | Tampilan | Perilaku |
|---|---|---|---|
| Sangat Penting | `very_important` | Banner merah, ikon peringatan, pinned di atas | Muncul sebagai modal/acknowledge; tidak bisa ditutup sebelum dibaca |
| Penting | `important` | Banner kuning/oranye | Muncul di atas daftar; bisa ditutup setelah dibaca |
| Biasa | `normal` | Banner biru/info | Tampil di daftar; bisa ditutup |

Tambahan:
- `is_pinned` untuk menahan pengumuman di atas daftar.
- `require_ack` untuk mewajibkan tombol "Saya sudah membaca" (terutama
  `very_important`).

## 4. Audiens & Kewenangan

### 4.1 Jenis audiens

| Scope | Arti | Contoh |
|---|---|---|
| `all` | Seluruh pengguna sekolah | Pengumuman libur sekolah |
| `role` | Role tertentu | Khusus Guru |
| `grade` | Tingkat tertentu | Kelas 9 |
| `class` | Rombel tertentu | 7.A |
| `subject` | Mapel tertentu | Matematika |
| `user` | Pengguna tertentu | Guru tertentu |

Satu pengumuman boleh memiliki beberapa target (many-to-many) lewat
`announcement_targets`.

### 4.2 Kewenangan membuat

| Peran | Boleh membuat untuk |
|---|---|
| SuperAdmin / Operator | Semua scope |
| Kepala Sekolah | `all`, `role`, `grade` (sekolah) |
| Guru | `class`/`subject` yang diampu |
| Wali Kelas | `class` kelasnya |
| Siswa | Tidak boleh |

Validasi kewenangan dilakukan di RPC (bukan hanya UI).

## 5. Desain Database

### 5.1 `announcements`

| Kolom | Tipe | Keterangan |
|---|---|---|
| `id` | uuid PK | |
| `school_id` | uuid FK schools | |
| `title` | text | Judul singkat |
| `body` | text | Isi (markdown/teks) |
| `category` | text | `akademik`, `kegiatan`, `umum`, `darurat`, `sistem` |
| `importance` | text | `very_important` / `important` / `normal` |
| `scope` | text | `all` / `role` / `grade` / `class` / `subject` / `user` |
| `audience_role` | app_role | Untuk scope `role` |
| `grade_level` | smallint | Untuk scope `grade` |
| `is_public` | boolean | Tampil di halaman login (sebelum login) |
| `is_pinned` | boolean | Selalu di atas |
| `require_ack` | boolean | Wajib "sudah membaca" |
| `allow_dismiss` | boolean | Boleh ditutup |
| `publish_at` | timestamptz | Jadwal tayang |
| `expire_at` | timestamptz | Berhenti tayang |
| `is_active` | boolean | Aktif/nonaktif |
| `attachment_url` | text | Opsional (storage) |
| `link_url` | text | Tautan terkait (opsional) |
| `created_by` | uuid FK users | |
| `created_at` / `updated_at` | timestamptz | |

Index: `(school_id, is_active, publish_at, expire_at)`,
`(importance, is_pinned)`.

### 5.2 `announcement_targets`

Untuk audiens banyak (kelas/mapel/pengguna).

| Kolom | Tipe |
|---|---|
| `id` | uuid PK |
| `announcement_id` | uuid FK cascade |
| `classroom_id` | uuid FK classrooms (nullable) |
| `subject_id` | uuid FK subjects (nullable) |
| `user_id` | uuid FK users (nullable) |
| `role` | app_role (nullable) |
| `grade_level` | smallint (nullable) |

Unique gabungan sesuai jenis target.

### 5.3 `announcement_reads`

| Kolom | Tipe | Keterangan |
|---|---|---|
| `announcement_id` | uuid FK | |
| `user_id` | uuid FK | |
| `read_at` | timestamptz | Dibaca |
| `dismissed_at` | timestamptz | Banner ditutup |
| `acknowledged_at` | timestamptz | "Saya sudah membaca" |
| PK | `(announcement_id, user_id)` | |

### 5.4 `notifications`

Notifikasi per pengguna (termasuk dari sistem).

| Kolom | Tipe | Keterangan |
|---|---|---|
| `id` | uuid PK | |
| `school_id` | uuid FK | |
| `user_id` | uuid FK | Penerima |
| `announcement_id` | uuid FK nullable | Jika dari pengumuman |
| `type` | text | `announcement`, `assessment`, `result`, `system` |
| `importance` | text | Sama seperti pengumuman |
| `title` / `body` | text | Ringkasan |
| `link_path` | text | Tujuan klik (mis. `/akademik/penilaian`) |
| `is_read` | boolean | |
| `read_at` | timestamptz | |
| `created_at` | timestamptz | |

Index: `(user_id, is_read, created_at desc)`.

### 5.5 `notification_preferences` (opsional, fase lanjut)

| Kolom | Tipe |
|---|---|
| `user_id` | uuid PK |
| `in_app` | boolean default true |
| `web_push` | boolean default false |
| `email` | boolean default false |

### 5.6 RLS

- `announcements_select`: sekolah sama + audiens cocok + tayang + aktif.
  Staf lihat semua; guru/walas lihat yang relevan; siswa lihat yang relevan.
- `announcements_write`: Admin/Operator semua; Kepala Sekolah scope sekolah;
  Guru/Walas hanya scope yang diampu (validasi RPC + RLS).
- `announcement_targets_select`: mengikuti induk.
- `announcement_reads`: hanya `user_id = auth.uid()`.
- `notifications`: hanya `user_id = auth.uid()`.
- Pengumuman **sebelum login**: RPC `public_announcements()` SECURITY DEFINER,
  hanya mengembalikan `title`, `body`, `importance`, `category`, `publish_at`,
  `expire_at` untuk `is_public = true` dan tayang. Tidak membocorkan audiens.

## 6. Alur

### 6.1 Membuat pengumuman (Admin/Guru)

```
Composer
  -> pilih judul, isi, kategori, importance
  -> pilih audiens (all/role/grade/class/subject/user)
  -> atur publish_at & expire_at
  -> opsi: is_public, is_pinned, require_ack, allow_dismiss, lampiran
  -> simpan (RPC announcement_save)
     -> validasi kewenangan
     -> insert announcements + targets
     -> buat notifications untuk penerima (fan-out)
     -> audit log
```

### 6.2 Menampilkan

**Sebelum login**
- Halaman login memanggil `public_announcements()`.
- Tampil sebagai banner/carousel di atas form atau panel kiri.
- Hanya pengumuman `is_public` dan `importance >= important` (atau semua,
  diatur sekolah).

**Setelah login**
- Layout memanggil `my_active_announcements()` → banner di atas konten.
- Banner dapat ditutup (kecuali `require_ack` / `allow_dismiss=false`).
- Ikon lonceng di header: jumlah notifikasi belum dibaca.
- Menu **Pengumuman**: daftar, filter kategori/importance, detail, tandai
  dibaca, acknowledge.
- Halaman detail mencatat `read_at`; tombol "Saya sudah membaca" mencatat
  `acknowledged_at`.

### 6.3 Notifikasi otomatis (sistem)

| Pemicu | Penerima | Isi |
|---|---|---|
| Kegiatan penilaian dibuat/diaktifkan | Guru/Walas terkait, siswa kelas | "PSAS dimulai …" |
| Jadwal mapel 1 hari lagi | Siswa peserta | "Besok ujian Mapel X" |
| Hasil penilaian tersedia | Siswa/Walas/Guru | "Nilai Mapel X sudah keluar" |
| Pengumuman baru | Sesuai audiens | Judul + ringkasan |
| Akun dibuat/direset | Pengguna | Info akun |

Implementasi:
- Fase 1: trigger database pada tabel terkait membuat baris `notifications`.
- Fase 2: `pg_cron` untuk pengingat terjadwal (H-1 ujian, akhir periode).
- Hindari duplikasi dengan kunci unik `(user_id, type, link_path, tanggal)`.

### 6.4 Push notification

- **Fase 1 (in-app realtime)**: Supabase Realtime pada `notifications`
  (`user_id = auth.uid()`), badge dan toast.
- **Fase 2 (web push)**: service worker + Web Push (VAPID). Simpan subscription
  di `push_subscriptions` (user_id, endpoint, keys, user_agent, created_at).
- **Fase 3 (opsional)**: email/WhatsApp gateway.

## 7. Rancangan UI

### 7.1 Halaman Login
- Banner di atas form: judul, ringkasan, badge importance, tanggal.
- Tombol "Lihat semua" membuka modal daftar pengumuman publik.
- Tidak ada tombol tutup permanen untuk `very_important` (tetap bisa
  di-scroll); `normal/important` bisa ditutup.

### 7.2 Layout setelah login
- **Banner atas**: satu pengumuman terpenting yang belum ditutup; tombol
  "Tutup" (kecuali wajib baca) dan "Baca".
- **Lonceng notifikasi**: dropdown 10 terbaru + "Lihat semua".
- **Menu Pengumuman**: daftar kartu dengan filter kategori/importance/status
  baca; detail; tombol acknowledge.

### 7.3 Composer Admin/Guru
- Form 2 kolom: kiri isi, kanan audiens & jadwal.
- Pratinjau banner langsung.
- Pilih audiens bertingkat (Tingkat → Kelas/Mapel → Pengguna).
- Indikator perkiraan jumlah penerima.
- Tombol: Simpan Draf, Jadwalkan, Terbitkan.
- Daftar pengumuman: judul, audiens, importance, tayang, status, penerima,
  sudah dibaca (progress bar), aksi edit/hentikan.

### 7.4 Gaya visual
- `very_important`: merah (`red-600`), ikon `AlertTriangle`, pinned.
- `important`: amber (`amber-500`), ikon `BellRing`.
- `normal`: biru (`sky-500`), ikon `Info`.
- Tetap mengikuti warna aksen tema untuk elemen netral.

## 8. API/RPC (rencana)

| RPC | Fungsi |
|---|---|
| `announcement_save(p_id, p_payload)` | Buat/ubah pengumuman + target + fan-out |
| `announcement_publish(p_id)` | Terbitkan sekarang |
| `announcement_archive(p_id)` | Hentikan |
| `announcement_delete(p_id)` | Hapus (admin) |
| `announcements_list(p_filters)` | Daftar untuk admin/guru |
| `my_active_announcements()` | Banner setelah login |
| `public_announcements()` | Banner sebelum login (anon) |
| `announcement_mark_read(p_id)` | Tandai dibaca |
| `announcement_dismiss(p_id)` | Tutup banner |
| `announcement_acknowledge(p_id)` | "Saya sudah membaca" |
| `notifications_my(p_only_unread, p_limit)` | Daftar notifikasi |
| `notifications_mark_read(p_id/all)` | Tandai dibaca |
| `notification_audience_estimate(p_payload)` | Perkiraan penerima |

## 9. Fase Implementasi

| Fase | Isi |
|---|---|
| **N1** | Tabel `announcements`, `announcement_targets`, `announcement_reads`, `notifications`; RLS; RPC simpan/daftar/baca; banner setelah login + menu |
| **N2** | Banner sebelum login (`public_announcements`) + composer audiens lengkap |
| **N3** | Realtime in-app + lonceng notifikasi + toast |
| **N4** | Notifikasi otomatis (trigger kegiatan/ujian/hasil) + `pg_cron` pengingat |
| **N5** | Web push (service worker, VAPID, `push_subscriptions`) |
| **N6** | Laporan keterbacaan (berapa yang sudah baca/ack) + ekspor |

## 10. Catatan Keamanan & Etika

- Pengumuman publik tidak boleh memuat data pribadi siswa/guru.
- Fan-out notifikasi dibatasi (batch) agar tidak membebani database.
- Rate limit pembuatan pengumuman per guru.
- Audit setiap create/update/delete/publish.
- Hormati preferensi pengguna (bisa mematikan push, tetap melihat in-app).
- Untuk `very_important`, tetap sediakan jalur baca tanpa memaksa pop-up yang
  mengganggu (mis. banner sticky + acknowledge).
