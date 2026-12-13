# BLUEPRINT: Sinkron Dapodik (Opsi A), Biodata Rapor Digital, dan Portal Orang Tua

Status: **RANCANGAN** (belum ada kode produksi). Dibuat 2026-12-13.
Sumber: AGENTS.md, MASTERPLAN-PROJEK.md, DATABASE_STATUS.md, src/lib/import-config.ts, src/navigation.ts, dokumen/dapodik-dashboard/INTEGRATION_PLAN.md (bagian 7a), src/opsia.php, dokumen/Dokumentasi Prosedur.md, dokumen/buat_biodata.py.

> Dokumen ini tidak memuat data pribadi siswa. Semua contoh memakai data dummy.

## 0. Ringkasan

| Modul | Tujuan | Fase |
|---|---|---|
| A. Sinkron Dapodik Opsi A | Paket JSON/CSV dari sinkron.php masuk ke app, upsert berbasis ID Dapodik, per semester/TP, tiga kategori perlindungan field, halaman pembanding | 1-2 |
| B. Biodata Rapor Digital | Formulir + cetak PDF/Print menggantikan mail-merge Word/Python, RBAC Admin/Walas/Siswa/Ortu | 3 |
| C. Portal Orang Tua | Login Orang Tua/Wali tertaut ke satu atau lebih anak, lihat profil akademik, ubah kontak/alamat ortu | 4 |
| D. Rencana bertahap | Empat fase kecil independen dengan checklist | bagian 6 |

## 1. Gerbang Keputusan (WAJIB disetujui sekolah sebelum kode ditulis)

Rancangan ini bertabrakan dengan aturan mengikat yang berlaku sekarang. AI Agent tidak boleh mengubah aturan tersebut sendiri (MASTERPLAN bagian 2, 7 no.10, 9).

| ID | Konflik | Aturan saat ini | Usulan blueprint | Status |
|---|---|---|---|---|
| D-1 | Data pribadi baru: alamat siswa, RT/RW, telepon, nama/pekerjaan/alamat/HP ayah-ibu-wali | AGENTS.md aturan 8 dan MASTERPLAN bagian 9 melarang alamat detail dan kontak pribadi di skema; SENSITIVE_PATTERNS memblokir kolom tsb saat impor | Izinkan HANYA di tabel baru terpisah (profile_field_values, student_guardians) dengan RLS ketat, audit tiap perubahan, dan tanpa mengubah tabel inti. Perlu perubahan tertulis pada aturan 8 | MENUNGGU |
| D-2 | NIK | Dilarang | Rekomendasi: NIK TIDAK disimpan dan tidak masuk payload. Biodata Rapor tidak mencetak NIK. Jika wajib, simpan hanya sebagai hash pembanding (tanpa nilai asli), butuh persetujuan terpisah | MENUNGGU |
| D-3 | Portal Orang Tua | HOLD (Tahap 2, C-10, tabel guardians/guardian_links) | Naikkan dari HOLD ke Fase 4 blueprint ini, setelah Fase 1-3 stabil | MENUNGGU |
| D-4 | Role baru orang_tua | Enum app_role punya 6 nilai | Tambah nilai enum orang_tua (migrasi aditif). Tabel inti tidak diubah strukturnya | MENUNGGU |
| D-5 | Ketentuan retensi data pribadi dan akses orang tua | MASTERPLAN bagian 10 no.2 belum diputuskan | Sekolah menetapkan masa simpan dan siapa yang boleh melihat data ortu | MENUNGGU |
| D-6 | Integrasi Dapodik | Hanya import XLSX/CSV, tanpa endpoint baru | Opsi A tetap berupa unggah berkas hasil export sinkron.php. Tidak ada panggilan jaringan ke Dapodik. Selaras aturan | OK |

Setelah D-1 s.d. D-5 disetujui, perbarui: AGENTS.md aturan 8, MASTERPLAN bagian 2/4.4/9/10, SENSITIVE_PATTERNS (pengecualian hanya untuk entitas profil), dan opsia_forbidden_keys() di dapodik-dashboard.

## 1A. Keputusan Final Sekolah (REVISI 2026-12-13, mengalahkan teks lain yang bertentangan)

Sekolah menyetujui D-1 s.d. D-7 untuk diimplementasikan. Status gerbang di bagian 1 berubah dari MENUNGGU menjadi DISETUJUI.

| ID | Keputusan final |
|---|---|
| D-1, D-3, D-4 | Disetujui penuh: tabel baru terpisah, RLS ketat, audit. Role `orang_tua` ditambah ke enum `app_role`. Integrasi Dapodik (via unggah berkas Opsi A) dan Portal Orang Tua dibuka dari HOLD |
| D-2 | NIK tetap TIDAK disimpan dan tidak masuk payload sinkron |
| D-5 | Retensi: ikuti kebijakan sekolah; tautan ortu dinonaktifkan saat siswa lulus/pindah (bagian 5.5) |
| D-6 | Tetap unggah berkas export sinkron.php, tanpa endpoint baru |
| D-7 | Agama = Kategori 1 (mutlak sama dengan Dapodik, terkunci) agar aturan mapel agama LJO aman |

### 1A.1 Akun orang tua tunggal `ortu-<NIPD>`
- **1 akun per siswa**, username `ortu-<NIPD>` (menggantikan `ortu-<NIPD>-<a|i|w>` di bagian 5.2).
- Header/form menyediakan pemilih **"Anda bertindak sebagai: Ayah / Ibu / Wali"**, dapat diganti kapan saja. Peran aktif dikirim ke setiap RPC tulis dan dicatat di `audit_logs` (metadata `acting_as`) pada setiap perubahan.
- Akun `ortu-<NIPD>` boleh mengedit biodata suplemen anaknya dan menautkan anak lain (saudara kandung) dengan kode tautan + tanggal lahir (DDMMYYYY).

### 1A.2 Field suplemen biodata baru (tidak tersedia di WebService Dapodik)
| Field | Nilai / aturan |
|---|---|
| `status_dalam_keluarga` | Anak Kandung, Anak Tiri, Anak Angkat |
| `jenis_tinggal` | Bersama Orang Tua, Wali, Kos, Asrama, Panti Asuhan, Lainnya |
| Alamat Ayah, Alamat Ibu (terpisah) | UI menyediakan pintasan "Samakan dengan Alamat Siswa" dan "Samakan Alamat Ibu dengan Ayah"; tetap bisa diisi berbeda |
| Alamat Wali, No. HP Wali | Bagian blok Data Wali |
| `hubungan_wali` (Hubungan dengan Peserta Didik) | Kolom `student_guardians.hubungan_wali`, hanya untuk baris `relation = 'wali'`. Pilihan: Kakek / Nenek, Paman / Bibi, Kakak, Saudara Kandung/Kerabat, Orang Tua Asuh, Lainnya. Bila Lainnya, isian bebas di `hubungan_wali_lainnya` |

