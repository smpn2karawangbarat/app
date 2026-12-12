import { useEffect, useMemo, useState } from 'react'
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

const GRADES = [7, 8, 9]
const PAGE_SIZE = 10

function scoreText(value: number | null | undefined) {
  if (value === null || value === undefined) return ''
  return Number(value).toLocaleString('id-ID', { maximumFractionDigits: 1 })
}

function getCellHighlight(
  value: number | null | undefined,
  mode: HighlightMode,
  allValues: number[],
): string {
  if (mode === 'none' || !value) return ''

  if (mode === 'empty') {
    return '' // empty cells handled separately
  }

  if (mode === 'gradient-green') {
    const min = Math.min(...allValues)
    const max = Math.max(...allValues)
    const range = max - min
    const normalized = range > 0 ? (value - min) / range : 0.5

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

export default function PublicResultsPage() {
  const [params] = useSearchParams()
  const eventId = params.get('event') ?? ''
  const [data, setData] = useState<PublicData | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [highlightMode, setHighlightMode] = useState<HighlightMode>('none')
  const [showHighlightPanel, setShowHighlightPanel] = useState(false)
  const [showAllRows, setShowAllRows] = useState<Record<number, boolean>>({})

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

  // Kumpulan semua nilai untuk perhitungan highlighting
  const allScores = useMemo(() => {
    const scores: number[] = []
    for (const row of data?.rows ?? []) {
      for (const subject of subjects) {
        const score = row.scores?.[subject.code]
        if (score !== null && score !== undefined) {
          scores.push(Number(score))
        }
      }
    }
    return scores
  }, [data?.rows, subjects])

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center gap-2 bg-slate-100 text-slate-500">
        <Spinner /> Memuat hasil…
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
                {data.event.title} · Semester {data.event.semester_name} ·{' '}
                {data.event.academic_year_code}
              </p>
              <p className="text-xs text-slate-400">
                NPSN {data.event.school_npsn ?? '—'} · Halaman publik (tanpa login)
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
              <label className="relative flex cursor-pointer">
                <input
                  type="radio"
                  name="highlight"
                  value="none"
                  checked={highlightMode === 'none'}
                  onChange={(e) => setHighlightMode(e.target.value as HighlightMode)}
                  className="peer sr-only"
                />
                <div className="w-full rounded-lg border-2 border-slate-200 p-3 hover:border-slate-300 peer-checked:border-blue-500 peer-checked:bg-blue-50">
                  <div className="text-xs font-medium text-slate-900">❌ Tanpa Highlight</div>
                  <div className="text-[11px] text-slate-500">Zebra striping saja</div>
                </div>
              </label>
              <label className="relative flex cursor-pointer">
                <input
                  type="radio"
                  name="highlight"
                  value="empty"
                  checked={highlightMode === 'empty'}
                  onChange={(e) => setHighlightMode(e.target.value as HighlightMode)}
                  className="peer sr-only"
                />
                <div className="w-full rounded-lg border-2 border-slate-200 p-3 hover:border-slate-300 peer-checked:border-blue-500 peer-checked:bg-blue-50">
                  <div className="text-xs font-medium text-slate-900">🔴 Nilai Kosong</div>
                  <div className="text-[11px] text-slate-500">Tandai sel kosong</div>
                </div>
              </label>
              <label className="relative flex cursor-pointer">
                <input
                  type="radio"
                  name="highlight"
                  value="gradient-green"
                  checked={highlightMode === 'gradient-green'}
                  onChange={(e) => setHighlightMode(e.target.value as HighlightMode)}
                  className="peer sr-only"
                />
                <div className="w-full rounded-lg border-2 border-slate-200 p-3 hover:border-slate-300 peer-checked:border-blue-500 peer-checked:bg-blue-50">
                  <div className="text-xs font-medium text-slate-900">🟢 Gradien Hijau-Kuning</div>
                  <div className="text-[11px] text-slate-500">Tinggi hijau, rendah kuning</div>
                </div>
              </label>
              <label className="relative flex cursor-pointer">
                <input
                  type="radio"
                  name="highlight"
                  value="categories"
                  checked={highlightMode === 'categories'}
                  onChange={(e) => setHighlightMode(e.target.value as HighlightMode)}
                  className="peer sr-only"
                />
                <div className="w-full rounded-lg border-2 border-slate-200 p-3 hover:border-slate-300 peer-checked:border-blue-500 peer-checked:bg-blue-50">
                  <div className="text-xs font-medium text-slate-900">📊 Kategori Nilai</div>
                  <div className="text-[11px] text-slate-500">Sangat Baik, Baik, Cukup, Kurang</div>
                </div>
              </label>
            </div>
          </div>
        )}

        {GRADES.map((grade) => {
          const rows = byGrade.get(grade) ?? []
          if (rows.length === 0) return null
          
          const totalRows = rows.length
          const showAll = showAllRows[grade] ?? false
          const displayedRows = showAll ? rows : rows.slice(0, PAGE_SIZE)
          const displayCount = displayedRows.length
          
          const classes = Array.from(
            new Set(rows.map((r) => r.class ?? 'Tanpa kelas')),
          ).sort((a, b) => a.localeCompare(b, 'id'))
          const scheduledCodes =
            data.scheduled?.[String(grade)] ?? subjects.map((s) => s.code)
          
          return (
            <section key={grade} className="mb-6">
              <h2 className="mb-2 text-base font-bold text-slate-800">
                Tingkat {grade}
              </h2>

              <div className="mb-4 overflow-hidden rounded-xl bg-white shadow-sm print:rounded-none print:shadow-none">
                <div className="max-h-[600px] overflow-auto">
                  <table className="min-w-full border-separate border-spacing-0 text-xs">
                    <thead>
                      <tr>
                        <th 
                          className="sticky left-0 top-0 z-30 w-12 border-b-2 border-r border-slate-300 bg-slate-50 px-3 py-2 text-left text-[11px] font-semibold text-slate-700"
                        >
                          No
                        </th>
                        <th 
                          className="sticky top-0 z-30 min-w-[180px] max-w-[250px] border-b-2 border-r border-slate-300 bg-slate-50 px-3 py-2 text-left text-[11px] font-semibold text-slate-700" 
                          style={{ left: '48px' }}
                        >
                          Nama Lengkap
                        </th>
                        <th 
                          className="sticky top-0 z-30 w-14 border-b-2 border-r border-slate-300 bg-slate-50 px-3 py-2 text-center text-[11px] font-semibold text-slate-700" 
                          style={{ left: '228px' }}
                        >
                          Kls
                        </th>
                        <th className="sticky top-0 z-20 border-b-2 border-r border-slate-300 bg-slate-50 px-3 py-2 text-left text-[11px] font-semibold text-slate-700">
                          NIPD
                        </th>
                        <th className="sticky top-0 z-20 border-b-2 border-r border-slate-300 bg-slate-50 px-3 py-2 text-center text-[11px] font-semibold text-slate-700">
                          No. Peserta
                        </th>
                        {subjects.map((s) => (
                          <th
                            key={s.code}
                            className="sticky top-0 z-20 border-b-2 border-r border-slate-300 bg-slate-50 px-3 py-2 text-center text-[11px] font-semibold text-slate-700"
                            title={s.name}
                          >
                            {s.code}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {displayedRows.map((r, i) => {
                        const isEven = i % 2 === 1
                        const baseRowClass = isEven ? 'bg-blue-50' : 'bg-white'
                        
                        return (
                          <tr key={`${r.participant_no ?? r.nipd}-${i}`} className="hover:bg-slate-50/60">
                            <td 
                              className={`sticky left-0 z-10 w-12 border-b border-r border-slate-200 px-3 py-2 text-slate-500 ${baseRowClass}`}
                            >
                              {i + 1}
                            </td>
                            <td 
                              className={`sticky z-10 min-w-[180px] max-w-[250px] truncate border-b border-r border-slate-200 px-3 py-2 font-medium text-slate-800 ${baseRowClass}`} 
                              style={{ left: '48px' }} 
                              title={r.name}
                            >
                              {r.name}
                            </td>
                            <td 
                              className={`sticky z-10 w-14 border-b border-r border-slate-200 px-3 py-2 text-center ${baseRowClass}`} 
                              style={{ left: '228px' }}
                            >
                              {r.class ?? '—'}
                            </td>
                            <td className="border-b border-r border-slate-200 px-3 py-2 font-mono">
                              {r.nipd}
                            </td>
                            <td className="border-b border-r border-slate-200 px-3 py-2 text-center font-mono">
                              {r.participant_no ?? '—'}
                            </td>
                            {subjects.map((s) => {
                              const value = r.scores?.[s.code]
                              const isEmpty = value === null || value === undefined
                              let cellClass = 'border-b border-r border-slate-200 px-3 py-2 text-center transition-colors'
                              
                              if (highlightMode === 'empty' && isEmpty) {
                                cellClass += ' bg-red-50 border-red-300'
                              } else if (!isEmpty && value !== null && value !== undefined) {
                                const highlight = getCellHighlight(value, highlightMode, allScores)
                                if (highlight) cellClass += ` ${highlight}`
                              }
                              
                              return (
                                <td key={s.code} className={cellClass}>
                                  {scoreText(value)}
                                </td>
                              )
                            })}
                          </tr>
                        )
                      })}
                      <tr className="bg-slate-100 font-semibold">
                        <td className="sticky left-0 z-10 border-b border-r border-slate-200 bg-slate-100 px-3 py-2" colSpan={5}>
                          Rata-rata
                        </td>
                        {subjects.map((s) => {
                          const values = rows
                            .map((r) => r.scores?.[s.code])
                            .filter((v): v is number => v !== null && v !== undefined)
                          const avg =
                            values.length > 0
                              ? values.reduce((sum, v) => sum + Number(v), 0) / values.length
                              : null
                          return (
                            <td key={s.code} className="border-b border-r border-slate-200 px-3 py-2 text-center">
                              {scoreText(avg)}
                            </td>
                          )
                        })}
                      </tr>
                    </tbody>
                  </table>
                </div>
                
                {/* Pagination Info & Controls */}
                <div className="flex items-center justify-between border-t border-slate-200 bg-slate-50 px-4 py-3">
                  <p className="text-xs text-slate-500">
                    Menampilkan {showAll ? '1' : '1'}-{displayCount} dari {totalRows} siswa
                  </p>
                  {totalRows > PAGE_SIZE && (
                    <button
                      onClick={() => setShowAllRows({ ...showAllRows, [grade]: !showAll })}
                      className="text-xs font-medium text-blue-600 hover:text-blue-700 print:hidden"
                    >
                      {showAll ? 'Tampilkan 10 pertama' : `Tampilkan semua (${totalRows})`}
                    </button>
                  )}
                </div>
              </div>

              <h3 className="mb-1 text-sm font-semibold text-slate-700">
                Jumlah Belum Mengirim per Kelas
                <span className="ml-2 text-[11px] font-normal text-slate-400">
                  — = mapel tidak dijadwalkan pada tingkat ini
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
                                  —
                                </td>
                              )
                            }
                            const missing = classRows.filter(
                              (r) => r.scores?.[s.code] === null || r.scores?.[s.code] === undefined,
                            ).length
                            return (
                              <td key={s.code} className="td text-center">
                                {missing > 0 ? missing : 0}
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
