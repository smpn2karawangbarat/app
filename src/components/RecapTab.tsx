import { Fragment, useEffect, useMemo, useState } from 'react'
import {
  BarChart3,
  CheckCircle2,
  Clock,
  Percent,
  Trophy,
  TrendingDown,
  Users,
} from 'lucide-react'
import { supabase } from '../lib/supabase'
import { fetchAllRows } from '../lib/fetch-all'
import { Spinner, Alert, EmptyState, Badge } from '../components/ui'
import { TableExportToolbar } from '../components/TableExportToolbar'

interface SubjectRow {
  id: string
  subject_name: string
  subject_code: string
  religion: string | null
  grade_level: number | null
}

interface ClassroomOption {
  id: string
  name: string
  academic_year_id: string
  grade_level: number
}

interface RecapTotals {
  participants: number
  assignments: number
  submitted: number
  not_submitted: number
  percentage: number
  scored: number
  max_score: number | null
  min_score: number | null
  avg_score: number | null
}

interface RecapSubjectRow {
  subject_id: string
  subject_name: string
  subject_code: string
  religion: string | null
  participants: number
  submitted: number
  not_submitted: number
  percentage: number
  avg_score: number | null
  max_score: number | null
  min_score: number | null
}

interface RecapClassRow {
  classroom_id: string | null
  classroom_name: string | null
  participants: number
  submitted: number
  not_submitted: number
  percentage: number
  avg_score: number | null
  max_score: number | null
  min_score: number | null
}

interface RecapMatrixRow {
  classroom_id: string | null
  classroom_name: string | null
  subject_id: string
  subject_name: string
  subject_code: string
  religion: string | null
  submitted: number
  not_submitted: number
}

interface RecapData {
  event_id: string
  event_title: string
  event_type: string
  academic_year_code: string
  semester_name: string
  totals: RecapTotals
  by_subject: RecapSubjectRow[]
  by_class: RecapClassRow[]
  distribution: { label: string; count: number }[]
  matrix: RecapMatrixRow[]
}

function num(value: number | null | undefined, digits = 1) {
  return value === null || value === undefined ? '—' : Number(value).toFixed(digits)
}

function pct(value: number | null | undefined) {
  return value === null || value === undefined ? '—' : `${Number(value).toFixed(1)}%`
}