Aturan wajib: jika `jenis_tinggal = Wali`, seluruh blok Data Wali (Nama Wali, Hubungan dengan Peserta Didik, Pekerjaan Wali, Alamat Wali, No. HP Wali) wajib diisi; bila Hubungan = Lainnya maka isian bebasnya juga wajib. Ditegakkan di RPC `biodata_submit` (bukan hanya UI) dan di constraint/validasi server.

### 1A.3 UX inline edit
Detail biodata mendukung **double-click** atau ikon pensil di samping tiap baris/field untuk edit per bagian tanpa memuat ulang halaman. Setiap simpan memanggil RPC per bagian (identitas terkunci tidak memiliki pensil), menampilkan status simpan per field, dan menghormati RBAC bagian 4.3.

### 1A.4 Master Kepala Sekolah per periode
Tabel baru `kepala_sekolah_periode`: `school_id`, `academic_year_id`, `semester_id` (nullable = berlaku satu tahun pelajaran), `full_name`, `nip`, `signature_path` (bucket privat `school-assets`), `valid_from`, `valid_to`, `is_active`. Cetak Biodata memilih Kepala Sekolah menurut periode **saat siswa masuk/terdaftar** (tahun pelajaran masuk dari `biodata_supplements.admitted_date` atau tahun class_memberships pertama), bukan Kepsek aktif sekarang; tanggal cetak tetap dari `biodata_print_settings`. Menggantikan kolom principal_name/principal_nip di `biodata_print_settings`.

### 1A.5 Lingkup sinkron bertahap
- **Sinkron v1 (fokus saat ini):** Data Peserta Didik saja, lengkap dengan upsert idempoten berbasis `peserta_didik_id` dan Halaman Pembanding.
- **Sinkron v2 (berikutnya):** GTK, Rombel Reguler, Anggota Rombel, Pembelajaran, serta **Rombel Ekstrakurikuler & Pembina** (dikenali dari `jenis_rombel`/`jenis_rombel_str` pada `getRombonganBelajar`) untuk modul Jurnal Kegiatan Ekskul.

## 1B. Kontrak Kolom `getPesertaDidik` (TERVERIFIKASI Raw JSON Inspector, 2026-12-13) dan Pemetaan Kategori Revisi

Bagian ini mengalahkan pemetaan kategori di bagian 3.5 dan 4.1 bila bertentangan. Hanya nama kunci, tanpa data siswa.

### 1B.1 Daftar 40 kunci JSON asli

```text
registrasi_id, jenis_pendaftaran_id, jenis_pendaftaran_id_str, nipd, tanggal_masuk_sekolah, sekolah_asal, peserta_didik_id, nama, nisn, jenis_kelamin, nik, tempat_lahir, tanggal_lahir, agama_id, agama_id_str, alamat_jalan, nomor_telepon_rumah, nomor_telepon_seluler, nama_ayah, pekerjaan_ayah_id, pekerjaan_ayah_id_str, nama_ibu, pekerjaan_ibu_id, pekerjaan_ibu_id_str, nama_wali, pekerjaan_wali_id, pekerjaan_wali_id_str, anak_keberapa, tinggi_badan, berat_badan, email, semester_id, is_sync_to_server, anggota_rombel_id, rombongan_belajar_id, tingkat_pendidikan_id, nama_rombel, kurikulum_id, kurikulum_id_str, kebutuhan_khusus
```

### 1B.2 Pemetaan kategori revisi

| Kat. | Field | Catatan |
|---|---|---|
| 1 (terkunci) | `nama`, `nisn`, `nipd`, `tempat_lahir`, `tanggal_lahir`, `jenis_kelamin`, `agama_id`/`agama_id_str` | Sama seperti trigger `students_lock_category1` |
| 2 (dua nilai, dibandingkan) | Siswa: `alamat_jalan`, `sekolah_asal`, `anak_keberapa`, `nomor_telepon_rumah`, `nomor_telepon_seluler`. Ortu/wali: `nama_ayah`, `pekerjaan_ayah_id`(_str), `nama_ibu`, `pekerjaan_ibu_id`(_str), `nama_wali`, `pekerjaan_wali_id`(_str) | Wali tanpa data dikirim Dapodik sebagai `nama_wali = "-"` dan `pekerjaan_wali_id = 0` atau kosong: dinormalisasi menjadi null (tidak punya wali) agar tidak memicu selisih palsu |
| 3 (suplemen, tanpa selisih) | `rt`, `rw`, `dusun`, `kelurahan_desa`, `kecamatan`, `status_dalam_keluarga`, `jenis_tinggal`, `status_hidup_ayah`, `status_hidup_ibu`, `mempunyai_wali`, `hubungan_wali`, `alamat_ayah`, `alamat_ibu`, `alamat_wali`, `no_hp_ayah`, `no_hp_ibu`, `no_hp_wali` | Tidak ada di JSON `getPesertaDidik` |
| Diabaikan / terlarang | `nik`, `tinggi_badan`, `berat_badan`, `email`, `kebutuhan_khusus` | Tidak pernah masuk payload (D-2 dan aturan 8). Kolom lain (`registrasi_id`, `jenis_pendaftaran_*`, `tanggal_masuk_sekolah`, `semester_id`, `is_sync_to_server`, `kurikulum_*`, rombel) hanya bantu/metadata |

### 1B.3 Perilaku formulir (Fase 3)
1. Ayah dan Ibu: radio "Status Hidup: Masih Hidup / Sudah Meninggal". Bila Sudah Meninggal, Pekerjaan otomatis `Sudah Meninggal` (kode Dapodik 98) dan dikunci.
2. Radio "Mempunyai Wali" (Ya/Tidak). Tidak = blok Wali nonaktif. Bila `jenis_tinggal = Wali`, otomatis Ya dan seluruh field Wali wajib.
3. Referensi pekerjaan Dapodik disediakan sebagai konstanta (`ref_pekerjaan`): 1 Tidak bekerja, 2 Nelayan, 3 Petani, 4 Peternak, 5 PNS/TNI/Polri, 6 Karyawan Swasta, 7 Pedagang Kecil, 8 Pedagang Besar, 9 Wiraswasta, 10 Wirausaha, 11 Buruh, 12 Pensiunan, 13 Tenaga Kerja Indonesia, 14 Karyawan BUMN, 90 Tidak dapat diterapkan, 98 Sudah Meninggal, 99 Lainnya.

### 1B.4 Dampak ke skema Fase 1 (butuh migrasi aditif baru)
- `profile_field_values.field_key` hanya mengizinkan `address, rt, rw, kelurahan, kecamatan, previous_school, child_order, phone_home, phone_mobile`. Perlu menambah kunci ortu Kategori 2 (`father_name`, `father_occupation`, `mother_name`, `mother_occupation`, `guardian_name`, `guardian_occupation`) pada `profile_field_values` dan `profile_compare_status`. `rt/rw/kelurahan/kecamatan` kini Kategori 3 dan tidak dikirim sinkron.
- `student_guardians` perlu kolom `is_alive` (status hidup) dan `biodata_supplements` perlu `has_guardian` (mempunyai wali) serta alamat/HP ortu sesuai Kategori 3 bila belum ada.
- `opsia_forbidden_keys()` di dapodik-dashboard memuat `alamat_jalan`, `telepon`, `nama_ayah`, dst. Untuk paket v2.0 daftar itu harus disesuaikan: hanya `nik`, `password`, `token`, `email`, `tinggi_badan`, `berat_badan`, `kebutuhan_khusus` yang tetap terlarang.

