import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Printer, School, ShieldCheck, Palette } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { Spinner } from '../components/ui'

type HighlightMode = 'none' | 'empty' | 'gradient-green' | 'categories'

interface PublicSubject {
  code: string
  name: string
  sort: number
}

interface PublicRow {
  participant_no: string | null
  name: string
  nipd: string
  class: string | null
  grade: number | null
  scores: Record<string, number | null>
}

interface PublicData {
  event: {
    id: string
    title: string
    type: string
    status: string
    academic_year_code: string
    semester_name: string
    school_name: string
    school_npsn: string | null
  }
  subjects: PublicSubject[]
  scheduled?: Record<string, string[]>
  rows: PublicRow[]
}

interface ScoreBounds {
  min: number
  max: number
}

const GRADES = [7, 8, 9]

// Tinggi baris dan header dikunci agar perhitungan rentang baris presisi.
const ROW_HEIGHT = 36 // px, sama dengan class h-9
const HEADER_HEIGHT = 36 // px, sama dengan class h-9
const VISIBLE_ROWS = 10

const HIGHLIGHT_OPTIONS: { value: HighlightMode; title: string; desc: string }[] = [
  { value: 'none', title: 'Tanpa Highlight', desc: 'Zebra striping saja' },
  { value: 'empty', title: 'Nilai Kosong', desc: 'Tandai sel kosong' },
  { value: 'gradient-green', title: 'Gradien Hijau-Kuning', desc: 'Tinggi hijau, rendah kuning' },
  { value: 'categories', title: 'Kategori Nilai', desc: 'Sangat Baik, Baik, Cukup, Kurang' },
]

/** Ubah nilai apa pun menjadi angka valid, atau null bila kosong/tidak valid. */
function toValidNumber(value: unknown): number | null {
  if (value === null || value === undefined) return null
  if (typeof value === 'string' && value.trim() === '') return null
  const n = Number(value)
  return Number.isFinite(n) ? n : null
}

function scoreText(value: number | null | undefined) {
  if (value === null || value === undefined) return ''
  return Number(value).toLocaleString('id-ID', { maximumFractionDigits: 1 })
}

/** Rata-rata hanya dari nilai terisi; null bila semua kosong. */
function rowAverage(
  scores: Record<string, number | null> | undefined,
  subjects: PublicSubject[],
): number | null {
  let sum = 0
  let count = 0
  for (const subject of subjects) {
    const n = toValidNumber(scores?.[subject.code])
    if (n !== null) {
      sum += n
      count += 1
    }
  }
  return count > 0 ? sum / count : null
}

function averageText(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return '-'
  return value.toLocaleString('id-ID', { minimumFractionDigits: 1, maximumFractionDigits: 1 })
}

function getCellHighlight(
  value: number | null | undefined,
  mode: HighlightMode,
  bounds: ScoreBounds,
): string {
  if (mode === 'none' || !value) return ''

  if (mode === 'empty') {
    return '' // sel kosong ditangani terpisah
  }

  if (mode === 'gradient-green') {
    const range = bounds.max - bounds.min
    const normalized = range > 0 ? (value - bounds.min) / range : 0.5

    if (normalized >= 0.8) return 'bg-emerald-500/90 text-white'
    if (normalized >= 0.6) return 'bg-emerald-400/80 text-slate-900'
    if (normalized >= 0.4) return 'bg-yellow-300/70 text-slate-900'
    if (normalized >= 0.2) return 'bg-yellow-400/70 text-slate-900'
    return 'bg-amber-400/70 text-slate-900'
  }

  if (mode === 'categories') {
    if (value >= 90) return 'bg-emerald-100 text-emerald-800 border border-emerald-300'
    if (value >= 80) return 'bg-green-100 text-green-800 border border-green-300'
    if (value >= 70) return 'bg-yellow-100 text-yellow-800 border border-yellow-300'
    return 'bg-red-100 text-red-800 border border-red-300'
  }

  return ''
}

