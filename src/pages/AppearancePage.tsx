import type { ReactNode } from 'react'
import { Check, Monitor, Moon, Palette, RotateCcw, Rows3, Sun, Type } from 'lucide-react'
import { PageHeader, Badge } from '../components/ui'
import {
  useTheme,
  type Accent,
  type ColorMode,
  type Density,
  type FontSize,
} from '../context/ThemeContext'

const ACCENT_META: { key: Accent; label: string; color: string }[] = [
  { key: 'emerald', label: 'Hijau', color: '#256b48' },
  { key: 'blue', label: 'Biru', color: '#2563eb' },
  { key: 'violet', label: 'Ungu', color: '#7c3aed' },
  { key: 'indigo', label: 'Indigo', color: '#4f46e5' },
  { key: 'teal', label: 'Teal', color: '#0d9488' },
  { key: 'rose', label: 'Merah', color: '#e11d48' },
  { key: 'slate', label: 'Abu', color: '#475569' },
]

const FONT_META: { key: FontSize; label: string; hint: string }[] = [
  { key: 'sm', label: 'Kecil', hint: '15px' },
  { key: 'md', label: 'Normal', hint: '16px' },
  { key: 'lg', label: 'Besar', hint: '17px' },
]

const DENSITY_META: { key: Density; label: string; hint: string }[] = [
  { key: 'comfortable', label: 'Nyaman', hint: 'Jarak normal' },
  { key: 'compact', label: 'Padat', hint: 'Lebih banyak baris' },
]

const MODE_META: { key: ColorMode; label: string; hint: string; icon: typeof Sun }[] = [
  { key: 'light', label: 'Terang', hint: 'Latar terang', icon: Sun },
  { key: 'dark', label: 'Gelap', hint: 'Latar gelap (versi awal)', icon: Moon },
  { key: 'system', label: 'Sistem', hint: 'Mengikuti pengaturan perangkat', icon: Monitor },
]

function OptionCard({
  active,
  onClick,
  title,
  hint,
  children,
}: {
  active: boolean
  onClick: () => void
  title: string
  hint?: string
  children?: ReactNode
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={
        active
          ? 'flex items-start gap-3 rounded-xl border-2 border-brand-500 bg-brand-50 p-3 text-left'
          : 'flex items-start gap-3 rounded-xl border border-slate-200 bg-white p-3 text-left hover:border-brand-300 hover:bg-slate-50'
      }
    >
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2 text-sm font-semibold text-slate-800">
          {children}
          {title}
          {active && <Check className="h-4 w-4 text-brand-600" />}
        </div>
        {hint && <div className="mt-0.5 text-xs text-slate-500">{hint}</div>}
      </div>
    </button>
  )
}