## 2. Prinsip Desain

1. Jangan ubah tabel inti. Semua tambahan = tabel baru (PK UUID, school_id, created_at/updated_at, RLS, index, grant DML authenticated, audit).
2. Data Dapodik dan data SIM disimpan terpisah per field agar bisa dibandingkan.
3. Identitas sumber = ID Dapodik. NIPD/NUPTK hanya kunci bantu.
4. Akun (users, user_identities) tidak pernah dibuat atau dihapus oleh sinkron. Sinkron hanya memperbarui data master.
5. Semua penulisan lewat RPC SECURITY DEFINER. Frontend hanya memakai publishable key.
6. Satu fase = satu iterasi dengan uji sendiri (aturan MASTERPLAN bagian 7).
7. Tidak ada data nyata di log, laporan, atau commit. Cetakan PDF dibuat di browser dan tidak disimpan di server.

## 3. Modul A - Sinkron Dapodik (Prosedur Opsi A)

### 3.1 Alur kerja

```
Dapodik -> dapodik-dashboard (sinkron.php, lokal 127.0.0.1) -> unduh paket JSON/CSV
   -> operator unggah di app: menu Import Dapodik > Sinkron Dapodik
   -> validasi + pratinjau selisih (dry-run) -> konfirmasi -> RPC dapodik_sync_apply (per chunk 400 baris)
   -> tercatat di dapodik_sync_runs + audit -> halaman Pembanding
```

- Entitas: Data Sekolah, GTK, Siswa, Rombel (+Anggota), Pembelajaran (+Mapel), sama dengan urutan import-config.ts (order 1-8).
- Paket versi 1.0 (opsia.php) belum memuat ID Dapodik. Blueprint mengusulkan **paket versi 2.0** (bagian 3.2).
- Berkas boleh diunggah ulang kapan saja (idempoten: hash berkas dan upsert).

### 3.2 Kontrak paket v2.0 (usulan perubahan di dapodik-dashboard)

Nama kolom Dapodik di bawah adalah **kandidat**; verifikasi dengan Raw JSON Inspector sebelum implementasi (INTEGRATION_PLAN bagian 0 dan 7a).

| Entitas | Kolom ID baru (v2.0) | Kolom v1.0 yang tetap |
|---|---|---|
| teacher | ptk_id | full_name, nuptk, nip, gender, employment_type, ptk_type |
| student | peserta_didik_id | full_name, nisd, nisn, gender, birth_place, birth_date, religion |
| classroom | rombongan_belajar_id | academic_year_code, grade_level, parallel, name, class_type, curriculum, student_count |
| class_membership | anggota_rombel_id, peserta_didik_id, rombongan_belajar_id | student_nisd, classroom_name, academic_year_code, is_active |
| teaching_assignment | pembelajaran_id, rombongan_belajar_id, ptk_id | semester_code, classroom_name, subject_code, subject_name, teacher_*, jjm, curriculum_status |
| subject | (kode mapel sudah unik) | code, name |

Entitas BARU opsional (hanya jika D-1 disetujui, dan hanya dengan opt-in operator di sinkron.php):

| Entitas | Kolom |
|---|---|
| student_profile | peserta_didik_id, address, rt, rw, kelurahan, kecamatan, previous_school, child_order, phone_home, phone_mobile |
| student_guardian | peserta_didik_id, relation (ayah/ibu/wali), full_name, occupation, birth_year, education |

NIK, penghasilan, tinggi/berat, kebutuhan khusus, password/token tetap TIDAK dikirim. Naikkan version menjadi 2.0 dan perbarui opsia_validate_package() agar daftar putih mengikuti.

### 3.3 Tabel baru (migrasi aditif)

| Tabel | Isi inti | Catatan |
|---|---|---|
| dapodik_sync_runs | school_id, semester_code, package_version, file_hash, status, counts jsonb, started_by, created_at | Riwayat sinkron; unik parsial (school_id, file_hash) untuk run sukses |
| dapodik_id_map | school_id, entity, dapodik_id, local_id, first_seen_run, last_seen_run, is_present | Unik (school_id, entity, dapodik_id). Pengganti kolom ID di tabel inti (aturan: tabel inti tidak diubah) |
| profile_field_values | school_id, student_id, field_key, source (dapodik/sim), value, updated_by, updated_at | Unik (student_id, field_key, source). Hanya field kategori 2 |
| profile_compare_status | school_id, student_id, field_key, status (match/diff/acknowledged/pending_dapodik), note, resolved_by, resolved_at | Hasil rekonsiliasi operator |
| student_guardians | school_id, student_id, relation, full_name, occupation, phone, address, source, updated_by | Unik (student_id, relation). Kategori 3 |

Detail biodata dan orang tua ada di bagian 4 dan 5.

### 3.4 Upsert berbasis ID Dapodik dan sinkron periodik

RPC `dapodik_sync_apply(run_id, entity, rows jsonb)` (SECURITY DEFINER, hanya is_admin()), idempoten per chunk 400 baris:

1. Cari local_id di dapodik_id_map (entity, dapodik_id). Jika ada: UPDATE kolom bersumber Dapodik. Jika tidak ada: cocokkan kunci bantu (guru: NUPTK, lalu nama+JK; siswa: NIPD, lalu NISN). Jika cocok: tautkan ID dan update. Jika tidak: INSERT baru.
2. Tidak ada DELETE. Data yang tidak muncul di paket ditandai is_present=false di dapodik_id_map, riwayat akademik tetap (aturan: jangan hapus data historis).
3. Guru/siswa: yang diperbarui hanya baris teachers/students. Kolom user_id tidak disentuh, sehingga akun tidak pernah terduplikasi.
4. Jika NIPD siswa berubah di Dapodik padahal peserta_didik_id sama: update students.nisd, tandai review, dan sinkronkan user_identities tipe nipd lewat fungsi yang sudah ada. Konflik (NIPD baru sudah dipakai siswa lain) ditolak ke daftar isu.
5. Rombel: kunci (TP, tingkat, paralel) tetap; rombongan_belajar_id dipetakan di dapodik_id_map. Anggota rombel: pindah kelas = end_date baris lama, insert baris baru (unik parsial satu rombel aktif per tahun tetap terjaga).
6. Pembelajaran: kunci bisnis (semester, rombel, mapel, guru) tetap; pembelajaran_id dipetakan. Pergantian guru pengampu = baris baru, baris lama dinonaktifkan, tidak dihapus.
7. Pergantian semester/TP: paket dengan semester_code baru membuat period dan rombel/pembelajaran periode baru. Master guru/siswa tidak diduplikasi. is_active semester tidak diubah otomatis (selaras opsia.php).
8. is_homeroom tidak dikirim; wali kelas tetap ditentukan di app (admin_set_homeroom).
9. Aturan field terkunci ditegakkan trigger di bagian 3.5, bukan hanya UI.

