import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Printer, School, ShieldCheck } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { Spinner } from '../components/ui'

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

function scoreText(value: number | null | undefined) {
  if (value === null || value === undefined) return ''
  return Number(value).toLocaleString('id-ID', { maximumFractionDigits: 1 })
}

export default function PublicResultsPage() {
  const [params] = useSearchParams()
  const eventId = params.get('event') ?? ''
  const [data, setData] = useState<PublicData | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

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

  const subjects = data.subjects ?? []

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
          <button className="btn-secondary print:hidden" onClick={() => window.print()}>
            <Printer className="h-4 w-4" /> Cetak
          </button>
        </header>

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
              <h2 className="mb-2 text-base font-bold text-slate-800">
                Tingkat {grade}
              </h2>

              <div className="mb-4 overflow-x-auto rounded-xl bg-white shadow-sm print:rounded-none print:shadow-none">
                <table className="min-w-full text-xs">
                  <thead className="bg-slate-50">
                    <tr>
                      <th className="th">No</th>
                      <th className="th">Nama Lengkap</th>
                      <th className="th">NIPD</th>
                      <th className="th">No. Peserta</th>
                      <th className="th">Kls</th>
                      {subjects.map((s) => (
                        <th key={s.code} className="th text-center" title={s.name}>
                          {s.code}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {rows.map((r, i) => (
                      <tr key={`${r.participant_no ?? r.nipd}-${i}`} className="hover:bg-slate-50/60">
                        <td className="td text-slate-500">{i + 1}</td>
                        <td className="td whitespace-nowrap font-medium text-slate-800">{r.name}</td>
                        <td className="td font-mono">{r.nipd}</td>
                        <td className="td font-mono">{r.participant_no ?? '—'}</td>
                        <td className="td">{r.class ?? '—'}</td>
                        {subjects.map((s) => (
                          <td key={s.code} className="td text-center">
                            {scoreText(r.scores?.[s.code])}
                          </td>
                        ))}
                      </tr>
                    ))}
                    <tr className="bg-slate-50 font-semibold">
                      <td className="td" colSpan={5}>Rata-rata</td>
                      {subjects.map((s) => {
                        const values = rows
                          .map((r) => r.scores?.[s.code])
                          .filter((v): v is number => v !== null && v !== undefined)
                        const avg =
                          values.length > 0
                            ? values.reduce((sum, v) => sum + Number(v), 0) / values.length
                            : null
                        return (
                          <td key={s.code} className="td text-center">
                            {scoreText(avg)}
                          </td>
                        )
                      })}
                    </tr>
                  </tbody>
                </table>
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