export default function AppearancePage() {
  const { appearance, setAppearance, reset } = useTheme()

  return (
    <div>
      <PageHeader
        title="Ubah Tampilan"
        description="Sesuaikan warna aksen, ukuran teks, kerapatan, dan mode tampilan. Preferensi disimpan di perangkat ini dan langsung diterapkan."
        actions={
          <button className="btn-secondary" onClick={reset}>
            <RotateCcw className="h-4 w-4" /> Kembalikan Default
          </button>
        }
      />

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <section className="card card-pad">
            <div className="mb-3 flex items-center gap-2 text-sm font-semibold text-slate-800">
              <Sun className="h-4 w-4 text-brand-600" /> Mode Tampilan
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              {MODE_META.map((m) => {
                const Icon = m.icon
                return (
                  <OptionCard
                    key={m.key}
                    active={appearance.mode === m.key}
                    onClick={() => setAppearance({ mode: m.key })}
                    title={m.label}
                    hint={m.hint}
                  >
                    <Icon className="h-4 w-4 text-brand-600" />
                  </OptionCard>
                )
              })}
            </div>
          </section>

          <section className="card card-pad">
            <div className="mb-3 flex items-center gap-2 text-sm font-semibold text-slate-800">
              <Palette className="h-4 w-4 text-brand-600" /> Warna Aksen
            </div>
            <div className="flex flex-wrap gap-2">
              {ACCENT_META.map((a) => (
                <button
                  key={a.key}
                  type="button"
                  onClick={() => setAppearance({ accent: a.key })}
                  className={
                    appearance.accent === a.key
                      ? 'flex items-center gap-2 rounded-xl border-2 border-brand-500 bg-brand-50 px-3 py-2 text-sm font-medium text-slate-800'
                      : 'flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-600 hover:border-brand-300 hover:bg-slate-50'
                  }
                >
                  <span
                    className="inline-block h-4 w-4 rounded-full ring-2 ring-white"
                    style={{ backgroundColor: a.color }}
                  />
                  {a.label}
                  {appearance.accent === a.key && <Check className="h-3.5 w-3.5 text-brand-600" />}
                </button>
              ))}
            </div>
            <p className="mt-2 text-xs text-slate-500">
              Warna aksen dipakai pada tombol utama, menu aktif, dan penanda status.
            </p>
          </section>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <section className="card card-pad">
              <div className="mb-3 flex items-center gap-2 text-sm font-semibold text-slate-800">
                <Type className="h-4 w-4 text-brand-600" /> Ukuran Teks
              </div>
              <div className="space-y-2">
                {FONT_META.map((f) => (
                  <OptionCard
                    key={f.key}
                    active={appearance.fontSize === f.key}
                    onClick={() => setAppearance({ fontSize: f.key })}
                    title={f.label}
                    hint={f.hint}
                  />
                ))}
              </div>
            </section>

            <section className="card card-pad">
              <div className="mb-3 flex items-center gap-2 text-sm font-semibold text-slate-800">
                <Rows3 className="h-4 w-4 text-brand-600" /> Kerapatan
              </div>
              <div className="space-y-2">
                {DENSITY_META.map((d) => (
                  <OptionCard
                    key={d.key}
                    active={appearance.density === d.key}
                    onClick={() => setAppearance({ density: d.key })}
                    title={d.label}
                    hint={d.hint}
                  />
                ))}
              </div>
            </section>
          </div>
        </div>

        <aside className="space-y-4 lg:col-span-1">
          <div className="card card-pad">
            <div className="mb-2 text-sm font-semibold text-slate-800">Pratinjau</div>
            <div className="space-y-3 rounded-lg border border-slate-200 bg-slate-50 p-3">
              <div className="flex items-center justify-between">
                <span className="text-sm font-semibold text-slate-800">Contoh Kartu</span>
                <Badge tone="green">Aktif</Badge>
              </div>
              <p className="text-xs text-slate-500">
                Ini contoh teks sekunder. Ukuran dan warna aksen mengikuti pilihan Anda.
              </p>
              <input className="input" placeholder="Contoh input…" />
              <div className="flex flex-wrap gap-2">
                <button type="button" className="btn-primary !py-1.5 text-xs">
                  Tombol Utama
                </button>
                <button type="button" className="btn-secondary !py-1.5 text-xs">
                  Tombol Kedua
                </button>
              </div>
              <div className="overflow-hidden rounded-lg border border-slate-200">
                <table className="min-w-full text-xs">
                  <thead className="bg-slate-50">
                    <tr>
                      <th className="th">Nama</th>
                      <th className="th">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td className="td">Contoh data</td>
                      <td className="td">
                        <Badge tone="green">Aktif</Badge>
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          <div className="card card-pad text-xs text-slate-500">
            <div className="mb-1 text-sm font-semibold text-slate-800">Catatan</div>
            <p>
              Preferensi tampilan bersifat per perangkat/browser (localStorage), bukan mengubah
              data sekolah. Mode gelap masih versi awal dan akan disempurnakan pada tahap
              berikutnya.
            </p>
          </div>
        </aside>
      </div>
    </div>
  )
}