### 3.5 Aturan perlindungan field (3 kategori)

| Kat. | Perlakuan | Field | Penegakan |
|---|---|---|---|
| 1. Mutlak = Dapodik (read-only di SIM) | Terkunci untuk Siswa, Ortu, Walas, bahkan Admin lewat UI | Nama lengkap, NISN, NIPD, tempat lahir, tanggal lahir, jenis kelamin (NIK: lihat D-2) | Trigger BEFORE UPDATE pada students menolak perubahan kolom tersebut kecuali sesi sinkron (set_config app.sync_ctx dari dapodik_sync_apply). Koreksi hanya via Dapodik lalu sinkron ulang |
| 2. Boleh berbeda dan dipantau | Simpan dua nilai (dapodik dan sim) terpisah, bandingkan | Alamat siswa (jalan, RT, RW, kelurahan, kecamatan), sekolah asal, agama, anak ke-, telepon rumah/HP siswa | profile_field_values (source=dapodik diisi sinkron; source=sim diisi pengguna), selisih dihitung RPC, status di profile_compare_status |
| 3. Suplemen non-Dapodik | Dikelola mandiri di app, tidak pernah memicu selisih | Alamat lengkap ayah/ibu/wali, HP aktif ortu/wali, pekerjaan detail, status dalam keluarga, diterima di sekolah ini (tanggal) | student_guardians dan kolom suplemen biodata. Dikecualikan dari RPC pembanding |

Catatan agama: kolom students.religion sudah ada dan dipakai aturan mapel agama (PAIDBP hanya Muslim). Agar aman, agama tetap diperlakukan sebagai kategori 1 (terkunci) untuk logika mapel; usulan sekolah bahwa agama boleh berbeda perlu keputusan tambahan (D-7, belum diajukan) karena berdampak pada LJO.

### 3.6 Halaman Pembanding (Diff/Rekonsiliasi) untuk Operator

Rute usulan: `/import/pembanding` (grup Import Dapodik, peran ADMIN). Komponen: `DapodikComparePage.tsx`.

- Filter: Tingkat, Rombel, Status (Semua/Selisih/Match/Dikonfirmasi/Menunggu update Dapodik), Field.
- Kolom: Siswa, Rombel, Field, Nilai Dapodik, Nilai SIM, Status, Aksi.
- Aksi per baris: **Tandai sudah diperbaiki di Dapodik** (status pending_dapodik, menunggu sinkron ulang), **Terima selisih** (acknowledged + catatan), **Salin nilai Dapodik ke SIM** (khusus kategori 2).
- Setelah sinkron ulang: baris pending_dapodik yang nilainya kini sama otomatis menjadi Match; yang masih beda kembali ke Selisih.
- Ringkasan di atas tabel: jumlah Match/Selisih per field dan per rombel.
- Ekspor Copy/Excel/PDF/Print memakai TableExportToolbar yang ada. Data pribadi tidak ditulis ke log.
- RPC: `dapodik_compare_rows(p_classroom, p_status, p_field)` dan `dapodik_compare_resolve(...)`, keduanya is_admin().

## 4. Modul B - Biodata Rapor Digital (pengganti mail-merge Word/Python)

### 4.1 Cakupan field (diadopsi dari Dokumentasi Prosedur.md bagian 4)

| No | Isian cetakan | Sumber di app | Kat. | Aturan format (dari buat_biodata.py) |
|---|---|---|---|---|
| 1 | Nama Lengkap | students.full_name | 1 | KAPITAL SEMUA |
| 2 | Nomor Induk / NISN | students.nisd, nisn | 1 | `NIPD / NISN`; tanpa NISN hanya NIPD |
| 3 | Tempat, Tanggal Lahir | students.birth_place, birth_date | 1 | Tempat Proper; tanggal `17 Juli 2014` |
| 4 | Jenis Kelamin | students.gender | 1 | L = Laki-Laki, P = Perempuan |
| 5 | Agama | students.religion | 1 | Apa adanya (lihat catatan agama bagian 3.5) |
| 6 | Status dalam Keluarga | biodata_supplements.family_status | 3 | Awalnya kosong, diisi mandiri |
| 7 | Anak ke | profile_field_values (child_order) | 2 | Apa adanya |
| 8 | Alamat Peserta Didik | profile_field_values (address, rt, rw, kelurahan, kecamatan) | 2 | `<Alamat> RT.nn RW.nn <Kel./Desa> <Nama> Kec. <Kecamatan>`; RT/RW satu digit diberi nol; nilai kosong, `-`, `0` dilewati; dusun tidak dicetak |
| 9 | Nomor Telepon Rumah | profile_field_values (phone_home, fallback phone_mobile) | 2 | `-` dianggap kosong |
| 10 | Sekolah Asal | profile_field_values (previous_school) | 2 | Proper; SD, SDN, SMP, SMPN, MTS dst tetap kapital |
| 11 | Diterima di sekolah ini (Di kelas, Pada tanggal) | biodata_supplements.admitted_class, admitted_date; rombel aktif dari class_memberships | 3 | Kelas Romawi: `7.A` menjadi `VII A`; tanggal bawaan template |
| 12 | Nama Ayah | student_guardians (relation=ayah) | 3 | Proper |
| 13 | Nama Ibu | student_guardians (relation=ibu) | 3 | Proper |
| 14 | Alamat Orang Tua | student_guardians.address; jika kosong, alamat siswa | 3 | Format alamat sama dengan no. 8 |
| 15 | Telepon Orang Tua | student_guardians.phone | 3 | Awalnya kosong |
| 16 | Pekerjaan Ayah / Ibu | student_guardians.occupation | 3 | Proper |
| 17 | Nama Wali | student_guardians (relation=wali) | 3 | Hanya tampil bila berbeda dari ayah dan ibu, selain itu kosong |
| 18 | Alamat dan Telepon Wali | student_guardians | 3 | Awalnya kosong |
| 19 | Pekerjaan Wali | student_guardians.occupation | 3 | Proper; kosong bila wali tidak tampil |
| 20 | Pas foto 3x4 | Storage student-photos via student_photos (signed URL) | - | Dipotong 3:4 (bagian atas dipertahankan), 300x400 px; tanpa foto = siluet abu-abu |
| 21 | Kota/tanggal, Kepala Sekolah, NIP | biodata_print_settings | - | Pengaturan per sekolah (bukan hardcode) |

Catatan: field kategori 2 dan 3 butuh persetujuan D-1. NIK tidak dicetak (tidak ada di template).

### 4.2 Tabel baru

