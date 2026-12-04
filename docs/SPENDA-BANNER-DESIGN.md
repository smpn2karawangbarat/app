# Desain Banner Dashboard SPENDA

## 1. Konsep Visual

### A. Desktops (Lebar penuh)
```
┌─────────────────────────────────────────────────────────────┐
│  ███████████████████████████████████████████████████████  │
│  █                                                                 │
│  █   ☐ ██████╗ ███████╗ ██████╗ ██████╗  ██████╗ ███████╗ ██████╗ ███████╗ ██████╗ ███████╗ ██████╗ ███████╗        │
│  █   ██╔════╝ ██╔════╝██╔════██╗██╔══██╗██╔═══██╗██╔════╝██╔═══██╗██╔════╝██╔═══██╗██╔════╝██╔═══██╗██╔════╝        │
│  █   ██║  ███╗█████╗  ██║   ██║██████╔╝██║   ██║█████╗  ██║   ██║███████╗██║   ██║█████╗  ██║   ██║███████╗        │
│  █   ██║   ██║██╔══╝  ██║   ██║██╔══██╗██║   ██║██╔══╝  ██║   ██║╚════██║██║   ██║██╔══╝  ██║   ██║██╔═══██╗        │
│  █   ╚██████╔╝██║     ╚██████╔╝██║  ██║╚██████╔╝██║     ╚██████╔╝███████║╚██████╔╝███████╗╚██████╔╝███████║        │
│  █    ╚═════╝ ╚═╝      ╚═════╝ ╚═╝  ╚═╝ ╚═════╝ ╚═╝      ╚═════╝ ╚══════╝ ╚═════╝ ╚══════╝ ╚══════╝        │
│  █                                                                 │
│  █            SMPN 2 Karawang Barat · Aplikasi Digitalisasi  │
│  █            2026/2027 · Ganjil                           │
│  █                                                                 │
└─────────────────────────────────────────────────────────────┘
```

### B. Mobile/HP (Lebar tipis)
```
┌────────────────────────────────────────┐
│  ███████████████████████████████████  │
│  █                                      │
│  █   ☐ █                                │
│  █   SMPN 2 Karawang Barat              │
│  █   Aplikasi Digitalisasi Sekolah      │
│  █   2026/2027                          │
│  █                                      │
└────────────────────────────────────────┘
```

## 2. Struktur HTML/CSS

### Komponen React

```tsx
import { GraduationCap } from 'lucide-react'

function DashboardBanner({ showOnMobile = false }: { showOnMobile?: boolean }) {
  return (
    <header className="border-b border-slate-200">
      <div className="max-w-7xl mx-auto px-4 py-6 md:py-8 flex items-center justify-between">
        {/* Desktop version */}
        {!showOnMobile && (
          <div className="flex items-center gap-3">
            <GraduationCap className="h-8 w-8 text-white" />
            <div>
              <h1 className="text-2xl font-bold tracking-tight">SMPN 2 Karawang Barat</h1>
              <p className="text-sm opacity-90">Aplikasi Digitalisasi Sekolah</p>
            </div>
          </div>
        )}

        {/* Mobile version */}
        {showOnMobile && (
          <div className="flex items-center gap-2">
            <GraduationCap className="h-6 w-6 text-white" />
            <span className="text-sm font-medium">SMPN 2 Karawang Barat</span>
          </div>
        )}
      </div>
    </header>
  )
}
```

### Tailwind CSS Styling

```css
/* Warna gradient untuk banner */
.banner-gradient {
  background: linear-gradient(135deg, #3b82f6 0%, #8b5cf6 100%);
  /* Atau gunakan CSS variable dari tailwind config */
  /* background: var(--gradient-primary); */
}

.text-brand-primary {
  color: #1e40af; /* biru tua */
}

.text-brand-secondary {
  color: #64748b; /* abu-abu */
}
```

## 3. Variasi Warna

| Variasi | Warna Utama | Warna Sekunder | Catatan |
|---------|-------------|----------------|---------|
| **Default** | Biru (#3b82f6) | Ungu (#8b5cf6) | Profesional, edukatif |
| **Hijau** | Hijau (#10b981) | Kuning (#f59e0b) | Fresh, aktif |
| **Merah** | Merah (#ef4444) | Pink (#ec4899) | Peringatan, vital |
| **Abu-abu** | Abu-aktu (#64748b) | Biru muda (#94a3b8) | Netral, minimalis |

## 4. Implementasi di Codebase

### Langkah 1: Tambahkan komponen baru
```
src/components/DashboardBanner.tsx
```

### Langkah 2: Gunakan di DashboardPage.tsx
```tsx
import { DashboardBanner } from '../components/DashboardBanner'

// Di dalam function DashboardPage()
return (
  <div>
    <DashboardBanner /> {/* Akan otomatis menyesuaikan ukuran */}
    {/* ... resto komponen ... */}
  </div>
)
```

### Langkah 3: Responsivitas
```tsx
// Gunakan CSS media query atau Tailwind responsive class
// Desktop: flex items-center justify-between (default)
// Mobile: col-span-2, ukuran font lebih kecil
```

## 5. Catatan Desain

- **Gradien**: Gunakan warna yang mencerminkan identitas SMPN 2 Karawang Barat
- **Ikon**: `GraduationCap` dari `lucide-react` sesuai dengan konteks sekolah
- **Teks**: Pastikan terbaca pada semua ukuran layar (minimal 14px di mobile)
- **Aksesibilitas**: Pastikan contraste warna teks terhadap background minimum 4.5:1 (WCAG AA)
- **Responsive**: Banner harus menyesuaikan tanpa mengganggut navigasi di bawah 640px
- **Logo sekolah**: Jika ada logo resmi, bisa ditambahkan di sudut kiri atas dengan ukuran max 40px height

## 6. Contoh Screenshot Deskripsi

```
+------------------------------------------+
|            GRADIENT BACKGROUND           |
|                                          |
|  [Icon Grad Cap] SMPN 2 Karawang Barat   |
|       Aplikasi Digitalisasi Sekolah      |
|                 2026/2027                |
|                                          |
+------------------------------------------+
```

---

**Status:** Desain siap untuk diimplementasikan di branch `tahap-b`. 
Komponen dapat dibuat di `src/components/DashboardBanner.tsx` dan diintegrasikan ke `DashboardPage.tsx`.