interface GradeTableProps {
  rows: PublicRow[]
  subjects: PublicSubject[]
  highlightMode: HighlightMode
  bounds: ScoreBounds
  /** Ubah nilai ini (mis. kata kunci pencarian/filter) untuk mereset scroll ke atas. */
  resetKey: string
}

function GradeTable({ rows, subjects, highlightMode, bounds, resetKey }: GradeTableProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const [range, setRange] = useState<{ start: number; end: number }>({ start: 0, end: 0 })
  const totalRows = rows.length

  const updateRange = useCallback(() => {
    const el = containerRef.current
    if (!el || totalRows === 0) {
      setRange((prev) => (prev.start === 0 && prev.end === 0 ? prev : { start: 0, end: 0 }))
      return
    }
    const viewport = Math.max(0, el.clientHeight - HEADER_HEIGHT)
    const start = Math.min(totalRows, Math.max(1, Math.floor(el.scrollTop / ROW_HEIGHT) + 1))
    const end = Math.min(
      totalRows,
      Math.max(start, Math.ceil((el.scrollTop + viewport) / ROW_HEIGHT)),
    )
    // Hanya update state bila nilai benar-benar berubah (cegah re-render berlebih).
    setRange((prev) => (prev.start === start && prev.end === end ? prev : { start, end }))
  }, [totalRows])

  // Reset scroll ke atas saat data/filter berubah, lalu sinkronkan indikator.
  useLayoutEffect(() => {
    const el = containerRef.current
    if (el) el.scrollTop = 0
    updateRange()
  }, [resetKey, totalRows, updateRange])

  // Hitung ulang saat ukuran jendela berubah.
  useEffect(() => {
    window.addEventListener('resize', updateRange)
    return () => window.removeEventListener('resize', updateRange)
  }, [updateRange])

  const studentAverages = useMemo(
    () => rows.map((r) => rowAverage(r.scores, subjects)),
    [rows, subjects],
  )

  const overallAverage = useMemo(() => {
    const valid = studentAverages.filter((v): v is number => v !== null)
    return valid.length > 0 ? valid.reduce((a, b) => a + b, 0) / valid.length : null
  }, [studentAverages])

  // Badan tabel di-memoize: scroll hanya mengubah indikator, bukan seluruh baris.
  const bodyRows = useMemo(
    () =>
      rows.map((r, i) => {
        const baseRowClass = i % 2 === 1 ? 'bg-blue-50' : 'bg-white'
        return (
          <tr
            key={`${r.participant_no ?? r.nipd}-${i}`}
            className="h-9 whitespace-nowrap hover:bg-slate-50/60"
          >
            <td
              className={`sticky left-0 z-10 h-9 w-12 border-b border-r border-slate-200 px-3 text-slate-500 ${baseRowClass}`}
            >
              {i + 1}
            </td>
            <td
              className={`sticky z-10 h-9 min-w-[180px] max-w-[250px] truncate border-b border-r border-slate-200 px-3 font-medium text-slate-800 ${baseRowClass}`}
              style={{ left: '48px' }}
              title={r.name}
            >
              {r.name}
            </td>
            <td
              className={`sticky z-10 h-9 w-14 border-b border-r border-slate-200 px-3 text-center ${baseRowClass}`}
              style={{ left: '228px' }}
            >
              {r.class ?? '-'}
            </td>
            <td className="h-9 border-b border-r border-slate-200 px-3 font-mono">{r.nipd}</td>
            <td className="h-9 border-b border-r border-slate-200 px-3 text-center font-mono">
              {r.participant_no ?? '-'}
            </td>
            {subjects.map((s) => {
              const value = toValidNumber(r.scores?.[s.code])
              let cellClass =
                'h-9 border-b border-r border-slate-200 px-3 text-center transition-colors'
              if (value === null) {
                if (highlightMode === 'empty') cellClass += ' bg-red-50 border-red-300'
              } else {
                const highlight = getCellHighlight(value, highlightMode, bounds)
                if (highlight) cellClass += ` ${highlight}`
              }
              return (
                <td key={s.code} className={cellClass}>
                  {scoreText(value)}
                </td>
              )
            })}
            <td className="h-9 border-b border-slate-200 bg-slate-50 px-3 text-center font-semibold text-slate-800">
              {averageText(studentAverages[i] ?? null)}
            </td>
          </tr>
        )
      }),
    [rows, subjects, highlightMode, bounds, studentAverages],
  )

  const shownStart = range.start || (totalRows > 0 ? 1 : 0)
  const shownEnd = range.end || Math.min(totalRows, VISIBLE_ROWS)
  const indicator =
    totalRows === 0
      ? 'Menampilkan 0 dari 0 siswa'
      : `Menampilkan ${shownStart}-${shownEnd} dari ${totalRows} siswa`

  return (
    <div className="mb-4 overflow-hidden rounded-xl bg-white shadow-sm print:rounded-none print:shadow-none">
      <div
        ref={containerRef}
        onScroll={updateRange}
        className="max-h-[396px] overflow-auto print:max-h-none print:overflow-visible"
      >
        <table className="min-w-full border-separate border-spacing-0 text-xs">
          <thead>
            <tr className="h-9">
              <th className="sticky left-0 top-0 z-30 h-9 w-12 whitespace-nowrap border-b-2 border-r border-slate-300 bg-slate-50 px-3 text-left text-[11px] font-semibold text-slate-700">
                No
              </th>
              <th
                className="sticky top-0 z-30 h-9 min-w-[180px] max-w-[250px] whitespace-nowrap border-b-2 border-r border-slate-300 bg-slate-50 px-3 text-left text-[11px] font-semibold text-slate-700"
                style={{ left: '48px' }}
              >
                Nama Lengkap
              </th>
              <th
                className="sticky top-0 z-30 h-9 w-14 whitespace-nowrap border-b-2 border-r border-slate-300 bg-slate-50 px-3 text-center text-[11px] font-semibold text-slate-700"
                style={{ left: '228px' }}
              >
                Kls
              </th>
              <th className="sticky top-0 z-20 h-9 whitespace-nowrap border-b-2 border-r border-slate-300 bg-slate-50 px-3 text-left text-[11px] font-semibold text-slate-700">
                NIPD
              </th>
              <th className="sticky top-0 z-20 h-9 whitespace-nowrap border-b-2 border-r border-slate-300 bg-slate-50 px-3 text-center text-[11px] font-semibold text-slate-700">
                No. Peserta
              </th>
              {subjects.map((s) => (
                <th
                  key={s.code}
                  className="sticky top-0 z-20 h-9 whitespace-nowrap border-b-2 border-r border-slate-300 bg-slate-50 px-3 text-center text-[11px] font-semibold text-slate-700"
                  title={s.name}
                >
                  {s.code}
                </th>
              ))}
              <th className="sticky top-0 z-20 h-9 whitespace-nowrap border-b-2 border-slate-300 bg-slate-100 px-3 text-center text-[11px] font-semibold text-slate-700">
                Rata-rata
              </th>
            </tr>
          </thead>
          <tbody>
            {bodyRows}
            <tr className="h-9 whitespace-nowrap bg-slate-100 font-semibold">
              <td
                className="sticky left-0 z-10 h-9 border-b border-r border-slate-200 bg-slate-100 px-3"
                colSpan={5}
              >
                Rata-rata
              </td>
              {subjects.map((s) => {
                const values = rows
                  .map((r) => toValidNumber(r.scores?.[s.code]))
                  .filter((v): v is number => v !== null)
                const avg =
                  values.length > 0 ? values.reduce((sum, v) => sum + v, 0) / values.length : null
                return (
                  <td key={s.code} className="h-9 border-b border-r border-slate-200 px-3 text-center">
                    {scoreText(avg)}
                  </td>
                )
              })}
              <td className="h-9 border-b border-slate-200 px-3 text-center">
                {averageText(overallAverage)}
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <div className="border-t border-slate-200 bg-slate-50 px-4 py-3">
        <p className="text-xs text-slate-500">{indicator}</p>
      </div>
    </div>
  )
}