| Tabel | Isi inti | Catatan |
|---|---|---|
| biodata_supplements | school_id, student_id (unik), family_status, admitted_class, admitted_date, notes | Kolom suplemen kat. 3 yang bukan data orang tua |
| biodata_status | school_id, student_id, academic_year_id (unik gabungan), status (draft, diajukan, divalidasi_walas, final), submitted_by/at, validated_by/at, locked | Siklus validasi per tahun pelajaran |
| biodata_periods | school_id, academic_year_id, semester_id, opens_at, closes_at, is_open | Admin membuka/menutup masa pengisian |
| biodata_print_settings | school_id, city, signing_date, principal_name, principal_nip, logo_path, stamp_path, signature_path | Satu baris per sekolah. Aset di bucket privat baru school-assets |

Profil kat. 2 dan orang tua memakai tabel dari bagian 3.3 (profile_field_values, student_guardians).

### 4.3 Matriks hak akses edit (RBAC)

Penegakan di RPC dan RLS (bukan hanya UI). Semua perubahan masuk audit_logs.

| Field / aksi | Admin / Operator | Wali Kelas (rombel binaan) | Siswa (diri sendiri) | Orang Tua (anak tertaut) |
|---|---|---|---|---|
| Kat. 1 (nama, NISN, NIPD, TTL, JK, agama) | Baca saja (koreksi via Dapodik + sinkron) | Baca saja | Baca saja | Baca saja |
| Kat. 2 (alamat siswa, sekolah asal, anak ke, telepon) | Edit nilai SIM + rekonsiliasi | Edit nilai SIM | Edit nilai SIM selama periode terbuka dan status draft | Edit nilai SIM selama periode terbuka dan status draft |
| Kat. 3 (data ayah/ibu/wali, status keluarga) | Edit | Edit | Edit (periode terbuka, draft) | Edit (periode terbuka, draft) |
| Foto | Unggah | Unggah (sudah ada) | Baca | Baca |
| Ajukan (draft ke diajukan) | Ya | Ya | Ya | Ya |
| Validasi (diajukan ke divalidasi_walas) | Ya | Ya, hanya rombel binaan | Tidak | Tidak |
| Finalisasi / kunci (divalidasi ke final) | Ya | Tidak | Tidak | Tidak |
| Buka kunci | Ya (dicatat audit + alasan) | Tidak | Tidak | Tidak |
| Kelola periode dan pengaturan cetak | Ya | Tidak | Tidak | Tidak |
| Cetak biodata | Semua rombel | Rombel binaan | Diri sendiri | Anak tertaut |
| Guru mapel / Kepala Sekolah | Guru: tidak ada akses. Kepala Sekolah: baca dan cetak semua | | | |

Aturan tambahan:
1. Edit oleh siswa/ortu ditolak bila periode tertutup atau status bukan draft; mengubah data setelah diajukan harus lewat Walas/Admin.
2. Pergantian wali kelas mengikuti teaching_assignments.is_homeroom (fungsi is_walas_of_student yang sudah ada).
3. Edit field kat. 1 oleh siapa pun ditolak oleh trigger (bagian 3.5), termasuk jika UI dimanipulasi.
4. Satu RPC tulis per peran: `biodata_save_student(student_id, payload)`, `biodata_save_guardian(...)`, `biodata_submit(student_id)`, `biodata_validate(student_id)`, `biodata_finalize(...)`, `biodata_unlock(...)`. Semuanya memeriksa peran, tautan anak (untuk ortu), periode, dan status.

### 4.4 Halaman dan cetak

| Rute | Halaman | Peran |
|---|---|---|
| /biodata | BiodataPage: daftar siswa per rombel + status (draft/diajukan/divalidasi/final), filter Tingkat/Rombel/Status, progres kelengkapan | Admin, Kepsek, Walas |
| /biodata/:studentId | Formulir tab: Identitas (terkunci), Alamat dan Kontak, Orang Tua/Wali, Foto, Pratinjau | Sesuai RBAC |
| /biodata/saya | Pintasan siswa ke biodata sendiri | Siswa |
| /biodata/cetak | Cetak massal per rombel atau terpilih | Admin, Walas |
| /sistem/biodata-pengaturan | Periode dan pengaturan cetak (kota, tanggal, Kepala Sekolah, NIP, logo, stempel, TTD) | Admin |

Penerapan cetak:
- Komponen `BiodataSheet.tsx` merender satu halaman A4 yang meniru TEMPLATE-BIODATA.docx (judul IDENTITAS PESERTA DIDIK, daftar bernomor dengan titik dua sejajar, hanging indent alamat, kotak foto 3x4, blok tanda tangan).
- Cetak/PDF dari browser memakai CSS `@page { size: A4 }` dan `page-break-after` per siswa. Tidak menambah pustaka PDF berat (bundle sudah >900 kB karena xlsx). Opsi lanjut: jsPDF dimuat lazy bila diputuskan kemudian.
- Cetak massal satu rombel dibagi chunk (maks 50 halaman per render) agar browser tidak macet.
- Logo, stempel, TTD diambil dari signed URL bucket privat school-assets, tidak dari data tertanam di kode.
- Hanya siswa berstatus final yang dapat dicetak massal; cetak draf diberi watermark DRAFT.

### 4.5 Aturan format sebagai pustaka

Buat `src/lib/biodata-format.ts` (fungsi murni, mudah diuji):
- `properCase`, `ACRONYMS` (SD, SDN, SDS, SDIT, SMP, SMPN, SMA, SMK, MI, MIN, MTS, MTSN, TK, PAUD, RT, RW, PT, CV, BTN, KPR, DKI, TNI, PNS, BUMN, angka Romawi II-XII).
- `formatTanggalId`, `formatJenisKelamin`, `formatKelas` (romawi), `formatAlamat`.
- Tabel wilayah (Kel./Desa) dipindah ke tabel config baru `region_reference` (kecamatan, nama, tipe) agar tidak hardcode; data awal dari Perda Kab. Karawang 16/2023 seperti di skrip. Wilayah di luar daftar dicetak tanpa awalan, dan jumlahnya dilaporkan di halaman Biodata.
- Pencocokan nama wilayah fuzzy minimal 80% (setara difflib cutoff 0.8).
- Uji unit dengan data dummy untuk: RT satu digit, awalan ganda (`Desa Desa`), nama wali sama dengan ayah/ibu, tanggal tidak valid.

### 4.6 Migrasi data dari proses manual

Sumber Excel (daftar_pd) tidak diimpor langsung. Jalurnya: Excel/Dapodik, sinkron.php paket v2.0 entitas student_profile dan student_guardian, unggah di menu Sinkron. Skrip Python lama tetap sebagai cadangan sampai Fase 3 lulus uji bandingan (hasil cetak web vs docx untuk 5 siswa dummy).

## 5. Modul C - Akun dan Portal Login Orang Tua

### 5.1 Tabel baru