export default function RecapTab({
  eventId,
  academicYearId,
}: {
  eventId: string
  academicYearId: string
}) {
  const [subjects, setSubjects] = useState<SubjectRow[]>([])
  const [subjectId, setSubjectId] = useState('')
  const [classrooms, setClassrooms] = useState<ClassroomOption[]>([])
  const [classroomId, setClassroomId] = useState('')
  const [recap, setRecap] = useState<RecapData | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [tingkatFilter, setTingkatFilter] = useState('all')
  const [classSort, setClassSort] = useState<{ key: string; dir: 'asc' | 'desc' }>({
    key: 'classroom_name',
    dir: 'asc',
  })
  const [subjectSort, setSubjectSort] = useState<{ key: string; dir: 'asc' | 'desc' }>({
    key: 'subject_name',
    dir: 'asc',
  })

  useEffect(() => {
    setSubjectId('')
    setClassroomId('')
    setRecap(null)
    if (!eventId) return
    void (async () => {
      const [subRes, classRows] = await Promise.all([
        supabase.rpc('assessment_subjects_list', { p_event_id: eventId }),
        fetchAllRows<ClassroomOption>('classrooms', 'id,name,academic_year_id,grade_level', {
          orderBy: { column: 'name' },
          filter: (q) => q.eq('academic_year_id', academicYearId),
        }),
      ])
      if (subRes.error) setError(subRes.error.message)
      else {
        const list = (subRes.data ?? []) as SubjectRow[]
        setSubjects(list)
        setSubjectId(list[0]?.id ?? '')
      }
      setClassrooms(classRows)
    })()
  }, [eventId, academicYearId])

  const effectiveGrade = useMemo(() => {
    if (classroomId) {
      const c = classrooms.find((x) => x.id === classroomId)
      if (c) return c.grade_level
    }
    return tingkatFilter === 'all' ? null : Number(tingkatFilter)
  }, [classroomId, classrooms, tingkatFilter])

  const availableSubjects = useMemo(
    () =>
      subjects.filter(
        (s) => effectiveGrade === null || s.grade_level === null || s.grade_level === effectiveGrade,
      ),
    [subjects, effectiveGrade],
  )

  useEffect(() => {
    if (subjectId && !availableSubjects.some((s) => s.id === subjectId)) {
      setSubjectId(availableSubjects[0]?.id ?? '')
    }
  }, [availableSubjects, subjectId])

  useEffect(() => {
    if (!eventId) {
      setRecap(null)
      return
    }
    void (async () => {
      setLoading(true)
      setError(null)
      const { data, error: err } = await supabase.rpc('assessment_recap', {
        p_event_id: eventId,
        p_subject_id: subjectId || null,
        p_classroom_id: classroomId || null,
      })
      if (err) {
        setError(err.message)
        setRecap(null)
      } else {
        setRecap(data as unknown as RecapData)
      }
      setLoading(false)
    })()
  }, [eventId, subjectId, classroomId])

  const selectedSubject = subjects.find((s) => s.id === subjectId) ?? null

  const byClassRows = useMemo(
    () =>
      (recap?.by_class ?? []).map((c) => [
        c.classroom_name ?? 'Tanpa kelas',
        c.participants,
        c.submitted,
        c.not_submitted,
        pct(c.percentage),
        num(c.avg_score, 2),
        num(c.max_score, 2),
        num(c.min_score, 2),
      ]),
    [recap],
  )

  const bySubjectRows = useMemo(
    () =>
      (recap?.by_subject ?? []).map((s) => [
        s.subject_name,
        s.subject_code,
        s.religion ?? 'Umum',
        s.participants,
        s.submitted,
        s.not_submitted,
        pct(s.percentage),
        num(s.avg_score, 2),
        num(s.max_score, 2),
        num(s.min_score, 2),
      ]),
    [recap],
  )

  const distribution = recap?.distribution ?? []
  const maxBucket = Math.max(1, ...distribution.map((d) => d.count))
  const totals = recap?.totals

  function toggleClassSort(key: string) {
    setClassSort((prev) =>
      prev.key === key ? { key, dir: prev.dir === 'asc' ? 'desc' : 'asc' } : { key, dir: 'asc' },
    )
  }
  function toggleSubjectSort(key: string) {
    setSubjectSort((prev) =>
      prev.key === key ? { key, dir: prev.dir === 'asc' ? 'desc' : 'asc' } : { key, dir: 'asc' },
    )
  }
  function sorted<T extends Record<string, unknown>>(list: T[], sort: { key: string; dir: 'asc' | 'desc' }) {
    return [...list].sort((a, b) => {
      const av = a[sort.key]
      const bv = b[sort.key]
      let cmp: number
      if (typeof av === 'number' && typeof bv === 'number') cmp = av - bv
      else cmp = String(av ?? '').localeCompare(String(bv ?? ''), 'id', { numeric: true })
      return sort.dir === 'asc' ? cmp : -cmp
    })
  }
  function SortMark({ table, column }: { table: 'class' | 'subject'; column: string }) {
    const state = table === 'class' ? classSort : subjectSort
    return <span className="ml-1 text-[10px] text-slate-400">{state.key === column ? (state.dir === 'asc' ? '▲' : '▼') : '↕'}</span>
  }

  const classRowsSorted = useMemo(
    () =>
      sorted(
        (recap?.by_class ?? []).filter(
          (c) => tingkatFilter === 'all' || (c.classroom_name ?? '').startsWith(`${tingkatFilter}.`),
        ) as unknown as Record<string, unknown>[],
        classSort,
      ) as unknown as RecapClassRow[],
    [recap, tingkatFilter, classSort],
  )

  const subjectRowsSorted = useMemo(
    () => sorted((recap?.by_subject ?? []) as unknown as Record<string, unknown>[], subjectSort) as unknown as RecapSubjectRow[],
    [recap, subjectSort],
  )

  const pivots = useMemo(() => {
    const matrix = recap?.matrix ?? []
    const grades = tingkatFilter === 'all' ? [7, 8, 9] : [Number(tingkatFilter)]
    return grades
      .map((grade) => {
        const subjectMap = new Map<
          string,
          { id: string; name: string; code: string; religion: string | null }
        >()
        const classMap = new Map<string, { id: string | null; name: string }>()
        const cells = new Map<string, { submitted: number; not_submitted: number }>()
        for (const row of matrix) {
          if (!(row.classroom_name ?? '').startsWith(`${grade}.`)) continue
          subjectMap.set(row.subject_id, {
            id: row.subject_id,
            name: row.subject_name,
            code: row.subject_code,
            religion: row.religion,
          })
          const classKey = row.classroom_id ?? 'none'
          if (!classMap.has(classKey)) {
            classMap.set(classKey, {
              id: row.classroom_id,
              name: row.classroom_name ?? 'Tanpa kelas',
            })
          }
          cells.set(`${classKey}|${row.subject_id}`, {
            submitted: row.submitted,
            not_submitted: row.not_submitted,
          })
        }
        return {
          grade,
          subjects: [...subjectMap.values()].sort((a, b) => a.name.localeCompare(b.name, 'id')),
          classes: [...classMap.values()].sort((a, b) => a.name.localeCompare(b.name, 'id')),
          cells,
        }
      })
      .filter((p) => p.classes.length > 0 && p.subjects.length > 0)
  }, [recap, tingkatFilter])

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
        <div className="flex flex-wrap items-end gap-2">
          <div>
            <label className="label" htmlFor="recap-tingkat">Tingkat</label>
            <select
              id="recap-tingkat"
              className="input"
              value={tingkatFilter}
              onChange={(e) => { setTingkatFilter(e.target.value); setClassroomId('') }}
            >
              <option value="all">Semua tingkat</option>
              <option value="7">Tingkat 7</option>
              <option value="8">Tingkat 8</option>
              <option value="9">Tingkat 9</option>
            </select>
          </div>
          <div>
            <label className="label" htmlFor="recap-class">Kelas</label>
            <select
              id="recap-class"
              className="input"
              value={classroomId}
              onChange={(e) => setClassroomId(e.target.value)}
            >
              <option value="">Semua kelas</option>
              {classrooms
                .filter((c) => tingkatFilter === 'all' || c.grade_level === Number(tingkatFilter))
                .map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
            </select>
          </div>
          <div>
            <label className="label" htmlFor="recap-subject">Mapel</label>
            <select
              id="recap-subject"
              className="input min-w-[240px]"
              value={subjectId}
              onChange={(e) => setSubjectId(e.target.value)}
            >
              <option value="">Semua mapel</option>
              {availableSubjects.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.subject_name}
                  {s.grade_level ? ` · Kelas ${s.grade_level}` : ' · Semua tingkat'}
                  {s.religion ? ` · ${s.religion}` : ''}
                </option>
              ))}
            </select>
          </div>
        </div>
        <TableExportToolbar
          title={`Rekap Penilaian · ${recap?.event_title ?? ''}`}
          subtitle={`${selectedSubject?.subject_name ?? 'Semua mapel'} · ${
            classrooms.find((c) => c.id === classroomId)?.name ?? 'Semua kelas'
          }`}
          columns={[
            'Kelas', 'Peserta', 'Sudah Kirim', 'Belum Kirim', '% Kirim',
            'Rata-rata', 'Tertinggi', 'Terendah',
          ]}
          rows={byClassRows}
          disabled={byClassRows.length === 0}
        />
      </div>

      {error && <Alert tone="error" title="Gagal memuat rekap">{error}</Alert>}

      {loading ? (
        <div className="flex items-center gap-2 text-sm text-slate-500">
          <Spinner /> Menghitung rekap…
        </div>
      ) : !recap || !totals ? (
        <EmptyState
          icon={<BarChart3 className="h-5 w-5" />}
          title="Belum ada data rekap"
          description="Pastikan kegiatan memiliki peserta dan jadwal mapel."
        />
      ) : (
        <>
          {/* Ringkasan peserta */}
          <div className="mb-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="card card-pad">
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
                <Users className="h-4 w-4 text-brand-600" /> Peserta
              </div>
              <div className="mt-1 text-3xl font-bold text-slate-900">{totals.participants}</div>
              <div className="text-xs text-slate-400">
                {subjectId ? 'siswa pada mapel ini' : 'siswa unik pada kegiatan'}
              </div>
            </div>
            <div className="rounded-xl border border-emerald-200 bg-gradient-to-br from-emerald-50 to-white p-4 shadow-sm">
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-emerald-700">
                <CheckCircle2 className="h-4 w-4" /> Sudah Kirim
              </div>
              <div className="mt-1 text-3xl font-bold text-emerald-800">{totals.submitted}</div>
              <div className="mt-2 h-2 overflow-hidden rounded-full bg-emerald-100">
                <div
                  className="h-full rounded-full bg-emerald-500 transition-all"
                  style={{ width: `${Math.min(100, totals.percentage)}%` }}
                />
              </div>
              <div className="mt-1 text-xs text-emerald-700">{pct(totals.percentage)} dari penugasan</div>
            </div>
            <div className="rounded-xl border border-amber-200 bg-gradient-to-br from-amber-50 to-white p-4 shadow-sm">
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-amber-700">
                <Clock className="h-4 w-4" /> Belum Kirim
              </div>
              <div className="mt-1 text-3xl font-bold text-amber-800">{totals.not_submitted}</div>
              <div className="mt-2 h-2 overflow-hidden rounded-full bg-amber-100">
                <div
                  className="h-full rounded-full bg-amber-500 transition-all"
                  style={{ width: `${Math.max(0, 100 - totals.percentage)}%` }}
                />
              </div>
              <div className="mt-1 text-xs text-amber-700">
                {subjectId ? 'siswa belum mengirim' : 'penugasan belum dikirim'}
              </div>
            </div>
            <div className="rounded-xl border border-violet-200 bg-gradient-to-br from-violet-50 to-white p-4 shadow-sm">
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-violet-700">
                <Percent className="h-4 w-4" /> Persentase Kirim
              </div>
              <div className="mt-1 text-3xl font-bold text-violet-800">{pct(totals.percentage)}</div>
              <div className="text-xs text-violet-700">{totals.assignments} penugasan dinilai</div>
            </div>
          </div>

          {/* Statistik nilai */}
          <div className="mb-4 grid gap-3 sm:grid-cols-3">
            <div className="card card-pad flex items-center gap-3">
              <div className="rounded-lg bg-emerald-50 p-2 text-emerald-600">
                <Trophy className="h-5 w-5" />
              </div>
              <div>
                <div className="text-xs font-semibold uppercase text-slate-500">Nilai Tertinggi</div>
                <div className="text-2xl font-bold text-slate-900">{num(totals.max_score, 2)}</div>
              </div>
            </div>
            <div className="card card-pad flex items-center gap-3">
              <div className="rounded-lg bg-red-50 p-2 text-red-600">
                <TrendingDown className="h-5 w-5" />
              </div>
              <div>
                <div className="text-xs font-semibold uppercase text-slate-500">Nilai Terendah</div>
                <div className="text-2xl font-bold text-slate-900">{num(totals.min_score, 2)}</div>
              </div>
            </div>
            <div className="card card-pad flex items-center gap-3">
              <div className="rounded-lg bg-brand-50 p-2 text-brand-600">
                <BarChart3 className="h-5 w-5" />
              </div>
              <div>
                <div className="text-xs font-semibold uppercase text-slate-500">Rata-rata</div>
                <div className="text-2xl font-bold text-slate-900">{num(totals.avg_score, 2)}</div>
              </div>
            </div>
          </div>

          {/* Pivot Kelas × Mapel — dipisah per tingkat */}
          <div className="mb-4 space-y-4">
            {pivots.length === 0 ? (
              <div className="card card-pad text-sm text-slate-500">
                Belum ada data untuk pivot.
              </div>
            ) : (
              pivots.map((pivot) => (
                <div key={pivot.grade} className="card overflow-hidden">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-3">
                    <h3 className="text-sm font-semibold text-slate-800">
                      Pivot Kelas × Mapel · Tingkat {pivot.grade}
                    </h3>
                    <span className="text-xs text-slate-400">
                      Jumlah sudah / belum kirim per mapel
                    </span>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="min-w-full text-xs">
                      <thead className="bg-slate-50">
                        <tr>
                          <th className="th sticky left-0 bg-slate-50">Kelas</th>
                          {pivot.subjects.map((s) => (
                            <th key={s.id} colSpan={2} className="th text-center">
                              {s.name}
                              {s.religion && (
                                <span className="ml-1 font-normal text-violet-600">({s.religion})</span>
                              )}
                            </th>
                          ))}
                          <th colSpan={2} className="th text-center">Total</th>
                        </tr>
                        <tr>
                          {pivot.subjects.map((s) => (
                            <Fragment key={s.id}>
                              <th className="th text-center text-[10px]">Sudah</th>
                              <th className="th text-center text-[10px]">Belum</th>
                            </Fragment>
                          ))}
                          <th className="th text-center text-[10px]">Sudah</th>
                          <th className="th text-center text-[10px]">Belum</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {pivot.classes.map((c) => {
                          const classKey = c.id ?? 'none'
                          let totalSubmitted = 0
                          let totalNot = 0
                          return (
                            <tr key={classKey}>
                              <td className="td sticky left-0 bg-white font-medium text-slate-800">
                                {c.name}
                              </td>
                              {pivot.subjects.map((s) => {
                                const cell = pivot.cells.get(`${classKey}|${s.id}`)
                                const submitted = cell?.submitted ?? 0
                                const notSubmitted = cell?.not_submitted ?? 0
                                totalSubmitted += submitted
                                totalNot += notSubmitted
                                return (
                                  <Fragment key={s.id}>
                                    <td className="td text-center text-emerald-700">{submitted}</td>
                                    <td className="td text-center text-amber-700">{notSubmitted}</td>
                                  </Fragment>
                                )
                              })}
                              <td className="td text-center font-semibold text-emerald-700">
                                {totalSubmitted}
                              </td>
                              <td className="td text-center font-semibold text-amber-700">
                                {totalNot}
                              </td>
                            </tr>
                          )
                        })}
                      </tbody>
                      <tfoot className="bg-slate-50">
                        <tr>
                          <td className="td font-semibold">Total</td>
                          {pivot.subjects.map((s) => {
                            let totalSubmitted = 0
                            let totalNot = 0
                            for (const c of pivot.classes) {
                              const cell = pivot.cells.get(`${c.id ?? 'none'}|${s.id}`)
                              totalSubmitted += cell?.submitted ?? 0
                              totalNot += cell?.not_submitted ?? 0
                            }
                            return (
                              <Fragment key={s.id}>
                                <td className="td text-center font-semibold text-emerald-700">
                                  {totalSubmitted}
                                </td>
                                <td className="td text-center font-semibold text-amber-700">
                                  {totalNot}
                                </td>
                              </Fragment>
                            )
                          })}
                          <td className="td text-center font-bold text-emerald-700">
                            {pivot.classes.reduce(
                              (sum, c) =>
                                sum +
                                pivot.subjects.reduce(
                                  (s2, s) =>
                                    s2 +
                                    (pivot.cells.get(`${c.id ?? 'none'}|${s.id}`)?.submitted ?? 0),
                                  0,
                                ),
                              0,
                            )}
                          </td>
                          <td className="td text-center font-bold text-amber-700">
                            {pivot.classes.reduce(
                              (sum, c) =>
                                sum +
                                pivot.subjects.reduce(
                                  (s2, s) =>
                                    s2 +
                                    (pivot.cells.get(`${c.id ?? 'none'}|${s.id}`)?.not_submitted ?? 0),
                                  0,
                                ),
                              0,
                            )}
                          </td>
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                </div>
              ))
            )}
          </div>

          {/* Grafik distribusi nilai */}
          <div className="mb-4 card card-pad">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-800">Distribusi Nilai</h3>
              <span className="text-xs text-slate-400">{totals.scored} nilai terkirim</span>
            </div>
            {distribution.length === 0 || totals.scored === 0 ? (
              <p className="text-sm text-slate-500">Belum ada nilai yang dikirim.</p>
            ) : (
              <div className="space-y-2">
                {distribution.map((d) => (
                  <div key={d.label} className="flex items-center gap-3">
                    <div className="w-16 shrink-0 text-xs font-medium text-slate-500">{d.label}</div>
                    <div className="h-6 flex-1 overflow-hidden rounded-full bg-slate-100">
                      <div
                        className="flex h-full items-center justify-end rounded-full bg-gradient-to-r from-brand-400 to-brand-600 px-2 text-[10px] font-semibold text-white transition-all"
                        style={{ width: `${Math.max(6, (d.count / maxBucket) * 100)}%` }}
                      >
                        {d.count > 0 ? d.count : ''}
                      </div>
                    </div>
                    <div className="w-10 shrink-0 text-right text-xs text-slate-500">{d.count}</div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Tabel per kelas */}
          <div className="mb-4 card overflow-hidden">
            <div className="border-b border-slate-100 px-4 py-3">
              <h3 className="text-sm font-semibold text-slate-800">Rekap per Kelas</h3>
            </div>
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-100">
                <thead className="bg-slate-50">
                  <tr>
                    <th className="th"><button type="button" className="hover:text-brand-700" onClick={() => toggleClassSort('classroom_name')}>Kelas <SortMark table="class" column="classroom_name" /></button></th>
                    <th className="th"><button type="button" className="hover:text-brand-700" onClick={() => toggleClassSort('participants')}>Peserta <SortMark table="class" column="participants" /></button></th>
                    <th className="th"><button type="button" className="hover:text-brand-700" onClick={() => toggleClassSort('submitted')}>Sudah <SortMark table="class" column="submitted" /></button></th>
                    <th className="th"><button type="button" className="hover:text-brand-700" onClick={() => toggleClassSort('not_submitted')}>Belum <SortMark table="class" column="not_submitted" /></button></th>
                    <th className="th"><button type="button" className="hover:text-brand-700" onClick={() => toggleClassSort('percentage')}>% Kirim <SortMark table="class" column="percentage" /></button></th>
                    <th className="th"><button type="button" className="hover:text-brand-700" onClick={() => toggleClassSort('avg_score')}>Rata-rata <SortMark table="class" column="avg_score" /></button></th>
                    <th className="th"><button type="button" className="hover:text-brand-700" onClick={() => toggleClassSort('max_score')}>Tertinggi <SortMark table="class" column="max_score" /></button></th>
                    <th className="th"><button type="button" className="hover:text-brand-700" onClick={() => toggleClassSort('min_score')}>Terendah <SortMark table="class" column="min_score" /></button></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {classRowsSorted.length === 0 ? (
                    <tr>
                      <td className="td text-slate-500" colSpan={8}>Tidak ada kelas pada filter ini.</td>
                    </tr>
                  ) : (
                    classRowsSorted.map((c) => (
                      <tr key={c.classroom_id ?? 'none'} className="hover:bg-slate-50/60">
                        <td className="td font-medium text-slate-800">{c.classroom_name ?? 'Tanpa kelas'}</td>
                        <td className="td">{c.participants}</td>
                        <td className="td text-emerald-700">{c.submitted}</td>
                        <td className="td text-amber-700">{c.not_submitted}</td>
                        <td className="td">{pct(c.percentage)}</td>
                        <td className="td">{num(c.avg_score, 2)}</td>
                        <td className="td">{num(c.max_score, 2)}</td>
                        <td className="td">{num(c.min_score, 2)}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Tabel per mapel */}
          <div className="card overflow-hidden">
            <div className="border-b border-slate-100 px-4 py-3">
              <h3 className="text-sm font-semibold text-slate-800">Rekap per Mapel</h3>
            </div>
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-100">
                <thead className="bg-slate-50">
                  <tr>
                    <th className="th"><button type="button" className="hover:text-brand-700" onClick={() => toggleSubjectSort('subject_name')}>Mapel <SortMark table="subject" column="subject_name" /></button></th>
                    <th className="th"><button type="button" className="hover:text-brand-700" onClick={() => toggleSubjectSort('religion')}>Agama <SortMark table="subject" column="religion" /></button></th>
                    <th className="th"><button type="button" className="hover:text-brand-700" onClick={() => toggleSubjectSort('participants')}>Peserta <SortMark table="subject" column="participants" /></button></th>
                    <th className="th"><button type="button" className="hover:text-brand-700" onClick={() => toggleSubjectSort('submitted')}>Sudah <SortMark table="subject" column="submitted" /></button></th>
                    <th className="th"><button type="button" className="hover:text-brand-700" onClick={() => toggleSubjectSort('not_submitted')}>Belum <SortMark table="subject" column="not_submitted" /></button></th>
                    <th className="th"><button type="button" className="hover:text-brand-700" onClick={() => toggleSubjectSort('percentage')}>% Kirim <SortMark table="subject" column="percentage" /></button></th>
                    <th className="th"><button type="button" className="hover:text-brand-700" onClick={() => toggleSubjectSort('avg_score')}>Rata-rata <SortMark table="subject" column="avg_score" /></button></th>
                    <th className="th"><button type="button" className="hover:text-brand-700" onClick={() => toggleSubjectSort('max_score')}>Tertinggi <SortMark table="subject" column="max_score" /></button></th>
                    <th className="th"><button type="button" className="hover:text-brand-700" onClick={() => toggleSubjectSort('min_score')}>Terendah <SortMark table="subject" column="min_score" /></button></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {subjectRowsSorted.length === 0 ? (
                    <tr>
                      <td className="td text-slate-500" colSpan={9}>Belum ada mapel pada kegiatan ini.</td>
                    </tr>
                  ) : (
                    subjectRowsSorted.map((s) => (
                      <tr key={s.subject_id} className="hover:bg-slate-50/60">
                        <td className="td">
                          <div className="font-medium text-slate-800">{s.subject_name}</div>
                          <div className="font-mono text-[11px] text-slate-400">{s.subject_code}</div>
                        </td>
                        <td className="td">
                          {s.religion ? <Badge tone="violet">{s.religion}</Badge> : <span className="text-slate-400">Umum</span>}
                        </td>
                        <td className="td">{s.participants}</td>
                        <td className="td text-emerald-700">{s.submitted}</td>
                        <td className="td text-amber-700">{s.not_submitted}</td>
                        <td className="td">{pct(s.percentage)}</td>
                        <td className="td">{num(s.avg_score, 2)}</td>
                        <td className="td">{num(s.max_score, 2)}</td>
                        <td className="td">{num(s.min_score, 2)}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  )
}
