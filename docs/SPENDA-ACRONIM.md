# SPENDA: Saran Akronim Baru

**SPENDA** saat ini merujuk pada **SMPN 2 Karawang Barat Digital Aplikasi**.

Berikut adalah beberapa saran akronim alternatif yang lebih deskriptif dan mudah diingat:

## 1. **SIM Sekolah Digital** (Sistem Informasi Manajemen Sekolah Digital)
- **Maksud:** Fokus pada sistem informasi dan manajemen data sekolah secara digital.
- **Kelebihan:** lebih professional, umum dipahami, dan tidak kaitan langsung dengan nama sekolah tertentu.

## 2. **SPK BP** (Sistem Pendukung Keputusan Berbasis Prestasi)
- **Maksud:** Aplikasi sebagai alat pemilihan/penilaian berdasarkan prestasi (sebagai contoh untukCBT, ujian, atau evaluasi).
- **Kelebihan:** Menggugurkan konteks "sekolah" ke fungsi "pendukung keputusan".

## 3. **SMPN 2 KB** (SMP Negeri 2 Karawang Barat)
- **Maksud:** Menggunakan singkatan standar NPSN/sekolah (Karawang Barat = KB).
- **Kelebihan:** Formal, mudah diverifikasi, dan identitas sekolah tetap terpertinent.

## 4. **DIGI-SEKOLAH** (Digitalisasi Sekolah)
- **Maksud:** Singkatan yang pendek dan modern.
- **Kelebihan:** Singkat, menonjol sebagai proyek digital, dan tidak ketinggalan zaman.

## 5. **BIMO-SKOLAH** (Bimbingan & Monitoring Sekolah)
- **Maksud:** Merefleksifkan fitur monitoring dan bimbingan yang ada di aplikasi.
- **Kelebihan:** Menekankan fitur utama yang sudah ada (monitoring, presence, results).

## 6. **PSEDIA** (Pengelolaan Sekolah Digital)
- **Maksur:** Acronim dari Pengelolaan Sekolah Digital.
- **Kelebihan:** Unik dan mudah dibentuk, namun kurang natural.

---

## Rekomendasi

| Pilihan | Saran |
|---------|-------|
| **Saat ini** | Tetap gunakan **SPENDA** sebagai nama internal, namun tambahkan tagline: *"SMPN 2 Karawang Barat Digital Aplikasi"* |
| **Rekomendasi 1** | **SIM Sekolah Digital** — lebih profesional untuk dokumentasi dan external branding |
| **Rekomendasi 2** | **SPK BP** — jika aplikasifokus pada pengambilan keputusan berbasis data/ujian |
| **Rekomendasi 3** | **DIGI-SEKOLAH** — jika ingin branding modern & singkat |

---

## Penyesuaian Branding di Aplikasi

Jika akronim diganti, berikut perubahan yang perlu dilakukan di kode:

1. **`src/context/ThemeContext.tsx`** — update `schoolName`/`brandName` state
2. **`src/pages/DashboardPage.tsx`** — update `context?.school_name` di `PageHeader`
3. **`src/pages/AppearancePage.tsx`** — update label di section preview
4. **`README.md`** — update header dan deskripsi
5. **`CHANGELOG.md`** — catat perubahan akronim di versi selanjutnya

---

## Banner Desain Dashboard

Berikut desain banner untuk dashboard berdasarkan visual identitas aplikasi:

### Konsep Desain

- **Latar belakang:** Gradien warna edukatif (biru/mayu yang mengalikan ke hijau) sesuai brand warna aplikasi
- **Teks utama:** "SMPN 2 Karawang Barat" dengan font yang jelas dan terbaca
- **Teks sekunder:** "Aplikasi Digitalisasi SD/MTs" atau tagline
- **Ikon:** Icon sekolah (GraduationCap atau DoorOpen) dari lucide-react
- **Responsive:** Menyesuaikan lebar di desktop dan mobile

### Deskripsi Teknis (untuk developer)

```tsx
// Contoh komponen banner yang bisa ditambahkan di DashboardPage.tsx

function DashboardBanner() {
  return (
    <header className="bg-gradient-to-r from-brand-500 to-indigo-600 text-white py-6 md:py-8">
      <div className="max-w-7xl mx-auto px-4 text-center">
        <div className="inline-block mb-4">
          <GraduationCap className="h-8 w-8 animate-spin text-white" />
        </div>
        <h1 className="text-3xl md:text-4xl font-bold tracking-tight">
          SMPN 2 Karawang Barat
        </h1>
        <p className="text-lg md:text-xl mt-2 opacity-90">
          Aplikasi Digitalisasi Sekolah
        </p>
      </div>
    </header>
  )
}
```

### Versi Mobile

```tsx
function DashboardBannerMobile() {
  return (
    <header className="bg-gradient-to-b from-brand-500 to-indigo-600 text-white py-4 md:py-6">
      <div className="max-w-full mx-auto px-4 flex flex-col md:flex-row justify-between items-center">
        <div>
          <h2 className="text-xl font-bold">SMPN 2 Karawang Barat</h2>
          <p className="text-sm opacity-90">Aplikasi Digitalisasi</p>
        </div>
        <GraduationCap className="h-6 w-6" />
      </div>
    </header>
  )
}
```

---

### Catatan Implementasi

- Gunakan CSS variable `--brand-500` dan `--brand-600` dari `tailwind.config.js` untuk konsistensi
- Ikon `GraduationCap` dari `lucide-react` sesuai dengan fitur "Peserta Didik" di dashboard
- Gradien warna bisa diubah sesuai keinginan warna aksen sekolah
- Pastikan banner memiliki `alt text` yang sesuai untuk aksesibilitas
- Banner harus responsif: desktop menampilkan judul besar, mobile menampilkan versi kompak

---

**Status:** Saran ini dapat langsung dikreasikan di branch `tahap-b` dan diuji di lingkungan lokal sebelum deploy.