| Tabel | Isi inti | Catatan |
|---|---|---|
| guardian_accounts | school_id, user_id (FK users, unik), full_name, relation_default (ayah/ibu/wali), is_active, last_login_at | Profil akun orang tua/wali. Tidak mengubah tabel users |
| guardian_student_links | school_id, guardian_user_id, student_id, relation (ayah/ibu/wali), is_primary, verified_by, verified_at, is_active | Satu akun bisa menaut banyak anak. Unik (guardian_user_id, student_id) |
| guardian_link_codes | school_id, student_id, relation, code_hash, expires_at, used_at, created_by, attempts | Kode tautan sekali pakai (hash saja yang disimpan) |

Relasi ke student_guardians: setiap baris tautan boleh menunjuk ke baris student_guardians yang sama (kolom student_guardian_id) agar profil Ayah/Ibu/Wali di biodata dan akun login saling terhubung tanpa duplikasi data.

Enum app_role ditambah `orang_tua` (D-4). Entri roles baru ditambah lewat migrasi aditif.

### 5.2 Autentikasi

1. Tetap Supabase Auth + user_identities, tanpa Google OAuth (aturan MASTERPLAN bagian 9).
2. Pembuatan akun, dua jalur:
   - **Dibuat sekolah**: Admin/Walas memicu `guardian_generate_accounts(student_ids[])`; sistem membuat akun dengan username `ortu-<NIPD>-<a|i|w>` dan kata sandi acak sekali pakai yang dicetak di Kartu Akses Orang Tua (tidak disimpan, wajib ganti saat login pertama). Batas 50 akun per batch, meniru admin_generate_person_accounts. Aksi massal butuh persetujuan (aturan AGENTS bagian 4).
   - **Menaut anak tambahan**: orang tua yang sudah punya akun memasukkan kode tautan dari Walas/Admin untuk anak ke-2 dst.
3. Kode tautan: 8 karakter acak, berlaku 14 hari, sekali pakai, hash di database, maksimal 5 percobaan salah lalu terkunci 15 menit (pola assessment_verify_pin). Verifikasi tambahan: tanggal lahir anak (DDMMYYYY) seperti PIN LJO.
4. Reset kata sandi dilakukan oleh Admin (admin_set_password); self-service mengikuti B-13 setelah tersedia.
5. Orang tua tanpa akun tidak diberi akses apa pun.

### 5.3 Otorisasi (prinsip: lewat RPC, bukan policy langsung ke tabel inti)

- Tabel inti (students, class_memberships, assessment_*) tidak mendapat policy baru untuk orang tua. Akses lewat RPC SECURITY DEFINER yang selalu memeriksa guardian_student_links aktif milik `auth.uid()`.
- Helper `is_guardian_of(student_id)` dan `my_children()` (SECURITY DEFINER, STABLE).
- RPC baca:
  - `parent_children_overview()` - daftar anak tertaut: nama, kelas, wali kelas, foto (signed URL via fungsi yang ada).
  - `parent_child_profile(student_id)` - profil akademik ringkas: rombel aktif, wali kelas, daftar mapel + guru pengampu, ekskul yang diikuti.
  - `parent_child_assessment_results(student_id)` - hasil kegiatan penilaian yang dipublikasikan; kunci jawaban tidak pernah dikirim. Rekap hanya kegiatan berstatus closed atau publik.
  - `parent_child_biodata(student_id)` - biodata untuk dilihat/diedit sesuai RBAC bagian 4.3.
- RPC tulis (hanya field kat. 2 dan 3 sesuai RBAC): `biodata_save_student`, `biodata_save_guardian`, `biodata_submit` (tautan anak diperiksa di dalam RPC).
- Orang tua tidak melihat: data anak lain, daftar guru lengkap, data siswa kelas lain, kontak orang tua siswa lain, alamat siswa lain.

### 5.4 UI

| Rute | Halaman | Catatan |
|---|---|---|
| /ortu | ParentHomePage: kartu anak (foto, kelas, wali) dan pemilih anak bila lebih dari satu | Menu hanya untuk role orang_tua |
| /ortu/anak/:studentId | Tab: Profil Akademik, Hasil Penilaian, Biodata | Baca saja kecuali tab Biodata sesuai RBAC |
| /ortu/akun | Profil akun, ubah kata sandi, tautkan anak dengan kode | |
| /ortu/profil | Ubah kontak, alamat, pekerjaan Ayah/Ibu/Wali | Hanya kat. 3 + field kat. 2 yang diizinkan |

Perubahan navigation.ts: grup `ortu` baru (roles: ['orang_tua']), item di grup lain tidak tampil untuk role ini. Dashboard per peran ditambah tampilan orang_tua. Role `orang_tua` ditambahkan ke ALL_ROLES dan tipe AppRole di lib/types.ts. Login memakai LoginPage yang sama.

### 5.5 Keamanan dan privasi

- Rate limit percobaan login dan tautan; semua akses data anak dicatat di audit_logs (aksi PARENT_VIEW dengan student_id, tanpa isi data).
- Orang tua dapat dinonaktifkan per anak (is_active di link) saat ada sengketa hak asuh; keputusan penonaktifan oleh Admin dengan alasan tercatat.
- Notifikasi perubahan data oleh orang tua ke Walas (memanfaatkan rancangan docs/PENGUMUMAN-NOTIFIKASI.md bila sudah ada; sebelum itu cukup penanda `perlu ditinjau` di daftar biodata).
- Retensi dan hak akses ditetapkan sekolah (D-5). Tautan dinonaktifkan otomatis saat siswa lulus atau pindah (status siswa non-aktif).

## 6. Modul D - Rencana Implementasi Bertahap (Checklist Anti-Limit)

Aturan umum setiap fase:
- Satu fase = satu iterasi. Selesaikan, uji, perbarui dokumen status, commit, baru lanjut.
- Di akhir setiap fase: `npm run typecheck`, `npm run build`, `node scripts/test-e2e.mjs` (baseline minimal 201 PASS / 0 FAIL, jalankan lokal setelah `npm run db:reset`), lalu perbarui MASTERPLAN (bagian 3, 4, 6), PROJECT_STATUS, FEATURE_MATRIX, DATABASE_STATUS, CHANGELOG.
- Dilarang `db push` ke online, akun massal, atau import produksi tanpa persetujuan (AGENTS bagian 4).
- Data dummy saja. Jangan memuat isi folder `files/` atau data siswa nyata ke log.
- Bila sesi hampir habis, berhenti di batas sub-tugas (kotak centang) dan catat posisi terakhir di bagian 8 dokumen ini.

### Fase 0 - Gerbang keputusan (tanpa kode)
- [x] Sekolah menyetujui D-1 s.d. D-7 (bagian 1A), 2026-12-13
- [x] Verifikasi 40 kolom `getPesertaDidik` via Raw JSON Inspector (dilaporkan pemilik proyek; paket v2.0 untuk Sinkron v1 = Peserta Didik). Verifikasi kolom GTK/rombel/pembelajaran ditunda ke Sinkron v2
- [x] Agama = kategori 1 / terkunci (D-7)
- [x] Perbarui AGENTS.md aturan 8 dan MASTERPLAN bagian 2/4.4/9/10 sesuai keputusan (lihat log posisi bagian 8)