export default function PublicResultsPage() {
  const [params] = useSearchParams()
  const eventId = params.get('event') ?? ''
  const [data, setData] = useState<PublicData | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [highlightMode, setHighlightMode] = useState<HighlightMode>('none')
  const [showHighlightPanel, setShowHighlightPanel] = useState(false)

  useEffect(() => {
    if (!eventId) {
      setLoading(false)
      setError('Link tidak lengkap. Parameter kegiatan tidak ditemukan.')
      return
    }
    void (async () => {
      setLoading(true)
      setError(null)
      const { data: result, error: err } = await supabase.rpc('public_assessment_results', {
        p_event_id: eventId,
      })
      if (err) {
        setError(
          err.message.includes('HASIL_BELUM_DIPUBLIKASIKAN')
            ? 'Hasil kegiatan ini belum dipublikasikan oleh sekolah.'
            : err.message,
        )
        setData(null)
      } else {
        setData(result as unknown as PublicData)
      }
      setLoading(false)
    })()
  }, [eventId])

  const byGrade = useMemo(() => {
    const map = new Map<number, PublicRow[]>()
    for (const row of data?.rows ?? []) {
      const grade = row.grade ?? 0
      const list = map.get(grade) ?? []
      list.push(row)
      map.set(grade, list)
    }
    return map
  }, [data])

  // Semua hooks harus dipanggil sebelum early return apa pun (Rules of Hooks).
  const subjects = useMemo(() => data?.subjects ?? [], [data?.subjects])

  // Batas min/max seluruh nilai untuk highlighting (dihitung sekali, bukan per sel).
  const bounds = useMemo<ScoreBounds>(() => {
    let min = Infinity
    let max = -Infinity
    for (const row of data?.rows ?? []) {
      for (const subject of subjects) {
        const n = toValidNumber(row.scores?.[subject.code])
        if (n !== null) {
          if (n < min) min = n
          if (n > max) max = n
        }
      }
    }
    return Number.isFinite(min) && Number.isFinite(max) ? { min, max } : { min: 0, max: 0 }
  }, [data?.rows, subjects])

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center gap-2 bg-slate-100 text-slate-500">
        <Spinner /> Memuat hasil...
      </div>
    )
  }

  if (error || !data) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-100 px-4">
        <div className="card card-pad max-w-md text-center">
          <ShieldCheck className="mx-auto h-10 w-10 text-slate-300" />
          <h1 className="mt-3 text-lg font-semibold text-slate-900">Hasil belum tersedia</h1>
          <p className="mt-1 text-sm text-slate-500">{error ?? 'Data tidak ditemukan.'}</p>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-slate-100 py-6 print:bg-white print:py-0">
      <div className="mx-auto max-w-[1500px] px-4 print:max-w-none print:px-0">
        <header className="mb-4 flex flex-wrap items-start justify-between gap-3 rounded-xl bg-white p-4 shadow-sm print:rounded-none print:shadow-none">
          <div className="flex items-start gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-brand-600 text-white">
              <School className="h-6 w-6" />
            </div>
            <div>
              <h1 className="text-lg font-bold text-slate-900 print:text-xl">
                REKAPITULASI {data.event.type} {data.event.school_name.toUpperCase()}
              </h1>
              <p className="text-sm text-slate-500">
                {data.event.title} - Semester {data.event.semester_name} -{' '}
                {data.event.academic_year_code}
              </p>
              <p className="text-xs text-slate-400">
                NPSN {data.event.school_npsn ?? '-'} - Halaman publik (tanpa login)
              </p>
            </div>
          </div>
          <div className="flex gap-2 print:hidden">
            <button
              className="btn-secondary"
              onClick={() => setShowHighlightPanel(!showHighlightPanel)}
            >
              <Palette className="h-4 w-4" /> Highlighting
            </button>
            <button className="btn-secondary" onClick={() => window.print()}>
              <Printer className="h-4 w-4" /> Cetak
            </button>
          </div>
        </header>

        {/* Highlight Panel */}
        {showHighlightPanel && (
          <div className="mb-4 rounded-xl bg-white p-4 shadow-sm print:hidden">
            <h3 className="mb-3 text-sm font-semibold text-slate-900">Mode Highlighting Nilai</h3>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {HIGHLIGHT_OPTIONS.map((opt) => (
                <label key={opt.value} className="relative flex cursor-pointer">
                  <input
                    type="radio"
                    name="highlight"
                    value={opt.value}
                    checked={highlightMode === opt.value}
                    onChange={(e) => setHighlightMode(e.target.value as HighlightMode)}
                    className="peer sr-only"
                  />
                  <div className="w-full rounded-lg border-2 border-slate-200 p-3 hover:border-slate-300 peer-checked:border-blue-500 peer-checked:bg-blue-50">
                    <div className="text-xs font-medium text-slate-900">{opt.title}</div>
                    <div className="text-[11px] text-slate-500">{opt.desc}</div>
                  </div>
                </label>
              ))}
            </div>
          </div>
        )}

        {GRADES.map((grade) => {
          const rows = byGrade.get(grade) ?? []
          if (rows.length === 0) return null

          const classes = Array.from(
            new Set(rows.map((r) => r.class ?? 'Tanpa kelas')),
          ).sort((a, b) => a.localeCompare(b, 'id'))
          const scheduledCodes =
            data.scheduled?.[String(grade)] ?? subjects.map((s) => s.code)

          return (
            <section key={grade} className="mb-6">
              <h2 className="mb-2 text-base font-bold text-slate-800">Tingkat {grade}</h2>

              <GradeTable
                rows={rows}
                subjects={subjects}
                highlightMode={highlightMode}
                bounds={bounds}
                resetKey={`${eventId}-${grade}`}
              />

              <h3 className="mb-1 text-sm font-semibold text-slate-700">
                Jumlah Belum Mengirim per Kelas
                <span className="ml-2 text-[11px] font-normal text-slate-400">
                  - = mapel tidak dijadwalkan pada tingkat ini
                </span>
              </h3>
              <div className="overflow-x-auto rounded-xl bg-white shadow-sm print:rounded-none print:shadow-none">
                <table className="min-w-full text-xs">
                  <thead className="bg-slate-50">
                    <tr>
                      <th className="th">Kls</th>
                      <th className="th">JML</th>
                      {subjects.map((s) => (
                        <th key={s.code} className="th text-center" title={s.name}>
                          {s.code}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {classes.map((cls) => {
                      const classRows = rows.filter((r) => (r.class ?? 'Tanpa kelas') === cls)
                      return (
                        <tr key={cls}>
                          <td className="td font-medium text-slate-800">{cls}</td>
                          <td className="td">{classRows.length}</td>
                          {subjects.map((s) => {
                            if (!scheduledCodes.includes(s.code)) {
                              return (
                                <td key={s.code} className="td text-center text-slate-300">
                                  -
                                </td>
                              )
                            }
                            const missing = classRows.filter(
                              (r) => toValidNumber(r.scores?.[s.code]) === null,
                            ).length
                            return (
                              <td key={s.code} className="td text-center">
                                {missing}
                              </td>
                            )
                          })}
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            </section>
          )
        })}

        <footer className="mt-6 text-center text-[11px] text-slate-400 print:mt-2">
          Data hasil penilaian {data.event.title}. Tidak memuat email/NISN. Halaman ini hanya
          menampilkan data yang telah dipublikasikan sekolah.
        </footer>
      </div>
    </div>
  )
}