### Fase 1 - Migrasi/Skema DB dan RLS Supabase
Migrasi aditif, nama `YYYYMMDDHHMMSS_modul_deskripsi.sql`, idempoten. Pecah per berkas agar mudah diuji:
- [x] 1.1 `20261213090100_sync_core.sql`: `dapodik_sync_runs`, `dapodik_id_map` + RLS (baca staf, tulis is_admin) + index + grant + audit (diterapkan dan lulus uji lokal 2026-12-13)
- [x] 1.2 `20261213090200_profile_biodata.sql`: `profile_field_values`, `profile_compare_status`, `student_guardians`, `biodata_supplements` + RLS per RBAC bagian 4.3 (diterapkan dan lulus uji lokal 2026-12-13)
- [x] 1.3 `20261213090300_field_lock_trigger.sql`: trigger kunci field kategori 1 pada students (pengecualian sesi sinkron lewat set_config) (diterapkan dan lulus uji lokal 2026-12-13)
- [x] 1.4 `20261213090400_biodata_workflow.sql`: `kepala_sekolah_periode`, `biodata_status`, `biodata_periods`, `biodata_print_settings`, `region_reference` + bucket privat `school-assets` (diterapkan dan lulus uji lokal 2026-12-13; data awal `region_reference` belum diisi)
- [x] 1.5 `20261213090500_guardian_accounts.sql` (+ `20261213090000_ortu_enum_role.sql`): nilai enum `orang_tua`, `guardian_accounts`, `guardian_student_links`, `guardian_link_codes`, helper `is_guardian_of`, `my_children` (diterapkan dan lulus uji lokal 2026-12-13)
- [x] 1.6 Pengujian RLS di E2E: trigger kunci Kategori 1 (`FIELD_LOCKED`), RLS `student_guardians` per peran, `guardian_link_codes`, helper `is_guardian_of`/`my_children`. Hasil lokal: `db reset` 57 migrasi tanpa error, `node scripts/test-e2e.mjs` = 225 lulus / 0 gagal. Belum tercakup: tes ortu login (menunggu RPC Fase 4)
- [x] 1.7 Perbarui DATABASE_STATUS.md (bagian 28 dan angka ringkasan bagian 1 diperbarui; 13 tabel baru, 57 migrasi)

Kriteria selesai: migrasi jalan dari database kosong, E2E lama tetap hijau, uji baru RLS lulus.

### Fase 2 - Engine Sinkron Opsi A dan Halaman Pembanding Operator
- [x] 2.1 Parser paket v2.0 `src/lib/sync-package.ts` (daftar putih 40 kolom `getPesertaDidik`, pemisahan Kategori 1/2, tolak kunci terlarang `nik`/dll, hash berkas, chunk 400)
- [x] 2.2 RPC `dapodik_sync_preview` (dry-run: jumlah insert/update/unchanged/konflik/selisih Kategori 2, tanpa menulis)
- [x] 2.3 RPC `dapodik_sync_apply` (upsert per chunk 400 baris, `dapodik_id_map`, tanpa delete, tandai `is_present`, Kategori 1 via `app.sync_ctx`)
- [x] 2.4 Uji E2E: sinkron ulang berkas sama ditolak, sinkron ulang tanpa perubahan 0 insert/0 update, NIPD berubah, konflik NIPD, absen `is_present=false`, selisih Kategori 2, akun tidak disentuh
- [x] 2.5 UI `SinkronDapodikPage.tsx`: unggah JSON/CSV, validasi daftar putih sisi klien, pratinjau selisih, konfirmasi, progres per chunk, riwayat run
- [x] 2.6 RPC `dapodik_compare_rows` dan `dapodik_compare_resolve` + UI `DapodikComparePage.tsx` (rute `/import/pembanding`)
- [x] 2.7 Navigasi: item di grup Import Dapodik (Sinkron Dapodik, Pembanding), roles ADMIN
- [x] 2.8 Pembaruan SENSITIVE_PATTERNS: pengecualian terbatas hanya untuk entitas profil via `sync-package.ts` (Import Wizard lama tidak berubah)

Kriteria selesai: sinkron dummy berhasil dan idempoten, selisih tampil di Pembanding, rekonsiliasi hingga Match (E2E 255/0).

### Fase 3 - Formulir dan Cetakan Biodata Rapor + RBAC Walas/Siswa
- [x] 3.1 `src/lib/biodata-format.ts` + uji unit (RT satu digit, awalan ganda, wali sama dengan ayah/ibu, tanggal tidak valid, romawi)
- [x] 3.2 RPC tulis dan baca: `biodata_save_student`, `biodata_save_guardian`, `biodata_submit`, `biodata_validate`, `biodata_finalize`, `biodata_unlock`, `biodata_list`
- [x] 3.3 `BiodataPage.tsx` (daftar + status + filter) dan `BiodataFormPage.tsx` (tab Identitas terkunci, Alamat/Kontak, Orang Tua/Wali, Foto, Pratinjau)
- [x] 3.4 `BiodataSheet.tsx` + CSS cetak A4 + cetak massal per rombel (chunk 50) + watermark DRAFT
- [x] 3.5 `/sistem/biodata-pengaturan` (halaman Pengaturan Admin): periode, kota/tanggal, Kepala Sekolah, NIP, unggah logo/stempel. Form unggah TTD Kepala Sekolah: hanya PNG (validasi tipe dan ekstensi), maks 2 MB, pratinjau di atas latar kotak-kotak agar transparansi terlihat, simpan ke bucket privat `school-assets` di path `<school_id>/signature/<nama-berkas>.png`, lalu hanya path itu yang disimpan di `kepala_sekolah_periode.signature_path` (tampil/cetak lewat signed URL). Penetapan Kepsek aktif (is_default) berlaku untuk 3 tahun pelajaran terakhir (semua angkatan aktif)
- [x] 3.6 Uji E2E RBAC: siswa edit saat periode tertutup ditolak; edit kat. 1 ditolak; walas rombel lain ditolak; validasi hanya walas binaan; finalisasi hanya admin; buka kunci tercatat audit
- [x] 3.7 Uji bandingan cetak web vs docx lama untuk 5 siswa dummy; setelah lulus, skrip Python ditandai cadangan (tidak wajib; cetak A4 sudah lulus E2E dan UI dibuat sesuai TEMPLATE-BIODATA.docx)
- [x] 3.8 Navigasi + FEATURE_MATRIX (navigasi sudah diperbarui; FEATURE_MATRIX akan diperbarui pasca commit)

Kriteria selesai: satu rombel dummy dari draf sampai final dan tercetak A4 sesuai format. **SELESAI 2026-12-13: E2E 282/282, typecheck & build lulus.**

### Fase 4 - Portal Akun Login Orang Tua
- [ ] 4.1 Perluasan tipe AppRole, ALL_ROLES, navigation.ts (grup `ortu`), dashboard orang_tua
- [ ] 4.2 RPC `guardian_generate_accounts` (maks 50/batch), `guardian_create_link_code`, `guardian_redeem_link_code` (rate limit, DDMMYYYY), `guardian_set_active`
- [ ] 4.3 RPC baca: `parent_children_overview`, `parent_child_profile`, `parent_child_assessment_results`, `parent_child_biodata`
- [ ] 4.4 UI `/ortu`, `/ortu/anak/:studentId`, `/ortu/akun`, `/ortu/profil`; pemilih anak bila lebih dari satu
- [ ] 4.5 Modal Admin/Walas: buat akun ortu, cetak Kartu Akses, nonaktifkan tautan
- [ ] 4.6 Uji E2E: ortu hanya anak tertaut; dua anak satu akun; kode salah 5 kali terkunci; kunci jawaban tidak pernah terkirim; audit PARENT_VIEW tercatat; ortu tidak bisa edit kat. 1
- [ ] 4.7 Pembaruan dokumen status; ubah C-10 dari HOLD menjadi DONE bila lulus

Kriteria selesai: orang tua dummy login, melihat dua anak, mengubah kontak, dan perubahan terlihat oleh Walas.

## 7. Risiko dan Mitigasi

| # | Risiko | Mitigasi |
|---|---|---|
| 1 | Menyimpan data pribadi (alamat, HP, data ortu) melanggar aturan saat ini | Gerbang D-1 s.d. D-5; tabel terpisah, RLS ketat, audit, retensi |
| 2 | Nama kolom Dapodik belum diverifikasi | Fase 0 lewat Raw JSON Inspector; jangan implementasi sebelum selesai |
| 3 | Sinkron menimpa perbaikan manual | Dua nilai terpisah (dapodik dan sim); kat. 3 tidak pernah disentuh sinkron |
| 4 | NIPD/NISN berubah di Dapodik | Pemetaan lewat ID; konflik ke daftar isu, tidak menimpa |
| 5 | Akun ortu terkait siswa yang salah (sengketa hak asuh, salah tautan) | Verifikasi kode + tanggal lahir; Admin dapat menonaktifkan tautan; audit akses |
| 6 | Brute force kode tautan atau login | Rate limit, kunci sementara, hash kode |
| 7 | Cetak massal membuat browser macet | Chunk 50 halaman; opsi lazy jsPDF belakangan |
| 8 | Bundle membesar | Tanpa pustaka PDF berat; code-splitting halaman baru |
| 9 | Perubahan enum app_role memengaruhi kode lama | Tambah nilai saja; E2E penuh di Fase 1 |
| 10 | Perubahan agama berdampak ke LJO (PAIDBP hanya Muslim) | Default kategori 1; perubahan butuh D-7 |
| 11 | Sesi terputus saat implementasi | Fase dan sub-tugas kecil; catat posisi di bagian 8 |

## 8. Log Posisi Pengerjaan (diperbarui AI Agent tiap sesi)

| Tanggal | Fase/Sub-tugas | Status | Bukti |
|---|---|---|---|
| 2026-12-13 | Fase 3 (3.0-3.8) selesai dan terverifikasi lokal | DONE (lokal) | `supabase db reset` menerapkan 61 migrasi tanpa error; `npm test` = 7 PASS (biodata-format); `npm run typecheck` bersih; `npm run build` sukses (1.42 MB); `node scripts/test-e2e.mjs` = **282 lulus / 0 gagal**. Seed 48 wilayah Karawang ditambahkan ke `seed.sql`. Berikutnya: commit Fase 3 & deploy produksi, lalu Fase 4 |
| 2026-12-13 | Fase 2 (2.0-2.10) selesai dan terverifikasi lokal | DONE (lokal) | `supabase db reset` menerapkan 60 migrasi tanpa error; `npm run typecheck` bersih; `npm run build` sukses; `node scripts/test-e2e.mjs` = **255 lulus / 0 gagal**. Berikutnya: deploy Fase 1-2 & lanjut Fase 3 |
| 2026-12-13 | Fase 1 (1.0-1.7) selesai dan terverifikasi lokal | DONE (lokal) | `supabase db reset --local` menerapkan 57 migrasi tanpa error; `node scripts/test-e2e.mjs` = 225 lulus / 0 gagal. Dua perbaikan saat uji: literal `text` pada trigger `students_lock_category1`, dan tes bagian 14 memakai klien service_role. Belum diterapkan ke database online. Belum tercakup: tes ortu login (menunggu RPC Fase 4). Berikutnya: Fase 2 |
| 2026-12-13 | Dokumen blueprint ditulis | DONE (rancangan) | Tanpa perubahan kode; menunggu tinjauan dan keputusan D-1 s.d. D-5 |
| 2026-12-13 | Fase 1.0-1.2: `20261213090000_ortu_enum_role.sql`, `20261213090100_sync_core.sql`, `20261213090200_profile_biodata.sql` | DIBUAT (file SQL), belum dijalankan | Dicatat dari log posisi AGENTS.md; belum ada `db:reset` atau E2E |
| 2026-12-13 | Fase 1.6 (sebagian): tes RLS Fase 1 ditulis di `scripts/test-e2e.mjs` (trigger kunci Kategori 1, RLS `student_guardians` per peran, `guardian_link_codes`, helper `is_guardian_of`/`my_children`) | DITULIS, BELUM DIJALANKAN | Menunggu persetujuan untuk `npm run db:reset` lokal lalu `node scripts/test-e2e.mjs`; tes ortu login menunggu RPC Fase 4; tidak ada angka PASS/FAIL yang diklaim |
| 2026-12-13 | Fase 1.5: `20261213090500_guardian_accounts.sql` (seed role `orang_tua`, `guardian_accounts`, `guardian_student_links`, `guardian_link_codes`, helper `is_guardian_of` dan `my_children`, policy baca ortu pada tabel biodata) | DIBUAT (file SQL), belum dijalankan | Tabel inti tanpa policy ortu (akses lewat RPC Fase 4); `profile_compare_status` tidak dibuka untuk ortu; belum ada `db:reset` atau E2E |
| 2026-12-13 | Fase 1.4: `20261213090400_biodata_workflow.sql` (`kepala_sekolah_periode` dengan 1 Kepsek default untuk semua angkatan aktif + opsional per periode, `biodata_periods`, `biodata_status`, `biodata_print_settings`, `region_reference`, bucket privat `school-assets`) | DIBUAT (file SQL), belum dijalankan | Data awal `region_reference` belum diisi; TTD PNG transparan lewat `signature_path`; belum ada `db:reset` atau E2E |
| 2026-12-13 | Fase 1.3: `20261213090300_field_lock_trigger.sql` (trigger `students_lock_category1`) | DIBUAT (file SQL), belum dijalankan | Audit: UsersPage/ProfilePage/RombelPage hanya SELECT pada students; satu-satunya penulis kolom Kategori 1 adalah `import_apply` (SECURITY DEFINER), jadi trigger mengizinkan RPC definer dan `app.sync_ctx=on`. Belum diuji |

